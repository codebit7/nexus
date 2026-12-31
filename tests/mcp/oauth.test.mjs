import assert from 'node:assert/strict';
import test from 'node:test';
import { loadConsent, decideConsent } from '../../lib/oauth/consent.ts';
import { protectedResourceMetadata } from '../../lib/oauth/metadata.ts';
import { isOAuthClientToken } from '../../lib/oauth/token.ts';
import { createMcpRequestHandler } from '../../lib/mcp/transport.ts';
import { McpAuthenticationError } from '../../lib/mcp/context.ts';

const id = 'auth_12345678';
function oauth(details) {
  const calls = [];
  const reply = (action) => async (authorizationId) => {
    calls.push([action, authorizationId]);
    return { data: { redirect_url: `https://client.test/cb?${action}` }, error: null };
  };
  return {
    calls,
    getAuthorizationDetails: async () => ({ data: details, error: details ? null : new Error('bad') }),
    approveAuthorization: reply('approve'),
    denyAuthorization: reply('deny'),
  };
}

test('publishes metadata and challenges unauthenticated MCP requests', async () => {
  process.env.NEXT_PUBLIC_SITE_URL = 'https://nexus.test';
  process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://ref.supabase.co';
  const metadata = protectedResourceMetadata(new Request('http://internal/x'));
  assert.equal(metadata.resource, 'https://nexus.test/api/mcp');
  assert.deepEqual(metadata.authorization_servers, ['https://ref.supabase.co/auth/v1']);

  const handle = createMcpRequestHandler(() => assert.fail(), async () => { throw new McpAuthenticationError(); });
  const response = await handle(new Request('http://internal/api/mcp', { method: 'POST' }));
  assert.equal(response.status, 401);
  assert.equal(
    response.headers.get('www-authenticate'),
    'Bearer resource_metadata="https://nexus.test/.well-known/oauth-protected-resource/api/mcp"',
  );
});

test('shows the client, redirect address and scopes', async () => {
  const state = await loadConsent(oauth({
    authorization_id: id, client: { name: 'Inspector' }, redirect_uri: 'http://localhost/cb', scope: 'openid email',
  }), id);
  assert.deepEqual(state, {
    kind: 'consent', clientName: 'Inspector', redirectUri: 'http://localhost/cb', scopes: ['openid', 'email'],
  });
  assert.equal((await loadConsent(oauth(null), id)).kind, 'error');
  assert.equal((await loadConsent(oauth({}), '../x')).kind, 'error');
});

test('approves and denies, and never approves without membership', async () => {
  const client = oauth({});
  assert.match(await decideConsent(client, id, 'approve', true), /approve/);
  assert.match(await decideConsent(client, id, 'deny', false), /deny/);
  await assert.rejects(decideConsent(client, id, 'approve', false), /workspace/);
  await assert.rejects(decideConsent(client, id, 'maybe', true), /Invalid decision/);
  assert.equal(client.calls.length, 2);
});

test('recognises OAuth client tokens', () => {
  const token = (claims) => `h.${Buffer.from(JSON.stringify(claims)).toString('base64url')}.s`;
  assert.equal(isOAuthClientToken(token({ sub: 'u', client_id: 'c' })), true);
  assert.equal(isOAuthClientToken(token({ sub: 'u' })), false);
  assert.equal(isOAuthClientToken('junk'), false);
});
