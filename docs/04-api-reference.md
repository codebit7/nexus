# 04 — Routes and data operations

## Browser routes

`app/` is the route source. Workspace URLs use `/{slug}` and are rewritten to dashboard pages by `proxy.ts`.

| Area | Routes |
|---|---|
| Public/auth | `/`, `/login`, `/signup`, `/forgot-password`, `/reset-password`, `/setup-org`, `/auth/callback`, `/auth/confirm`, `/auth/reset-password` |
| Workspace | `/{slug}`, `/projects`, `/projects/[id]`, `/projects/[id]/board`, `/tasks`, `/tasks/[id]`, `/clients`, `/clients/[id]`, `/invoices`, `/invoices/[id]`, `/team-members`, `/settings`, `/notes`, `/notes/[id]` under the slug |
| Client portal | `/portal/login`, `/portal/tasks`, `/portal/tasks/[id]`, `/portal/invoices`, `/portal/files`, `/portal/settings`, `/portal/logout` |

## HTTP route handlers

| Method and path | Purpose and guard |
|---|---|
| `GET /api/me` | Returns current team member information; requires Supabase auth. |
| `POST /api/send-email` | Sends app-triggered mail through Brevo; requires team auth, rate limit, input validation, and a recipient in the caller's organisation. |
| `POST /api/generate-invoice-pdf` | Renders and stores an organisation-scoped invoice PDF; requires team auth and rate limiting. |
| `POST /api/parse-notes` | Requires team auth and member rate limit; validates transcript, calls Gemini, maps/validates results, and saves a `meeting_notes` draft. It does not create tasks. |
| `POST /api/auth/provision-workspace` | Provisions a verified signup from auth metadata; requires Supabase session and rate limit. |
| `POST /portal/logout` | Clears portal session cookies. |
| `GET /auth/callback` | Exchanges the Supabase auth code and redirects through the configured site URL. |

For exact payloads, statuses, and error strings, inspect the corresponding `app/api/**/route.ts` file; this summary intentionally avoids duplicating response details likely to drift.

## Server actions

Server actions are colocated with feature pages. Current groups include:

- `app/(auth)/**/actions.ts`: team sign-in, signup, password reset, and workspace setup.
- `app/dashboard/actions.ts`, `tasks/actions.ts`, `tasks/tag-actions.ts`, `projects/actions.ts`, `clients/actions.ts`, `invoices/actions.ts`, `team-members/actions.ts`, `settings/actions.ts`: workspace mutations and scoped reads.
- `app/dashboard/notes/actions.ts`: load/delete drafts and convert reviewed parsed tasks to tasks, validating selected project and assignees.
- `app/portal/login/actions.ts`, `app/portal/(authenticated)/**/actions.ts`: portal session and client-scoped task comments/settings.

Names and validation are implementation details; inspect the action before changing its behavior. UI client components should reuse existing actions and `lib/db/` helpers.

## Shared data and utilities

`lib/db/` contains modules for clients, invoices, meeting notes, portal, projects, tags, task statuses, tasks, and team members. `lib/db/session.ts` resolves session context. `lib/validation.ts`, `lib/csrf.ts`, and `lib/rate-limit.ts` provide shared validation/security helpers. Rate limiting has in-memory and database-backed mechanisms; inspect the call site and migrations rather than assuming deployment-wide behavior.

## Related docs

[Architecture](02-architecture.md) · [Database and RLS](03-database.md)

## MCP tools

`GET`, `POST`, and `DELETE /api/mcp` serve the stateless Streamable HTTP MCP endpoint. Requests require a verified team session or bearer token with an active organization. The project read tools are `list_projects` (organization-scoped, assignment-filtered for members, paginated, and optionally filtered by status), `get_project`, and `get_project_progress`. Project detail and progress reads use the MCP resource authorizer; progress counts tasks with status `done` and reports 0% when a project has no tasks.
