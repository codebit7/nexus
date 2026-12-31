import assert from 'node:assert/strict';
import test from 'node:test';
import { connectionOwner, disconnect, listConnections, redirectHost, relativeTime, updatePermissions } from '../../lib/oauth/connections.ts';

const owner = { userId: 'u1', orgId: 'o1' };
const row = (clientId, revokedAt = null) => ({
  clientId, clientName: clientId, scopes: ['mcp:read'], approvedAt: '2026-12-30T00:00:00Z', revokedAt,
});
const grant = (id) => ({ client: { id, name: id }, granted_at: '2026-12-30T00:00:00Z' });

function setup(rows, grants) {
  const calls = [];
  return {
    calls,
    listRows: async (who) => (who.userId === 'u1' && who.orgId === 'o1' ? rows : []),
    oauth: {
      listGrants: async () => (grants ? { data: grants } : { error: new Error('down') }),
      revokeGrant: async ({ clientId }) => { calls.push(`supabase:${clientId}`); return {}; },
    },
    repository: { revoke: async (userId, clientId) => { calls.push(`nexus:${userId}:${clientId}`); return true; } },
  };
}

test('only team members can manage connections', () => {
  const member = { id: 'u1', org_id: 'o1', user_role: 'member' };
  assert.deepEqual(connectionOwner({ user: { id: 'u1' }, member }), owner);
  assert.equal(connectionOwner({ user: null, member: null }), null);
  assert.equal(connectionOwner({ user: { id: 'u1' }, member: null }), null);
  assert.equal(connectionOwner({ user: { id: 'u2' }, member }), null);
});

test('lists live and leftover connections, and hides finished revocations', async () => {
  const { listRows, oauth } = setup(
    [row('live'), row('blocked', 'x'), row('gone', 'x')],
    [grant('live'), grant('blocked'), grant('orphan')],
  );
  const { connections, complete } = await listConnections(owner, oauth, listRows);
  assert.equal(complete, true);
  assert.deepEqual(connections.map((c) => [c.clientId, c.status, c.scopes.length]), [
    ['live', 'connected', 1], ['blocked', 'unfinished', 0], ['orphan', 'unfinished', 0],
  ]);
});

test('still lists Nexus grants when sign-in records cannot be read', async () => {
  const { listRows, oauth } = setup([row('live')], null);
  const result = await listConnections(owner, oauth, listRows);
  assert.equal(result.complete, false);
  assert.equal(result.connections[0].status, 'connected');
});

test('revokes both sides, or whichever side exists', async () => {
  const s = setup([row('both'), row('nexusOnly')], [grant('both'), grant('supabaseOnly')]);
  for (const id of ['both', 'nexusOnly', 'supabaseOnly']) {
    await disconnect(owner, s.oauth, id, s.listRows, s.repository);
  }
  assert.deepEqual(s.calls, ['nexus:u1:both', 'supabase:both', 'nexus:u1:nexusOnly', 'supabase:supabaseOnly']);
});

test('cannot revoke a connection that is not yours', async () => {
  const s = setup([row('mine')], [grant('mine')]);
  await assert.rejects(disconnect({ userId: 'u2', orgId: 'o1' }, setup([], []).oauth, 'mine', s.listRows, s.repository), /not found/);
  await assert.rejects(disconnect(owner, s.oauth, 'someoneElses', s.listRows, s.repository), /not found/);
  assert.deepEqual(s.calls, []);
});

test('permission changes keep read access, drop unknown scopes and check ownership', async () => {
  const saved = [];
  const setScopes = async (who, clientId, scopes) => { saved.push(scopes); return who.userId === 'u1'; };
  await updatePermissions(owner, 'c1', ['mcp:tasks:write', 'admin'], setScopes);
  assert.deepEqual(saved[0], ['mcp:read', 'mcp:tasks:write']);
  await assert.rejects(updatePermissions({ userId: 'u2', orgId: 'o1' }, 'c1', [], setScopes), /not found/);
});

test('describes where an app signs in and when it was last used', () => {
  assert.equal(redirectHost('http://localhost:6274/oauth/callback'), 'localhost:6274');
  assert.equal(redirectHost('not a url'), null);
  const now = Date.parse('2026-12-31T12:00:00Z');
  assert.equal(relativeTime(null, now), null);
  assert.equal(relativeTime('2026-12-31T11:59:00Z', now), 'just now');
  assert.equal(relativeTime('2026-12-31T10:00:00Z', now), '2 hours ago');
});
