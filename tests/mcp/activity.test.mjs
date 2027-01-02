import assert from 'node:assert/strict';
import test from 'node:test';
import { buildQuery, loadActivity, parseFilters } from '../../lib/security/activity.ts';

const other = '00000000-0000-0000-0000-000000000002';
const member = { userId: 'u1', orgId: 'o1', isAdmin: false };
const admin = { ...member, isAdmin: true };

test('members cannot widen the view through the address', () => {
  const filters = parseFilters({ person: other });
  assert.equal(buildQuery(member, filters).userId, 'u1');
  assert.equal(buildQuery(admin, filters).userId, other);
  assert.equal(buildQuery(admin, parseFilters({})).userId, null);
  assert.equal(buildQuery(admin, filters).orgId, 'o1');
});

test('invalid filters fall back to safe defaults', () => {
  assert.deepEqual(parseFilters({ days: '999', person: 'x', result: 'toString', page: '-1', app: ['a', 'b'] }),
    { days: '7', app: null, person: null, result: null, page: 1 });
  const query = buildQuery(member, parseFilters({ page: '3', days: '1' }), Date.parse('2027-01-02T00:00:00Z'));
  assert.equal(query.offset, 100);
  assert.equal(query.limit, 50);
  assert.equal(query.since, '2027-01-01T00:00:00.000Z');
});

test('turns log rows into readable entries and hides people from members', async () => {
  const row = { id: 1, createdAt: '2027-01-01T00:00:00Z', userId: 'u1', clientId: 'c1', action: 'tool.update_task', outcome: 'failure', recordId: 't1' };
  const source = {
    rows: async () => ({ rows: [row, { ...row, id: 2, userId: 'gone', clientId: null, action: 'unknown', recordId: null }], total: 2 }),
    people: async () => [{ id: 'u1', name: 'Ada' }],
    apps: async (_org, userId) => (userId === 'u1' ? [{ clientId: 'c1', name: 'Inspector' }] : []),
  };
  const result = await loadActivity(member, parseFilters({}), source);
  assert.deepEqual(result.people, []);
  assert.deepEqual(result.entries.map((e) => [e.person, e.app, e.label, e.recordPath]), [
    ['Ada', 'Inspector', 'Updated a task', 'tasks/t1'],
    ['Former member', 'Unknown app', 'Other activity', null],
  ]);
});
