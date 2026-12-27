import assert from 'node:assert/strict';
import test from 'node:test';
import { createMcpContextResolver, McpAuthenticationError } from '../../lib/mcp/context.ts';

const validUser = { id: 'auth-user-1', email: 'member@example.com' };
const validMember = { id: 'member-1', org_id: 'org-1', user_role: 'admin' };

function createResolver(overrides = {}) {
  const calls = { verifiedTokens: [], memberUserIds: [], cookieLookups: 0 };
  const resolver = createMcpContextResolver({
    async verifyBearerToken(token) {
      calls.verifiedTokens.push(token);
      return validUser;
    },
    async getCookieUser() {
      calls.cookieLookups += 1;
      return validUser;
    },
    async getMemberByUserId(userId) {
      calls.memberUserIds.push(userId);
      return validMember;
    },
    now: () => Date.parse('2026-12-24T00:00:00Z'),
    ...overrides,
  });
  return { resolver, calls };
}

function assertAuthError(promise, statusCode = 401) {
  return assert.rejects(promise, (error) => {
    assert.ok(error instanceof McpAuthenticationError);
    assert.equal(error.statusCode, statusCode);
    return true;
  });
}

test('resolves a bearer token to verified user and matching member context', async () => {
  const { resolver, calls } = createResolver();
  const context = await resolver(new Request('http://localhost/api/mcp', {
    headers: { authorization: 'Bearer verified-token' },
  }));

  assert.deepEqual(context, {
    userId: 'auth-user-1',
    email: 'member@example.com',
    memberId: 'member-1',
    orgId: 'org-1',
    userRole: 'admin',
  });
  assert.deepEqual(calls.verifiedTokens, ['verified-token']);
  assert.deepEqual(calls.memberUserIds, ['auth-user-1']);
  assert.equal(calls.cookieLookups, 0);
});

test('resolves the existing verified cookie session when no authorization header is present', async () => {
  const { resolver, calls } = createResolver();
  const context = await resolver(new Request('http://localhost/api/mcp'));

  assert.equal(context.userId, 'auth-user-1');
  assert.equal(calls.cookieLookups, 1);
  assert.deepEqual(calls.memberUserIds, ['auth-user-1']);
});

test('rejects absent credentials when the cookie session has no user', async () => {
  const { resolver } = createResolver({ async getCookieUser() { return null; } });

  await assertAuthError(resolver(new Request('http://localhost/api/mcp')));
});

test('rejects malformed bearer credentials without falling back to cookies', async () => {
  const { resolver, calls } = createResolver();

  await assertAuthError(resolver(new Request('http://localhost/api/mcp', {
    headers: { authorization: 'Basic invalid' },
  })));
  assert.equal(calls.cookieLookups, 0);
});

test('rejects tokens Supabase does not verify', async () => {
  const { resolver } = createResolver({ async verifyBearerToken() { return null; } });

  await assertAuthError(resolver(new Request('http://localhost/api/mcp', {
    headers: { authorization: 'Bearer expired-token' },
  })));
});

test('rejects a user whose ban is still active', async () => {
  const { resolver, calls } = createResolver({
    async verifyBearerToken() {
      return { ...validUser, banned_until: '2026-12-24T00:00:01Z' };
    },
  });

  await assertAuthError(resolver(new Request('http://localhost/api/mcp', {
    headers: { authorization: 'Bearer valid-token' },
  })));
  assert.equal(calls.memberUserIds.length, 0);
});

test('denies verified users without a matching team member', async () => {
  const { resolver } = createResolver({ async getMemberByUserId() { return null; } });

  await assertAuthError(resolver(new Request('http://localhost/api/mcp', {
    headers: { authorization: 'Bearer valid-token' },
  })), 403);
});

test('denies verified members without an organization', async () => {
  const { resolver } = createResolver({
    async getMemberByUserId() { return { ...validMember, org_id: null }; },
  });

  await assertAuthError(resolver(new Request('http://localhost/api/mcp', {
    headers: { authorization: 'Bearer valid-token' },
  })), 403);
});

test('ignores caller-supplied identity claims', async () => {
  const { resolver } = createResolver();
  const context = await resolver(new Request('http://localhost/api/mcp?orgId=attacker-org&userId=attacker-user', {
    headers: {
      authorization: 'Bearer verified-token',
      'x-user-id': 'attacker-user',
      'x-org-id': 'attacker-org',
      'x-user-role': 'owner',
    },
  }));

  assert.deepEqual(context, {
    userId: 'auth-user-1',
    email: 'member@example.com',
    memberId: 'member-1',
    orgId: 'org-1',
    userRole: 'admin',
  });
});
