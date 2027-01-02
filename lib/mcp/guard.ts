import { readRequestBody } from '@modelcontextprotocol/server';
import { McpAuthenticationError, resolveMcpContext, type McpContext } from './context.ts';
import { mcpLogger } from './logging.ts';
import { createMcpServer } from './server.ts';
import { createMcpRequestHandler } from './transport.ts';
import { writeAudit, type AuditWriter } from '../security/audit-log.ts';
import { authFailureLimit, limitsFor, sharedLimiter, type Limiter } from '../security/rate-limit.ts';

const MAX_BODY = 64 * 1024;
const MAX_BATCH = 20;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Changes, AI use and billing, client or meeting data. Ordinary reads are not recorded.
const AUDITED_TOOLS = new Set([
  'create_task', 'update_task', 'assign_task', 'extract_tasks_from_meeting',
  'list_invoices', 'get_invoice', 'list_clients', 'get_client', 'get_meeting_notes',
]);
const RECORD_ARGUMENTS = ['taskId', 'invoiceId', 'clientId', 'meetingNoteId', 'noteId', 'projectId'];

type Message = { id?: unknown; method?: unknown; params?: { name?: unknown; arguments?: Record<string, unknown> } };

export type GuardDependencies = {
  resolveContext: (request: Request) => Promise<McpContext>;
  serverFactory: typeof createMcpServer;
  limit: Limiter;
  audit: AuditWriter;
};

const toolOf = (message: Message) =>
  message?.method === 'tools/call' && typeof message.params?.name === 'string' ? message.params.name : null;

function recordId(message: Message): string | null {
  for (const name of RECORD_ARGUMENTS) {
    const value = message.params?.arguments?.[name];
    if (typeof value === 'string' && UUID.test(value)) return value;
  }
  return null;
}

async function readMessages(request: Request): Promise<Message[]> {
  if (request.method !== 'POST') return [];
  const body = await readRequestBody(request.clone(), MAX_BODY);
  if (body.tooLarge) return [];
  try {
    const parsed = JSON.parse(body.text);
    return (Array.isArray(parsed) ? parsed : [parsed]).filter((item) => item && typeof item === 'object');
  } catch {
    return [];
  }
}

function refuse(status: 429 | 503, message: string, id: unknown, retryAfter?: number): Response {
  return Response.json(
    { jsonrpc: '2.0', id: id ?? null, error: { code: status === 429 ? -32029 : -32603, message } },
    { status, headers: retryAfter ? { 'retry-after': String(retryAfter) } : {} },
  );
}

const clientIp = (request: Request) =>
  request.headers.get('x-forwarded-for')?.split(',')[0].trim().slice(0, 64) || 'unknown';

export function createGuardedMcpHandler(overrides: Partial<GuardDependencies> = {}) {
  const { resolveContext, serverFactory, limit, audit }: GuardDependencies = {
    resolveContext: resolveMcpContext,
    serverFactory: createMcpServer,
    limit: sharedLimiter,
    audit: writeAudit,
    ...overrides,
  };

  return async function guardedMcpRequest(request: Request): Promise<Response> {
    if (!['GET', 'POST', 'DELETE'].includes(request.method)) {
      return createMcpRequestHandler(serverFactory, resolveContext)(request);
    }

    let context: McpContext;
    try {
      context = await resolveContext(request);
    } catch (error) {
      if (error instanceof McpAuthenticationError) {
        mcpLogger.warn({ event: 'authFailed' });
        // A broken limiter must not turn "unauthorized" into something else.
        const result = await limit(authFailureLimit(clientIp(request))).catch(() => null);
        if (result && !result.allowed) return refuse(429, 'Too many attempts', null, result.retryAfterSeconds);
      }
      // The inner handler builds the usual 401, 403 or 500 response.
      return createMcpRequestHandler(serverFactory, async () => { throw error; })(request);
    }

    const messages = await readMessages(request);
    if (messages.length > MAX_BATCH) return new Response(null, { status: 413 });

    const caller = { orgId: context.orgId, userId: context.userId, clientId: context.clientId };
    try {
      for (const message of messages.length ? messages : [{} as Message]) {
        const tool = toolOf(message);
        for (const rule of limitsFor(caller, tool)) {
          const result = await limit(rule);
          if (result.allowed) continue;
          mcpLogger.warn({ event: 'rateLimited' });
          // One audit entry per window, so a flood cannot fill the table.
          const first = await limit({ key: `audit:${rule.key}`, max: 1, windowSeconds: rule.windowSeconds });
          if (first.allowed) await audit({ ...caller, action: 'request.rate_limited', outcome: 'blocked' });
          return refuse(429, 'Rate limit exceeded', message.id, result.retryAfterSeconds);
        }
      }
    } catch {
      return refuse(503, 'Service temporarily unavailable', messages[0]?.id);
    }

    const response = await createMcpRequestHandler(serverFactory, async () => context)(request);

    const audited = messages.filter((message) => AUDITED_TOOLS.has(toolOf(message) ?? ''));
    if (audited.length && response.ok) {
      const payload = await response.clone().json().catch(() => null);
      const replies: any[] = Array.isArray(payload) ? payload : [payload];
      for (const message of audited) {
        const reply = replies.find((item) => item && item.id === message.id);
        if (!reply) continue;
        await audit({
          ...caller,
          action: `tool.${toolOf(message)}`,
          outcome: reply.error || reply.result?.isError ? 'failure' : 'success',
          recordId: recordId(message),
        });
      }
    }
    return response;
  };
}

export const handleMcpRequest = createGuardedMcpHandler();
