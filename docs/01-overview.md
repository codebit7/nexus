# 01 — Project overview

Nexus is a multi-tenant project management app for teams and their clients. A team works in an organisation workspace addressed by `/{slug}`; clients have a separate portal at `/portal`.

## Current functionality

- Workspace dashboard, projects and project boards, tasks, comments, attachments, task statuses, and tags.
- Client records and a client portal for assigned project tasks, comments, invoices, and files.
- Team membership, project assignments, workspace settings, and owner/admin controls.
- Invoice records and PDF generation.
- Meeting Notes: submit pasted or uploaded meeting content, extract candidate tasks with Gemini, save a reviewable draft, and review it before creating tasks.
- Email/password authentication, verification and password reset through Supabase Auth; portal clients use a separate password flow.

## Tenancy and roles

`organisations` is the tenant root. Team members belong to an organisation; project membership further scopes non-admin workspace views. Admin and owner checks are distinct. Client portal access is tied to the client record and its projects, not to a team session.

Treat every server action and query as a security boundary. Many database helpers use the service-role client, which bypasses RLS, so explicit organisation and ownership checks matter. See [02-architecture.md](02-architecture.md) and [03-database.md](03-database.md).

## Stack

Next.js 16 App Router, React 19, TypeScript, Tailwind CSS 3, Radix-based shared UI, Supabase Auth/PostgreSQL/Storage, Gemini API for Meeting Notes, Brevo for app-triggered email, and `@react-pdf/renderer` for invoice PDFs. Exact dependency versions are in `package.json`.

## Documentation cautions

- Meeting Notes is an in-app feature; the old notes2board HTTP integration was removed. Its docs are retained as history.
- `docs/schema.sql` is a live schema reference snapshot, not a bootstrap script. Review `supabase/migrations/` for database history.
- `lib/types.ts` does not include every later migrated table; use migrations and live query code when checking those schemas.
- The repository has no test script. Available package scripts are documented in [05-setup-and-deploy.md](05-setup-and-deploy.md).

## Related docs

[Architecture](02-architecture.md) · [Database](03-database.md) · [API](04-api-reference.md) · [Setup](05-setup-and-deploy.md)
