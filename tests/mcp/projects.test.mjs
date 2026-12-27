import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createProjectToolHandlers,
  listProjectsInputSchema,
  projectIdInputSchema,
  registerProjectTools,
} from '../../lib/mcp/tools/projects.ts';

const context = {
  userId: 'user-1',
  email: 'member@example.com',
  memberId: 'member-1',
  orgId: 'org-1',
  userRole: 'member',
};

const project = {
  id: 'project-1',
  name: 'Website refresh',
  client_id: 'client-1',
  status: 'active',
  deadline: '2027-02-01',
  created_at: '2026-12-01T00:00:00Z',
};

function createHarness({ role = 'member', projects = [project], total = projects.length, tasks = [], authorized = true } = {}) {
  const calls = { resolveOrganisation: [], listProjects: [], authorizeProject: [], getProject: [], getProjectTasks: [] };
  const dependencies = {
    async resolveOrganisation(value) {
      calls.resolveOrganisation.push(value);
      return { ...value, orgId: 'trusted-org', userRole: role };
    },
    async authorizeProject(value, resourceType, projectId, action) {
      calls.authorizeProject.push([value, resourceType, projectId, action]);
      if (!authorized) throw new Error('Not authorized');
      return { orgId: 'trusted-org', projectId };
    },
    async listProjects(input) {
      calls.listProjects.push(input);
      return { projects, total };
    },
    async getProject(orgId, projectId) {
      calls.getProject.push([orgId, projectId]);
      return projects.find((item) => item.id === projectId) ?? null;
    },
    async getProjectTasks(orgId, projectId) {
      calls.getProjectTasks.push([orgId, projectId]);
      return tasks;
    },
  };
  return { handlers: createProjectToolHandlers(context, dependencies), calls };
}

test('registers the three discoverable project read tools', () => {
  const registered = [];
  registerProjectTools({
    registerTool(name, config, handler) {
      registered.push({ name, config, handler });
    },
  }, context, {});

  assert.deepEqual(registered.map(({ name }) => name), [
    'list_projects', 'get_project', 'get_project_progress',
  ]);
  assert.ok(registered.every(({ handler }) => typeof handler === 'function'));
});

test('lists projects for an admin with trusted tenant scope and bounded pagination', async () => {
  const { handlers, calls } = createHarness({ role: 'admin' });

  const result = await handlers.listProjects({ limit: 20, offset: 10, status: 'active' });

  assert.deepEqual(calls.resolveOrganisation, [context]);
  assert.deepEqual(calls.listProjects, [{
    orgId: 'trusted-org', memberId: 'member-1', userRole: 'admin', limit: 20, offset: 10, status: 'active',
  }]);
  assert.deepEqual(result, { projects: [project], total: 1, hasMore: false });
});

test('passes the resolved member identity to assignment-filtered listing', async () => {
  const { handlers, calls } = createHarness();

  await handlers.listProjects({ limit: 50, offset: 0 });

  assert.deepEqual(calls.listProjects, [{
    orgId: 'trusted-org', memberId: 'member-1', userRole: 'member', limit: 50, offset: 0,
  }]);
});

test('uses list totals and offset to report more pages', async () => {
  const { handlers } = createHarness({ projects: [project], total: 5 });

  const result = await handlers.listProjects({ limit: 1, offset: 1 });

  assert.equal(result.hasMore, true);
});

test('rejects invalid list and project inputs through exported schemas', () => {
  for (const input of [
    { status: 'finished' },
    { limit: 0 },
    { limit: 101 },
    { offset: -1 },
  ]) {
    assert.throws(() => listProjectsInputSchema.parse(input));
  }
  for (const projectId of ['', '   ', 'x'.repeat(129)]) {
    assert.throws(() => projectIdInputSchema.parse({ projectId }));
  }
  assert.deepEqual(listProjectsInputSchema.parse({ status: 'completed' }), {
    limit: 50, offset: 0, status: 'completed',
  });
  assert.deepEqual(projectIdInputSchema.parse({ projectId: ' project-1 ' }), { projectId: 'project-1' });
});

test('returns a project only after project authorization', async () => {
  const { handlers, calls } = createHarness({ role: 'admin' });

  assert.deepEqual(await handlers.getProject({ projectId: 'project-1' }), { project });
  assert.deepEqual(calls.authorizeProject, [[context, 'project', 'project-1', 'read']]);
  assert.deepEqual(calls.getProject, [['trusted-org', 'project-1']]);
});

test('rejects missing, cross-tenant, and unassigned member project reads before data access', async () => {
  const missing = createHarness({ projects: [] });
  await assert.rejects(missing.handlers.getProject({ projectId: 'missing' }));
  assert.deepEqual(missing.calls.getProject, [['trusted-org', 'missing']]);

  for (const role of ['admin', 'member']) {
    const denied = createHarness({ role, authorized: false });
    await assert.rejects(denied.handlers.getProject({ projectId: 'foreign-project' }));
    assert.deepEqual(denied.calls.getProject, []);
  }
});

test('calculates task progress with done-only completion and whole-number rounding', async () => {
  const { handlers, calls } = createHarness({ tasks: [
    { status: 'done' },
    { status: 'in_progress' },
    { status: 'todo' },
  ] });

  assert.deepEqual(await handlers.getProjectProgress({ projectId: 'project-1' }), {
    projectId: 'project-1', totalTasks: 3, completedTasks: 1, progressPercent: 33,
  });
  assert.deepEqual(calls.getProjectTasks, [['trusted-org', 'project-1']]);
});

test('rounds two completed tasks out of three to 67 percent', async () => {
  const { handlers } = createHarness({ tasks: [
    { status: 'done' },
    { status: 'done' },
    { status: 'blocked' },
  ] });

  const result = await handlers.getProjectProgress({ projectId: 'project-1' });

  assert.equal(result.progressPercent, 67);
});

test('reports zero progress for an empty task list and rejects unauthorized progress reads', async () => {
  const empty = createHarness({ tasks: [] });
  assert.deepEqual(await empty.handlers.getProjectProgress({ projectId: 'project-1' }), {
    projectId: 'project-1', totalTasks: 0, completedTasks: 0, progressPercent: 0,
  });

  const denied = createHarness({ authorized: false });
  await assert.rejects(denied.handlers.getProjectProgress({ projectId: 'project-1' }));
  assert.deepEqual(denied.calls.getProjectTasks, []);
});
