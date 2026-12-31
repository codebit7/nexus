import { grantRepository, revokeMcpConnection, type McpGrantRepository } from './grants.ts';
import { grantedScopes } from './scopes.ts';

export type McpConnectionRow = {
  clientId: string;
  clientName: string;
  scopes: string[];
  approvedAt: string;
  revokedAt: string | null;
  redirectUri?: string | null;
  lastUsedAt?: string | null;
};

export type McpConnection = {
  clientId: string;
  clientName: string;
  scopes: string[];
  approvedAt: string | null;
  redirectHost: string | null;
  lastUsedAt: string | null;
  /** `unfinished`: blocked or never completed, but something is left to remove. */
  status: 'connected' | 'unfinished';
};

export type ConnectionOwner = { userId: string; orgId: string };

export type ListRows = (owner: ConnectionOwner) => Promise<McpConnectionRow[]>;

export const listGrantRows: ListRows = async ({ userId, orgId }) => {
  const { supabaseAdmin } = await import('../supabase-admin.ts');
  const { data, error } = await (supabaseAdmin as any)
    .from('mcp_grants')
    .select('client_id, client_name, scopes, approved_at, revoked_at, redirect_uri, last_used_at')
    .eq('user_id', userId)
    .eq('org_id', orgId)
    .order('approved_at', { ascending: false });
  if (error) throw new Error('Unable to load connections');
  return (data ?? []).map((row: any) => ({
    clientId: row.client_id,
    clientName: row.client_name,
    scopes: row.scopes,
    approvedAt: row.approved_at,
    revokedAt: row.revoked_at,
    redirectUri: row.redirect_uri,
    lastUsedAt: row.last_used_at,
  }));
};

/** Team members only. Portal clients have no team_members row. */
export function connectionOwner(session: {
  user: { id: string } | null;
  member: { id: string; org_id?: string | null; user_role?: string | null } | null;
}): ConnectionOwner | null {
  const { user, member } = session;
  if (!user || !member?.org_id || member.id !== user.id) return null;
  if (member.user_role !== 'admin' && member.user_role !== 'member') return null;
  return { userId: user.id, orgId: member.org_id };
}

/** Sign-in grants held by Supabase for the signed-in user, or null if they cannot be read. */
async function signInGrants(oauth: any): Promise<any[] | null> {
  try {
    const { data, error } = await oauth.listGrants();
    return error ? null : data ?? [];
  } catch {
    return null;
  }
}

export async function listConnections(
  owner: ConnectionOwner,
  oauth: any,
  listRows: ListRows = listGrantRows,
): Promise<{ connections: McpConnection[]; complete: boolean }> {
  const [rows, grants] = await Promise.all([listRows(owner), signInGrants(oauth)]);
  const signedIn = new Map((grants ?? []).map((grant) => [grant.client.id as string, grant]));
  const connections: McpConnection[] = [];

  for (const row of rows) {
    const hasSignIn = signedIn.delete(row.clientId);
    if (row.revokedAt && !hasSignIn && grants) continue;
    connections.push({
      clientId: row.clientId,
      clientName: row.clientName,
      scopes: row.revokedAt ? [] : row.scopes,
      approvedAt: row.approvedAt,
      redirectHost: redirectHost(row.redirectUri),
      lastUsedAt: row.lastUsedAt ?? null,
      status: !row.revokedAt && (hasSignIn || !grants) ? 'connected' : 'unfinished',
    });
  }

  // Signed in at Supabase without a Nexus grant: no MCP access, but it can be cleared.
  for (const grant of signedIn.values()) {
    connections.push({
      clientId: grant.client.id,
      clientName: grant.client.name || 'Unnamed application',
      scopes: [],
      approvedAt: grant.granted_at ?? null,
      redirectHost: null,
      lastUsedAt: null,
      status: 'unfinished',
    });
  }

  return { connections, complete: grants !== null };
}

export async function disconnect(
  owner: ConnectionOwner,
  oauth: any,
  clientId: string,
  listRows: ListRows = listGrantRows,
  repository: McpGrantRepository = grantRepository,
): Promise<void> {
  const [rows, grants] = await Promise.all([listRows(owner), signInGrants(oauth)]);
  const hasRow = rows.some((row) => row.clientId === clientId);
  const hasSignIn = grants === null ? hasRow : grants.some((grant) => grant.client.id === clientId);

  if (hasRow && hasSignIn) return revokeMcpConnection(oauth, owner.userId, clientId, repository);
  if (hasRow) {
    if (!await repository.revoke(owner.userId, clientId)) throw new Error('Connection not found');
    return;
  }
  if (!hasSignIn) throw new Error('Connection not found');
  const { error } = await oauth.revokeGrant({ clientId });
  if (error) throw new Error('Sign-in revocation failed. Try again.');
}

/** Where the app receives the sign-in. Unlike its name, this is what was actually registered. */
export function redirectHost(uri: string | null | undefined): string | null {
  if (!uri) return null;
  try {
    const url = new URL(uri);
    return url.host || url.protocol;
  } catch {
    return null;
  }
}

export function relativeTime(iso: string | null, now = Date.now()): string | null {
  if (!iso) return null;
  const minutes = Math.floor((now - Date.parse(iso)) / 60_000);
  if (!(minutes >= 5)) return 'just now';
  if (minutes < 60) return `${minutes} minutes ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return hours === 1 ? '1 hour ago' : `${hours} hours ago`;
  const days = Math.floor(hours / 24);
  return days === 1 ? '1 day ago' : `${days} days ago`;
}

export type SetScopes = (owner: ConnectionOwner, clientId: string, scopes: string[]) => Promise<boolean>;

const writeScopes: SetScopes = async ({ userId, orgId }, clientId, scopes) => {
  const { supabaseAdmin } = await import('../supabase-admin.ts');
  const { data, error } = await (supabaseAdmin as any)
    .from('mcp_grants')
    .update({ scopes })
    .eq('user_id', userId)
    .eq('org_id', orgId)
    .eq('client_id', clientId)
    .is('revoked_at', null)
    .select('client_id');
  if (error) throw new Error('Permissions could not be saved.');
  return Boolean(data?.length);
};

/** Applies from the next MCP request. `approved_at` stays, so existing tokens keep working. */
export async function updatePermissions(
  owner: ConnectionOwner,
  clientId: string,
  requested: readonly unknown[],
  setScopes: SetScopes = writeScopes,
): Promise<void> {
  if (!await setScopes(owner, clientId, grantedScopes(requested))) throw new Error('Connection not found');
}
