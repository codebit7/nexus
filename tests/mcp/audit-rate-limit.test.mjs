import assert from 'node:assert/strict';
import test from 'node:test';
import { createGuardedMcpHandler } from '../../lib/mcp/guard.ts';
import { McpAuthenticationError } from '../../lib/mcp/context.ts';
import { limitsFor } from '../../lib/security/rate-limit.ts';

const context = { userId: 'u1', email: 'a@b.test', memberId: 'u1', orgId: 'o1', userRole: 'admin', clientId: 'c1', scopes: ['mcp:read'] };
const taskId = '00000000-0000-0000-0000-000000000009';

function setup({ blocked = () => false, resolveContext = async () => context, limiterDown = false } = {}) {
  const events = [];
  const keys = [];
  const handler = createGuardedMcpHandler({
    resolveContext,
    audit: async (event) => { events.push(event); },
    limit: async ({ key }) => {
      if (limiterDown) throw new Error('down');
      keys.push(key);
      return { allowed: !blocked(key), retryAfterSeconds: 42 };
    },
  });
  const send = (method, params) => handler(new Request('https://nexus.test/api/mcp', {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 7, method, params }),
  }));
  return { events, keys, send };
}
const call = (name, args = {}) => ['tools/call', { name, arguments: args }];

test('counts user, organisation, client and tool dimensions', () => {
  const keys = (tool) => limitsFor(context, tool).map((limit) => limit.key);
  assert.deepEqual(keys(null), ['mcp:user:u1', 'mcp:org:o1', 'mcp:client:c1']);
  assert.ok(keys('create_task').includes('mcp:write:u1'));
  assert.ok(keys('extract_tasks_from_meeting').includes('mcp:ai:u1'));
});

test('returns 429 with retry-after and records it', async () => {
  const s = setup({ blocked: (key) => key === 'mcp:client:c1' });
  const response = await s.send('tools/list', {});
  assert.equal(response.status, 429);
  assert.equal(response.headers.get('retry-after'), '42');
  assert.equal((await response.json()).id, 7);
  assert.deepEqual(s.events.map((e) => [e.action, e.outcome]), [['request.rate_limited', 'blocked']]);
});

test('does not record the same block twice in a window', async () => {
  const s = setup({ blocked: (key) => key === 'mcp:user:u1' || key === 'audit:mcp:user:u1' });
  assert.equal((await s.send('tools/list', {})).status, 429);
  assert.equal(s.events.length, 0);
});

test('audits a denied write without its arguments', async () => {
  const s = setup();
  assert.equal((await s.send(...call('update_task', { taskId, title: 'private words' }))).status, 200);
  assert.deepEqual(s.events, [{
    orgId: 'o1', userId: 'u1', clientId: 'c1', action: 'tool.update_task', outcome: 'failure', recordId: taskId,
  }]);
  assert.ok(!JSON.stringify(s.events).includes('private words'));
});

test('does not audit ordinary requests', async () => {
  const s = setup();
  await s.send('tools/list', {});
  assert.equal(s.events.length, 0);
});

test('failed sign-ins keep the 401 challenge until limited by address', async () => {
  const resolveContext = async () => { throw new McpAuthenticationError(); };
  const ok = setup({ resolveContext });
  const first = await ok.send('tools/list', {});
  assert.equal(first.status, 401);
  assert.match(first.headers.get('www-authenticate'), /resource_metadata/);
  assert.equal(ok.keys[0], 'mcp:auth-fail:unknown');
  assert.equal((await setup({ resolveContext, blocked: () => true }).send('tools/list', {})).status, 429);
});

test('refuses signed-in requests when the limiter is unavailable', async () => {
  assert.equal((await setup({ limiterDown: true }).send('tools/list', {})).status, 503);
});
