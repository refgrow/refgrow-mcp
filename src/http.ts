#!/usr/bin/env node

/**
 * Refgrow MCP Server over HTTP (the hosted endpoint, https://refgrow.com/mcp)
 *
 * Runs on the Refgrow server behind nginx. Most people do not run this: they
 * add https://refgrow.com/mcp to ChatGPT or Claude and sign in, or use the
 * local stdio server (`npx @refgrow/mcp`).
 *
 * Configuration via environment variables:
 *   PORT             - Port on 127.0.0.1 (default: 3017)
 *   REFGROW_API_URL  - Where the tools send API calls (default: https://refgrow.com)
 *   MCP_PUBLIC_URL   - The address clients use (default: https://refgrow.com/mcp)
 */

import { createHttpServer } from "./http-server.js";

const port = Number(process.env.PORT || 3017);
const apiBaseUrl = process.env.REFGROW_API_URL || "https://refgrow.com";
const publicUrl = process.env.MCP_PUBLIC_URL || "https://refgrow.com/mcp";

if (!Number.isInteger(port) || port <= 0 || port > 65535) {
  console.error("Error: PORT must be a port number.");
  process.exit(1);
}

const server = createHttpServer({
  apiBaseUrl,
  publicUrl,
  log: (line) => console.log(`${new Date().toISOString()} ${line}`),
});

// nginx keeps upstream connections open; close ours a little later than it does.
server.keepAliveTimeout = 65_000;

server.listen(port, "127.0.0.1", () => {
  console.log(`Refgrow MCP Server running on http://127.0.0.1:${port}`);
  console.log(`  Public URL: ${publicUrl}`);
  console.log(`  API URL: ${apiBaseUrl}`);
});

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => {
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 5_000).unref();
  });
}
