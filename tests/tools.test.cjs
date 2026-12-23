const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { Module } = require('node:module');
const repoRoot = path.resolve(__dirname, '../../..');
const esbuild = require(require.resolve('esbuild', { paths: [repoRoot, '/Volumes/StableOS 1/Projects/refgrow'] }));

test('MCP registers only documented core endpoints and forwards a read and safe write', async () => {
  const root = path.resolve(__dirname, '..');
  const output = await esbuild.build({
    entryPoints: [path.join(root, 'src/tools.ts')], bundle: true, write: false,
    platform: 'node', format: 'cjs', target: 'node22',
    nodePaths: [path.join(root, 'node_modules'), '/Volumes/StableOS 1/Projects/refgrow/packages/mcp-server/node_modules'],
  });
  const mod = new Module(path.join(root, '.tools-test.cjs'), module);
  mod.filename = path.join(root, '.tools-test.cjs');
  mod.paths = module.paths;
  mod._compile(output.outputFiles[0].text, mod.filename);
  const handlers = new Map();
  mod.exports.registerTools({ registerTool: (name, _config, handler) => handlers.set(name, handler) }, {
    apiKey: 'rgk_starter', baseUrl: 'https://example.test',
  });
  assert.equal(handlers.size, 124);
  assert.equal([...handlers.keys()].some(name => /automatic_payout/i.test(name)), false);
  for(const name of ["list_team", "get_team_access", "invite_team_member", "set_team_permissions", "remove_team_member", "cancel_team_invitation"])assert(handlers.has(name));
  const calls = [];
  const previousFetch = global.fetch;
  global.fetch = async (url, options) => {
    calls.push({ url, options });
    return new Response(JSON.stringify({ success: true, data: [] }), { status: 200 });
  };
  try {
    assert.equal((await handlers.get('get_project_stats')({})).isError, undefined);
    assert.equal((await handlers.get('create_referral')({ email: 'buyer@example.com' })).isError, undefined);
    assert.equal((await handlers.get('get_integration_status')({})).isError, undefined);
    assert.equal((await handlers.get('start_test_mode')({ webhook_secret: 'whsec_testsecret1234567890' })).isError, undefined);
    assert.equal((await handlers.get('stop_test_mode')({})).isError, undefined);
    assert.equal((await handlers.get('list_customers_to_invite')({})).isError, undefined);
    assert.equal((await handlers.get('invite_customers')({ customers: [{ email: 'a@b.co' }] })).isError, undefined);
  } finally {
    global.fetch = previousFetch;
  }
  assert.deepEqual(calls.map(call => [new URL(call.url).pathname, call.options.method]), [
    ['/api/v1/stats', 'GET'], ['/api/v1/referrals', 'POST'],
    ['/api/v1/integration-status', 'GET'], ['/api/v1/test-mode', 'POST'], ['/api/v1/test-mode', 'POST'],
    ['/api/v1/customers-to-invite', 'GET'], ['/api/v1/invite-customers', 'POST'],
  ]);
  // Without an explicit confirm the server only previews.
  assert.equal(JSON.parse(calls[6].options.body).confirm, false);
  assert.equal(calls[6].options.headers['X-Refgrow-Client'], 'mcp-local');
  assert.deepEqual(JSON.parse(calls[3].options.body), {action:'test-start'});
  assert.deepEqual(JSON.parse(calls[4].options.body),{action:'test-stop'});
  assert.equal(calls[1].options.headers.Authorization, 'Bearer rgk_starter');
  assert.deepEqual(JSON.parse(calls[1].options.body), { email: 'buyer@example.com' });
});

