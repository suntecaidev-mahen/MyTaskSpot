# MyTaskSpot

Issue tickets and work tasks with clear target (due) times.

**Stack:** Next.js 16 (App Router) · TypeScript · Tailwind CSS v4 · Supabase (Postgres, Auth, Row Level Security, Storage, pg_cron) · Resend (email)

👉 **New here? Follow [SETUP.md](./SETUP.md)**, a step-by-step guide to Supabase, email, local run and deployment.

## Features

- **Tickets**: `MTS-0001` numbering, title, description, priority, status (Open, In Progress, On Hold, Resolved, Closed), assignee, reporter or client, target time, and created/updated/resolved timestamps.
- **Priorities and target times**: P0 High (4h), P1 Medium (24h) and P2 Low (72h) by default. Admins can change the defaults and override them per ticket. The clock **pauses while On Hold**. Live countdowns show _on track_, _due soon_ and _overdue by X_.
- **Recurring issues**: link repeat occurrences into a series with a count, first and last seen, and history. **Scheduled tasks** (daily, weekly or monthly, with a time zone) create tickets automatically.
- **Comments**: public replies (emailed to the client) and staff-only **internal notes**.
- **Activity history**: who changed what, and when.
- **Dashboard**: overdue, due soon, my tickets, unassigned, counts by priority and status, and a recurring summary.
- **Ticket list**: search, filters (priority, status, assignee, overdue or due soon, recurring), sorting and pagination.
- **Roles**:
  - **Admin**: everything, including users and settings.
  - **Customer Service**: works on all tickets.
  - **Requester**: raises tickets and sees only their own.
- **Invite-only access**: the **User Master** page invites users, sets roles and availability, and deactivates accounts.
- **Email**:
  - **Email-to-ticket** with two-way replies.
  - Round-robin assignment.
  - Notifications for new, assigned, status changed, resolved, replies, due soon and overdue.
  - An email log with retries.
- Responsive layout for desktop and mobile.

## Scripts

| Command             | What it does               |
| ------------------- | -------------------------- |
| `npm run dev`       | Start the dev server       |
| `npm run build`     | Production build           |
| `npm run lint`      | ESLint                     |
| `npm run typecheck` | TypeScript type-check      |
| `npm run check`     | Lint + type-check together |
| `npm run format`    | Format code with Prettier  |

## Project layout

```
supabase/migrations/   001–006 SQL files (run in order in the Supabase SQL Editor)
src/proxy.ts           session refresh + sign-in redirect (Next.js 16 "proxy", formerly middleware)
src/app/(auth)/        login, forgot password, set password
src/app/(app)/         signed-in pages: dashboard, tickets, recurring, admin, profile
src/app/api/           Resend inbound webhook, email dispatch (cron)
src/actions/           server actions (every one checks the user's role)
src/lib/               Supabase clients, data access, email, target-time logic
src/components/        UI components
```

## Security model

- **Row Level Security** on every table is the source of truth for access. Database triggers also block requesters from changing status, priority or assignee, and block non-admins from changing roles.
- The **service role key** is used only on the server: for inviting and deactivating users (after an Admin check), and in the email webhook and cron endpoints (which check a signature or secret).
- `.env.local` and every other `.env*` file are git-ignored. Only `.env.example` is committed.
