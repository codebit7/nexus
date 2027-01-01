import { McpServer } from '@modelcontextprotocol/server';
import type { McpContext } from './context.ts';
import { registerMcpCapabilities } from './registry.ts';
import { registerProjectTools } from './tools/projects.ts';
import { registerTaskTools } from './tools/tasks.ts';
import { registerClientTools } from './tools/clients.ts';
import { registerInvoiceTools } from './tools/invoices.ts';
import { registerTaskWriteTools } from './tools/task-writes.ts';
import { registerMeetingNoteTools } from './tools/meeting-notes.ts';
import { scopedServer } from '../oauth/scoped-server.ts';
import { registerResources } from './resources/index.ts';
import { registerPrompts } from './prompts/index.ts';

export function createMcpServer(context?: McpContext): McpServer {
  const server = new McpServer({
    name: 'nexus',
    version: '0.1.0',
  });
  if (context) {
    registerMcpCapabilities(server, [
            (target) => registerProjectTools(scopedServer(target, context.scopes), context),
      (target) => registerTaskTools(scopedServer(target, context.scopes), context),
      (target) => registerClientTools(scopedServer(target, context.scopes), context),
      (target) => registerInvoiceTools(scopedServer(target, context.scopes), context),
      (target) => registerTaskWriteTools(scopedServer(target, context.scopes), context),
      (target) => registerMeetingNoteTools(scopedServer(target, context.scopes), context),
      (target) => registerResources(target, context),
      (target) => registerPrompts(target, context),
    ]);
  }
  return server;
}
