import type { McpServer } from '@modelcontextprotocol/server';
import type { McpContext } from '../context.ts';
import { authorizeMcpResource } from '../../security/authorize-resource.ts';
import { requireMcpPermission } from '../../security/permissions.ts';
import { resolveMcpOrganisation } from '../../security/resolve-organisation.ts';
import { registerCollection, registerItem } from './shared.ts';

const LIMIT = 100;
// No email or avatar: MCP clients only need to know who is who.
const fields = 'id, name, role, user_role';

type MemberRow = { id: string; name: string; role: string | null; user_role: string | null };

export interface TeamResourceDependencies {
  resolveOrganisation: typeof resolveMcpOrganisation;
  authorizeResource: typeof authorizeMcpResource;
  listMembers: (orgId: string, limit: number) => Promise<{ members: MemberRow[]; total: number }>;
  getMember: (orgId: string, memberId: string) => Promise<MemberRow | null>;
}

async function teamTable(): Promise<any> {
  const { supabaseAdmin } = await import('../../supabase-admin.ts');
  return (supabaseAdmin as any).from('team_members');
}

const defaultDependencies: TeamResourceDependencies = {
  resolveOrganisation: resolveMcpOrganisation,
  authorizeResource: authorizeMcpResource,
  async listMembers(orgId, limit) {
    const { data, error, count } = await (await teamTable())
      .select(fields, { count: 'exact' })
      .eq('org_id', orgId)
      .order('name')
      .order('id')
      .range(0, limit - 1);
    if (error) throw new Error('Unable to load the team');
    return { members: data ?? [], total: count ?? 0 };
  },
  async getMember(orgId, memberId) {
    const { data, error } = await (await teamTable())
      .select(fields)
      .eq('org_id', orgId)
      .eq('id', memberId)
      .maybeSingle();
    if (error) throw new Error('Unable to load the member');
    return data;
  },
};

const toMember = (row: MemberRow) => ({
  id: row.id, name: row.name, jobTitle: row.role ?? null, accessRole: row.user_role ?? null,
});

export function registerTeamResources(
  server: McpServer,
  context: McpContext,
  dependencies: TeamResourceDependencies = defaultDependencies,
): void {
  registerCollection(server, 'team', 'nexus://team', 'Up to 100 people in your organization.', async () => {
    const organisation = await dependencies.resolveOrganisation(context);
    requireMcpPermission(organisation, 'teamMember', 'read');
    const { members, total } = await dependencies.listMembers(organisation.orgId, LIMIT);
    return { members: members.map(toMember), total, hasMore: total > members.length };
  });
  registerItem(server, 'team-member', 'nexus://team/{id}', 'One person in your organization.', async (memberId) => {
    const { orgId } = await dependencies.authorizeResource(context, 'teamMember', memberId, 'read');
    const member = await dependencies.getMember(orgId, memberId);
    if (!member) throw new Error('Unavailable');
    return { member: toMember(member) };
  });
}
