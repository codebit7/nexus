import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/server';
import type { McpContext } from '../context.ts';
import { authorizeMcpResource } from '../../security/authorize-resource.ts';
import { resolveMcpOrganisation } from '../../security/resolve-organisation.ts';
import { identifierSchema, paginationSchema } from '../schemas.ts';

const projectStatusSchema = z.enum(['active', 'in_progress', 'paused', 'completed']);

export const listProjectsInputSchema = paginationSchema.extend({
  limit: paginationSchema.shape.limit.describe('Maximum number of projects to return (1-100).'),
  offset: paginationSchema.shape.offset.describe('Number of projects to skip.'),
  status: projectStatusSchema.optional().describe('Only return projects with this status.'),
}).strict();

export const projectIdInputSchema = z.object({
  projectId: identifierSchema.describe('ID of the project, as returned by list_projects.'),
}).strict();

type SafeProject = {
  id: string;
  name: string;
  client_id: string | null;
  status: string | null;
  deadline: string | null;
  created_at: string | null;
};

type ListProjectsInput = z.output<typeof listProjectsInputSchema>;

export interface ProjectToolDependencies {
  resolveOrganisation: typeof resolveMcpOrganisation;
  authorizeProject: typeof authorizeMcpResource;
  listProjects: (input: {
    orgId: string;
    memberId: string;
    userRole: string;
    limit: number;
    offset: number;
    status?: z.infer<typeof projectStatusSchema>;
  }) => Promise<{ projects: SafeProject[]; total: number }>;
  getProject: (orgId: string, projectId: string) => Promise<SafeProject | null>;
  getProjectTasks: (orgId: string, projectId: string) => Promise<Array<{ status: string | null }>>;
}

const safeProjectFields = 'id, name, client_id, status, deadline, created_at';

const defaultDependencies: ProjectToolDependencies = {
  resolveOrganisation: resolveMcpOrganisation,
  authorizeProject: authorizeMcpResource,
  async listProjects({ orgId, memberId, userRole, limit, offset, status }) {
    const { supabaseAdmin } = await import('../../supabase-admin.ts');
    const isMember = userRole === 'member';
    const fields = isMember
      ? `${safeProjectFields}, project_members!inner(member_id, team_members!project_members_member_id_fkey!inner(org_id))`
      : safeProjectFields;
    const fetchPage = (from: number, to: number) => {
      let query = (supabaseAdmin as any)
        .from('projects')
        .select(fields, { count: 'exact' })
        .eq('org_id', orgId);
      if (isMember) {
        query = query
          .eq('project_members.member_id', memberId)
          .eq('project_members.team_members.org_id', orgId);
      }
      if (status) query = query.eq('status', status);
      return query.order('created_at', { ascending: false }).order('id').range(from, to);
    };

    let { data, error, count } = await fetchPage(offset, offset + limit - 1);
    if (error?.code === 'PGRST103') {
      ({ error, count } = await fetchPage(0, 0));
      data = [];
    }
    if (error) throw new Error('Unable to load projects');
    const projects = (data ?? []).map(({ project_members, ...project }: SafeProject & { project_members?: unknown }) => project);
    return { projects, total: count ?? 0 };
  },
  async getProject(orgId, projectId) {
    const { supabaseAdmin } = await import('../../supabase-admin.ts');
    const { data, error } = await (supabaseAdmin as any)
      .from('projects')
      .select(safeProjectFields)
      .eq('org_id', orgId)
      .eq('id', projectId)
      .maybeSingle();
    if (error) throw new Error('Unable to load project');
    return data;
  },
  async getProjectTasks(orgId, projectId) {
    const { supabaseAdmin } = await import('../../supabase-admin.ts');
    const tasks: Array<{ status: string | null }> = [];
    while (true) {
      const { data, error, count } = await (supabaseAdmin as any)
        .from('tasks')
        .select('status, projects!inner(org_id)', { count: 'exact' })
        .eq('org_id', orgId)
        .eq('project_id', projectId)
        .eq('projects.org_id', orgId)
        .order('id')
        .range(tasks.length, tasks.length + 999);
      if (error) throw new Error('Unable to load project progress');
      tasks.push(...(data ?? []));
      if (!data?.length || tasks.length >= (count ?? 0)) return tasks;
    }
  },
};

