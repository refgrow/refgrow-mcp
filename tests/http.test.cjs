// The hosted MCP endpoint (src/http-server.ts). Runs against the built dist/,
// which is what the server runs: `npm run build` in packages/mcp-server first.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const root = path.resolve(__dirname, '..');
const dist = (file) => pathToFileURL(path.join(root, 'dist', file)).href;
const sdk = (file) => pathToFileURL(path.join(root, 'node_modules/@modelcontextprotocol/sdk/dist/esm', file)).href;

const GOOD = 'rgk_' + 'a'.repeat(48);
const REVOKED = 'rgk_' + 'b'.repeat(48);
const LAPSED = 'rgk_' + 'c'.repeat(48);
const PUBLIC_URL = 'https://refgrow.com/mcp';
const METADATA_URL = 'https://refgrow.com/.well-known/oauth-protected-resource/mcp';

let api, apiCalls, mcp, mcpUrl, logs, apiDown;

const listen = (server) => new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server.address().port)));

before(async () => {
  apiCalls = [];
  logs = [];
  apiDown = false;
  // Stands in for the Refgrow API: one key works, one is unknown, one has no plan.
  api = http.createServer((req, res) => {
    const auth = req.headers.authorization || '';
    apiCalls.push({ method: req.method, url: req.url, auth });
    const send = (status, body) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)); };
    if (apiDown) return send(500, { success: false, error: 'down' });
    if (auth === `Bearer ${LAPSED}`) return send(403, { success: false, error: 'API access is unavailable' });
    if (auth !== `Bearer ${GOOD}`) return send(401, { success: false, error: 'Unauthorized: Invalid API key.' });
    if (req.url === '/api/v1/me') return send(200, { success: true, data: { project: { id: 42, name: 'Acme' } } });
    if (req.url.startsWith('/api/v1/stats')) return send(200, { success: true, data: { clicks: 7, signups: 3 } });
    return send(404, { success: false, error: 'Not found' });
  });
  const apiPort = await listen(api);
  const { createHttpServer } = await import(dist('http-server.js'));
  mcp = createHttpServer({ apiBaseUrl: `http://127.0.0.1:${apiPort}`, publicUrl: PUBLIC_URL, log: (line) => logs.push(line) });
  mcpUrl = `http://127.0.0.1:${await listen(mcp)}/mcp`;
});

after(async () => {
  await new Promise((resolve) => mcp.close(resolve));
  await new Promise((resolve) => api.close(resolve));
});

const rpc = (body, headers = {}) => fetch(mcpUrl, {
  method: 'POST',
  headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', ...headers },
  body: JSON.stringify(body),
});
const initialize = { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '1' } } };

test('without a token the answer is 401 and points at the protected resource metadata', async () => {
  const before = apiCalls.length;
  for (const res of [await rpc(initialize), await fetch(mcpUrl), await rpc(initialize, { authorization: 'Basic abc' })]) {
    assert.equal(res.status, 401);
    assert.equal(res.headers.get('www-authenticate'), `Bearer resource_metadata="${METADATA_URL}", scope="mcp"`);
    assert.equal((await res.json()).error.code, -32001);
  }
  assert.equal(apiCalls.length, before, 'the API is not asked about a request with no token');

  // The SDK's own client reads the header the way ChatGPT and Claude do.
  const { extractWWWAuthenticateParams } = await import(sdk('client/auth.js'));
  const parsed = extractWWWAuthenticateParams(await rpc(initialize));
  assert.equal(String(parsed.resourceMetadataUrl), METADATA_URL);
  assert.equal(parsed.scope, 'mcp');
});

