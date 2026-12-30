# MCP token lifecycle

| Step | Handled by |
|---|---|
| Code exchange, signing, expiry, refresh and rotation | Supabase Auth |
| Scopes, organisation binding, revocation | Nexus, table `mcp_grants` |
| Audience | `mcp_access_token_hook` adds `/api/mcp` to `aud` |

Every `/api/mcp` request with a bearer token checks: Supabase accepts the token, the audience is this server, a live grant exists for the user and client in the same organisation, and the token is not older than the latest approval. Tools outside the granted scopes are not registered.

Scopes are Nexus's own, chosen as checkboxes on the consent page. They are not OAuth scopes and are not advertised in discovery metadata.

Keep refresh token rotation and reuse detection enabled under Authentication → Sessions.

## Revoke a connection
Until the settings page (#113) exists, run in the SQL editor:

```sql
update public.mcp_grants set revoked_at = now() where user_id = 'USER-ID' and client_id = 'CLIENT-ID';
```

This blocks `/api/mcp` at once and stops refresh. Then delete the app under Authentication → OAuth Apps. Without that, Supabase may skip the consent page next time, and the client cannot get a new token.

## Retention
Tokens are not stored. Grant rows stay after revocation and are removed with the user or organisation.

## Not covered by automated tests
Code exchange, refresh, rotation and expiry happen inside Supabase. Check them with a real client.
