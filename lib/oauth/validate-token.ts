import { McpAuthenticationError } from '../mcp/context.ts';
import type { McpGrantRepository } from './grants.ts';

const CLOCK_SKEW_SECONDS = 60;

export type McpTokenAccess = { clientId?: string; scopes?: string[] };

function readClaims(token: string): Record<string, unknown> {
  try {
    const claims = JSON.parse(Buffer.from(token.split('.')[1] ?? '', 'base64url').toString('utf8'));
    if (claims && typeof claims === 'object') return claims;
  } catch {}
  throw new McpAuthenticationError();
}

/** Only call after Supabase has verified the token's signature and expiry. */
export async function validateMcpToken(
  token: string,
  identity: { userId: string; orgId: string },
  options: { resource: string; allowSessionTokens: boolean; findGrant: McpGrantRepository['find']; markUsed?: McpGrantRepository['markUsed'] },
): Promise<McpTokenAccess> {
  const claims = readClaims(token);

  if (!claims.client_id) {
    if (options.allowSessionTokens) return {};
    throw new McpAuthenticationError();
  }
  if (typeof claims.client_id !== 'string') throw new McpAuthenticationError();

  const audiences = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
  if (!audiences.includes(options.resource)) throw new McpAuthenticationError();

  const grant = await options.findGrant(identity.userId, claims.client_id).catch(() => null);
  if (!grant || grant.revokedAt || grant.orgId !== identity.orgId || grant.resource !== options.resource) {
    throw new McpAuthenticationError();
  }

  // A token from before a revoke and re-approval must not come back to life.
  const approved = Math.floor(Date.parse(grant.approvedAt) / 1000);
  if (typeof claims.iat !== 'number' || !(claims.iat + CLOCK_SKEW_SECONDS >= approved)) {
    throw new McpAuthenticationError();
  }

  // Activity tracking must never fail a valid request.
  await options.markUsed?.(identity.userId, claims.client_id).catch(() => {});

  return { clientId: claims.client_id, scopes: grant.scopes };
}
