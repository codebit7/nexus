import type { McpServer } from '@modelcontextprotocol/server';
import type { McpContext } from '../context.ts';
import type { ProjectToolDependencies } from '../tools/projects.ts';
import type { TaskToolDependencies } from '../tools/tasks.ts';
import { registerProjectResources } from './projects.ts';
import { registerTaskResources } from './tasks.ts';
import { registerTeamResources, type TeamResourceDependencies } from './team.ts';

export type ResourceDependencies = {
  projects?: ProjectToolDependencies;
  tasks?: TaskToolDependencies;
  team?: TeamResourceDependencies;
};

export function registerResources(server: McpServer, context: McpContext, dependencies: ResourceDependencies = {}): void {
  if (context.scopes && !context.scopes.includes('mcp:read')) return;
  registerProjectResources(server, context, dependencies.projects);
  registerTaskResources(server, context, dependencies.tasks);
  registerTeamResources(server, context, dependencies.team);
}
