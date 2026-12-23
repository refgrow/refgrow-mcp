/**
 * Refgrow MCP over Streamable HTTP, for clients that cannot run a local
 * process (ChatGPT, Claude on the web). nginx proxies https://refgrow.com/mcp
 * to this server.
 *
 * Stateless: every request carries `Authorization: Bearer <token>`, where the
 * token is a Refgrow API key the owner approved through OAuth on refgrow.com
 * (or made on Settings, API keys). The token is checked with one call to the
 * Refgrow API, then a fresh MCP server with the same tools as the stdio
 * version answers the request. Nothing is kept between requests and tokens
 * are never logged.
 *
 * Without a valid token the answer is 401 with
 * `WWW-Authenticate: Bearer resource_metadata="…"` (RFC 9728), which is how a
 * client finds the authorization server.
 */

import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { createRefgrowServer } from "./server.js";

export interface HttpServerOptions {
  /** Where the tools send API calls, e.g. https://refgrow.com or http://127.0.0.1:3015. */
  apiBaseUrl: string;
  /** The address clients use for this endpoint, e.g. https://refgrow.com/mcp. */
  publicUrl: string;
  /** One line per request: method, path, status, time. Never headers or bodies. */
  log?: (line: string) => void;
}

const MAX_BODY_BYTES = 1024 * 1024;
const TOKEN_CHECK_TIMEOUT_MS = 10_000;
const API_KEY_PATTERN = /^rgk_[0-9a-f]{48}$/;
const BEARER_PATTERN = /^Bearer\s+(\S+)$/i;
const SCOPE = "mcp";

// Bearer tokens travel in a header, never in a cookie, so a page on any site
// can call this endpoint only with a token it already holds.
const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, GET, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Authorization, Content-Type, Accept, MCP-Protocol-Version, Mcp-Session-Id, Last-Event-ID",
  "Access-Control-Expose-Headers": "WWW-Authenticate, Mcp-Session-Id",
  "Access-Control-Max-Age": "86400",
};

/** RFC 9728 section 3.1: the well-known path goes between the host and the resource path. */
export function resourceMetadataUrl(publicUrl: string): string {
  const url = new URL(publicUrl);
  const path = url.pathname.replace(/\/+$/, "");
  return `${url.origin}/.well-known/oauth-protected-resource${path}`;
}

export function bearerToken(header: string | string[] | undefined): string | null {
  if (typeof header !== "string") return null;
  const match = header.trim().match(BEARER_PATTERN);
  return match ? match[1]! : null;
}

type TokenCheck = "ok" | "invalid" | "no_api_access" | "unavailable";

/** One cheap authenticated read: does the Refgrow API accept this key? */
async function checkToken(token: string, apiBaseUrl: string): Promise<TokenCheck> {
  try {
    const res = await fetch(new URL("/api/v1/me", apiBaseUrl), {
      headers: { Authorization: `Bearer ${token}`, Accept: "application/json", "X-Refgrow-Client": "mcp" },
      signal: AbortSignal.timeout(TOKEN_CHECK_TIMEOUT_MS),
    });
    await res.arrayBuffer().catch(() => undefined);
    if (res.ok) return "ok";
    if (res.status === 401 || res.status === 404) return "invalid";
    if (res.status === 403) return "no_api_access";
    return "unavailable";
  } catch {
    return "unavailable";
  }
}

function sendJson(res: ServerResponse, status: number, body: unknown, headers: Record<string, string> = {}): void {
  if (res.headersSent) return;
  res.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-store", ...CORS_HEADERS, ...headers });
  res.end(JSON.stringify(body));
}

function rpcError(code: number, message: string) {
  return { jsonrpc: "2.0", error: { code, message }, id: null };
}

function sendUnauthorized(res: ServerResponse, metadataUrl: string, invalidToken: boolean): void {
  const challenge = invalidToken
    ? `Bearer error="invalid_token", error_description="The access token is not valid", resource_metadata="${metadataUrl}", scope="${SCOPE}"`
    : `Bearer resource_metadata="${metadataUrl}", scope="${SCOPE}"`;
  sendJson(
    res,
    401,
    rpcError(-32001, invalidToken ? "Unauthorized: the access token is not valid." : "Unauthorized: sign in to Refgrow to use this server."),
    { "WWW-Authenticate": challenge }
  );
}

