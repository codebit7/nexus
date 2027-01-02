# MCP audit log and rate limits

## Audit log (`public.mcp_audit_log`)
Recorded: connection approved, revoked or permissions changed, consent denied, rate limit hits, and calls to task-writing, AI extraction, invoice, client and meeting-note tools (success or failure).

Fields: time, organisation, user, client, action, outcome, record id. No arguments, results, tokens, names or note text.

Only the server (service role) and database owners can read it. The application cannot edit entries. Settings → MCP connections → View activity shows the log: admins see the organisation, members only their own entries, 50 per page.

```sql
select created_at, action, outcome, client_id, record_id
from public.mcp_audit_log order by created_at desc limit 50;
```

Retention is 90 days. Nothing runs the cleanup by itself; schedule it (for example with pg_cron) or run:

```sql
select public.purge_mcp_audit_log();
```

## Rate limits
Shared database counters (`check_rate_limit`), fixed windows, so they hold across instances. A burst across a window boundary can briefly reach double.

| Dimension | Limit |
|---|---|
| User | 120 requests a minute |
| Organisation | 600 a minute |
| OAuth client | 120 a minute |
| Task writes, per user | 30 per 10 minutes |
| AI extraction, per user | 10 per 10 minutes |
| Failed sign-ins, per IP address | 30 per 5 minutes |

Over a limit: HTTP 429 with `Retry-After`. If the counter cannot be reached, signed-in requests get 503.

The IP address comes from `x-forwarded-for`, which is only trustworthy behind a proxy that sets it (such as Vercel). The failed sign-in limit changes the response but does not skip the token check. Failed sign-ins appear in server logs, not the audit table.
