import assert from 'node:assert/strict';
import test from 'node:test';
import { validateMcpToken } from '../../lib/oauth/validate-token.ts';
import { recordConsent, revokeMcpConnection } from '../../lib/oauth/grants.ts';
import { grantedScopes, isToolAllowed } from '../../lib/oauth/scopes.ts';
import { createMcpContextResolver, McpAuthenticationError } from '../../lib/mcp/context.ts';
import { createMcpServer } from '../../lib/mcp/server.ts';
import { createMcpRequestHandler } from '../../lib/mcp/transport.ts';

const resource = 'https://nexus.test/api/mcp';
const identity = { userId: 'u1', orgId: 'o1' };
const now = 1_800_000_000;
const grant = {
  orgId: 'o1', resource, scopes: ['mcp:read'], revokedAt: null, approvedAt: new Date(now * 1000).toISOString(),
};
const jwt = (claims) => `x.${Buffer.from(JSON.stringify(claims)).toString('base64url')}.y`;
const claims = { client_id: 'c1', aud: ['authenticated', resource], iat: now };

function check(tokenClaims, stored = grant, allowSessionTokens = false) {
  return validateMcpToken(jwt(tokenClaims), identity, { resource, allowSessionTokens, findGrant: async () => stored });
}
const rejected = (promise) => assert.rejects(promise, McpAuthenticationError);

test('accepts a granted token and returns its scopes', async () => {
  assert.deepEqual(await check(claims), { clientId: 'c1', scopes: ['mcp:read'] });
});

test('rejects wrong audience, client, organisation and malformed tokens', async () => {
  await rejected(check({ ...claims, aud: 'authenticated' }));
  await rejected(check({ ...claims, aud: ['authenticated', 'https://other.test/api/mcp'] }));
  await rejected(check(claims, null));
  await rejected(check(claims, { ...grant, orgId: 'o2' }));
  await rejected(validateMcpToken('nonsense', identity, { resource, allowSessionTokens: true, findGrant: async () => grant }));
});

test('rejects revoked grants and tokens older than a re-approval', async () => {
  await rejected(check(claims, { ...grant, revokedAt: new Date().toISOString() }));
  await rejected(check({ ...claims, iat: now - 600 }));
});

test('session tokens are refused unless explicitly allowed', async () => {
  await rejected(check({ aud: 'authenticated' }));
  assert.deepEqual(await check({ aud: 'authenticated' }, grant, true), {});
});

test('a rejected bearer token fails the request and a valid one carries scopes', async () => {
  const dependencies = {
    verifyBearerToken: async () => ({ id: 'u1', email: 'a@b.test' }),
    getCookieUser: async () => null,
    getMemberByUserId: async () => ({ id: 'u1', org_id: 'o1', user_role: 'admin' }),
  };
  const request = new Request(resource, { headers: { authorization: `Bearer ${jwt(claims)}` } });
  const allowed = createMcpContextResolver({ ...dependencies, authorizeToken: async () => ({ scopes: ['mcp:read'] }) });
  assert.deepEqual((await allowed(request)).scopes, ['mcp:read']);
  await rejected(createMcpContextResolver({
    ...dependencies, authorizeToken: async () => { throw new McpAuthenticationError(); },
  })(request));
});

async function rpc(scopes, method, params) {
  const context = { userId: 'u1', email: 'a@b.test', memberId: 'u1', orgId: 'o1', userRole: 'admin', scopes };
  const handler = createMcpRequestHandler(createMcpServer, async () => context);
  const response = await handler(new Request(resource, {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  }));
  return response.json();
}

test('only tools inside the granted scopes can be listed or called', async () => {
  const names = (await rpc(['mcp:read'], 'tools/list', {})).result.tools.map((tool) => tool.name);
  assert.equal(names.length, 10);
  assert.ok(!names.includes('create_task'));
  const denied = await rpc(['mcp:read'], 'tools/call', { name: 'create_task', arguments: {} });
  assert.ok(denied.error || denied.result.isError);
  assert.equal((await rpc(undefined, 'tools/list', {})).result.tools.length, 14);
  assert.equal(isToolAllowed('a_new_unlisted_tool', ['mcp:read']), false);
  assert.deepEqual(grantedScopes(['mcp:tasks:write', 'admin']), ['mcp:read', 'mcp:tasks:write']);
});

test('consent is stored for the signed-in user only', async () => {
  process.env.NEXT_PUBLIC_SITE_URL = 'https://nexus.test';
  const saved = [];
  const oauth = { getAuthorizationDetails: async () => ({ data: { client: { id: 'c1', name: 'Inspector' }, user: { id: 'u1' } } }) };
  const repository = { save: async (value) => saved.push(value) };
  await recordConsent(oauth, 'auth_12345678', identity, ['mcp:read'], repository);
  assert.equal(saved[0].resource, resource);
  await assert.rejects(recordConsent(oauth, 'auth_12345678', { userId: 'u2', orgId: 'o1' }, ['mcp:read'], repository));
  assert.equal(saved.length, 1);
});

test('revocation blocks Nexus first, even if Supabase then fails', async () => {
  const order = [];
  const repository = { revoke: async () => { order.push('nexus'); return true; } };
  const oauth = { revokeGrant: async () => { order.push('supabase'); return { error: new Error('down') }; } };
  await assert.rejects(revokeMcpConnection(oauth, 'u1', 'c1', repository), /Access is blocked/);
  assert.deepEqual(order, ['nexus', 'supabase']);
});
