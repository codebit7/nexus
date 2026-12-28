import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/server';
import type { McpContext } from '../context.ts';
import { authorizeMcpResource } from '../../security/authorize-resource.ts';
import { resolveMcpOrganisation } from '../../security/resolve-organisation.ts';
import { identifierSchema, paginationSchema } from '../schemas.ts';
import { clientSearchFilter } from '../../application/clients/search.ts';

const clientStatusSchema = z.enum(['active', 'inactive', 'paused']);
const listFields = 'id, name, status, project_type';
const detailFields = `${listFields}, email, start_date, created_at`;

export const listClientsInputSchema = paginationSchema.extend({
  limit: paginationSchema.shape.limit.describe('Maximum number of clients to return (1-100).'),
  offset: paginationSchema.shape.offset.describe('Number of clients to skip.'),
  status: clientStatusSchema.optional().describe('Only clients with this status.'),
  search: z.string().trim().min(1).max(100).optional().describe('Text to find in the client name or email.'),
}).strict();

export const clientIdInputSchema = z.object({
  clientId: identifierSchema.describe('ID of the client, as returned by list_clients.'),
}).strict();

const clientSummarySchema = z.object({
  id: z.string(),
  name: z.string(),
  status: z.string().nullable(),
  projectType: z.string().nullable(),
});
const clientDetailSchema = clientSummarySchema.extend({
  email: z.string().nullable(),
  startDate: z.string().nullable(),
  createdAt: z.string().nullable(),
});

type ClientRow = Record<string, any>;
type ListClientsInput = z.output<typeof listClientsInputSchema>;

export interface ClientToolDependencies {
  resolveOrganisation: typeof resolveMcpOrganisation;
  authorizeResource: typeof authorizeMcpResource;
  listClients: (input: ListClientsInput & { orgId: string; memberId: string; userRole: string }) =>
    Promise<{ clients: ClientRow[]; total: number }>;
  getClient: (orgId: string, clientId: string) => Promise<ClientRow | null>;
}

async function database(): Promise<any> {
  const { supabaseAdmin } = await import('../../supabase-admin.ts');
  return supabaseAdmin;
}

export async function getAssignedClientIds(orgId: string, memberId: string): Promise<string[]> {
  const supabase = await database();
  const clientIds = new Set<string>();
  let offset = 0;
  while (true) {
    const { data, error } = await supabase
      .from('projects')
      .select('id, client_id, project_members!inner(member_id, team_members!project_members_member_id_fkey!inner(org_id))')
      .eq('org_id', orgId)
      .eq('project_members.member_id', memberId)
      .eq('project_members.team_members.org_id', orgId)
      .order('id')
      .range(offset, offset + 999);
    if (error) throw new Error('Unable to load clients');
    for (const project of data ?? []) if (project.client_id) clientIds.add(project.client_id);
    if ((data?.length ?? 0) < 1000) return [...clientIds];
    offset += 1000;
  }
}

const defaultDependencies: ClientToolDependencies = {
  resolveOrganisation: resolveMcpOrganisation,
  authorizeResource: authorizeMcpResource,
  async listClients({ orgId, memberId, userRole, limit, offset, status, search }) {
    const supabase = await database();
    let assignedIds: string[] | null = null;
    if (userRole === 'member') {
      assignedIds = await getAssignedClientIds(orgId, memberId);
      if (assignedIds.length === 0) return { clients: [], total: 0 };
    }

    const searchFilter = clientSearchFilter(search);
    if (search && !searchFilter) return { clients: [], total: 0 };

    const fetchPage = (from: number, to: number) => {
      let query = supabase.from('clients').select(listFields, { count: 'exact' }).eq('org_id', orgId);
      if (assignedIds) query = query.in('id', assignedIds);
      if (status) query = query.eq('status', status);
      if (searchFilter) query = query.or(searchFilter);
      return query.order('created_at', { ascending: false }).order('id').range(from, to);
    };

    let { data, error, count } = await fetchPage(offset, offset + limit - 1);
    if (error?.code === 'PGRST103') {
      ({ error, count } = await fetchPage(0, 0));
      data = [];
    }
    if (error) throw new Error('Unable to load clients');
    return { clients: data ?? [], total: count ?? 0 };
  },
  async getClient(orgId, clientId) {
    const supabase = await database();
    const { data, error } = await supabase
      .from('clients')
      .select(detailFields)
      .eq('org_id', orgId)
      .eq('id', clientId)
      .maybeSingle();
    if (error) throw new Error('Unable to load client');
    return data;
  },
};

function toSummary(row: ClientRow) {
  return { id: row.id, name: row.name, status: row.status ?? null, projectType: row.project_type ?? null };
}

export function createClientToolHandlers(
  context: McpContext,
  dependencies: ClientToolDependencies = defaultDependencies,
) {
  return {
    async listClients(input: ListClientsInput) {
      const organisation = await dependencies.resolveOrganisation(context);
      const result = await dependencies.listClients({
        ...input,
        orgId: organisation.orgId,
        memberId: organisation.memberId,
        userRole: organisation.userRole,
      });
      return {
        clients: result.clients.map(toSummary),
        total: result.total,
        hasMore: input.offset + result.clients.length < result.total,
      };
    },
    async getClient({ clientId }: z.output<typeof clientIdInputSchema>) {
      try {
        const { orgId } = await dependencies.authorizeResource(context, 'client', clientId, 'read');
        const row = await dependencies.getClient(orgId, clientId);
        if (!row) throw new Error('Unable to load client');
        return {
          client: {
            ...toSummary(row),
            email: row.email ?? null,
            startDate: row.start_date ?? null,
            createdAt: row.created_at ?? null,
          },
        };
      } catch {
        throw new Error('Client unavailable');
      }
    },
  };
}

function toolResult(value: Record<string, unknown>) {
  return { content: [{ type: 'text' as const, text: JSON.stringify(value) }], structuredContent: value };
}

export function registerClientTools(
  server: McpServer,
  context: McpContext,
  dependencies?: ClientToolDependencies,
): void {
  const handlers = createClientToolHandlers(context, dependencies);
  server.registerTool('list_clients', {
    annotations: { readOnlyHint: true },
    description: 'List clients, newest first. Team members only see clients of their assigned projects.',
    inputSchema: listClientsInputSchema,
    outputSchema: z.object({ clients: z.array(clientSummarySchema), total: z.number().int(), hasMore: z.boolean() }),
  }, async (input) => toolResult(await handlers.listClients(input)));
  server.registerTool('get_client', {
    annotations: { readOnlyHint: true },
    description: 'Get the contact and engagement details of one client.',
    inputSchema: clientIdInputSchema,
    outputSchema: z.object({ client: clientDetailSchema }),
  }, async (input) => toolResult(await handlers.getClient(input)));
}