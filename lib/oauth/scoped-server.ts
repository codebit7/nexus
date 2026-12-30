import type { McpServer } from '@modelcontextprotocol/server';
import { isToolAllowed } from './scopes.ts';

/** Tools outside the granted scopes are never registered, so they cannot be listed or called. */
export function scopedServer(server: McpServer, scopes: readonly string[] | undefined): McpServer {
  if (!scopes) return server;
  return {
    registerTool: (name: string, config: any, handler: any) =>
      isToolAllowed(name, scopes) ? server.registerTool(name, config, handler) : undefined,
  } as unknown as McpServer;
}
