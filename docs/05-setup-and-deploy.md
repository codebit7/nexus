# 05 — Setup and deployment

## Requirements and scripts

Use a Node.js version compatible with the Next.js 16 dependencies and an existing Supabase project. Exact supported runtime requirements are not pinned in a repository version file.

```bash
npm install
npm run dev
npm run build
npm run start
npm run lint
npm run preview:emails
```

These are the scripts present in `package.json`. There is no test script or typecheck script; TypeScript is configured in `tsconfig.json`.

## Environment

Copy `.env.local.example` to `.env.local` and provide real values:

| Variable | Purpose | Exposure |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase project URL | Public |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Browser/server session client | Public; RLS key |
| `SUPABASE_SERVICE_ROLE_KEY` | Admin database client | Secret; bypasses RLS |
| `NEXT_PUBLIC_SITE_URL` | Auth and email redirect base URL | Public |
| `BREVO_API_KEY` | App-triggered email API | Secret |
| `BREVO_SENDER_EMAIL`, `BREVO_SENDER_NAME` | Email sender identity | Server config |
| `GEMINI_API_KEY` | Meeting Notes task extraction | Secret; server only |

`lib/email.ts` and email templates also fall back to `NEXT_PUBLIC_APP_URL` in some paths, but it is not listed in the example. Prefer setting `NEXT_PUBLIC_SITE_URL` consistently. Never expose service-role or provider keys to client code.

## Supabase setup

Apply the repository's `supabase/migrations/` in migration order using the project's normal Supabase migration workflow. Do not apply `docs/schema.sql`; it is a live schema reference snapshot, not a migration. Check the target project's applied migration history before applying repository migrations.

Configure email/password auth, confirmation redirects, SMTP/templates, and Storage buckets/policies to match the deployed app. Email dashboard instructions are in [supabase-email-setup.md](supabase-email-setup.md). Storage use and public URL caveats are documented in [03-database.md](03-database.md). Verify actual policies and scheduled jobs in each Supabase environment; SQL migration presence alone does not prove dashboard configuration or cron scheduling.

## Deployment

Deploy the Next.js app on a platform that supports the configured Next.js version and route handlers. Set the environment variables for each environment, configure Supabase auth Site URL and allowed redirect URLs, and confirm provider API keys are server-only. Review logs for email, PDF, and Meeting Notes route failures.

The repository does not define a deployment pipeline or authoritative hosting configuration. Vercel is referenced by existing operational docs, but confirm the actual deployment target and settings before relying on provider-specific assumptions.

Related: [architecture](02-architecture.md) · [database](03-database.md) · [email setup](supabase-email-setup.md)
