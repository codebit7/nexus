import type { McpScope } from './scopes.ts';

export type McpGrant = {
  orgId: string;
  resource: string;
  scopes: string[];
  approvedAt: string;
  revokedAt: string | null;
};

export type NewMcpGrant = {
  userId: string;
  clientId: string;
  clientName: string;
  orgId: string;
  resource: string;
  scopes: McpScope[];
  redirectUri?: string | null;
};

export interface McpGrantRepository {
  find(userId: string, clientId: string): Promise<McpGrant | null>;
  save(grant: NewMcpGrant): Promise<void>;
  revoke(userId: string, clientId: string): Promise<boolean>;
  markUsed?(userId: string, clientId: string): Promise<void>;
}

async function grantsTable(): Promise<any> {
  const { supabaseAdmin } = await import('../supabase-admin.ts');
  return (supabaseAdmin as any).from('mcp_grants');
}

export const grantRepository: McpGrantRepository = {
  async find(userId, clientId) {
    const { data, error } = await (await grantsTable())
      .select('org_id, resource, scopes, approved_at, revoked_at')
      .eq('user_id', userId)
      .eq('client_id', clientId)
      .maybeSingle();
    if (error || !data) return null;
    return {
      orgId: data.org_id,
      resource: data.resource,
      scopes: data.scopes,
      approvedAt: data.approved_at,
      revokedAt: data.revoked_at,
    };
  },
  async save(grant) {
    const { error } = await (await grantsTable()).upsert({
      user_id: grant.userId,
      client_id: grant.clientId,
      client_name: grant.clientName,
      org_id: grant.orgId,
      resource: grant.resource,
      scopes: grant.scopes,
      redirect_uri: grant.redirectUri ?? null,
      approved_at: new Date().toISOString(),
      revoked_at: null,
    }, { onConflict: 'user_id,client_id' });
    if (error) throw new Error('Could not save the MCP grant');
  },
  async revoke(userId, clientId) {
    const { data, error } = await (await grantsTable())
      .update({ revoked_at: new Date().toISOString() })
      .eq('user_id', userId)
      .eq('client_id', clientId)
      .select('client_id');
    if (error) throw new Error('Could not revoke the MCP grant');
    return Boolean(data?.length);
  },
  /** At most one write every five minutes per connection. */
  async markUsed(userId, clientId) {
    const stale = new Date(Date.now() - 5 * 60_000).toISOString();
    await (await grantsTable())
      .update({ last_used_at: new Date().toISOString() })
      .eq('user_id', userId)
      .eq('client_id', clientId)
      .or(`last_used_at.is.null,last_used_at.lt."${stale}"`);
  },
};

export function mcpResource(): string {
  const configured = process.env.NEXT_PUBLIC_SITE_URL || process.env.NEXT_PUBLIC_APP_URL;
  if (!configured) throw new Error('NEXT_PUBLIC_SITE_URL is not set');
  return `${new URL(configured).origin}/api/mcp`;
}

/** Must run before the authorization is approved: the token hook reads this row. */
export async function recordConsent(
  oauth: any,
  authorizationId: string,
  member: { userId: string; orgId: string },
  scopes: McpScope[],
  repository: McpGrantRepository = grantRepository,
): Promise<void> {
  const { data, error } = await oauth.getAuthorizationDetails(authorizationId);
  if (error || !data?.client?.id || data.user?.id !== member.userId) {
    throw new Error('Authorization could not be completed');
  }
  await repository.save({
    ...member,
    clientId: data.client.id,
    clientName: data.client.name || 'Unnamed application',
    resource: mcpResource(),
    redirectUri: data.redirect_uri ?? null,
    scopes,
  });
}

/**
 * Nexus is revoked first, which takes effect on the next MCP request. Then Supabase
 * drops its consent and refresh tokens. Call with the signed-in user's client.
 */
export async function revokeMcpConnection(
  oauth: any,
  userId: string,
  clientId: string,
  repository: McpGrantRepository = grantRepository,
): Promise<void> {
  if (!await repository.revoke(userId, clientId)) throw new Error('Connection not found');
  const { error } = await oauth.revokeGrant({ clientId });
  if (error) throw new Error('Access is blocked, but sign-in revocation failed. Try again.');
}
