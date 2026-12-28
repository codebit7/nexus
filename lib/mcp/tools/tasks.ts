import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/server';
import type { McpContext } from '../context.ts';
import { authorizeMcpResource } from '../../security/authorize-resource.ts';
import { resolveMcpOrganisation } from '../../security/resolve-organisation.ts';
import { identifierSchema, paginationSchema } from '../schemas.ts';
import { memberTaskFilter } from '../../application/tasks/member-visibility.ts';

const taskFields = 'id, title, status, priority, due_date, project_id, assignee_id, created_at, projects(org_id)';

export const listTasksInputSchema = paginationSchema.extend({
  limit: paginationSchema.shape.limit.describe('Maximum number of tasks to return (1-100).'),
  offset: paginationSchema.shape.offset.describe('Number of tasks to skip.'),
  projectId: identifierSchema.optional().describe('Only tasks in this project.'),
  status: z.string().trim().min(1).max(64).optional().describe('Only tasks with this exact status, such as "done".'),
  assigneeId: identifierSchema.optional().describe('Only tasks assigned to this team member.'),
  dueAfter: z.iso.date().optional().describe('Only tasks due on or after this date (YYYY-MM-DD).'),
  dueBefore: z.iso.date().optional().describe('Only tasks due on or before this date (YYYY-MM-DD).'),
}).strict().refine((input) => !input.dueAfter || !input.dueBefore || input.dueAfter <= input.dueBefore, {
  message: 'dueAfter must not be later than dueBefore',
});

export const taskIdInputSchema = z.object({
  taskId: identifierSchema.describe('ID of the task, as returned by list_tasks.'),
}).strict();

const taskSchema = z.object({
  id: z.string(),
  title: z.string(),
  status: z.string().nullable(),
  priority: z.string().nullable(),
  dueDate: z.string().nullable(),
  projectId: z.string().nullable(),
  assigneeId: z.string().nullable(),
  createdAt: z.string().nullable(),
});
const taskDetailSchema = taskSchema.extend({ description: z.string().nullable() });

type TaskRow = Record<string, any>;
type ListTasksInput = z.output<typeof listTasksInputSchema>;

export interface TaskToolDependencies {
  resolveOrganisation: typeof resolveMcpOrganisation;
  authorizeResource: typeof authorizeMcpResource;
  listTasks: (input: ListTasksInput & { orgId: string; memberId: string; userRole: string }) =>
    Promise<{ tasks: TaskRow[]; total: number }>;
  getTask: (orgId: string, taskId: string) => Promise<TaskRow | null>;
  getOrgMemberIds: (orgId: string, memberIds: string[]) => Promise<string[]>;
}

async function database(): Promise<any> {
  const { supabaseAdmin } = await import('../../supabase-admin.ts');
  return supabaseAdmin;
}

async function getAssignedProjectIds(orgId: string, memberId: string): Promise<string[]> {
  const supabase = await database();
  const ids: string[] = [];
  while (true) {
    const { data, error } = await supabase
      .from('projects')
      .select('id, project_members!inner(member_id, team_members!project_members_member_id_fkey!inner(org_id))')
      .eq('org_id', orgId)
      .eq('project_members.member_id', memberId)
      .eq('project_members.team_members.org_id', orgId)
      .order('id')
      .range(ids.length, ids.length + 999);
    if (error) throw new Error('Unable to load tasks');
    ids.push(...(data ?? []).map((project: { id: string }) => project.id));
    if ((data?.length ?? 0) < 1000) return ids;
  }
}

const defaultDependencies: TaskToolDependencies = {
  resolveOrganisation: resolveMcpOrganisation,
  authorizeResource: authorizeMcpResource,
  async listTasks({ orgId, memberId, userRole, limit, offset, projectId, status, assigneeId, dueAfter, dueBefore }) {
    const supabase = await database();
    const assigned = userRole === 'member' ? await getAssignedProjectIds(orgId, memberId) : [];
    const fetchPage = (from: number, to: number) => {
      let query = supabase.from('tasks').select(taskFields, { count: 'exact' }).eq('org_id', orgId);
      if (userRole === 'member') query = query.or(memberTaskFilter(memberId, assigned));
      if (projectId) query = query.eq('project_id', projectId);
      if (status) query = query.eq('status', status);
      if (assigneeId) query = query.eq('assignee_id', assigneeId);
      if (dueAfter) query = query.gte('due_date', dueAfter);
      if (dueBefore) query = query.lte('due_date', dueBefore);
      return query.order('created_at', { ascending: false }).order('id').range(from, to);
    };

    let { data, error, count } = await fetchPage(offset, offset + limit - 1);
    if (error?.code === 'PGRST103') {
      ({ error, count } = await fetchPage(0, 0));
      data = [];
    }
    if (error) throw new Error('Unable to load tasks');
    return { tasks: data ?? [], total: count ?? 0 };
  },
  async getTask(orgId, taskId) {
    const supabase = await database();
    const { data, error } = await supabase
      .from('tasks')
      .select(`${taskFields}, description`)
      .eq('org_id', orgId)
      .eq('id', taskId)
      .maybeSingle();
    if (error) throw new Error('Unable to load task');
    return data;
  },
  async getOrgMemberIds(orgId, memberIds) {
    if (memberIds.length === 0) return [];
    const supabase = await database();
    const { data, error } = await supabase.from('team_members').select('id').eq('org_id', orgId).in('id', memberIds);
    if (error) throw new Error('Unable to load tasks');
    return (data ?? []).map((member: { id: string }) => member.id);
  },
};

