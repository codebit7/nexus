import type { McpContext } from '../../mcp/context.ts';
import { createProjectToolHandlers, type ProjectToolDependencies } from '../../mcp/tools/projects.ts';
import { createTaskToolHandlers, type TaskToolDependencies } from '../../mcp/tools/tasks.ts';

const SAMPLE = 100;
const LISTED = 50;
const DONE = 'done';

export type WorkflowDependencies = {
  projects?: ProjectToolDependencies;
  tasks?: TaskToolDependencies;
  now?: () => Date;
};

const addDays = (date: string, days: number) =>
  new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);

type Task = { title: string; status: string | null; priority: string | null; dueDate: string | null; assigneeId: string | null };

const brief = (task: Task) => ({
  title: task.title.slice(0, 200),
  status: task.status,
  priority: task.priority,
  dueDate: task.dueDate,
  assigned: task.assigneeId !== null,
});

function page(tasks: Task[], total: number) {
  const listed = tasks.slice(0, LISTED).map(brief);
  return { tasks: listed, totalMatching: total, truncated: total > listed.length };
}

/** Read-only. Every record comes through the same authorization as the read tools. */
export function createProjectWorkflows(context: McpContext, dependencies: WorkflowDependencies = {}) {
  const projects = createProjectToolHandlers(context, dependencies.projects);
  const tasks = createTaskToolHandlers(context, dependencies.tasks);
  const today = () => (dependencies.now?.() ?? new Date()).toISOString().slice(0, 10);

  async function overview(projectId: string) {
    const { project } = await projects.getProject({ projectId });
    const { totalTasks, completedTasks, progressPercent } = await projects.getProjectProgress({ projectId });
    const result = await tasks.listTasks({ projectId, limit: SAMPLE, offset: 0 });
    return {
      project: { name: project.name.slice(0, 200), status: project.status, deadline: project.deadline },
      progress: { totalTasks, completedTasks, progressPercent },
      sample: result.tasks as Task[],
      total: result.total,
    };
  }

  return {
    async summary(projectId: string) {
      const { sample, total, ...data } = await overview(projectId);
      return { asOf: today(), ...data, ...page(sample, total) };
    },
    async planning(projectId: string) {
      const { sample, total, ...data } = await overview(projectId);
      const open = sample.filter((task) => task.status !== DONE);
      return {
        asOf: today(),
        ...data,
        openTasks: open.slice(0, LISTED).map(brief),
        truncated: total > sample.length || open.length > LISTED,
      };
    },
    async risks(projectId: string) {
      const { sample, total, ...data } = await overview(projectId);
      const date = today();
      const open = sample.filter((task) => task.status !== DONE);
      const overdue = open.filter((task) => task.dueDate && task.dueDate < date);
      return {
        asOf: date,
        ...data,
        indicators: {
          overdueOpenTasks: overdue.length,
          unassignedOpenTasks: open.filter((task) => !task.assigneeId).length,
          openTasksWithoutDueDate: open.filter((task) => !task.dueDate).length,
          tasksExamined: sample.length,
          tasksInProject: total,
        },
        overdueTasks: overdue.slice(0, LISTED).map(brief),
      };
    },
    async weekly(projectId?: string, weekEnding?: string) {
      const end = weekEnding ?? today();
      const project = projectId ? (await projects.getProject({ projectId })).project : null;
      const due = async (dueAfter: string, dueBefore: string) => {
        const result = await tasks.listTasks({ projectId, dueAfter, dueBefore, limit: LISTED, offset: 0 });
        return page(result.tasks as Task[], result.total);
      };
      return {
        scope: project ? project.name.slice(0, 200) : 'All tasks visible to you',
        week: { from: addDays(end, -6), to: end },
        dueThisWeek: await due(addDays(end, -6), end),
        dueNextWeek: await due(addDays(end, 1), addDays(end, 7)),
        statusNote: 'Statuses are current. Nexus does not record when a task was completed.',
      };
    },
  };
}
