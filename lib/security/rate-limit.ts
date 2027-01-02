export type Limit = { key: string; max: number; windowSeconds: number };
export type LimitResult = { allowed: boolean; retryAfterSeconds: number };
export type Limiter = (limit: Limit) => Promise<LimitResult>;

/** Database counters, so the limit holds across all server instances. */
export const sharedLimiter: Limiter = async ({ key, max, windowSeconds }) => {
  const { supabaseAdmin } = await import('../supabase-admin.ts');
  const { data, error } = await (supabaseAdmin as any).rpc('check_rate_limit', {
    p_bucket_key: key,
    p_max_hits: max,
    p_window_secs: windowSeconds,
  });
  const row = Array.isArray(data) ? data[0] : data;
  if (error || !row) throw new Error('Rate limit unavailable');
  return { allowed: row.allowed, retryAfterSeconds: row.retry_after_seconds };
};

type Caller = { userId: string; orgId: string; clientId?: string };

const WRITE_TOOLS = new Set(['create_task', 'update_task', 'assign_task']);

/** Limits that one JSON-RPC message counts against. */
export function limitsFor(caller: Caller, tool: string | null): Limit[] {
  const limits: Limit[] = [
    { key: `mcp:user:${caller.userId}`, max: 120, windowSeconds: 60 },
    { key: `mcp:org:${caller.orgId}`, max: 600, windowSeconds: 60 },
  ];
  if (caller.clientId) limits.push({ key: `mcp:client:${caller.clientId}`, max: 120, windowSeconds: 60 });
  if (tool && WRITE_TOOLS.has(tool)) {
    limits.push({ key: `mcp:write:${caller.userId}`, max: 30, windowSeconds: 600 });
  }
  if (tool === 'extract_tasks_from_meeting') {
    limits.push({ key: `mcp:ai:${caller.userId}`, max: 10, windowSeconds: 600 });
  }
  return limits;
}

export const authFailureLimit = (ip: string): Limit => ({ key: `mcp:auth-fail:${ip}`, max: 30, windowSeconds: 300 });