function belongsToOrg(row: TaskRow, orgId: string): boolean {
  if (!row.project_id) return true;
  const project = Array.isArray(row.projects) ? row.projects[0] : row.projects;
  return project?.org_id === orgId;
}

function toTask(row: TaskRow, orgMemberIds: Set<string>) {
  return {
    id: row.id,
    title: row.title,
    status: row.status ?? null,
    priority: row.priority ?? null,
    dueDate: row.due_date ?? null,
    projectId: row.project_id ?? null,
    assigneeId: orgMemberIds.has(row.assignee_id) ? row.assignee_id : null,
    createdAt: row.created_at ?? null,
  };
}

export function createTaskToolHandlers(
  context: McpContext,
  dependencies: TaskToolDependencies = defaultDependencies,
) {
  async function findOrgMemberIds(orgId: string, rows: TaskRow[]) {
    const ids = [...new Set(rows.map((row) => row.assignee_id).filter(Boolean))] as string[];
    return new Set(await dependencies.getOrgMemberIds(orgId, ids));
  }

  return {
    async listTasks(input: ListTasksInput) {
      const organisation = await dependencies.resolveOrganisation(context);
      if (input.projectId) await dependencies.authorizeResource(context, 'project', input.projectId, 'read');
      if (input.assigneeId) await dependencies.authorizeResource(context, 'teamMember', input.assigneeId, 'read');
      const result = await dependencies.listTasks({
        ...input,
        orgId: organisation.orgId,
        memberId: organisation.memberId,
        userRole: organisation.userRole,
      });
      const rows = result.tasks.filter((row) => belongsToOrg(row, organisation.orgId));
      const orgMemberIds = await findOrgMemberIds(organisation.orgId, rows);
      return {
        tasks: rows.map((row) => toTask(row, orgMemberIds)),
        total: result.total,
        hasMore: input.offset + input.limit < result.total,
      };
    },
    async getTask({ taskId }: z.output<typeof taskIdInputSchema>) {
      try {
        const { orgId } = await dependencies.authorizeResource(context, 'task', taskId, 'read');
        const row = await dependencies.getTask(orgId, taskId);
        if (!row || !belongsToOrg(row, orgId)) throw new Error('Unable to load task');
        const orgMemberIds = await findOrgMemberIds(orgId, [row]);
        return { task: { ...toTask(row, orgMemberIds), description: row.description ?? null } };
      } catch {
        throw new Error('Task unavailable');
      }
    },
  };
}

function toolResult(value: Record<string, unknown>) {
  return { content: [{ type: 'text' as const, text: JSON.stringify(value) }], structuredContent: value };
}

export function registerTaskTools(
  server: McpServer,
  context: McpContext,
  dependencies?: TaskToolDependencies,
): void {
  const handlers = createTaskToolHandlers(context, dependencies);
  server.registerTool('list_tasks', {
    annotations: { readOnlyHint: true },
    description: 'List tasks, newest first. Team members see tasks assigned to them or in their assigned projects.',
    inputSchema: listTasksInputSchema,
    outputSchema: z.object({ tasks: z.array(taskSchema), total: z.number().int(), hasMore: z.boolean() }),
  }, async (input) => toolResult(await handlers.listTasks(input)));
  server.registerTool('get_task', {
    annotations: { readOnlyHint: true },
    description: 'Get the details of one task.',
    inputSchema: taskIdInputSchema,
    outputSchema: z.object({ task: taskDetailSchema }),
  }, async (input) => toolResult(await handlers.getTask(input)));
}
