# MCP OAuth

Authorization server: Supabase Auth's OAuth 2.1 server (authorization code with PKCE, discovery, optional dynamic client registration). Nexus is the resource server and consent UI. Nexus stores no codes or tokens.

Flow: client calls `/api/mcp` → 401 with `resource_metadata` → client reads `/.well-known/oauth-protected-resource/api/mcp` → Supabase authorize endpoint → `/oauth/consent` → tokens from Supabase → bearer requests to `/api/mcp`.

Setup:
1. Apply the `block_oauth_clients_from_direct_access` migration first.
2. Supabase → Authentication → OAuth Server: enable, authorization path `/oauth/consent`.
3. Supabase → Authentication → URL Configuration: Site URL must be the Nexus origin.
4. Register clients by hand, or enable dynamic registration for clients that need it.
5. Set `NEXT_PUBLIC_SITE_URL` to the Nexus origin.

Permissions: Supabase has no custom scopes (only openid, email, profile, phone). Tool access follows the member's Nexus role. A user belongs to one organization, so consent for user and client implies that organization.

Limitations:
- Supabase does not bind tokens to the MCP resource (`resource` parameter is ignored), so audience validation required by the MCP specification is not possible.
- After first consent Supabase may approve the same client again without showing the page. Revocation is in #112/#113.
- PKCE, `state`, redirect URI matching and code expiry are enforced by Supabase, not by Nexus code.
