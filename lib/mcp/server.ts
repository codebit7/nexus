import { McpServer } from '@modelcontextprotocol/server';

export function createMcpServer(): McpServer {
  return new McpServer({
    name: 'nexus',
    version: '0.1.0',
  });
}