test('a token the API rejects is a 401 with invalid_token; a malformed one never reaches the API', async () => {
  const before = apiCalls.length;
  const malformed = await rpc(initialize, { authorization: 'Bearer not-a-refgrow-key' });
  assert.equal(malformed.status, 401);
  assert.match(malformed.headers.get('www-authenticate'), /^Bearer error="invalid_token", error_description="[^"]+", resource_metadata="https:\/\/refgrow\.com\/\.well-known\/oauth-protected-resource\/mcp", scope="mcp"$/);
  assert.equal(apiCalls.length, before);

  const revoked = await rpc(initialize, { authorization: `Bearer ${REVOKED}` });
  assert.equal(revoked.status, 401);
  assert.match(revoked.headers.get('www-authenticate'), /error="invalid_token"/);
  assert.match(revoked.headers.get('www-authenticate'), /resource_metadata="https:\/\/refgrow\.com\/\.well-known\/oauth-protected-resource\/mcp"/);
  assert.deepEqual(apiCalls.slice(before).map((c) => [c.method, c.url]), [['GET', '/api/v1/me']], 'one cheap read per request');
});

test('a lapsed plan is a 403 and an API outage a 503, so the client keeps its token', async () => {
  const lapsed = await rpc(initialize, { authorization: `Bearer ${LAPSED}` });
  assert.equal(lapsed.status, 403);
  assert.equal(lapsed.headers.get('www-authenticate'), null);
  assert.match((await lapsed.json()).error.message, /billing/i);

  apiDown = true;
  try {
    const down = await rpc(initialize, { authorization: `Bearer ${GOOD}` });
    assert.equal(down.status, 503);
    assert.equal(down.headers.get('www-authenticate'), null);
  } finally {
    apiDown = false;
  }
});

test('health check, preflight, other methods and other paths', async () => {
  const health = await fetch(mcpUrl.replace('/mcp', '/healthz'));
  assert.equal(health.status, 200);
  assert.deepEqual(await health.json(), { ok: true });

  const preflight = await fetch(mcpUrl, { method: 'OPTIONS', headers: { origin: 'https://example.com', 'access-control-request-method': 'POST' } });
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get('access-control-allow-origin'), '*');
  assert.match(preflight.headers.get('access-control-allow-headers'), /Authorization/);
  assert.match(preflight.headers.get('access-control-expose-headers'), /WWW-Authenticate/);

  const get = await fetch(mcpUrl, { headers: { authorization: `Bearer ${GOOD}` } });
  assert.equal(get.status, 405);
  assert.equal(get.headers.get('allow'), 'POST, OPTIONS');

  assert.equal((await fetch(mcpUrl.replace('/mcp', '/api/v1/me'))).status, 404);
  const bad = await fetch(mcpUrl, { method: 'POST', headers: { authorization: `Bearer ${GOOD}`, 'content-type': 'application/json' }, body: '{not json' });
  assert.equal(bad.status, 400);
  assert.equal((await bad.json()).error.code, -32700);
});

test('the tool list over HTTP is the stdio tool list: 124 tools, same schemas', async () => {
  const { Client } = await import(sdk('client/index.js'));
  const { StreamableHTTPClientTransport } = await import(sdk('client/streamableHttp.js'));
  const { StdioClientTransport } = await import(sdk('client/stdio.js'));

  const overHttp = new Client({ name: 'http-test', version: '1.0.0' });
  await overHttp.connect(new StreamableHTTPClientTransport(new URL(mcpUrl), { requestInit: { headers: { Authorization: `Bearer ${GOOD}` } } }));
  const overStdio = new Client({ name: 'stdio-test', version: '1.0.0' });
  await overStdio.connect(new StdioClientTransport({
    command: process.execPath,
    args: [path.join(root, 'dist/index.js')],
    env: { PATH: process.env.PATH || '', REFGROW_API_KEY: GOOD, REFGROW_API_URL: 'http://127.0.0.1:9' },
    stderr: 'ignore',
  }));
  try {
    assert.deepEqual(overHttp.getServerVersion(), overStdio.getServerVersion());
    assert.equal(overHttp.getInstructions(), overStdio.getInstructions());
    const httpTools = (await overHttp.listTools()).tools;
    const stdioTools = (await overStdio.listTools()).tools;
    assert.equal(httpTools.length, 124);
    assert.deepEqual(httpTools.map((t) => t.name).sort(), stdioTools.map((t) => t.name).sort());
    // The one difference: over HTTP each tool also says it needs the OAuth sign-in (see the annotations test).
    assert.deepEqual(httpTools.map(({ _meta, ...tool }) => tool), stdioTools, 'names, titles, descriptions, hints and input schemas match');
    assert.deepEqual((await overHttp.listPrompts()).prompts, (await overStdio.listPrompts()).prompts);

    // A read-only tool goes to the API with the caller's own token.
    const before = apiCalls.length;
    const result = await overHttp.callTool({ name: 'get_project_stats', arguments: {} });
    assert.equal(result.isError, undefined);
    assert.deepEqual(JSON.parse(result.content[0].text).data, { clicks: 7, signups: 3 });
    const stats = apiCalls.slice(before).find((c) => c.url.startsWith('/api/v1/stats'));
    assert.equal(stats.auth, `Bearer ${GOOD}`);
  } finally {
    await overHttp.close();
    await overStdio.close();
  }
});

