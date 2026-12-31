import { McpServer } from '@modelcontextprotocol/server';
import type { McpContext } from './context.ts';
import { registerMcpCapabilities } from './registry.ts';
import { registerProjectTools } from './tools/projects.ts';
import { registerTaskTools } from './tools/tasks.ts';
import { registerClientTools } from './tools/clients.ts';
import { registerInvoiceTools } from './tools/invoices.ts';
import { registerTaskWriteTools } from './tools/task-writes.ts';
import { registerMeetingNoteTools } from './tools/meeting-notes.ts';

export function createMcpServer(context?: McpContext): McpServer {
  const server = new McpServer({
    name: 'nexus',
    version: '0.1.0',
  });
  if (context) {
    registerMcpCapabilities(server, [
      (target) => registerProjectTools(target, context),
      (target) => registerTaskTools(target, context),
      (target) => registerClientTools(target, context),
      (target) => registerInvoiceTools(target, context),
      (target) => registerTaskWriteTools(target, context),
      (target) => registerMeetingNoteTools(target, context),
    ]);
  }
  return server;
}