const projectOutputSchema = z.object({
  id: z.string(),
  name: z.string(),
  client_id: z.string().nullable(),
  status: z.string().nullable(),
  deadline: z.string().nullable(),
  created_at: z.string().nullable(),
});

export function createProjectToolHandlers(
  context: McpContext,
  dependencies: ProjectToolDependencies = defaultDependencies,
) {
  return {
    async listProjects(input: ListProjectsInput) {
      const organisation = await dependencies.resolveOrganisation(context);
      const result = await dependencies.listProjects({
        orgId: organisation.orgId,
        memberId: organisation.memberId,
        userRole: organisation.userRole,
        limit: input.limit,
        offset: input.offset,
        ...(input.status ? { status: input.status } : {}),
      });
      return {
        projects: result.projects,
        total: result.total,
        hasMore: input.offset + result.projects.length < result.total,
      };
    },
    async getProject(input: z.output<typeof projectIdInputSchema>) {
      try {
        const authorization = await dependencies.authorizeProject(context, 'project', input.projectId, 'read');
        const project = await dependencies.getProject(authorization.orgId, input.projectId);
        if (!project) throw new Error('Unable to load project');
        return { project };
      } catch {
        throw new Error('Project unavailable');
      }
    },
    async getProjectProgress(input: z.output<typeof projectIdInputSchema>) {
      try {
        const authorization = await dependencies.authorizeProject(context, 'project', input.projectId, 'read');
        const tasks = await dependencies.getProjectTasks(authorization.orgId, input.projectId);
        const completedTasks = tasks.filter((task) => task.status === 'done').length;
        const totalTasks = tasks.length;
        return {
          projectId: input.projectId,
          totalTasks,
          completedTasks,
          progressPercent: totalTasks === 0 ? 0 : Math.round((completedTasks / totalTasks) * 100),
        };
      } catch {
        throw new Error('Project unavailable');
      }
    },
  };
}

function toolResult(value: object) {
  return { content: [{ type: 'text' as const, text: JSON.stringify(value) }], structuredContent: value };
}

export function registerProjectTools(
  server: McpServer,
  context: McpContext,
  dependencies?: ProjectToolDependencies,
): void {
  const handlers = createProjectToolHandlers(context, dependencies);
  server.registerTool('list_projects', {
    annotations: { readOnlyHint: true },
    description: 'List projects in your organization, newest first. Team members only see assigned projects.',
    inputSchema: listProjectsInputSchema,
    outputSchema: z.object({
      projects: z.array(projectOutputSchema),
      total: z.number().int(),
      hasMore: z.boolean(),
    }),
  }, async (input) => toolResult(await handlers.listProjects(input as ListProjectsInput)));
  server.registerTool('get_project', {
    annotations: { readOnlyHint: true },
    description: 'Get safe details for one project in your organization.',
    inputSchema: projectIdInputSchema,
    outputSchema: z.object({ project: projectOutputSchema }),
  }, async (input) => toolResult(await handlers.getProject(input as z.output<typeof projectIdInputSchema>)));
  server.registerTool('get_project_progress', {
    annotations: { readOnlyHint: true },
    description: 'Get the task completion progress for one project in your organization.',
    inputSchema: projectIdInputSchema,
    outputSchema: z.object({
      projectId: z.string(), totalTasks: z.number().int(), completedTasks: z.number().int(), progressPercent: z.number().int(),
    }),
  }, async (input) => toolResult(await handlers.getProjectProgress(input as z.output<typeof projectIdInputSchema>)));
}