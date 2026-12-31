import { createClient } from '@supabase/supabase-js';
import type { Database } from '../types.ts';

export interface McpContext {
  userId: string;
  email: string;
  memberId: string;
  orgId: string;
  userRole: string | null;
  clientId?: string;
  scopes?: string[];
}

export class McpAuthenticationError extends Error {
  readonly statusCode: 401 | 403;

  constructor(statusCode: 401 | 403 = 401) {
    super(statusCode === 401 ? 'Authentication required' : 'Organization access unavailable');
    this.name = 'McpAuthenticationError';
    this.statusCode = statusCode;
  }
}

type AuthUser = {
  id: string;
  email?: string;
  banned_until?: string | null;
};

type Member = {
  id: string;
  org_id: string | null;
  user_role: string | null;
};

export interface McpContextDependencies {
  verifyBearerToken: (token: string) => Promise<AuthUser | null>;
  getCookieUser: () => Promise<AuthUser | null>;
  getMemberByUserId: (userId: string) => Promise<Member | null>;
  now?: () => number;
  authorizeToken?: (
    token: string,
    identity: { userId: string; orgId: string },
    request: Request,
  ) => Promise<{ clientId?: string; scopes?: string[] }>;
}

const defaultDependencies: McpContextDependencies = {
  async verifyBearerToken(token) {
    const supabase = createClient<Database>(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      { auth: { persistSession: false, autoRefreshToken: false } },
    );
    const { data, error } = await supabase.auth.getUser(token);
    return error ? null : data.user;
  },
  async getCookieUser() {
    const { createSupabaseServerClient } = await import('../supabase-server.ts');
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase.auth.getUser();
    return error ? null : data.user;
  },
  async getMemberByUserId(userId) {
    const { supabaseAdmin } = await import('../supabase-admin.ts');
    const { data, error } = await (supabaseAdmin as any)
      .from('team_members')
      .select('id, org_id, user_role')
      .eq('id', userId)
      .maybeSingle();
    return error ? null : data;
  },
    async authorizeToken(token, identity, request) {
    const { validateMcpToken } = await import('../oauth/validate-token.ts');
    const { grantRepository } = await import('../oauth/grants.ts');
    const { protectedResourceMetadata } = await import('../oauth/metadata.ts');
    return validateMcpToken(token, identity, {
      resource: protectedResourceMetadata(request).resource,
      allowSessionTokens: process.env.MCP_ALLOW_SESSION_TOKENS === 'true',
      findGrant: grantRepository.find,
      markUsed: grantRepository.markUsed,
    });
  },
};

export function createMcpContextResolver(dependencies: McpContextDependencies) {
  return async function resolveContext(request: Request): Promise<McpContext> {
    const authorization = request.headers.get('authorization');
    let user: AuthUser | null;
    let token: string | undefined;

    if (authorization !== null) {
      const match = /^Bearer ([A-Za-z0-9._~+/-]+=*)$/i.exec(authorization);
      if (!match) throw new McpAuthenticationError();
      token = match[1];
      user = await dependencies.verifyBearerToken(token).catch(() => null);
    } else {
      user = await dependencies.getCookieUser().catch(() => null);
    }

    if (!user?.id || !user.email) throw new McpAuthenticationError();
    const bannedUntil = user.banned_until ? Date.parse(user.banned_until) : NaN;
    if (Number.isFinite(bannedUntil) && bannedUntil > (dependencies.now?.() ?? Date.now())) {
      throw new McpAuthenticationError();
    }

    const member = await dependencies.getMemberByUserId(user.id).catch(() => null);
    if (!member?.id || !member.org_id) throw new McpAuthenticationError(403);
    
    const access = token && dependencies.authorizeToken
      ? await dependencies.authorizeToken(token, { userId: user.id, orgId: member.org_id }, request)
      : {};

    return {
      ...access,
      userId: user.id,
      email: user.email,
      memberId: member.id,
      orgId: member.org_id,
      userRole: member.user_role,
    };
  };
}

export const resolveMcpContext = createMcpContextResolver(defaultDependencies);
