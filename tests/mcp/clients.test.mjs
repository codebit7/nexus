import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createClientToolHandlers, listClientsInputSchema, clientIdInputSchema, registerClientTools,
} from '../../lib/mcp/tools/clients.ts';
import { createMcpResourceAuthorizer } from '../../lib/security/authorize-resource.ts';

const context = { userId: 'u1', email: 'a@b.c', memberId: 'u1', orgId: 'org-1', userRole: 'member' };
const organisation = { ...context, isOwner: false };
const row = {
  id: 'c1', name: 'Acme', status: 'active', project_type: null, email: 'x@acme.test',
  portal_password: 'secret', monthly_rate: 500,
};

function harness({ clientOrgId = 'org-1', assigned = true } = {}) {
  const calls = { list: [], get: [] };
  const authorizeResource = createMcpResourceAuthorizer(
    {
      async getResourceRelationship() { return { orgId: clientOrgId }; },
      async isClientLinkedToAssignedProject() { return assigned; },
      async isProjectAssigned() { return false; },
    },
    async () => organisation,
  );
  const handlers = createClientToolHandlers(context, {
    async resolveOrganisation() { return organisation; },
    authorizeResource,
    async listClients(input) { calls.list.push(input); return { clients: [row], total: 2 }; },
    async getClient(orgId, id) { calls.get.push([orgId, id]); return id === 'c1' ? row : null; },
  });
  return { handlers, calls };
}

test('registers both client read tools', () => {
  const names = [];
  registerClientTools({ registerTool: (name) => names.push(name) }, context, {});
  assert.deepEqual(names, ['list_clients', 'get_client']);
});

test('lists with trusted scope and never returns private fields', async () => {
  const { handlers, calls } = harness();
  const result = await handlers.listClients({ limit: 1, offset: 0 });
  assert.equal(calls.list[0].orgId, 'org-1');
  assert.equal(calls.list[0].userRole, 'member');
  assert.equal(result.hasMore, true);
  assert.deepEqual(Object.keys(result.clients[0]), ['id', 'name', 'status', 'projectType']);
});

test('returns safe detail for an authorized client', async () => {
  const { client } = await harness().handlers.getClient({ clientId: 'c1' });
  assert.equal(client.email, 'x@acme.test');
  assert.equal('portal_password' in client, false);
  assert.equal('monthly_rate' in client, false);
});

test('denies cross-tenant and unassigned clients before reading data', async () => {
  for (const options of [{ clientOrgId: 'org-2' }, { assigned: false }]) {
    const { handlers, calls } = harness(options);
    await assert.rejects(handlers.getClient({ clientId: 'c1' }), /Client unavailable/);
    assert.deepEqual(calls.get, []);
  }
});

test('rejects invalid input', () => {
  for (const input of [{ limit: 101 }, { offset: -1 }, { status: 'gone' }, { orgId: 'org-2' }, { search: ' ' }]) {
    assert.equal(listClientsInputSchema.safeParse(input).success, false);
  }
  assert.equal(clientIdInputSchema.safeParse({ clientId: '' }).success, false);
});