type BodyResult = { ok: true; value: unknown } | { ok: false; status: number; message: string };

function readJsonBody(req: IncomingMessage): Promise<BodyResult> {
  return new Promise((resolve) => {
    const chunks: Buffer[] = [];
    let size = 0;
    let done = false;
    const finish = (result: BodyResult) => {
      if (done) return;
      done = true;
      resolve(result);
    };
    req.on("data", (chunk: Buffer) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        finish({ ok: false, status: 413, message: "Request body is too large." });
        req.resume();
        return;
      }
      if (!done) chunks.push(chunk);
    });
    req.on("error", () => finish({ ok: false, status: 400, message: "Could not read the request body." }));
    req.on("end", () => {
      try {
        finish({ ok: true, value: JSON.parse(Buffer.concat(chunks).toString("utf8")) });
      } catch {
        finish({ ok: false, status: 400, message: "Parse error: the body must be JSON." });
      }
    });
  });
}

async function handleMcp(req: IncomingMessage, res: ServerResponse, options: HttpServerOptions, metadataUrl: string): Promise<void> {
  if (req.method === "OPTIONS") {
    res.writeHead(204, CORS_HEADERS);
    res.end();
    return;
  }

  const token = bearerToken(req.headers.authorization);
  if (!token) return sendUnauthorized(res, metadataUrl, false);
  if (!API_KEY_PATTERN.test(token)) return sendUnauthorized(res, metadataUrl, true);

  const checked = await checkToken(token, options.apiBaseUrl);
  if (checked === "invalid") return sendUnauthorized(res, metadataUrl, true);
  if (checked === "no_api_access") {
    // The key is real but the plan behind it has lapsed. Signing in again
    // would not help, so this is not a 401.
    return sendJson(res, 403, rpcError(-32002, "API access is unavailable for this program's current billing status. Check Billing on refgrow.com."));
  }
  if (checked === "unavailable") {
    return sendJson(res, 503, rpcError(-32003, "Refgrow could not check the access token right now. Try again shortly."), { "Retry-After": "5" });
  }

  // Stateless mode has no server-to-client stream to open and no session to end.
  if (req.method !== "POST") {
    return sendJson(res, 405, rpcError(-32000, "Method not allowed. Send JSON-RPC requests with POST."), { Allow: "POST, OPTIONS" });
  }

  const body = await readJsonBody(req);
  if (!body.ok) return sendJson(res, body.status, rpcError(body.status === 413 ? -32600 : -32700, body.message));

  const server = createRefgrowServer({ apiKey: token, baseUrl: options.apiBaseUrl, hosted: true });
  const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  res.on("close", () => {
    void transport.close().catch(() => undefined);
    void server.close().catch(() => undefined);
  });
  for (const [name, value] of Object.entries(CORS_HEADERS)) res.setHeader(name, value);
  res.setHeader("Cache-Control", "no-store");
  await server.connect(transport);
  await transport.handleRequest(req, res, body.value);
}

export function createHttpServer(options: HttpServerOptions): Server {
  const metadataUrl = resourceMetadataUrl(options.publicUrl);
  const mcpPath = new URL(options.publicUrl).pathname.replace(/\/+$/, "") || "/";

  return createServer((req, res) => {
    const started = Date.now();
    const path = (req.url || "/").split("?")[0]!;
    res.on("finish", () => {
      if (path !== "/healthz") options.log?.(`${req.method} ${path.slice(0, 200)} ${res.statusCode} ${Date.now() - started}ms`);
    });

    if (path === "/healthz") {
      if (req.method !== "GET" && req.method !== "HEAD") return sendJson(res, 405, { ok: false }, { Allow: "GET" });
      return sendJson(res, 200, { ok: true });
    }
    if (path !== mcpPath && path !== `${mcpPath}/`) {
      return sendJson(res, 404, rpcError(-32000, "Not found."));
    }

    handleMcp(req, res, options, metadataUrl).catch((error: unknown) => {
      // The message of an unexpected error is logged, never the request.
      options.log?.(`error ${error instanceof Error ? error.message : String(error)}`);
      sendJson(res, 500, rpcError(-32603, "Internal server error."));
    });
  });
}
