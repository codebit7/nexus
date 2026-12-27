import type { McpContext } from '../mcp/context.ts';
import { McpAuthorizationError } from './permissions.ts';

export type McpOrganisationContext = McpContext & {
  userRole: string;
  isOwner: boolean;
};

type McpMemberRecord = {
  id: string;
  org_id: string;
  user_role: string | null;
  is_owner: boolean;
};

type McpOrganisationRepository = {
  resolveMember: (identity: Pick<McpContext, 'userId' | 'orgId'>) => Promise<McpMemberRecord | null>;
};

const denied = () => new McpAuthorizationError();

export function createMcpOrganisationResolver(repository: McpOrganisationRepository) {
  return async function resolveMcpOrganisation(context: McpContext): Promise<McpOrganisationContext> {
    if (!context.userId || !context.memberId || !context.orgId) throw denied();

    let member: McpMemberRecord | null;
    try {
      member = await repository.resolveMember({ userId: context.userId, orgId: context.orgId });
    } catch {
      throw denied();
    }

    if (
      !member ||
      member.id !== context.memberId ||
      member.org_id !== context.orgId ||
      (member.user_role !== 'admin' && member.user_role !== 'member') ||
      typeof member.is_owner !== 'boolean'
    ) {
      throw denied();
    }

    return { ...context, userRole: member.user_role, isOwner: member.is_owner };
  };
}

async function resolveMember(identity: Pick<McpContext, 'userId' | 'orgId'>): Promise<McpMemberRecord | null> {
  const { supabaseAdmin } = await import('../supabase-admin.ts');
  const { data, error } = await (supabaseAdmin as any)
    .from('team_members')
    .select('id, org_id, user_role, is_owner')
    .eq('id', identity.userId)
    .eq('org_id', identity.orgId)
    .maybeSingle();

  return error ? null : data;
}

export const resolveMcpOrganisation = createMcpOrganisationResolver({ resolveMember });