test('program settings tools call the settings endpoints and require an explicit apply_to', async () => {
  const root = path.resolve(__dirname, '..');
  const output = await esbuild.build({
    entryPoints: [path.join(root, 'src/tools.ts')], bundle: true, write: false,
    platform: 'node', format: 'cjs', target: 'node22',
    nodePaths: [path.join(root, 'node_modules'), '/Volumes/StableOS 1/Projects/refgrow/packages/mcp-server/node_modules'],
  });
  const mod = new Module(path.join(root, '.tools-program-test.cjs'), module);
  mod.filename = path.join(root, '.tools-program-test.cjs');
  mod.paths = module.paths;
  mod._compile(output.outputFiles[0].text, mod.filename);
  const tools = new Map();
  mod.exports.registerTools({ registerTool: (name, config, handler) => tools.set(name, { description: config.description, schema: config.inputSchema, handler }) }, {
    apiKey: 'rgk_starter', baseUrl: 'https://example.test',
  });
  const { z } = require(require.resolve('zod', { paths: [root, repoRoot] }));
  const commission = z.object(tools.get('update_program_commission').schema);
  assert.equal(commission.safeParse({ commission_value: 40 }).success, false, 'apply_to is required');
  assert.equal(commission.safeParse({ commission_value: 40, apply_to: 'everyone' }).success, false);
  assert.equal(commission.safeParse({ commission_value: 40, apply_to: 'new_partners' }).success, true);
  assert.match(tools.get('update_program_commission').description, /confirm the new terms and apply_to with the owner/);
  const day = z.object(tools.get('set_payout_day').schema);
  for (const bad of [0, 29, 1.5]) assert.equal(day.safeParse({ day: bad }).success, false, String(bad));
  assert.equal(day.safeParse({ day: null }).success, true);

  const calls = [];
  const previousFetch = global.fetch;
  global.fetch = async (url, options) => {
    calls.push({ url, options });
    return new Response(JSON.stringify({ success: true, data: {} }), { status: 200 });
  };
  try {
    for (const [name, args] of [
      ['get_program_settings', {}],
      ['update_program_commission', { commission_value: 40, commission_duration: 'lifetime', apply_to: 'new_partners' }],
      ['get_affiliate_commission', { email: 'p+1@x.co' }],
      ['set_affiliate_commission', { email: 'p+1@x.co', commission_type: 'percentage', commission_value: 50 }],
      ['remove_affiliate_commission', { email: 'p+1@x.co' }],
      ['set_payout_day', { day: 15 }],
      ['get_due_payouts', {}],
    ]) assert.equal((await tools.get(name).handler(args)).isError, undefined, name);
  } finally {
    global.fetch = previousFetch;
  }
  assert.deepEqual(calls.map(call => [new URL(call.url).pathname, call.options.method]), [
    ['/api/v1/program', 'GET'],
    ['/api/v1/program/changes', 'POST'],
    ['/api/v1/affiliates/p%2B1%40x.co/commission', 'GET'],
    ['/api/v1/program/changes', 'POST'],
    ['/api/v1/program/changes', 'POST'],
    ['/api/v1/program/changes', 'POST'],
    ['/api/v1/payouts/due', 'GET'],
  ]);
  assert.deepEqual(JSON.parse(calls[1].options.body), { action: 'program', commission_value: 40, commission_duration: 'lifetime', apply_to: 'new_partners' });
  assert.deepEqual(JSON.parse(calls[3].options.body), { action:'partner', email:'p+1@x.co', commission_type: 'percentage', commission_value: 50 });
  assert.deepEqual(JSON.parse(calls[4].options.body),{action:'reset',email:'p+1@x.co'});
  assert.deepEqual(JSON.parse(calls[5].options.body), { action:'payout-day', day: 15 });
});

test('integrate_refgrow prompt serves the CLI skill body unchanged', async () => {
  const root = path.resolve(__dirname, '..');
  const output = await esbuild.build({
    entryPoints: [path.join(root, 'src/prompts.ts')], bundle: true, write: false,
    platform: 'node', format: 'cjs', target: 'node22',
  });
  const mod = new Module(path.join(root, '.prompts-test.cjs'), module);
  mod.filename = path.join(root, '.prompts-test.cjs');
  mod._compile(output.outputFiles[0].text, mod.filename);
  const prompts = new Map();
  mod.exports.registerPrompts({ registerPrompt: (name, meta, cb) => prompts.set(name, { meta, cb }) });
  assert.deepEqual([...prompts.keys()], ['integrate_refgrow']);
  const text = prompts.get('integrate_refgrow').cb().messages[0].content.text;
  const skill = require('node:fs').readFileSync(path.join(repoRoot, 'packages/cli/skills/integrate-refgrow/SKILL.md'), 'utf8');
  assert.equal(text, skill.replace(/^---\n[\s\S]*?\n---\n+/, ''), 'copy the skill body into src/integration-playbook.ts');
});
