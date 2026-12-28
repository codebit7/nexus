import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createTaskToolHandlers, listTasksInputSchema, taskIdInputSchema, registerTaskTools,
} from '../../lib/mcp/tools/tasks.ts';

const context = { userId: 'u1', email: 'a@b.c', memberId: 'u1', orgId: 'org-1', userRole: 'member' };
const row = {
  id: 't1', title: 'Fix login', status: 'todo', project_id: 'p1', assignee_id: 'u1',
  projects: { org_id: 'org-1' }, secret_note: 'private',
};

function harness({ rows = [row], denied = [], members = ['u1'], total = rows.length } = {}) {
  const calls = { list: [], get: [], authorize: [] };
  const handlers = createTaskToolHandlers(context, {
    async resolveOrganisation() { return { ...context, isOwner: false }; },
    async authorizeResource(_context, type, id) {
      calls.authorize.push([type, id]);
      if (denied.includes(type)) throw new Error('Not authorized');
      return { orgId: 'org-1' };
    },
    async listTasks(input) { calls.list.push(input); return { tasks: rows, total }; },
    async getTask(orgId, id) { calls.get.push([orgId, id]); return rows.find((item) => item.id === id) ?? null; },
    async getOrgMemberIds(_orgId, ids) { return ids.filter((id) => members.includes(id)); },
  });
  return { handlers, calls };
}

test('registers both task read tools', () => {
  const names = [];
  registerTaskTools({ registerTool: (name) => names.push(name) }, context, {});
  assert.deepEqual(names, ['list_tasks', 'get_task']);
});

test('lists tasks with trusted scope, safe fields and pagination', async () => {
  const { handlers, calls } = harness({ total: 3 });
  const result = await handlers.listTasks({ limit: 1, offset: 0, status: 'todo' });
  assert.equal(calls.list[0].orgId, 'org-1');
  assert.equal(calls.list[0].memberId, 'u1');
  assert.equal(result.hasMore, true);
  assert.equal(result.tasks[0].title, 'Fix login');
  assert.equal('secret_note' in result.tasks[0], false);
});

test('rejects invalid input', () => {
  for (const input of [
    { limit: 101 }, { offset: -1 }, { orgId: 'other' }, { dueAfter: 'soon' },
    { dueAfter: '2027-02-02', dueBefore: '2027-02-01' },
  ]) assert.equal(listTasksInputSchema.safeParse(input).success, false);
  assert.equal(taskIdInputSchema.safeParse({ taskId: ' ' }).success, false);
});

test('validates project and assignee filters before listing', async () => {
  for (const [type, input] of [['project', { projectId: 'p9' }], ['teamMember', { assigneeId: 'u9' }]]) {
    const { handlers, calls } = harness({ denied: [type] });
    await assert.rejects(handlers.listTasks({ limit: 50, offset: 0, ...input }));
    assert.deepEqual(calls.list, []);
  }
});

test('returns detail after authorization and hides missing or denied tasks', async () => {
  const allowed = harness();
  assert.equal((await allowed.handlers.getTask({ taskId: 't1' })).task.id, 't1');
  assert.deepEqual(allowed.calls.authorize, [['task', 't1']]);
  await assert.rejects(allowed.handlers.getTask({ taskId: 'missing' }), /Task unavailable/);
  const denied = harness({ denied: ['task'] });
  await assert.rejects(denied.handlers.getTask({ taskId: 't1' }), /Task unavailable/);
  assert.deepEqual(denied.calls.get, []);
});

test('hides foreign projects and foreign assignees', async () => {
  const foreignProject = harness({ rows: [{ ...row, projects: { org_id: 'org-2' } }] });
  assert.deepEqual((await foreignProject.handlers.listTasks({ limit: 50, offset: 0 })).tasks, []);
  const foreignAssignee = harness({ members: [] });
  assert.equal((await foreignAssignee.handlers.getTask({ taskId: 't1' })).task.assigneeId, null);
});