test('every tool says whether it only reads, and the read-only mark matches what the tool really does', async () => {
  const fs = require('node:fs');
  const { Client } = await import(sdk('client/index.js'));
  const { StreamableHTTPClientTransport } = await import(sdk('client/streamableHttp.js'));
  const client = new Client({ name: 'annotations-test', version: '1.0.0' });
  await client.connect(new StreamableHTTPClientTransport(new URL(mcpUrl), { requestInit: { headers: { Authorization: `Bearer ${GOOD}` } } }));
  let tools;
  try {
    tools = (await client.listTools()).tools;
  } finally {
    await client.close();
  }

  // What each tool sends to the API, read from the source: a tool is
  // read-only exactly when every request it makes is a GET.
  const source = fs.readFileSync(path.join(root, 'src/tools.ts'), 'utf8');
  const methods = new Map();
  for (const block of source.split(/\n  server\.tool\(\n/).slice(1)) {
    const name = block.match(/^\s*"([a-z_]+)"/)[1];
    methods.set(name, [...block.matchAll(/apiRequest(?:<[^>]*>)?\(\s*config,\s*"([A-Z]+)"/g)].map((m) => m[1]));
  }
  assert.equal(methods.size, 52, 'every tool in the source was found');

  for(const op of require("../../../scripts/release/growth.json"))methods.set(op.tool,[op.method]);
  assert.equal(methods.size,tools.length);
  for (const tool of tools) {
    const used = methods.get(tool.name);
    assert.ok(used && used.length > 0, `${tool.name}: its API calls were found`);
    const onlyReads = used.every((method) => method === 'GET');
    assert.equal(typeof tool.annotations?.readOnlyHint, 'boolean', `${tool.name} has readOnlyHint`);
    assert.equal(tool.annotations.readOnlyHint, onlyReads, `${tool.name}: readOnlyHint ${tool.annotations.readOnlyHint}, API calls ${used.join(',')}`);
    // Every hint is stated, not left to a default, and there is a title: the Claude directory asks for a title
    // and the read-only or destructive mark, the ChatGPT one for read-only, destructive and open world.
    for (const key of ['readOnlyHint', 'destructiveHint', 'idempotentHint', 'openWorldHint']) {
      assert.equal(typeof tool.annotations[key], 'boolean', `${tool.name} states ${key}`);
    }
    if (onlyReads) {
      assert.equal(tool.annotations.destructiveHint, false, `${tool.name} only reads`);
      assert.equal(tool.annotations.idempotentHint, true, `${tool.name} only reads`);
    }
    // A tool that writes is never read-only, whatever list it was put in.
    if (!onlyReads) assert.equal(tool.annotations.readOnlyHint, false, `${tool.name} writes (${used.join(',')})`);
    // Only mark writes as retryable when the server enforces idempotency.
    if (used.includes('POST')) assert.equal(tool.annotations.idempotentHint, ["record_customer_moment","dismiss_customer_moment"].includes(tool.name), `${tool.name} posts`);
    assert.ok(typeof tool.title === 'string' && tool.title.trim().length >= 3 && tool.title.length <= 40, `${tool.name} has a title`);
    assert.equal(tool.title, tool.title.trim(), `${tool.name}: title has no stray spaces`);
    assert.notEqual(tool.title, tool.name, `${tool.name}: the title is for people, not the tool name`);
    assert.equal(tool.annotations.title, tool.title, `${tool.name}: one title in both places`);
    assert.ok(tool.name.length <= 64, `${tool.name} fits the 64-character limit`);
    assert.ok(tool.description && tool.description.length >= 20, `${tool.name} is described`);
    // On the hosted endpoint every tool says it needs the OAuth sign-in.
    assert.deepEqual(tool._meta?.securitySchemes, [{ type: 'oauth2', scopes: ['mcp'] }], `${tool.name} names its security scheme`);
  }
  assert.equal(new Set(tools.map((t) => t.title)).size, tools.length, 'no two tools share a title');
  const hint = (name) => { const { title, ...rest } = tools.find((t) => t.name === name).annotations; return rest; };
  const named = (key) => tools.filter((t) => t.annotations[key]).map((t) => t.name).sort();
  assert.equal(named('readOnlyHint').length, 50);

  // Money, partners and payouts: every tool that changes them is a write that may change or remove what is there.
  for (const name of [
    'update_affiliate', 'delete_affiliate', 'delete_referral', 'update_referral', 'create_conversion', 'update_conversion', 'delete_conversion',
    'update_coupon', 'delete_coupon', 'create_payout', 'invite_customers', 'update_program_commission',
    'set_affiliate_commission', 'remove_affiliate_commission', 'set_payout_day', 'stop_test_mode',
  ]) {
    const { readOnlyHint, destructiveHint } = hint(name);
    assert.deepEqual({ readOnlyHint, destructiveHint }, { readOnlyHint: false, destructiveHint: true }, name);
  }
  // Only these add a record and touch nothing that exists.
  assert.deepEqual(
    tools.filter((t) => !t.annotations.readOnlyHint && !t.annotations.destructiveHint).map((t) => t.name).sort(),
    ['create_affiliate', 'create_coupon', 'create_referral', 'start_test_mode']
  );
  // These reach outside Refgrow: an email, the owner's payment provider account, or the owner's webhook addresses.
  assert.deepEqual(named('openWorldHint'), [
    'record_customer_moment', 'get_stripe_customer_referral', 'record_content_payment',
    'send_network_invitation','invite_team_member',
    'act_on_partner_recommendation','analyze_partner_week','ask_partner_manager','prepare_partner_draft','search_mentions','send_approved_partner_email',
    'create_affiliate', 'create_conversion', 'create_payout', 'create_referral', 'delete_affiliate', 'delete_coupon',
    'invite_customers', 'list_customers_to_invite', 'personalize_growth_plan', 'search_communities', 'search_competitor_placements', 'update_affiliate', 'update_conversion', 'verify_placement',
  ].sort());
  // Safe to repeat: every read, and the writes where a second identical call changes and sends nothing.
  assert.deepEqual(named('idempotentHint').filter((name) => !hint(name).readOnlyHint), [
    'delete_affiliate', 'delete_conversion', 'delete_coupon', 'dismiss_customer_moment', 'record_customer_moment', 'update_coupon',
  ]);
  // Reviewed writes may only be retried with the original token. Never retry as a new approval.
  for (const name of ['create_payout', 'invite_customers', 'create_conversion', 'update_program_commission']) {
    assert.equal(hint(name).idempotentHint, false, name);
  }
  assert.deepEqual(hint('create_payout'), { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: true });
  assert.deepEqual(hint('create_coupon'), { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false });
  assert.deepEqual(hint('get_project_stats'), { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false });
});

test('the server introduces itself with a title, a website and an icon on its own domain', async () => {
  const { Client } = await import(sdk('client/index.js'));
  const { StreamableHTTPClientTransport } = await import(sdk('client/streamableHttp.js'));
  const client = new Client({ name: 'server-info-test', version: '1.0.0' });
  await client.connect(new StreamableHTTPClientTransport(new URL(mcpUrl), { requestInit: { headers: { Authorization: `Bearer ${GOOD}` } } }));
  try {
    const info = client.getServerVersion();
    assert.equal(info.name, 'refgrow');
    assert.equal(info.title, 'Refgrow');
    assert.match(info.version, /^\d+\.\d+\.\d+$/);
    assert.equal(info.websiteUrl, 'https://refgrow.com');
    assert.ok(info.description && info.description.length <= 200);
    assert.ok(info.icons.length >= 1);
    for (const icon of info.icons) {
      assert.equal(new URL(icon.src).origin, new URL(PUBLIC_URL).origin, 'the icon is served from the endpoint\'s own domain');
      assert.equal(icon.mimeType, 'image/png');
      assert.match(icon.sizes[0], /^\d+x\d+$/);
    }
  } finally {
    await client.close();
  }
});

test('the registry manifest matches the package and names the hosted endpoint', () => {
  const fs = require('node:fs');
  const manifest = JSON.parse(fs.readFileSync(path.join(root, 'server.json'), 'utf8'));
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  assert.equal(manifest.name, pkg.mcpName, 'the registry checks mcpName in the npm package against this name');
  assert.equal(manifest.version, pkg.version);
  assert.equal(manifest.packages[0].version, pkg.version);
  assert.ok(manifest.description.length >= 1 && manifest.description.length <= 100, 'the registry allows 1 to 100 characters');
  assert.ok(manifest.title.length <= 100);
  assert.deepEqual(manifest.remotes, [{ type: 'streamable-http', url: PUBLIC_URL }]);
  for (const icon of manifest.icons) assert.match(icon.src, /^https:\/\/refgrow\.com\//);
});

test('the local stdio server has the same titles and hints but no OAuth security scheme', async () => {
  const { createRefgrowServer } = await import(dist('server.js'));
  const { Client } = await import(sdk('client/index.js'));
  const { InMemoryTransport } = await import(sdk('inMemory.js'));
  const server = createRefgrowServer({ apiKey: GOOD, baseUrl: 'http://127.0.0.1:9' });
  const [a, b] = InMemoryTransport.createLinkedPair();
  await server.connect(a);
  const client = new Client({ name: 'stdio-shape-test', version: '1.0.0' });
  await client.connect(b);
  try {
    const { tools } = await client.listTools();
    assert.equal(tools.length, 124);
    for (const tool of tools) {
      assert.ok(tool.title, `${tool.name} has a title`);
      for (const key of ['readOnlyHint', 'destructiveHint', 'idempotentHint', 'openWorldHint']) assert.equal(typeof tool.annotations[key], 'boolean', `${tool.name} states ${key}`);
      assert.equal(tool._meta?.securitySchemes, undefined, `${tool.name}: an API key is not an OAuth scheme`);
    }
  } finally {
    await client.close();
  }
});

test('tokens never reach the log', async () => {
  await rpc(initialize, { authorization: `Bearer ${GOOD}` });
  await rpc(initialize, { authorization: `Bearer ${REVOKED}` });
  assert.ok(logs.length > 0);
  assert.ok(logs.some((line) => /^POST \/mcp 200 \d+ms$/.test(line)), logs.join('\n'));
  for (const line of logs) assert.doesNotMatch(line, /rgk_|Bearer/);
});

test('the metadata URL follows the public URL', async () => {
  const { resourceMetadataUrl, bearerToken } = await import(dist('http-server.js'));
  assert.equal(resourceMetadataUrl('https://refgrow.com/mcp'), METADATA_URL);
  assert.equal(resourceMetadataUrl('https://refgrow.com/mcp/'), METADATA_URL);
  assert.equal(resourceMetadataUrl('http://127.0.0.1:3017/mcp'), 'http://127.0.0.1:3017/.well-known/oauth-protected-resource/mcp');
  assert.equal(bearerToken(`bearer ${GOOD}`), GOOD);
  assert.equal(bearerToken(`Bearer ${GOOD} extra`), null);
  assert.equal(bearerToken(undefined), null);
});
