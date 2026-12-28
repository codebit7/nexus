import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createTaskWriteHandlers, createTaskInputSchema, updateTaskInputSchema, registerTaskWriteTools,
} from '../../lib/mcp/tools/task-writes.ts';

const context = { userId: 'u1', email: 'a@b.c', memberId: 'u1', orgId: 'org-1', userRole: 'member' };
const task = { id: 't1', title: 'Fix', status: 'todo', project_id: 'p1', assignee_id: 'u1' };

function harness({ role = 'admin', denied = [], statusProblem = null, duplicate = null } = {}) {
  const calls = { insert: [], update: [], member: [] };
  const handlers = createTaskWriteHandlers({ ...context, userRole: role }, {
    async resolveOrganisation() { return { ...context, userRole: role, isOwner: false }; },
    async authorizeResource(_context, type) {
      if (denied.includes(type)) {
        const error = new Error('secret detail');
        error.name = 'McpAuthorizationError';
        throw error;
      }
      return { orgId: 'org-1' };
    },
    async statusError() { return statusProblem; },
    async landingStatus() { return 'todo'; },
    async insertTask(values) {
      calls.insert.push(values);
      return duplicate ? { row: null, duplicate: true } : { row: { id: 't2', ...values }, duplicate: false };
    },
    async findTask() { return duplicate ?? task; },
    async updateTask(_orgId, _id, values, onlyAssigneeId) {
      calls.update.push([values, onlyAssigneeId]);
      return { ...task, ...values };
    },
    async addAssigneeToProject(...args) { calls.member.push(args); return true; },
  });
  return { handlers, calls };
}

test('registers the three write tools', () => {
  const names = [];
  registerTaskWriteTools({ registerTool: (name) => names.push(name) }, context, {});
  assert.deepEqual(names, ['create_task', 'update_task', 'assign_task']);
});

test('creates in the trusted organization and adds the assignee to the project', async () => {
  const { handlers, calls } = harness();
  await handlers.createTask({ title: 'New', projectId: 'p1', assigneeId: 'u2' });
  assert.equal(calls.insert[0].org_id, 'org-1');
  assert.equal(calls.insert[0].status, 'todo');
  assert.deepEqual(calls.member, [['org-1', 'p1', 'u2']]);
});

test('limits members to their own assignment and status changes', async () => {
  const { handlers, calls } = harness({ role: 'member' });
  await assert.rejects(handlers.createTask({ title: 'New' }), /assigned project/);
  await assert.rejects(handlers.createTask({ title: 'New', projectId: 'p1', assigneeId: 'u2' }), /Only admins/);
  await assert.rejects(handlers.updateTask({ taskId: 't1', title: 'x' }), /only change the status/);
  await assert.rejects(handlers.assignTask({ taskId: 't1', assigneeId: 'u1' }), /Only admins/);
  assert.deepEqual(calls.insert, []);
  assert.deepEqual(calls.update, []);
  await handlers.updateTask({ taskId: 't1', status: 'done' });
  assert.deepEqual(calls.update, [[{ status: 'done' }, 'u1']]);
});

test('denies foreign references without writing or leaking details', async () => {
  for (const [type, run] of [
    ['project', (h) => h.createTask({ title: 'x', projectId: 'p9' })],
    ['teamMember', (h) => h.assignTask({ taskId: 't1', assigneeId: 'u9' })],
    ['task', (h) => h.updateTask({ taskId: 't9', title: 'x' })],
  ]) {
    const { handlers, calls } = harness({ denied: [type] });
    await assert.rejects(run(handlers), /^Error: Not authorized$/);
    assert.deepEqual([calls.insert, calls.update], [[], []]);
  }
});

test('rejects a status that does not belong to the project', async () => {
  const { handlers, calls } = harness({ statusProblem: "Status is not valid for this task's project" });
  await assert.rejects(handlers.updateTask({ taskId: 't1', status: 'other' }), /not valid/);
  assert.deepEqual(calls.update, []);
});

test('returns the existing task on retry and rejects a reused requestId', async () => {
  const requestId = '6f1c2a34-9b7d-4c1e-8a52-3d9e0b7a1c45';
  const existing = { id: requestId, title: 'New', project_id: 'p1', assignee_id: null };
  const { handlers } = harness({ duplicate: existing });
  assert.equal((await handlers.createTask({ title: 'New', projectId: 'p1', requestId })).task.id, requestId);
  await assert.rejects(handlers.createTask({ title: 'Other', projectId: 'p1', requestId }), /already used/);
});

test('rejects invalid fields', () => {
  for (const input of [{ title: ' ' }, { title: 'a'.repeat(201) }, { title: 'a', orgId: 'x' }, { title: 'a', dueDate: 'soon' }]) {
    assert.equal(createTaskInputSchema.safeParse(input).success, false);
  }
  assert.equal(updateTaskInputSchema.safeParse({ taskId: 't1' }).success, false);
});