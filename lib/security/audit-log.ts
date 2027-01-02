import { mcpLogger } from '../mcp/logging.ts';

export type AuditEvent = {
  orgId: string;
  userId: string;
  clientId?: string | null;
  action: string;
  outcome: 'success' | 'failure' | 'blocked';
  recordId?: string | null;
};

export type AuditWriter = (event: AuditEvent) => Promise<void>;

/** Never throws: a logging failure must not undo or hide a completed action. */
export const writeAudit: AuditWriter = async (event) => {
  try {
    const { supabaseAdmin } = await import('../supabase-admin.ts');
    const { error } = await (supabaseAdmin as any).from('mcp_audit_log').insert({
      org_id: event.orgId,
      user_id: event.userId,
      client_id: event.clientId ?? null,
      action: event.action,
      outcome: event.outcome,
      record_id: event.recordId ?? null,
    });
    if (error) mcpLogger.error({ event: 'auditWriteFailed' });
  } catch {
    mcpLogger.error({ event: 'auditWriteFailed' });
  }
};
