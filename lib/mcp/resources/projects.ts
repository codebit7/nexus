import type { McpServer } from '@modelcontextprotocol/server';
import type { McpContext } from '../context.ts';
import { createProjectToolHandlers, type ProjectToolDependencies } from '../tools/projects.ts';
import { registerCollection, registerItem } from './shared.ts';

export function registerProjectResources(
  server: McpServer,
  context: McpContext,
  dependencies?: ProjectToolDependencies,
): void {
  const handlers = createProjectToolHandlers(context, dependencies);
  registerCollection(server, 'projects', 'nexus://projects',
    'The 50 newest projects you can see.',
    () => handlers.listProjects({ limit: 50, offset: 0 }));
  registerItem(server, 'project', 'nexus://projects/{id}',
    'One project with its task progress.',
    async (projectId) => {
      const { project } = await handlers.getProject({ projectId });
      const { totalTasks, completedTasks, progressPercent } = await handlers.getProjectProgress({ projectId });
      return { project, progress: { totalTasks, completedTasks, progressPercent } };
    });
}
