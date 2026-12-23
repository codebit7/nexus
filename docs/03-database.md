# 03 — Database and storage

Supabase PostgreSQL is evolved by the ordered SQL files in `supabase/migrations/`. `docs/schema.sql` records the live public table definitions and RLS policies inspected in the Supabase project named `nexus` on 2026-12-23. It is a reference snapshot, not a replacement for migrations or a guaranteed fresh setup script. Compare it with the intended project before applying any SQL. `lib/types.ts` is generated and may not include later-added tables.

## Main tables

| Table | Purpose and key relationships |
|---|---|
| `organisations` | Tenant root; unique workspace `slug`. |
| `team_members` | Supabase user membership, organisation, job title, `user_role`, `is_owner`. |
| `clients` | Workspace clients and nullable bcrypt `portal_password`. |
| `projects` | Organisation projects, optionally linked to a client. |
| `tasks` | Organisation tasks, optionally linked to project and team assignee; `status` is a text slug. |
| `project_members` | Team member assignments to projects. |
| `task_statuses` | Organisation-wide or project-scoped board columns (`project_id` nullable). |
| `tags`, `task_tags` | Organisation tags and task/tag join rows. |
| `invoices` | Client invoices and generated PDF URL. |
| `comments`, `files` | Task children; tenant scope is inherited by their task relationship. |
| `meeting_notes` | Organisation-scoped transcript, parsed task draft, conversion state, project and retention metadata. Added by `20260806120000_create_meeting_notes.sql`. |
| `integration_keys` | Present in migration history for the retired notes2board integration, but absent from the supplied current schema snapshot. Its live-table status is unverified. |

The live project has these 13 public tables: `organisations`, `team_members`, `clients`, `projects`, `tasks`, `task_statuses`, `tags`, `task_tags`, `project_members`, `invoices`, `comments`, `files`, and `meeting_notes`. `docs/schema.sql` includes inspected columns, defaults, nullability, constraints, helper functions, and policies. `integration_keys` appears in migration history but is not a live public table.

Column details can change after this snapshot; check the create/alter migrations and query the target project when exact current definitions matter. `meeting_notes` stores transcript and parsed task JSON with a `purged_at` field. The live snapshot does not establish whether its retention function or schedule is installed.

## Tenant isolation and RLS

All 13 live public tables have RLS enabled; none has `FORCE ROW LEVEL SECURITY`. The authenticated policies inspected in the `nexus` project are:

- `clients`, `projects`, `tasks`, `team_members`, `task_statuses`, `tags`, `task_tags`, `project_members`, and `invoices` use `FOR ALL` policies that check `org_id = get_org_id()` for both row visibility and writes.
- `comments` and `files` use `FOR ALL` policies that scope rows through the related task's `org_id`.
- `meeting_notes` uses a `FOR ALL` policy scoped by `org_id = get_org_id()`.
- `organisations` has authenticated SELECT access to the caller's organisation, plus UPDATE and DELETE policies requiring `is_owner()` and the caller's organisation. No INSERT policy was present in the live policy catalog.

`get_org_id()` reads the authenticated user's `team_members.org_id`. `is_owner()` checks `team_members.is_owner`; `is_admin()` checks `user_role = 'admin'` but is not referenced by the inspected policies. Policies cover the `authenticated` role only. The portal's separate session flow therefore does not receive access from these policies. Several app paths use `supabaseAdmin`, which bypasses RLS; those paths must validate organisation and related record ownership themselves. Child records without `org_id` depend on scoped parent/task checks. RLS being enabled does not constrain service-role queries.

The live catalog also shows `team_members.org_id` is nullable, and `clients.email`, `team_members.email`, and `invoices.invoice_number` are globally unique rather than unique per organisation. These may be intentional, but they affect tenant data rules. Project and client references are not enforced as same-organisation relationships by foreign keys or the inspected policies; application writes must preserve that relationship. Treat these as review findings, not as evidence that existing data is exposed.

Migrations also include project/member access policies, tenant lookup indexes, shared rate-limit storage, email lookup support, and scoped comments/files policies. Read the migration sequence before changing policy behavior.

## Storage

| Bucket | Use | Access note |
|---|---|---|
| `invoices` | Generated invoice PDFs, typically `{invoiceId}.pdf`. | Code persists a public URL. |
| `project-files` | Task attachments. | Code persists a public URL. |

Bucket configuration and storage policies were not inspected as part of this schema check. A public URL should be treated as accessible to anyone who has it.

## Migration cautions

- `docs/schema.sql` is a live-project reference snapshot, not a migration or provisioning script.
- `integration_keys` remains in migration history but is absent from the inspected live public schema.
- `lib/types.ts` may omit tables added after its generation. Regenerate it against the intended database as part of schema/type maintenance.

Related: [architecture and data access](02-architecture.md), [setup](05-setup-and-deploy.md).
