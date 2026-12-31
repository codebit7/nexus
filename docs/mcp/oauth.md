# MCP OAuth

Supabase Auth's OAuth 2.1 server is the authorization server (authorization code with PKCE, discovery, optional dynamic client registration). Nexus is the resource server and consent UI, and stores no codes or tokens.

Flow: client calls `/api/mcp` → 401 with `resource_metadata` → client reads `/.well-known/oauth-protected-resource/api/mcp` → Supabase authorize endpoint → `/oauth/consent` → tokens from Supabase → bearer requests to `/api/mcp`.

Setup:
1. Apply the `block_oauth_clients_from_direct_access` and `mcp_grants` migrations.
2. Authentication → Hooks: add a Custom Access Token hook using the Postgres function `public.mcp_access_token_hook`.
3. Authentication → OAuth Server: enable, authorization path `/oauth/consent`.
4. Authentication → URL Configuration: Site URL must be the Nexus origin.
5. Register clients by hand, or enable dynamic registration for clients that need it.
6. Set `NEXT_PUBLIC_SITE_URL` to the same Nexus origin.

See [token-lifecycle.md](token-lifecycle.md) for scopes, expiry and revocation.
