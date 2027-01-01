import type { McpServer } from '@modelcontextprotocol/server';
import type { McpContext } from '../context.ts';
import { createTaskToolHandlers, type TaskToolDependencies } from '../tools/tasks.ts';
import { registerCollection, registerItem } from './shared.ts';

const MAX_DESCRIPTION = 5000;

export function registerTaskResources(
  server: McpServer,
  context: McpContext,
  dependencies?: TaskToolDependencies,
): void {
  const handlers = createTaskToolHandlers(context, dependencies);
  registerCollection(server, 'tasks', 'nexus://tasks',
    'The 50 newest tasks you can see.',
    () => handlers.listTasks({ limit: 50, offset: 0 }));
  registerItem(server, 'task', 'nexus://tasks/{id}', 'One task with its description.', async (taskId) => {
    const { task } = await handlers.getTask({ taskId });
    const description = task.description as string | null;
    return {
      task: { ...task, description: description?.slice(0, MAX_DESCRIPTION) ?? null },
      descriptionTruncated: (description?.length ?? 0) > MAX_DESCRIPTION,
    };
  });
}
