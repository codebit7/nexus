# MCP connections

Settings → MCP connections (`/{workspace}/settings/integrations/mcp`). Each team member sees and revokes only their own connections. Client portal users have no access.

The list combines Nexus grants (`mcp_grants`) with the sign-in grants Supabase holds for the user. "Not fully connected" means one side is missing or revocation did not finish; Revoke clears it.

Revoking blocks `/api/mcp` at once, then removes Supabase's consent and refresh tokens. No tokens or secrets are shown.

Each card shows the registered redirect host, approval date and last use (updated at most every five minutes). Permission changes apply from the next request. Connections approved before migration 20261231000000 have no redirect host.
