# MyTaskSpot

Issue ticket and work task management with target (due) times.

- Priorities **P0 / P1 / P2** with automatic default target times
- Recurring issues (linked occurrences) and scheduled recurring tasks
- On track / due soon / overdue indicators
- Email-to-ticket and email notifications (Resend)
- Roles: Admin, Customer Service (agent), Requester. Invite-only access.

**Stack:** Next.js (App Router) · TypeScript · Tailwind CSS · Supabase (Postgres, Auth, RLS, pg_cron)

## Getting started

See **[SETUP.md](./SETUP.md)** for full step-by-step setup (Supabase, SQL migrations, email, deployment).

```bash
npm install
cp .env.example .env.local   # then fill in the values
npm run dev
```

## Scripts

| Command             | What it does               |
| ------------------- | -------------------------- |
| `npm run dev`       | Start the dev server       |
| `npm run build`     | Production build           |
| `npm run lint`      | ESLint                     |
| `npm run typecheck` | TypeScript type-check      |
| `npm run check`     | Lint + type-check together |
| `npm run format`    | Format code with Prettier  |

## Database

SQL migrations live in [`supabase/migrations/`](./supabase/migrations) and are run in order in the Supabase SQL Editor.
