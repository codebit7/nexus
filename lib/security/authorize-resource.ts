import type { McpContext } from '../mcp/context.ts';
import {
  hasMcpPermission,
  McpAuthorizationError,
  type McpResourceAction,
  type McpResourceType,
} from './permissions.ts';
import {
  resolveMcpOrganisation,
  type McpOrganisationContext,
} from './resolve-organisation.ts';

export type McpResourceRelationship = {
  orgId: string | null;
  projectId?: string | null;
  projectOrgId?: string | null;
  assigneeId?: string | null;
  clientId?: string | null;
  clientOrgId?: string | null;
  createdBy?: string | null;
  isOwner?: boolean;
};

export interface McpResourceRepository {
  getResourceRelationship(
    resourceType: McpResourceType,
    resourceId: string,
    orgId: string,
  ): Promise<McpResourceRelationship | null>;
  isProjectAssigned(orgId: string, projectId: string, memberId: string): Promise<boolean>;
  isClientLinkedToAssignedProject(orgId: string, clientId: string, memberId: string): Promise<boolean>;
}

type OrganisationResolver = (context: McpContext) => Promise<McpOrganisationContext>;

const resourceTables: Record<McpResourceType, string> = {
  project: 'projects',
  task: 'tasks',
  client: 'clients',
  invoice: 'invoices',
  teamMember: 'team_members',
  meetingNote: 'meeting_notes',
};

function createSupabaseResourceRepository(): McpResourceRepository {
  return {
    async getResourceRelationship(resourceType, resourceId, orgId) {
      const { supabaseAdmin } = await import('../supabase-admin.ts');
      const fields: Record<McpResourceType, string> = {
        project: 'org_id, client_id, clients(org_id)',
        task: 'org_id, project_id, assignee_id, projects(org_id)',
        client: 'org_id',
        invoice: 'org_id, client_id, clients(org_id)',
        teamMember: 'org_id, is_owner',
        meetingNote: 'org_id, project_id, created_by, projects(org_id)',
      };
      const { data, error } = await (supabaseAdmin as any)
        .from(resourceTables[resourceType])
        .select(fields[resourceType])
        .eq('id', resourceId)
        .eq('org_id', orgId)
        .maybeSingle();
      if (error || !data) return null;

      const project = Array.isArray(data.projects) ? data.projects[0] : data.projects;
      const client = Array.isArray(data.clients) ? data.clients[0] : data.clients;
      return {
        orgId: data.org_id ?? null,
        projectId: data.project_id ?? null,
        projectOrgId: project?.org_id ?? null,
        assigneeId: data.assignee_id ?? null,
        clientId: data.client_id ?? null,
        clientOrgId: client?.org_id ?? null,
        createdBy: data.created_by ?? null,
        isOwner: data.is_owner ?? false,
      };
    },
    async isProjectAssigned(orgId, projectId, memberId) {
      const { supabaseAdmin } = await import('../supabase-admin.ts');
      const { data, error } = await (supabaseAdmin as any)
        .from('project_members')
        .select('project_id, projects!inner(org_id), team_members!project_members_member_id_fkey!inner(org_id)')
        .eq('project_id', projectId)
        .eq('member_id', memberId)
        .eq('projects.org_id', orgId)
        .eq('team_members.org_id', orgId)
        .maybeSingle();
      return !error && Boolean(data);
    },
    async isClientLinkedToAssignedProject(orgId, clientId, memberId) {
      const { supabaseAdmin } = await import('../supabase-admin.ts');
      const { data, error } = await (supabaseAdmin as any)
        .from('projects')
        .select('id, project_members!inner(member_id, team_members!project_members_member_id_fkey!inner(org_id))')
        .eq('org_id', orgId)
        .eq('client_id', clientId)
        .eq('project_members.member_id', memberId)
        .eq('project_members.team_members.org_id', orgId)
        .limit(1);
      return !error && Boolean(data?.length);
    },
  };
}

export function createMcpResourceAuthorizer(
  repository: McpResourceRepository = createSupabaseResourceRepository(),
  resolveOrganisation: OrganisationResolver = resolveMcpOrganisation,
) {
  return async function authorizeResource(
    context: McpContext,
    resourceType: McpResourceType,
    resourceId: string,
    action: Exclude<McpResourceAction, 'create'>,
  ): Promise<{ resourceType: McpResourceType; resourceId: string; orgId: string }> {
    try {
      if ((action as McpResourceAction) === 'create') throw new McpAuthorizationError();
      const organisation = await resolveOrganisation(context);
      const relationship = await repository.getResourceRelationship(
        resourceType,
        resourceId,
        organisation.orgId,
      );
      if (!relationship || relationship.orgId !== organisation.orgId) throw new McpAuthorizationError();

      const roleContext = {
        userId: organisation.userId,
        memberId: organisation.memberId,
        userRole: organisation.userRole,
        isOwner: organisation.isOwner,
      };

      if (resourceType === 'task') {
        if (relationship.projectId && relationship.projectOrgId !== organisation.orgId) {
          throw new McpAuthorizationError();
        }
        if (organisation.userRole === 'member' && action === 'read') {
          const directlyAssigned = relationship.assigneeId === organisation.memberId;
          const projectAssigned = relationship.projectId
            ? await repository.isProjectAssigned(organisation.orgId, relationship.projectId, organisation.memberId)
            : false;
          if (!directlyAssigned && !projectAssigned) throw new McpAuthorizationError();
        }
        if (organisation.userRole === 'member' && action === 'update' &&
          relationship.assigneeId !== organisation.memberId) {
          throw new McpAuthorizationError();
        }
      }

      if (resourceType === 'project' && organisation.userRole === 'member' &&
        !await repository.isProjectAssigned(organisation.orgId, resourceId, organisation.memberId)) {
        throw new McpAuthorizationError();
      }

      if (resourceType === 'project' && relationship.clientId &&
        relationship.clientOrgId !== organisation.orgId) {
        throw new McpAuthorizationError();
      }

      if (resourceType === 'invoice' && relationship.clientId &&
        relationship.clientOrgId !== organisation.orgId) {
        throw new McpAuthorizationError();
      }

      if ((resourceType === 'client' || resourceType === 'invoice') && organisation.userRole === 'member') {
        const clientId = resourceType === 'client' ? resourceId : relationship.clientId;
        if (!clientId || !await repository.isClientLinkedToAssignedProject(
          organisation.orgId,
          clientId,
          organisation.memberId,
        )) throw new McpAuthorizationError();
      }

      if (resourceType === 'meetingNote') {
        if (relationship.projectId && relationship.projectOrgId !== organisation.orgId) {
          throw new McpAuthorizationError();
        }
        if (organisation.userRole === 'member' && relationship.createdBy !== organisation.memberId) {
          throw new McpAuthorizationError();
        }
      }

      if (!hasMcpPermission(roleContext, resourceType, action, relationship.isOwner)) {
        throw new McpAuthorizationError();
      }

      return { resourceType, resourceId, orgId: organisation.orgId };
    } catch {
      throw new McpAuthorizationError();
    }
  };
}

export const authorizeMcpResource = createMcpResourceAuthorizer();
