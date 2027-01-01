import assert from 'node:assert/strict';
import test from 'node:test';
import { McpServer } from '@modelcontextprotocol/server';
import { registerPrompts } from '../../lib/mcp/prompts/index.ts';
import { createMcpRequestHandler } from '../../lib/mcp/transport.ts';
import { createMcpServer } from '../../lib/mcp/server.ts';

const context = { userId: 'u1', email: 'a@b.test', memberId: 'u1', orgId: 'o1', userRole: 'member' };
const organisation = { ...context, isOwner: false };
const project = { id: 'p1', name: 'Site', client_id: 'private-client', status: 'active', deadline: '2027-01-10', created_at: null };
const tasks = [
  { id: 't1', title: 'Late', status: 'todo', due_date: '2026-12-01', project_id: null, assignee_id: null, description: 'secret note' },
  { id: 't2', title: 'Done', status: 'done', due_date: '2026-12-02', project_id: null, assignee_id: null },
];
const calls = [];
const authorize = async (_context, _type, id) => {
  if (id !== 'p1') throw new Error('Not authorized');
  return { orgId: 'o1' };
};
const dependencies = {
  now: () => new Date('2026-12-31T00:00:00Z'),
  projects: {
    resolveOrganisation: async () => organisation,
    authorizeProject: authorize,
    getProject: async () => project,
    getProjectTasks: async () => tasks,
    listProjects: async () => ({ projects: [], total: 0 }),
  },
  tasks: {
    resolveOrganisation: async () => organisation,
    authorizeResource: authorize,
    listTasks: async (input) => { calls.push(input); return { tasks, total: 2 }; },
    getTask: async () => null,
    getOrgMemberIds: async () => [],
  },
};

async function rpc(method, params = {}, factory, caller = context) {
  const create = factory ?? ((who) => {
    const server = new McpServer({ name: 'test', version: '1' });
    registerPrompts(server, who, dependencies);
    return server;
  });
  const handler = createMcpRequestHandler(create, async () => caller);
  const response = await handler(new Request('https://nexus.test/api/mcp', {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  }));
  return response.json();
}
const get = (name, args) => rpc('prompts/get', { name, arguments: args });
const text = async (name, args) => (await get(name, args)).result.messages[0].content.text;
const dataIn = (value) => JSON.parse(value.split('Nexus data:\n')[1]);

test('the real server lists the four prompts, and none without read scope', async () => {
  const listed = await rpc('prompts/list', {}, createMcpServer);
  assert.deepEqual(listed.result.prompts.map((p) => p.name).sort(),
    ['project_risk_review', 'project_summary', 'task_planning', 'weekly_report']);
  const none = await rpc('prompts/list', {}, createMcpServer, { ...context, scopes: [] });
  assert.ok(none.error || none.result.prompts.length === 0);
});

test('prompts separate facts from suggestions and leave out private fields', async () => {
  for (const name of ['project_summary', 'weekly_report', 'task_planning', 'project_risk_review']) {
    const value = await text(name, { projectId: 'p1' });
    assert.match(value, /From Nexus/);
    assert.match(value, /AI suggestions \(not verified\)/);
    assert.ok(!/secret note|private-client|a@b\.test/.test(value), name);
  }
});

test('computes risk indicators and the report week', async () => {
  const risk = dataIn(await text('project_risk_review', { projectId: 'p1' }));
  assert.equal(risk.indicators.overdueOpenTasks, 1);
  assert.equal(risk.progress.progressPercent, 50);
  const weekly = dataIn(await text('weekly_report', { projectId: '', weekEnding: '' }));
  assert.deepEqual(weekly.week, { from: '2026-12-25', to: '2026-12-31' });
  assert.equal(calls.at(-1).dueAfter, '2027-01-01');
  assert.equal(dataIn(await text('task_planning', { projectId: 'p1' })).openTasks.length, 1);
});

test('rejects invalid arguments', async () => {
  for (const [name, args] of [
    ['project_summary', {}],
    ['project_summary', { projectId: 'x'.repeat(200) }],
    ['weekly_report', { weekEnding: '31/12/2026' }],
    ['task_planning', { projectId: 'p1', goal: 'g'.repeat(501) }],
  ]) {
    assert.ok((await get(name, args)).error, `${name} ${JSON.stringify(args).slice(0, 40)}`);
  }
});

test('loads no tasks for a project the user cannot access', async () => {
  const before = calls.length;
  for (const name of ['project_summary', 'weekly_report', 'task_planning', 'project_risk_review']) {
    assert.match((await get(name, { projectId: 'other' })).error.message, /unavailable/i);
  }
  assert.equal(calls.length, before);
});
