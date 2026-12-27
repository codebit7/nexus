# Nexus documentation

Nexus is a multi-tenant project management app with an internal workspace and a client portal. Workspace data is scoped by organisation; clients use a separate portal session.

## Reading order

1. [01-overview.md](01-overview.md) — implemented product areas and stack.
2. [02-architecture.md](02-architecture.md) — routing, sessions, data access, and tenant boundaries.
3. [03-database.md](03-database.md) — tables, migrations, storage, and RLS.
4. [04-api-reference.md](04-api-reference.md) — HTTP routes, server actions, and shared helpers.
5. [05-setup-and-deploy.md](05-setup-and-deploy.md) — environment and project commands.
6. [design-tokens.md](design-tokens.md) — current CSS and Tailwind styling conventions.

The repository instructions for Codex are in [../AGENTS.md](../AGENTS.md).

## Other documents

| File | Status and purpose |
|---|---|
| [supabase-email-setup.md](supabase-email-setup.md) | Operational notes for Supabase auth email and Brevo. Confirm dashboard values before using; they are external configuration. |
| [06-notes2board-integration.md](06-notes2board-integration.md) | Historical record of the removed app-to-app integration. |
| [07-merge-notes2board-plan.md](07-merge-notes2board-plan.md) | Historical plan; Meeting Notes is implemented in the app. |
| [08-performance-plan.md](08-performance-plan.md) | Historical proposal, not a statement of current implementation. Recheck source before acting on it. |
| [mcp/01-overview.md](mcp/01-overview.md) | MCP server foundation and current protocol/module boundaries. |

| [schema.sql](schema.sql) | Live Supabase schema reference snapshot. **Do not apply as a migration**; use ordered files under `supabase/migrations/`. |

## Source of truth

Current implementation is defined by source code and applied Supabase migrations. `lib/types.ts` is generated but may lag later migrations; verify it against migration files and query code. Historical plans describe intent only.
