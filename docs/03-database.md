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
| `id` | UUID PK | Same value as `auth.users.id` |
| `org_id` | UUID FK → organisations | Nullable. `NULL` means "signed up but no workspace yet" → redirected to `/setup-org` |
| `name` | TEXT NOT NULL | |
| `email` | TEXT NOT NULL | Unique. Always stored lowercase |
| `role` | TEXT | Free-text job title (e.g. "Designer") |
| `user_role` | TEXT | Permission level: `admin` \| `member` |
| `is_owner` | BOOLEAN NOT NULL | Exactly one `true` per org. Cannot be removed or demoted |
| `avatar_url` | TEXT | |

---

## clients

The agency's customers. Each may have portal access.

| Column | Type | Notes |
|---|---|---|
| `id` | UUID PK | |
| `org_id` | UUID FK → organisations | |
| `name` | TEXT NOT NULL | Also used as `comments.author_name` for portal comments |
| `email` | TEXT | Unique. The portal login identity |
| `status` | TEXT | `active` \| `inactive` \| `paused` |
| `project_type` | TEXT | Free text |
| `monthly_rate` | NUMERIC(10,2) | |
| `start_date` | DATE | |
| `portal_password` | TEXT | **bcrypt hash.** Never selected by list queries |
| `created_at` | TIMESTAMPTZ | |

`portal_password` is deliberately excluded from `ClientListItem` and from
`getClients()` / `getClientById()` — only `signInAction` and `portalSignInAction`
select it.

---

## projects

| Column | Type | Notes |
|---|---|---|
| `id` | UUID PK | |
| `org_id` | UUID FK → organisations | |
| `client_id` | UUID FK → clients | Nullable |
| `name` | TEXT NOT NULL | |
| `status` | TEXT | Default `active` |
| `total_value` | NUMERIC(10,2) | |
| `deadline` | DATE | |
| `created_at` | TIMESTAMPTZ | |

---

## tasks

| Column | Type | Notes |
|---|---|---|
| `id` | UUID PK | |
| `org_id` | UUID FK → organisations | |
| `project_id` | UUID FK → projects | Nullable |
| `title` | TEXT NOT NULL | |
| `description` | TEXT | |
| `status` | TEXT | The **slug** of a `task_statuses` row, not a UUID. Default `todo` |
| `priority` | TEXT | `urgent` \| `high` \| `normal` \| `low` |
| `assignee_id` | UUID FK → team_members | Nullable. Set to `NULL` when a member is deleted |
| `due_date` | DATE | |
| `created_at` | TIMESTAMPTZ | |

**`status` is a string, not an enum.** That is what makes custom board columns
possible. `lib/types.ts` reflects this: `export type TaskStatus = string`.

---

## task_statuses

Kanban columns. Added after the original schema; see
[`migration-task-statuses-project-scope.sql`](migration-task-statuses-project-scope.sql).

| Column | Type | Notes |
|---|---|---|
| `id` | UUID PK | |
| `org_id` | UUID FK → organisations | |
| `project_id` | UUID FK → projects, ON DELETE CASCADE | **Nullable.** `NULL` = org-wide; UUID = that project only |
| `slug` | TEXT | e.g. `in_testing`. **UNIQUE per `(org_id, slug)`** |
| `label` | TEXT | e.g. "In Testing" |
| `color` | TEXT | Hex |
| `position` | INT | Order on the board. Maintained per scope |
| `is_default` | BOOLEAN | `true` for the three seeded rows. Cannot be deleted |
| `created_at` | TIMESTAMPTZ | |

Seeded at workspace creation by `seedDefaultStatuses(orgId)`:

| slug | label | color | position |
|---|---|---|---|
| `todo` | To Do | `#666666` | 0 |
| `in_progress` | In Progress | `#5e6ad2` | 1 |
| `done` | Done | `#26c97f` | 2 |

Index: `task_statuses_project_id_idx` on `project_id`.

---

## tags and task_tags

Coloured labels on tasks, shared across the workspace.

**tags**

| Column | Type | Notes |
|---|---|---|
| `id` | UUID PK | |
| `org_id` | UUID FK → organisations | |
| `name` | TEXT | Unique per org. `upsertTag` does a case-insensitive lookup first, so creating an existing tag returns it instead of erroring |
| `color` | TEXT | |
| `created_at` | TIMESTAMPTZ | |

**task_tags** (junction)

