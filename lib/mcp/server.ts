import { McpServer } from '@modelcontextprotocol/server';
import type { McpContext } from './context.ts';
import { registerMcpCapabilities } from './registry.ts';
import { registerProjectTools } from './tools/projects.ts';

export function createMcpServer(context?: McpContext): McpServer {
  const server = new McpServer({
    name: 'nexus',
    version: '0.1.0',
  });
  if (context) {
    registerMcpCapabilities(server, [(target) => registerProjectTools(target, context)]);
  }
  return server;
}