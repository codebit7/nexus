import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/server';
import type { McpContext } from '../context.ts';
import { authorizeMcpResource } from '../../security/authorize-resource.ts';
import { resolveMcpOrganisation } from '../../security/resolve-organisation.ts';
import { requireMcpPermission } from '../../security/permissions.ts';
import { identifierSchema } from '../schemas.ts';
import { addAssigneeToProject, landingStatus, taskStatusError } from '../../application/tasks/write-rules.ts';

const writeFields = 'id, title, description, status, priority, due_date, project_id, assignee_id';

const titleSchema = z.string().trim().min(1).max(200).describe('Task title (1-200 characters).');
const descriptionSchema = z.string().trim().max(5000).describe('Task description (up to 5000 characters).');
const statusSchema = z.string().trim().min(1).max(64).describe('Status slug such as "todo", "in_progress" or "done".');
const prioritySchema = z.enum(['urgent', 'high', 'normal', 'low']);
const dueDateSchema = z.iso.date().describe('Due date (YYYY-MM-DD).');

export const createTaskInputSchema = z.object({
  title: titleSchema,
  description: descriptionSchema.optional(),
  projectId: identifierSchema.optional().describe('Project for the task. Required for team members.'),
  assigneeId: identifierSchema.optional().describe('Team member to assign. Members can only assign themselves.'),
  status: statusSchema.optional(),
  priority: prioritySchema.optional(),
  dueDate: dueDateSchema.optional(),
  requestId: z.uuid().optional().describe('A new UUID. Reuse it when retrying so the task is not created twice.'),
}).strict();

export const updateTaskInputSchema = z.object({
  taskId: identifierSchema,
  title: titleSchema.optional(),
  description: descriptionSchema.nullable().optional(),
  status: statusSchema.optional(),
  priority: prioritySchema.nullable().optional(),
  dueDate: dueDateSchema.nullable().optional(),
}).strict().refine(({ taskId, ...changes }) => Object.values(changes).some((value) => value !== undefined), {
  message: 'Give at least one field to change',
});

export const assignTaskInputSchema = z.object({
  taskId: identifierSchema,
  assigneeId: identifierSchema.nullable().describe('Team member to assign, or null to unassign.'),
}).strict();

type TaskRow = Record<string, any>;

export interface TaskWriteDependencies {
  resolveOrganisation: typeof resolveMcpOrganisation;
  authorizeResource: typeof authorizeMcpResource;
  statusError: (orgId: string, status: string, projectId: string | null) => Promise<string | null>;
  landingStatus: (orgId: string, projectId: string | null) => Promise<string>;
  insertTask: (values: TaskRow) => Promise<{ row: TaskRow | null; duplicate: boolean }>;
  findTask: (orgId: string, taskId: string) => Promise<TaskRow | null>;
  updateTask: (orgId: string, taskId: string, values: TaskRow, onlyAssigneeId?: string) => Promise<TaskRow | null>;
  addAssigneeToProject: (orgId: string, projectId: string, memberId: string) => Promise<boolean>;
}

async function database(): Promise<any> {
  const { supabaseAdmin } = await import('../../supabase-admin.ts');
  return supabaseAdmin;
}

const defaultDependencies: TaskWriteDependencies = {
  resolveOrganisation: resolveMcpOrganisation,
  authorizeResource: authorizeMcpResource,
  async statusError(orgId, status, projectId) {
    return taskStatusError(await database(), orgId, status, projectId);
  },
  async landingStatus(orgId, projectId) {
    return landingStatus(await database(), orgId, projectId);
  },
  async insertTask(values) {
    const supabase = await database();
    const { data, error } = await supabase.from('tasks').insert(values).select(writeFields).single();
    if (error?.code === '23505') return { row: null, duplicate: true };
    if (error) throw new Error('Insert failed');
    return { row: data, duplicate: false };
  },
  async findTask(orgId, taskId) {
    const supabase = await database();
    const { data, error } = await supabase
      .from('tasks').select(writeFields).eq('org_id', orgId).eq('id', taskId).maybeSingle();
    if (error) throw new Error('Lookup failed');
    return data;
  },
  async updateTask(orgId, taskId, values, onlyAssigneeId) {
    const supabase = await database();
    let query = supabase.from('tasks').update(values).eq('org_id', orgId).eq('id', taskId);
    if (onlyAssigneeId) query = query.eq('assignee_id', onlyAssigneeId);
    const { data, error } = await query.select(writeFields).maybeSingle();
    if (error) throw new Error('Update failed');
    return data;
  },
  async addAssigneeToProject(orgId, projectId, memberId) {
    return addAssigneeToProject(await database(), orgId, projectId, memberId);
  },
};

/** Errors whose message is safe to show to the MCP client. */
class TaskWriteError extends Error {}

async function safely<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (error) {
    if (error instanceof TaskWriteError) throw error;
    if (error instanceof Error && error.name === 'McpAuthorizationError') throw new Error('Not authorized');
    throw new Error('Task could not be saved');
  }
}

