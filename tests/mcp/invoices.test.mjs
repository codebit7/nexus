import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createInvoiceToolHandlers, listInvoicesInputSchema, invoiceIdInputSchema, registerInvoiceTools,
} from '../../lib/mcp/tools/invoices.ts';
import { createMcpResourceAuthorizer } from '../../lib/security/authorize-resource.ts';

const context = { userId: 'u1', email: 'a@b.c', memberId: 'u1', orgId: 'org-1', userRole: 'member' };
const organisation = { ...context, isOwner: false };
const row = {
  id: 'i1', invoice_number: 'INV-1', client_id: 'c1', amount: 100, status: 'pending',
  pdf_url: 'https://private', clients: { name: 'Acme', org_id: 'org-1' },
};

function harness({ assigned = true, orgId = 'org-1', projectClientId = 'c1', rows = [row] } = {}) {
  const calls = { list: [], get: [] };
  const authorizeResource = createMcpResourceAuthorizer(
    {
      async getResourceRelationship(type) {
        return { orgId, clientId: type === 'client' ? null : 'c1', clientOrgId: orgId };
      },
      async isClientLinkedToAssignedProject() { return assigned; },
      async isProjectAssigned() { return assigned; },
    },
    async () => organisation,
  );
  const handlers = createInvoiceToolHandlers(context, {
    async resolveOrganisation() { return organisation; },
    authorizeResource,
    async getProjectClientId() { return projectClientId; },
    async listInvoices(input) { calls.list.push(input); return { invoices: rows, total: rows.length }; },
    async getInvoice(_orgId, id) { calls.get.push(id); return rows.find((item) => item.id === id) ?? null; },
  });
  return { handlers, calls };
}

const page = { limit: 50, offset: 0 };

test('registers both invoice read tools', () => {
  const names = [];
  registerInvoiceTools({ registerTool: (name) => names.push(name) }, context, {});
  assert.deepEqual(names, ['list_invoices', 'get_invoice']);
});

test('returns safe fields and applies the project client', async () => {
  const { handlers, calls } = harness();
  const result = await handlers.listInvoices({ ...page, projectId: 'p1' });
  assert.equal(calls.list[0].clientId, 'c1');
  assert.equal(result.invoices[0].clientName, 'Acme');
  assert.equal(JSON.stringify(result).includes('private'), false);
  assert.equal((await handlers.getInvoice({ invoiceId: 'i1' })).invoice.amount, 100);
});

test('returns nothing when the project has no matching client', async () => {
  for (const [options, input] of [[{ projectClientId: null }, {}], [{}, { clientId: 'c2' }]]) {
    const { handlers, calls } = harness(options);
    assert.deepEqual((await handlers.listInvoices({ ...page, projectId: 'p1', ...input })).invoices, []);
    assert.deepEqual(calls.list, []);
  }
});

test('denies unassigned and cross-tenant access before reading invoices', async () => {
  for (const options of [{ assigned: false }, { orgId: 'org-2' }]) {
    const { handlers, calls } = harness(options);
    await assert.rejects(handlers.getInvoice({ invoiceId: 'i1' }), /Invoice unavailable/);
    await assert.rejects(handlers.listInvoices({ ...page, clientId: 'c1' }));
    assert.deepEqual(calls, { list: [], get: [] });
  }
});

test('hides missing invoices and foreign client relationships', async () => {
  await assert.rejects(harness().handlers.getInvoice({ invoiceId: 'none' }), /Invoice unavailable/);
  const foreign = harness({ rows: [{ ...row, clients: { name: 'Other', org_id: 'org-2' } }] });
  assert.deepEqual((await foreign.handlers.listInvoices(page)).invoices, []);
});

test('rejects invalid input', () => {
  for (const input of [{ limit: 101 }, { offset: -1 }, { status: 'void' }, { orgId: 'org-2' }]) {
    assert.equal(listInvoicesInputSchema.safeParse(input).success, false);
  }
  assert.equal(invoiceIdInputSchema.safeParse({ invoiceId: '' }).success, false);
});