| Column | Type | Notes |
|---|---|---|
| `task_id` | UUID FK → tasks | |
| `tag_id` | UUID FK → tags | |
| `org_id` | UUID | Carried on the junction so tag reads can filter without a join |

`setTaskTags(taskId, tagIds)` verifies the task **and** every tag belong to the caller's
org, then deletes all rows for the task and re-inserts. Replace, not diff — N is small.

---

## project_members

Which team members can see which projects. This is what makes a non-admin's view narrow.

| Column | Type | Notes |
|---|---|---|
| `id` | UUID PK | |
| `project_id` | UUID FK → projects | |
| `member_id` | UUID FK → team_members | |
| `org_id` | UUID | |
| `assigned_at` | TIMESTAMPTZ | |
| `assigned_by` | UUID | FK → team_members. `NO ACTION`, which is why workspace deletion clears this table before `team_members` |

Unique on `(project_id, member_id)` — used as the `onConflict` target for upserts.

Rows are created two ways: explicitly on the team-members page, and **automatically**
when a task is assigned to someone on a project they were not yet on.

---

## invoices

| Column | Type | Notes |
|---|---|---|
| `id` | UUID PK | |
| `org_id` | UUID FK → organisations | |
| `client_id` | UUID FK → clients | |
| `invoice_number` | TEXT | Unique |
| `amount` | NUMERIC(10,2) | |
| `status` | TEXT | `pending` \| `paid` \| `overdue` |
| `due_date` | DATE | |
| `pdf_url` | TEXT | Public Supabase Storage URL, written by `/api/generate-invoice-pdf` |
| `created_at` | TIMESTAMPTZ | |

---

## comments

| Column | Type | Notes |
|---|---|---|
| `id` | UUID PK | |
| `task_id` | UUID FK → tasks | |
| `user_id` | UUID | Team member id **or** client id — no FK. This is how "Your message" vs "Team message" is decided in the portal |
| `author_name` | TEXT | Snapshot of the name at write time |
| `content` | TEXT | |
| `created_at` | TIMESTAMPTZ | |

No `org_id`. Tenant isolation is inherited through `task_id`.

---

## files

| Column | Type | Notes |
|---|---|---|
| `id` | UUID PK | |
| `task_id` | UUID FK → tasks | |
| `filename` | TEXT | Original name |
| `file_url` | TEXT | Public Storage URL |
| `created_at` | TIMESTAMPTZ | |

No `org_id`. Isolation inherited through `task_id`.

---

## Storage buckets

| Bucket | Path pattern | Written by |
|---|---|---|
| `invoices` | `{invoiceId}.pdf` | `app/api/generate-invoice-pdf/route.tsx` (`upsert: true`) |
| `project-files` | `tasks/{taskId}/{timestamp}-{filename}` | `uploadFileToTask()` in `lib/db/tasks.ts` |
| `avatars` | `{orgId}/{memberId}-{uuid}.{jpg\|png\|webp\|gif}` | `uploadAvatarAction()` in `app/dashboard/settings/actions.ts` |

Both return **public** URLs. Anyone holding the URL can read the file.

---

## RLS

Row Level Security is enabled on all tables.

| Role | Access |
|---|---|
| `service_role` | Full. Bypasses RLS — this is what `supabaseAdmin` uses |
| `authenticated` | Scoped by `org_id = get_org_id()` |
| `anon` | Blocked |

Helper SQL functions:

```sql
get_org_id()  →  SELECT org_id FROM team_members WHERE id = auth.uid()
is_admin()    →  EXISTS (SELECT 1 FROM team_members
                          WHERE id = auth.uid() AND user_role = 'admin')
is_owner()    →  EXISTS (SELECT 1 FROM team_members
                          WHERE id = auth.uid() AND is_owner = true)
```

Because nearly every application query runs through `supabaseAdmin` (service role),
**RLS is the backstop, not the primary control.** The `.eq('org_id', …)` in the query
is what actually enforces isolation. Any new query that forgets it is a data leak even
though RLS is on.

---

## Regenerating types

`lib/types.ts` is generated:

```bash
supabase gen types typescript
```

Some newer tables (`project_members`, `task_statuses`, `tags`, `task_tags`) were added
after the last generation, which is why the code casts `supabaseAdmin as any` when
touching them. Re-running generation would remove those casts.

---

## Related docs

- [02-architecture.md](02-architecture.md) — how these tables are queried safely
- [04-api-reference.md](04-api-reference.md) — the functions that touch them