export function createTaskWriteHandlers(
  context: McpContext,
  dependencies: TaskWriteDependencies = defaultDependencies,
) {
  async function result(orgId: string, row: TaskRow, assignedNow: boolean) {
    const added = !assignedNow || !row.project_id || !row.assignee_id
      || await dependencies.addAssigneeToProject(orgId, row.project_id, row.assignee_id);
    return {
      task: {
        id: row.id as string,
        title: row.title as string,
        description: (row.description ?? null) as string | null,
        status: (row.status ?? null) as string | null,
        priority: (row.priority ?? null) as string | null,
        dueDate: (row.due_date ?? null) as string | null,
        projectId: (row.project_id ?? null) as string | null,
        assigneeId: (row.assignee_id ?? null) as string | null,
      },
      ...(added ? {} : { warning: 'Task saved, but the assignee could not be added to the project.' }),
    };
  }

  async function checkStatus(orgId: string, status: string, projectId: string | null) {
    const problem = await dependencies.statusError(orgId, status, projectId);
    if (problem) throw new TaskWriteError(problem);
  }

  return {
    createTask: (input: z.output<typeof createTaskInputSchema>) => safely(async () => {
      const organisation = await dependencies.resolveOrganisation(context);
      requireMcpPermission(organisation, 'task', 'create');
      const { orgId, memberId } = organisation;
      if (organisation.userRole === 'member') {
        if (!input.projectId) throw new TaskWriteError('Team members must choose an assigned project');
        if (input.assigneeId && input.assigneeId !== memberId) {
          throw new TaskWriteError('Only admins can assign tasks to other people');
        }
      }
      if (input.projectId) await dependencies.authorizeResource(context, 'project', input.projectId, 'read');
      if (input.assigneeId) await dependencies.authorizeResource(context, 'teamMember', input.assigneeId, 'read');

      const projectId = input.projectId ?? null;
      if (input.status) await checkStatus(orgId, input.status, projectId);
      const values = {
        ...(input.requestId ? { id: input.requestId } : {}),
        org_id: orgId,
        title: input.title,
        description: input.description ?? null,
        project_id: projectId,
        assignee_id: input.assigneeId ?? null,
        status: input.status ?? await dependencies.landingStatus(orgId, projectId),
        priority: input.priority ?? 'normal',
        due_date: input.dueDate ?? null,
      };

      const { row, duplicate } = await dependencies.insertTask(values);
      if (duplicate) {
        const existing = input.requestId ? await dependencies.findTask(orgId, input.requestId) : null;
        if (!existing || existing.title !== values.title || existing.project_id !== values.project_id
          || existing.assignee_id !== values.assignee_id) {
          throw new TaskWriteError('requestId was already used. Send a new one');
        }
        return result(orgId, existing, true);
      }
      return result(orgId, row!, true);
    }),

    updateTask: ({ taskId, ...changes }: z.output<typeof updateTaskInputSchema>) => safely(async () => {
      const organisation = await dependencies.resolveOrganisation(context);
      const { orgId, memberId } = organisation;
      const isMember = organisation.userRole === 'member';
      await dependencies.authorizeResource(context, 'task', taskId, 'update');
      if (isMember && Object.entries(changes).some(([key, value]) => key !== 'status' && value !== undefined)) {
        throw new TaskWriteError('Team members can only change the status of their tasks');
      }
      if (changes.status) {
        const task = await dependencies.findTask(orgId, taskId);
        if (!task) throw new TaskWriteError('Task unavailable');
        await checkStatus(orgId, changes.status, task.project_id ?? null);
      }
      const values = Object.fromEntries(Object.entries({
        title: changes.title,
        description: changes.description,
        status: changes.status,
        priority: changes.priority,
        due_date: changes.dueDate,
      }).filter(([, value]) => value !== undefined));
      const row = await dependencies.updateTask(orgId, taskId, values, isMember ? memberId : undefined);
      if (!row) throw new TaskWriteError('Task unavailable');
      return result(orgId, row, false);
    }),

    assignTask: ({ taskId, assigneeId }: z.output<typeof assignTaskInputSchema>) => safely(async () => {
      const organisation = await dependencies.resolveOrganisation(context);
      const { orgId } = organisation;
      if (organisation.userRole !== 'admin') throw new TaskWriteError('Only admins can assign tasks');
      await dependencies.authorizeResource(context, 'task', taskId, 'update');
      if (assigneeId) await dependencies.authorizeResource(context, 'teamMember', assigneeId, 'read');
      const row = await dependencies.updateTask(orgId, taskId, { assignee_id: assigneeId });
      if (!row) throw new TaskWriteError('Task unavailable');
      return result(orgId, row, true);
    }),
  };
}

const writeOutputSchema = z.object({
  task: z.object({
    id: z.string(), title: z.string(), description: z.string().nullable(), status: z.string().nullable(),
    priority: z.string().nullable(), dueDate: z.string().nullable(), projectId: z.string().nullable(),
    assigneeId: z.string().nullable(),
  }),
  warning: z.string().optional(),
});

function toolResult(value: Record<string, unknown>) {
  return { content: [{ type: 'text' as const, text: JSON.stringify(value) }], structuredContent: value };
}

export function registerTaskWriteTools(
  server: McpServer,
  context: McpContext,
  dependencies?: TaskWriteDependencies,
): void {
  const handlers = createTaskWriteHandlers(context, dependencies);
  server.registerTool('create_task', {
    annotations: { readOnlyHint: false, destructiveHint: false },
    description: 'Create a new task. Confirm the details with the user first.',
    inputSchema: createTaskInputSchema,
    outputSchema: writeOutputSchema,
  }, async (input) => toolResult(await handlers.createTask(input)));
  server.registerTool('update_task', {
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true },
    description: 'Change fields of an existing task. Team members can only change status on their own tasks.',
    inputSchema: updateTaskInputSchema,
    outputSchema: writeOutputSchema,
  }, async (input) => toolResult(await handlers.updateTask(input)));
  server.registerTool('assign_task', {
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true },
    description: 'Assign or unassign a task (admins only). The assignee is added to the task project.',
    inputSchema: assignTaskInputSchema,
    outputSchema: writeOutputSchema,
  }, async (input) => toolResult(await handlers.assignTask(input)));
}