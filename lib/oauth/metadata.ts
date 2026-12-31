const METADATA_PATH = '/.well-known/oauth-protected-resource';

function siteOrigin(request: Request): string {
  const configured = process.env.NEXT_PUBLIC_SITE_URL || process.env.NEXT_PUBLIC_APP_URL;
  return new URL(configured || request.url).origin;
}

/** RFC 9728: tells an MCP client which authorization server protects /api/mcp. */
export function protectedResourceMetadata(request: Request) {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/+$/, '');
  return {
    resource: `${siteOrigin(request)}/api/mcp`,
    authorization_servers: [`${supabaseUrl}/auth/v1`],
    bearer_methods_supported: ['header'],
    scopes_supported: ['openid', 'email', 'profile'],
    resource_name: 'Nexus',
  };
}

export function bearerChallenge(request: Request): string {
  return `Bearer resource_metadata="${siteOrigin(request)}${METADATA_PATH}/api/mcp"`;
}
