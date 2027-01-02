import assert from 'node:assert/strict';
import test from 'node:test';
import { McpServer } from '@modelcontextprotocol/server';
import { registerResources } from '../../lib/mcp/resources/index.ts';
import { createMcpRequestHandler } from '../../lib/mcp/transport.ts';
import { createMcpServer } from '../../lib/mcp/server.ts';

const context = { userId: 'u1', email: 'a@b.test', memberId: 'u1', orgId: 'o1', userRole: 'member' };
const organisation = { ...context, isOwner: false };
const project = { id: 'p1', name: 'Site', client_id: null, status: 'active', deadline: null, created_at: null };
const task = { id: 't1', title: 'Fix', status: 'done', project_id: null, assignee_id: null, description: 'x'.repeat(6000) };
const person = { id: 'u1', name: 'Ada', role: 'Designer', user_role: 'member', email: 'secret@b.test' };

// Only p1, t1 and u1 belong to organisation o1.
const authorize = (own) => async (_context, _type, id) => {
  if (id !== own) throw new Error('Not authorized');
  return { orgId: 'o1' };
};
const dependencies = {
  projects: {
    resolveOrganisation: async () => organisation,
    authorizeProject: authorize('p1'),
    listProjects: async ({ orgId, limit }) => ({ projects: orgId === 'o1' && limit === 50 ? [project] : [], total: 1 }),
    getProject: async () => project,
    getProjectTasks: async () => [{ status: 'done' }, { status: 'todo' }],
  },
  tasks: {
    resolveOrganisation: async () => organisation,
    authorizeResource: authorize('t1'),
    listTasks: async () => ({ tasks: [task], total: 1 }),
    getTask: async () => task,
    getOrgMemberIds: async () => [],
  },
  team: {
    resolveOrganisation: async () => organisation,
    authorizeResource: authorize('u1'),
    listMembers: async () => ({ members: [person], total: 1 }),
    getMember: async () => person,
  },
};

async function rpc(method, params = {}, factory, caller = context) {
  const create = factory ?? ((who) => {
    const server = new McpServer({ name: 'test', version: '1' });
    registerResources(server, who, dependencies);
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
const read = async (uri) => JSON.parse((await rpc('resources/read', { uri })).result.contents[0].text);

test('the real server lists three resources and three templates', async () => {
  const listed = await rpc('resources/list', {}, createMcpServer);
  assert.deepEqual(listed.result.resources.map((r) => r.uri).sort(), ['nexus://projects', 'nexus://tasks', 'nexus://team']);
  const templates = await rpc('resources/templates/list', {}, createMcpServer);
  assert.equal(templates.result.resourceTemplates.length, 3);
});

test('a client without the read scope gets no resources', async () => {
  const listed = await rpc('resources/list', {}, createMcpServer, { ...context, scopes: [] });
  assert.ok(listed.error || listed.result.resources.length === 0);
});

test('reads collections and items with bounded, safe output', async () => {
  assert.equal((await read('nexus://projects')).projects[0].id, 'p1');
  assert.equal((await read('nexus://projects/p1')).progress.progressPercent, 50);
  assert.equal((await read('nexus://tasks')).tasks.length, 1);
  const one = await read('nexus://tasks/t1');
  assert.equal(one.task.description.length, 5000);
  assert.equal(one.descriptionTruncated, true);
  for (const uri of ['nexus://team', 'nexus://team/u1']) {
    assert.ok(!JSON.stringify(await read(uri)).includes('secret@b.test'));
  }
});

test('other organisations’ records and invalid URIs return the same safe error', async () => {
  for (const uri of [
    'nexus://projects/other', 'nexus://tasks/other', 'nexus://team/other',
    `nexus://tasks/${'a'.repeat(200)}`, 'nexus://projects/p1/extra', 'nexus://invoices',
  ]) {
    const response = await rpc('resources/read', { uri });
    assert.ok(response.error, uri);
    assert.ok(!/authoriz|supabase|database/i.test(response.error.message), uri);
  }
});
