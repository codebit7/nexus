# 02 — Architecture

## App and routing

The project uses the Next.js App Router under `app/`. `proxy.ts` classifies requests: `/portal/*` uses portal-cookie checks, `/dashboard/*` uses Supabase team auth, and slug-shaped workspace URLs are rewritten internally to `/dashboard/*` with the workspace slug passed in a request header. Workspace pages live under `app/dashboard`; the browser-facing URL is `/{slug}/...`.

Route groups `(auth)` and `(authenticated)` organise files without adding URL segments. `app/api/` contains route handlers; page-level mutations are generally server actions in the feature folders. Server-rendered pages load data and pass it to client components for interactive UI.

## Supabase clients and data access

- `lib/supabase.ts`: browser-capable anon-key client.
- `lib/supabase-server.ts`: cookie-aware server client using the anon key.
- `lib/supabase-admin.ts`: service-role client, which bypasses RLS.
- `lib/db/`: shared database queries and domain operations.

Auth/session checks use the server client. Most `lib/db` queries use the admin client and must explicitly scope by organisation or verify parent ownership. Never trust tenant IDs, foreign IDs, role claims, or AI output supplied by a client.

Team access is organisation-scoped, with project assignment filtering for members where implemented. Admin and owner permissions are checked by server code. Verify the relevant action and helper together when changing access rules.

## Authentication

Team accounts use Supabase email/password auth and `sb-*` cookies. Signup stores pending workspace metadata until email verification; confirmation provisions the organisation and team member. Team sessions are routed to their workspace slug. A team account without an organisation is sent through setup/provisioning.

Portal clients use a separate `portal_client_id` cookie and CSRF cookie. Portal actions and page queries resolve that client and scope data to their projects. Portal credentials are stored as bcrypt hashes in `clients.portal_password`; this is separate from Supabase team auth.

## Meeting Notes

`app/dashboard/notes/` provides the review UI. `POST /api/parse-notes` requires a team session, rate limits by member, calls Gemini using server-only `GEMINI_API_KEY`, validates and maps model output, then saves a draft in `meeting_notes`. It does not directly insert tasks. Review actions in `app/dashboard/notes/actions.ts` validate workspace/project/member relationships before creating tasks. See [04-api-reference.md](04-api-reference.md).

## Security boundaries

`proxy.ts` adds response security headers and performs routing/session gates. These checks do not replace server action authorization or data scoping. RLS is enabled through migrations, but service-role queries bypass it. Storage URLs in the current schema are public URLs; anyone holding one may access the file. Do not infer stronger protection than the code and Supabase configuration provide.

## Related docs

[Database and RLS](03-database.md) · [API and actions](04-api-reference.md) · [Setup](05-setup-and-deploy.md)
