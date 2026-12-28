import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/server';
import type { McpContext } from '../context.ts';
import { authorizeMcpResource } from '../../security/authorize-resource.ts';
import { resolveMcpOrganisation } from '../../security/resolve-organisation.ts';
import { identifierSchema, paginationSchema } from '../schemas.ts';
import { getAssignedClientIds } from './clients.ts';

const invoiceFields = 'id, invoice_number, client_id, amount, status, due_date, created_at, clients(name, org_id)';

export const listInvoicesInputSchema = paginationSchema.extend({
  limit: paginationSchema.shape.limit.describe('Maximum number of invoices to return (1-100).'),
  offset: paginationSchema.shape.offset.describe('Number of invoices to skip.'),
  clientId: identifierSchema.optional().describe('Only invoices for this client.'),
  projectId: identifierSchema.optional()
    .describe('Only invoices for the client of this project. Invoices are billed to clients, not to single projects.'),
  status: z.enum(['pending', 'paid', 'overdue']).optional().describe('Only invoices with this stored status.'),
}).strict();

export const invoiceIdInputSchema = z.object({
  invoiceId: identifierSchema.describe('ID of the invoice, as returned by list_invoices.'),
}).strict();

const invoiceSchema = z.object({
  id: z.string(),
  invoiceNumber: z.string().nullable(),
  clientId: z.string().nullable(),
  clientName: z.string().nullable(),
  amount: z.number().nullable(),
  status: z.string().nullable(),
  dueDate: z.string().nullable(),
  createdAt: z.string().nullable(),
});

type InvoiceRow = Record<string, any>;
type ListInvoicesInput = z.output<typeof listInvoicesInputSchema>;

export interface InvoiceToolDependencies {
  resolveOrganisation: typeof resolveMcpOrganisation;
  authorizeResource: typeof authorizeMcpResource;
  getProjectClientId: (orgId: string, projectId: string) => Promise<string | null>;
  listInvoices: (input: ListInvoicesInput & { orgId: string; memberId: string; userRole: string }) =>
    Promise<{ invoices: InvoiceRow[]; total: number }>;
  getInvoice: (orgId: string, invoiceId: string) => Promise<InvoiceRow | null>;
}

async function database(): Promise<any> {
  const { supabaseAdmin } = await import('../../supabase-admin.ts');
  return supabaseAdmin;
}

const defaultDependencies: InvoiceToolDependencies = {
  resolveOrganisation: resolveMcpOrganisation,
  authorizeResource: authorizeMcpResource,
  async getProjectClientId(orgId, projectId) {
    const supabase = await database();
    const { data, error } = await supabase
      .from('projects')
      .select('client_id')
      .eq('org_id', orgId)
      .eq('id', projectId)
      .maybeSingle();
    if (error) throw new Error('Unable to load invoices');
    return data?.client_id ?? null;
  },
  async listInvoices({ orgId, memberId, userRole, limit, offset, clientId, status }) {
    const supabase = await database();
    let assignedIds: string[] | null = null;
    if (userRole === 'member') {
      assignedIds = await getAssignedClientIds(orgId, memberId);
      if (assignedIds.length === 0) return { invoices: [], total: 0 };
    }

    const fetchPage = (from: number, to: number) => {
      let query = supabase.from('invoices').select(invoiceFields, { count: 'exact' }).eq('org_id', orgId);
      if (assignedIds) query = query.in('client_id', assignedIds);
      if (clientId) query = query.eq('client_id', clientId);
      if (status) query = query.eq('status', status);
      return query.order('created_at', { ascending: false }).order('id').range(from, to);
    };

    let { data, error, count } = await fetchPage(offset, offset + limit - 1);
    if (error?.code === 'PGRST103') {
      ({ error, count } = await fetchPage(0, 0));
      data = [];
    }
    if (error) throw new Error('Unable to load invoices');
    return { invoices: data ?? [], total: count ?? 0 };
  },
  async getInvoice(orgId, invoiceId) {
    const supabase = await database();
    const { data, error } = await supabase
      .from('invoices')
      .select(invoiceFields)
      .eq('org_id', orgId)
      .eq('id', invoiceId)
      .maybeSingle();
    if (error) throw new Error('Unable to load invoice');
    return data;
  },
};

function clientOf(row: InvoiceRow) {
  return Array.isArray(row.clients) ? row.clients[0] : row.clients;
}

function belongsToOrg(row: InvoiceRow, orgId: string): boolean {
  return !row.client_id || clientOf(row)?.org_id === orgId;
}

function toInvoice(row: InvoiceRow) {
  return {
    id: row.id,
    invoiceNumber: row.invoice_number ?? null,
    clientId: row.client_id ?? null,
    clientName: clientOf(row)?.name ?? null,
    amount: row.amount ?? null,
    status: row.status ?? null,
    dueDate: row.due_date ?? null,
    createdAt: row.created_at ?? null,
  };
}

export function createInvoiceToolHandlers(
  context: McpContext,
  dependencies: InvoiceToolDependencies = defaultDependencies,
) {
  return {
    async listInvoices(input: ListInvoicesInput) {
      const organisation = await dependencies.resolveOrganisation(context);
      if (input.clientId) await dependencies.authorizeResource(context, 'client', input.clientId, 'read');
      let clientId = input.clientId;
      if (input.projectId) {
        await dependencies.authorizeResource(context, 'project', input.projectId, 'read');
        const projectClientId = await dependencies.getProjectClientId(organisation.orgId, input.projectId);
        if (!projectClientId || (clientId && clientId !== projectClientId)) {
          return { invoices: [], total: 0, hasMore: false };
        }
        clientId = projectClientId;
      }
      const result = await dependencies.listInvoices({
        ...input,
        clientId,
        orgId: organisation.orgId,
        memberId: organisation.memberId,
        userRole: organisation.userRole,
      });
      return {
        invoices: result.invoices.filter((row) => belongsToOrg(row, organisation.orgId)).map(toInvoice),
        total: result.total,
        hasMore: input.offset + input.limit < result.total,
      };
    },
    async getInvoice({ invoiceId }: z.output<typeof invoiceIdInputSchema>) {
      try {
        const { orgId } = await dependencies.authorizeResource(context, 'invoice', invoiceId, 'read');
        const row = await dependencies.getInvoice(orgId, invoiceId);
        if (!row || !belongsToOrg(row, orgId)) throw new Error('Unable to load invoice');
        return { invoice: toInvoice(row) };
      } catch {
        throw new Error('Invoice unavailable');
      }
    },
  };
}

function toolResult(value: Record<string, unknown>) {
  return { content: [{ type: 'text' as const, text: JSON.stringify(value) }], structuredContent: value };
}

export function registerInvoiceTools(
  server: McpServer,
  context: McpContext,
  dependencies?: InvoiceToolDependencies,
): void {
  const handlers = createInvoiceToolHandlers(context, dependencies);
  server.registerTool('list_invoices', {
    annotations: { readOnlyHint: true },
    description: 'List invoices, newest first. Team members only see invoices for clients of their assigned projects.',
    inputSchema: listInvoicesInputSchema,
    outputSchema: z.object({ invoices: z.array(invoiceSchema), total: z.number().int(), hasMore: z.boolean() }),
  }, async (input) => toolResult(await handlers.listInvoices(input)));
  server.registerTool('get_invoice', {
    annotations: { readOnlyHint: true },
    description: 'Get one invoice with its amount, status, due date and client.',
    inputSchema: invoiceIdInputSchema,
    outputSchema: z.object({ invoice: invoiceSchema }),
  }, async (input) => toolResult(await handlers.getInvoice(input)));
}