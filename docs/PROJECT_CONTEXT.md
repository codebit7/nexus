# Nexus: working context for MCP issues

Read this first. It replaces re-reading the whole project. Source code and migrations still win if they disagree. Update the Status and Change log sections after every issue.

Last updated: 30 December 2026, after #113.

## Stack and commands
- Next.js 16 App Router (`--webpack`), React 19, TypeScript, Tailwind, Supabase (Auth, Postgres, Storage), Zod 4.
- MCP SDK: `@modelcontextprotocol/server` 2.3.1.
- `npm run dev`, `npm run build`, `npm run lint`, `npm run test:mcp` (node:test with type stripping), `npx tsc --noEmit`.
- Windows line endings (CRLF). The user works in PowerShell (`curl.exe`, not `curl`).

## Rules (from AGENTS.md and the issue file)
- No unrelated refactors, no new comments unless needed, camelCase, reuse existing helpers.
- Never trust user, org or role values from a caller. Every service-role query filters by the trusted `orgId`.
- Client portal users never get MCP access.
- Do not claim checks passed unless run. No commit, push or deploy without being asked.
- Imports inside `lib/` used by tests are relative with `.ts` extensions. Load `supabase-admin` with a dynamic import so tests run without env vars.
- Tests inject dependencies; they never touch a real database.

## Request path for /api/mcp
`app/api/mcp/route.ts` → `lib/mcp/guard.ts` (rate limits, audit) → `lib/mcp/transport.ts` (methods, auth, 64 KiB limit, stateless) → `lib/mcp/context.ts` (identity, membership, token check) → `lib/mcp/server.ts` (registers tools per request, filtered by scope).

- `McpContext`: `userId, email, memberId, orgId, userRole, clientId?, scopes?`.
- `userId` equals `team_members.id`. One organisation per user. Roles: `admin`, `member`; owner flag `is_owner`.
- `scopes === undefined` means a first-party session: no scope filter.
- `proxy.ts`: slug paths are workspaces (`/{slug}/*` rewrites to `/dashboard/*`); new top-level routes must be added to `KNOWN_PREFIXES`. It does not run on `/api/*`.
- `lib/supabase-server.ts` ignores cookies holding an OAuth client token.

## Security helpers
- `lib/security/resolve-organisation.ts`: `resolveMcpOrganisation(context)`.
- `lib/security/permissions.ts`: `requireMcpPermission(org, type, action)`.
- `lib/security/authorize-resource.ts`: `authorizeMcpResource(context, type, id, action)` for project, task, client, invoice, teamMember, meetingNote.

## Tools and scopes (`lib/oauth/scopes.ts`)
| Scope | Tools (`lib/mcp/tools/`) |
|---|---|
| `mcp:read` (always) | list_projects, get_project, get_project_progress, list_tasks, get_task, list_clients, get_client, list_invoices, get_invoice, get_meeting_notes |
| `mcp:tasks:write` | create_task, update_task, assign_task |
| `mcp:notes:write` | extract_tasks_from_meeting |

A new tool must be added to `toolScopes`, or OAuth clients cannot see it.

Shared rules live in `lib/application/` (project progress, client search, task visibility and write rules, meeting extraction). Input schemas are exported from each tool file; pagination is in `lib/mcp/schemas.ts`.

## OAuth
- Supabase is the authorization server (codes, PKCE, tokens, refresh, expiry). Nexus is the resource server and consent UI.
- Consent: `app/oauth/consent/` (`page.tsx`, `actions.ts`, `membership.ts`), logic in `lib/oauth/consent.ts`.
- Metadata: `lib/oauth/metadata.ts`, `app/.well-known/oauth-protected-resource/[[...path]]/route.ts`.
- Grants: table `mcp_grants` (`user_id, client_id, client_name, org_id, resource, scopes, approved_at, revoked_at`), code in `lib/oauth/grants.ts`. Service role only.
- Token check: `lib/oauth/validate-token.ts`. Audience is set by the `mcp_access_token_hook` database hook.
- Env: `NEXT_PUBLIC_SITE_URL`, `MCP_ALLOW_SESSION_TOKENS` (local only).
- Details: `docs/mcp/oauth.md`, `docs/mcp/token-lifecycle.md`.

## Connections page (#113)
`app/dashboard/settings/integrations/mcp/`, `components/mcp/`, logic in `lib/oauth/connections.ts`. Linked from `SettingsClient.tsx`. See `docs/mcp/connections.md`.

## Resources (#114)
`lib/mcp/resources/` (`shared.ts`, `projects.ts`, `tasks.ts`, `team.ts`), guarded by `mcp:read`. See `docs/mcp/resources.md`.

## Prompts (#115)
`lib/mcp/prompts/index.ts`, data from `lib/application/workflows/project-data.ts`, guarded by `mcp:read`. See `docs/mcp/prompts.md`.

## Audit and limits (#116)
`lib/security/audit-log.ts`, `lib/security/rate-limit.ts`, table `mcp_audit_log`. A trigger on `mcp_grants` records connection changes. A new sensitive or writing tool must be added to `AUDITED_TOOLS` (and `WRITE_TOOLS`). See `docs/mcp/audit-and-limits.md`.

## Database
Tables: organisations, team_members, projects, project_members, tasks, task_statuses, tags, task_tags, comments, files, clients, invoices, meeting_notes, integration_keys, rate_limit_counters, mcp_grants, mcp_audit_log.

- Types: `lib/types.ts` may lag migrations. `mcp_grants` is not in it.
- Every new table needs RLS, and if `authenticated` gets any policy, also the restrictive `deny_oauth_clients` policy (see migration 20261229000000).
- A new `SECURITY DEFINER` function or view in `public` can bypass that policy. Revoke it from `authenticated`.
- `check_rate_limit(key, max, window_secs)` is a shared, database-backed limiter (service role). `lib/rate-limit.ts` is in-memory.

## Status
| Issue | State |
|---|---|
| #101–#110 | Implemented with tests |
| #111 | Implemented. Sign-in reported working by the owner; not independently verified |
| #112 | Implemented, unit tested. Not yet run against a live Supabase project |
| #113 | Implemented, unit tested. Not yet run against a live Supabase project |
| #114 | Implemented, unit tested. Not yet run with a live client |
| #115 | Implemented, unit tested. Not yet run with a live client |
| #116 | Implemented, unit tested. Not yet run against a live Supabase project |
| #117 | Not started |

## Open risks
- Supabase may let an OAuth client token call its own account endpoints (password, MFA): https://github.com/supabase/auth/issues/2877. Nexus cannot block this. Recheck before production.
- Audience is chosen from the stored grant, not from the client's `resource` parameter (not full RFC 8707).
- No 403 `insufficient_scope` response; ungranted tools are simply absent.

## Next issues: what to upload besides this file
| Issue | Files | Notes |
|---|---|---|
| #117 release | whole project | Review every acceptance criterion. |

Always include `package.json` and the matching tests. Editing a file needs that file; this summary is not a substitute.

## Change log
- #112: grants table, token hook, scopes, audience and revocation checks, consent checkboxes.
- #113: connections page with revocation.
- Connections page: setup guide, permission switches, last use, redirect host (migration 20261231000000).
- #114: project, task and team resources.
- #115: four read-only prompts.
- #116: audit log and shared rate limits.
- Activity page at `settings/integrations/mcp/activity` (`lib/security/activity.ts`). Admins see the organisation, members only themselves. New audited actions need a label in `describeAction`.
