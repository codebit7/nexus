import type { ConnectionOwner } from '../oauth/connections.ts';

export const PAGE_SIZE = 50;
export const RANGES = { '1': 'Last 24 hours', '7': 'Last 7 days', '30': 'Last 30 days', '90': 'Last 90 days' };
export const OUTCOMES = { success: 'Success', failure: 'Failed', blocked: 'Blocked' };

export type Outcome = keyof typeof OUTCOMES;
export type Viewer = ConnectionOwner & { isAdmin: boolean };

export type ActivityFilters = {
  days: keyof typeof RANGES;
  app: string | null;
  person: string | null;
  result: Outcome | null;
  page: number;
};

export type ActivityQuery = {
  orgId: string;
  userId: string | null;
  clientId: string | null;
  outcome: Outcome | null;
  since: string;
  offset: number;
  limit: number;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const text = (value: unknown) => (typeof value === 'string' && value.length <= 200 ? value : '');

export function parseFilters(params: Record<string, unknown>): ActivityFilters {
  const days = text(params.days);
  const result = text(params.result);
  const person = text(params.person);
  const page = Number(text(params.page));
  return {
    days: days in RANGES ? days as ActivityFilters['days'] : '7',
    app: text(params.app) || null,
    person: UUID.test(person) ? person : null,
    result: Object.hasOwn(OUTCOMES, result) ? result as Outcome : null,
    page: Number.isInteger(page) && page > 0 && page <= 10_000 ? page : 1,
  };
}

/** Members are always limited to themselves, whatever the address bar says. */
export function buildQuery(viewer: Viewer, filters: ActivityFilters, now = Date.now()): ActivityQuery {
  return {
    orgId: viewer.orgId,
    userId: viewer.isAdmin ? filters.person : viewer.userId,
    clientId: filters.app,
    outcome: filters.result,
    since: new Date(now - Number(filters.days) * 86_400_000).toISOString(),
    offset: (filters.page - 1) * PAGE_SIZE,
    limit: PAGE_SIZE,
  };
}

const ACTIONS: Record<string, { label: string; record?: 'tasks' | 'invoices' | 'clients' | 'notes' | 'projects' }> = {
  'tool.create_task': { label: 'Created a task', record: 'projects' },
  'tool.update_task': { label: 'Updated a task', record: 'tasks' },
  'tool.assign_task': { label: 'Assigned a task', record: 'tasks' },
  'tool.extract_tasks_from_meeting': { label: 'Extracted tasks from meeting text', record: 'notes' },
  'tool.list_invoices': { label: 'Viewed the invoice list', record: 'clients' },
  'tool.get_invoice': { label: 'Viewed an invoice', record: 'invoices' },
  'tool.list_clients': { label: 'Viewed the client list' },
  'tool.get_client': { label: 'Viewed a client', record: 'clients' },
  'tool.get_meeting_notes': { label: 'Read meeting notes', record: 'notes' },
  'connection.approved': { label: 'Approved a connection' },
  'connection.revoked': { label: 'Revoked a connection' },
  'connection.permissions_changed': { label: 'Changed permissions' },
  'consent.denied': { label: 'Denied a connection request' },
  'request.rate_limited': { label: 'Hit a rate limit' },
};

export const describeAction = (action: string) =>
  Object.hasOwn(ACTIONS, action) ? ACTIONS[action] : { label: 'Other activity', record: undefined };

export type ActivityRow = {
  id: number;
  createdAt: string;
  userId: string;
  clientId: string | null;
  action: string;
  outcome: Outcome;
  recordId: string | null;
};

export type ActivityEntry = {
  id: number;
  createdAt: string;
  person: string;
  app: string;
  label: string;
  outcome: Outcome;
  recordPath: string | null;
};

export interface ActivitySource {
  rows: (query: ActivityQuery) => Promise<{ rows: ActivityRow[]; total: number }>;
  people: (orgId: string) => Promise<{ id: string; name: string }[]>;
  apps: (orgId: string, userId: string | null) => Promise<{ clientId: string; name: string }[]>;
}

async function admin(): Promise<any> {
  const { supabaseAdmin } = await import('../supabase-admin.ts');
  return supabaseAdmin as any;
}

const databaseSource: ActivitySource = {
  async rows(query) {
    let request = (await admin()).from('mcp_audit_log')
      .select('id, created_at, user_id, client_id, action, outcome, record_id', { count: 'exact' })
      .eq('org_id', query.orgId)
      .gte('created_at', query.since);
    if (query.userId) request = request.eq('user_id', query.userId);
    if (query.clientId) request = request.eq('client_id', query.clientId);
    if (query.outcome) request = request.eq('outcome', query.outcome);
    const { data, error, count } = await request
      .order('created_at', { ascending: false })
      .order('id', { ascending: false })
      .range(query.offset, query.offset + query.limit - 1);
    // A page past the end is empty, not a failure.
    if (error?.code === 'PGRST103') return { rows: [], total: 0 };
    if (error) throw new Error('Unable to load activity');
    return {
      total: count ?? 0,
      rows: (data ?? []).map((row: any) => ({
        id: row.id, createdAt: row.created_at, userId: row.user_id, clientId: row.client_id,
        action: row.action, outcome: row.outcome, recordId: row.record_id,
      })),
    };
  },
  async people(orgId) {
    const { data, error } = await (await admin()).from('team_members')
      .select('id, name').eq('org_id', orgId).order('name');
    if (error) throw new Error('Unable to load people');
    return data ?? [];
  },
  async apps(orgId, userId) {
    let request = (await admin()).from('mcp_grants').select('client_id, client_name').eq('org_id', orgId);
    if (userId) request = request.eq('user_id', userId);
    const { data, error } = await request.order('client_name');
    if (error) throw new Error('Unable to load apps');
    return (data ?? []).map((row: any) => ({ clientId: row.client_id, name: row.client_name }));
  },
};

export async function loadActivity(viewer: Viewer, filters: ActivityFilters, source: ActivitySource = databaseSource) {
  const [{ rows, total }, people, apps] = await Promise.all([
    source.rows(buildQuery(viewer, filters)),
    source.people(viewer.orgId),
    source.apps(viewer.orgId, viewer.isAdmin ? null : viewer.userId),
  ]);
  const peopleById = new Map(people.map((person) => [person.id, person.name]));
  const appsById = new Map(apps.map((app) => [app.clientId, app.name]));

  const entries: ActivityEntry[] = rows.map((row) => {
    const action = describeAction(row.action);
    return {
      id: row.id,
      createdAt: row.createdAt,
      person: peopleById.get(row.userId) ?? 'Former member',
      app: (row.clientId && appsById.get(row.clientId)) || 'Unknown app',
      label: action.label,
      outcome: row.outcome,
      recordPath: action.record && row.recordId ? `${action.record}/${row.recordId}` : null,
    };
  });

  return {
    entries,
    total,
    // Several people can hold a grant for one client ID: list it once.
    apps: apps.filter((app, index) => apps.findIndex((other) => other.clientId === app.clientId) === index),
    people: viewer.isAdmin ? people : [],
  };
}
