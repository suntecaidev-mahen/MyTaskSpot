# MyTaskSpot – Setup Guide

This guide walks you through everything needed to get MyTaskSpot running: first on your own computer, then online. Follow the steps in order. Each step says **where to click** and **what to copy**.

Expect about **1–2 hours** the first time, most of it waiting for DNS (domain) changes in step 8.

> **Keep secrets secret.** The _service role key_, _Resend API key_, _webhook secret_ and _cron secret_ give full access to your data. Only ever put them in `.env.local` (on your computer) or in Vercel's Environment Variables, never in GitHub, email or chat.

---

## Contents

1. [Prerequisites](#1-prerequisites)
2. [Create the Supabase project and find your keys](#2-create-the-supabase-project-and-find-your-keys)
3. [Run the SQL files](#3-run-the-sql-files-in-the-supabase-sql-editor)
4. [Supabase Auth settings](#4-supabase-auth-settings)
5. [Make your first user an Admin](#5-make-your-first-user-an-admin)
6. [Set up `.env.local`](#6-set-up-envlocal)
7. [Install and run the app locally](#7-install-and-run-the-app-locally)
8. [Email setup (Resend): notifications and email-to-ticket](#8-email-setup-resend)
9. [Deploy to Vercel](#9-deploy-to-vercel)
10. [Troubleshooting](#10-troubleshooting)
11. [Live chat for members](#11-live-chat-for-members)

---

## 1. Prerequisites

| You need                                          | Notes                                                                                                                                                                                         |
| ------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Node.js 20.9 or newer** (24 LTS recommended)    | Check with `node --version` in a terminal. On this PC, Node 24 is already installed (in `%LOCALAPPDATA%\Programs\nodejs`). Elsewhere, download the **LTS** version from <https://nodejs.org>. |
| **Git**                                           | Already installed on this PC. Elsewhere: <https://git-scm.com>.                                                                                                                               |
| A **Supabase** account (free)                     | <https://supabase.com>                                                                                                                                                                        |
| A **Resend** account (free tier is fine to start) | <https://resend.com>. Needed for email (step 8).                                                                                                                                              |
| A **domain you control** (e.g. `yourcompany.com`) | To send email from your own address. You'll add a few DNS records.                                                                                                                            |
| A **Vercel** account (free)                       | <https://vercel.com>, sign in with GitHub. Needed to put the app online (step 9).                                                                                                             |

> **Tip:** if a terminal says `node` or `git` "is not recognized", close VS Code completely and open it again so it picks up the new PATH.

---

## 2. Create the Supabase project and find your keys

1. Go to <https://supabase.com/dashboard> and click **New project**.
2. Choose your organisation, give it a name (e.g. `mytaskspot`), and set a **database password**. Save it in your password manager.
3. Pick the **region** closest to your team and click **Create new project**. Wait 1–2 minutes.
4. Open **Project Settings** (gear icon, bottom left) → **API Keys** (on older dashboards: **API**).
5. Copy these three values into a temporary note. You'll need them in step 6:

| Value in Supabase                                                                               | Goes into `.env.local` as             |
| ----------------------------------------------------------------------------------------------- | ------------------------------------- |
| **Project URL** (looks like `https://abcdefgh.supabase.co`; on the **Data API** / **API** page) | `NEXT_PUBLIC_SUPABASE_URL`            |
| **anon public** key (or **Publishable key** `sb_publishable_…` on newer projects)               | `NEXT_PUBLIC_SUPABASE_ANON_KEY`       |
| **service_role** key (or **Secret key** `sb_secret_…`). Click _Reveal_                          | `SUPABASE_SERVICE_ROLE_KEY` ⚠️ secret |

---

## 3. Run the SQL files in the Supabase SQL Editor

The database is created by six files in the [`supabase/migrations`](./supabase/migrations) folder. Run them **one at a time, in order**.

**How to run a file:**
open the file in VS Code → select all (**Ctrl+A**) → copy (**Ctrl+C**) → in Supabase open **SQL Editor** (left menu) → **New query** → paste (**Ctrl+V**) → click **Run**. You should see _“Success. No rows returned”_.

| Order | File                         | What it does                                                                                                                            |
| ----- | ---------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| 1     | `001_schema.sql`             | Tables, ticket numbers (MTS-0001…), default target times (P0 4h, P1 24h, P2 72h)                                                        |
| 2     | `002_functions_triggers.sql` | Business rules: target times, On Hold pause, round-robin, history, email queue, recurring tasks                                         |
| 3     | `003_rls_policies.sql`       | Security: who can see and change what                                                                                                   |
| 4     | `004_storage.sql`            | Private storage for email attachments                                                                                                   |
| 5     | `005_cron_jobs.sql`          | Scheduled jobs. **Do the preparation below first.**                                                                                     |
| 6     | `006_seed.sql`               | _Optional_ sample tickets. Run **after step 5** of this guide (needs an Admin).                                                         |
| 7     | `007_grants.sql`             | Table permissions. Already included in 003. Run it only if you set up before 1 Dec 2026, or if you see _“permission denied for table”_. |
| 8     | `008_issue_type.sql`         | “Issue type: First time / Recurring” on tickets. Already included in 002. Run it only if you set up before 1 Dec 2026.                  |
| 9     | `009_priority_p3.sql`        | Adds the 4th priority level. **Run on its own**, before 010.                                                                            |
| 10    | `010_sla_watchers.sql`       | SLA: P0 Critical · P1 Urgent · P2 Medium · P3 Low, response / initial / final deadlines, support hours, holidays; CC watchers.          |
| 11    | `011_support_levels.sql`     | Support levels: L1 Customer Service → L2 Digital & Application → L3 Backend Development, escalation with handover note, Support board. |
| 12    | `012_live_chat.sql`          | Live chat for members: chat creates a ticket (name, loyalty card, email), screenshots/videos up to 20 MB, Live chats inbox.             |
| 13    | `013_avatar.sql`             | Profile picture choice (Man / Woman / Initials) on the Profile page.                                                                   |
| 14    | `014_notifications.sql`      | Pop-up in the screen corner when a ticket or chat is assigned to you (live, or next time you open the app).                            |
| 15    | `015_chat_pickup.sql`        | New chats pop up for every available CS agent with **Pick up**; first one gets it, others see who took it. Unclaimed after 5 min → auto-assigned. |
| 16    | `016_team_chat.sql`          | Internal **Team chat**: 1-to-1 and group chats, share documents / images / videos (20 MB). Requesters can chat with staff only.        |
| 17    | `017_customers.sql`          | **Customers (CRM)**: one customer list, profile with full history, tags, notes, Excel/CSV import & export.                           |

> **All files are required** (except 006). Run 001 → 017 in order; 007 and 008 are harmless to run even on a new setup.

### Before running `005_cron_jobs.sql`

**a) Turn on two extensions.** In Supabase go to **Database → Extensions**, search for and enable:

- `pg_cron` (scheduled jobs)
- `pg_net` (lets the database call your app)

**b) Create a cron secret.** This is a long random password that the database uses to call your app. Generate one in a terminal:

```powershell
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Save it. You'll use the **same value** here and as `CRON_SECRET` in step 6.

**c) Store two values in Supabase Vault.** In the SQL Editor, run this with your values filled in:

```sql
select vault.create_secret('https://your-app.vercel.app', 'mytaskspot_app_url');
select vault.create_secret('PASTE-YOUR-CRON-SECRET-HERE', 'mytaskspot_cron_secret');
```

- If you haven't deployed yet (step 9), use a placeholder URL now and update it later (see step 9.5).
- The database **can't reach `localhost`**. While you only run the app on your own computer, emails go out when an Admin clicks **Email log → Send pending emails now**. Automatic sending starts once the app is online.

Now run **`005_cron_jobs.sql`**. Check it worked:

```sql
select jobname, schedule, active from cron.job where jobname like 'mytaskspot-%';
```

You should see 3 jobs: recurring tickets (every 15 min), due-soon/overdue alerts (every 5 min), and email sending (every minute).

> All files are safe to run again if something goes wrong part-way.

---

## 4. Supabase Auth settings

MyTaskSpot is **invite-only**: Admins add people from the **User Master** page.

### 4.1 Turn off public sign-up

**Authentication → Sign In / Providers** (older dashboards: **Authentication → Providers → Email**):

- **Allow new users to sign up** → **OFF**. Invites still work.
- **Email** provider → **enabled**.
- **Confirm email** → leave **ON**.

### 4.2 Site URL and redirect URLs

**Authentication → URL Configuration**:

- **Site URL**: `http://localhost:3000` for now. Change it to your live URL after deploying (step 9).
- **Redirect URLs**: click **Add URL** and add both of these:
  - `http://localhost:3000/**`
  - `https://your-app.vercel.app/**` (add it once you know your Vercel URL)

### 4.3 Send auth emails through Resend (strongly recommended)

Supabase's built-in email service is for testing only. It sends just a few emails per hour, and **only to your Supabase team members' addresses**, so invites to anyone else won't arrive.

Do step 8.1 (verify your domain in Resend) first, then go to **Authentication → Emails → SMTP Settings** → **Enable custom SMTP**:

| Field        | Value                                                     |
| ------------ | --------------------------------------------------------- |
| Sender email | e.g. `no-reply@yourcompany.com` (on your verified domain) |
| Sender name  | `MyTaskSpot`                                              |
| Host         | `smtp.resend.com`                                         |
| Port         | `465`                                                     |
| Username     | `resend`                                                  |
| Password     | your Resend API key (`re_…`)                              |

### 4.4 Email templates (recommended)

These make invite and reset links work on any device. In **Authentication → Emails → Templates**:

- **Invite user**: replace the link (`{{ .ConfirmationURL }}`) with:
  ```
  {{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=invite&next=/set-password
  ```
- **Reset Password**: replace the link with:
  ```
  {{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=recovery&next=/set-password
  ```

For example, the invite template body can be:

```html
<h2>You've been invited to MyTaskSpot</h2>
<p>
  <a
    href="{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=invite&next=/set-password"
    >Accept the invite and choose a password</a
  >
</p>
```

> The default templates also work (the app handles them), but the version above is more reliable.

---

## 5. Make your first user an Admin

Nobody can sign up publicly, so you create the first account yourself.

1. In Supabase go to **Authentication → Users → Add user → Create new user**.
2. Enter **your email** and a **password**, and tick **Auto Confirm User**. Click **Create user**.
3. Open **SQL Editor → New query**, paste the following with your details filled in, and click **Run**:

   ```sql
   update public.profiles
   set role = 'admin', full_name = 'Your Name'
   where lower(email) = lower('you@yourcompany.com');
   ```

   It should say **1 row affected**. If it says 0, check the email address.

4. _(Optional)_ Run `006_seed.sql` now for sample tickets. To remove them later, run the commented snippet at the bottom of that file.

From now on, add everyone else from the app: **User Master → Invite a user**.

---

## 6. Set up `.env.local`

`.env.local` holds your keys on your computer. It is already listed in `.gitignore`, so it is **never** uploaded to GitHub.

1. In VS Code's file explorer, copy `.env.example` and rename the copy to **`.env.local`**. Or in a terminal:
   ```powershell
   Copy-Item .env.example .env.local
   ```
2. Open `.env.local` and fill in:

| Variable                        | Value                                                                           |
| ------------------------------- | ------------------------------------------------------------------------------- |
| `NEXT_PUBLIC_SUPABASE_URL`      | Project URL (step 2)                                                            |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | anon / publishable key (step 2)                                                 |
| `NEXT_PUBLIC_APP_URL`           | `http://localhost:3000`                                                         |
| `SUPABASE_SERVICE_ROLE_KEY`     | service_role / secret key (step 2)                                              |
| `RESEND_API_KEY`                | from step 8.2 (leave the placeholder until then)                                |
| `RESEND_WEBHOOK_SECRET`         | from step 8.4                                                                   |
| `EMAIL_FROM`                    | e.g. `MyTaskSpot <support@yourcompany.com>` (verified domain)                   |
| `SUPPORT_INBOUND_ADDRESS`       | the address clients email, e.g. `support@yourcompany.com`                       |
| `CRON_SECRET`                   | the secret from step 3b (same value as in Vault)                                |
| `APP_TIMEZONE`                  | _optional_ time zone for dates in emails, e.g. `Asia/Singapore` (default `UTC`) |

3. Save the file. Restart the app whenever you change it.

---

## 7. Install and run the app locally

In VS Code open **Terminal → New Terminal** and run:

```powershell
cd "c:\00Project\Ticketing system\MyTaskSpot"
npm install
npm run dev
```

Open <http://localhost:3000> and sign in with the Admin account from step 5.

**Quick tour to check everything works:**

1. **Settings**: check the target times (P0 4h, P1 24h, P2 72h).
2. **User Master**: invite a colleague as _Customer Service_. They should receive an email (this needs step 4.3).
3. **New ticket**: create one. It appears on the **Dashboard** with a live countdown.
4. **Recurring → New scheduled task**: create a weekly task. Click **Create ticket now** to test it.

Other useful commands:

| Command                    | What it does                        |
| -------------------------- | ----------------------------------- |
| `npm run build`            | Production build (what Vercel runs) |
| `npm run check`            | Lint + type-check                   |
| `Ctrl + C` in the terminal | Stop the app                        |

---

## 8. Email setup (Resend)

MyTaskSpot uses Resend to:

- **send** notifications: acknowledgements to clients, new-ticket alerts to Admins, assignment, status, resolved, reply, due-soon and overdue emails.
- **receive** client emails and turn them into tickets, or into replies on existing tickets.

### 8.1 Verify your sending domain

1. Resend → **Domains → Add Domain** → enter your domain (e.g. `yourcompany.com`).
2. Resend shows DNS records (SPF, DKIM and an optional DMARC). Add them at your domain provider (GoDaddy, Cloudflare, Namecheap…).
3. Click **Verify**. DNS changes can take from a few minutes to a few hours.

### 8.2 Create an API key

Resend → **API Keys → Create API Key** → permission **Full access** (needed to read received emails) → copy the `re_…` value into `RESEND_API_KEY`.

### 8.3 Receive emails

You need an address that clients write to and that Resend receives. Pick **one** option:

- **Option A (simplest): forward your existing mailbox.** In Resend → **Emails → Receiving**, copy your receiving address (`something@<id>.resend.app`). In your current email system (Google Workspace, Microsoft 365, etc.), add a rule that **forwards** `support@yourcompany.com` to that address.
- **Option B: a subdomain just for MyTaskSpot.** In Resend open your domain → enable **Receiving** → add the **MX record** it shows. Use a subdomain such as `help.yourcompany.com` so your normal email isn't affected. Clients then write to e.g. `support@help.yourcompany.com`.

Set `SUPPORT_INBOUND_ADDRESS` to the address clients use. Notification emails use it as the **Reply-To**, so client replies come back into the same ticket.

### 8.4 Create the webhook

The webhook needs a public URL, so do this **after deploying** (step 9), or use a tunnel such as ngrok for local testing.

1. Resend → **Webhooks → Add Webhook**.
2. **Endpoint URL**: `https://your-app.vercel.app/api/webhooks/resend-inbound`
3. **Events**: tick **`email.received`**.
4. Save, then open the webhook and copy the **Signing secret** (`whsec_…`) into `RESEND_WEBHOOK_SECRET`.

### 8.5 How email-to-ticket behaves

- **New email** → new ticket (source _Email_):
  - Priority is P1, or **P0** if the subject contains an urgent keyword (set in **Settings**).
  - It's **auto-assigned by round-robin** to available Customer Service users.
  - The client gets an acknowledgement with the ticket number. Admins and the assignee are notified.
- **Reply** (subject contains `[MTS-0042]`, or it replies to our email) → added to that ticket as a comment:
  - An On Hold or Resolved ticket is reopened.
  - The assignee is notified.
- **Ignored** (and listed in **Email log → Received**):
  - auto-replies and bounces
  - mail from your own addresses
  - blocked domains and senders
  - senders over the hourly limit
- **Staff replies:**
  - On a ticket, choose **Reply** to email the client, or **Internal note** for staff only.
  - Everyone can choose which emails they get under **My profile → Notifications**.

**Check it:** open **Email log** in the app. Every setting should show a green tick, and you can see every email sent and received.

---

## 9. Deploy to Vercel

1. Go to <https://vercel.com/new> → **Import** your GitHub repository `suntecaidev-mahen/MyTaskSpot`.
2. Framework preset: **Next.js** (detected automatically). Leave the build settings as they are.
3. Open **Environment Variables** and add **all** of these. Use the same values as `.env.local`, except `NEXT_PUBLIC_APP_URL`:

   | Name                            | Value                                                                     |
   | ------------------------------- | ------------------------------------------------------------------------- |
   | `NEXT_PUBLIC_SUPABASE_URL`      | Project URL                                                               |
   | `NEXT_PUBLIC_SUPABASE_ANON_KEY` | anon / publishable key                                                    |
   | `NEXT_PUBLIC_APP_URL`           | your Vercel URL, e.g. `https://mytaskspot.vercel.app` (no trailing slash) |
   | `SUPABASE_SERVICE_ROLE_KEY`     | service_role / secret key                                                 |
   | `RESEND_API_KEY`                | `re_…`                                                                    |
   | `RESEND_WEBHOOK_SECRET`         | `whsec_…`                                                                 |
   | `EMAIL_FROM`                    | `MyTaskSpot <support@yourcompany.com>`                                    |
   | `SUPPORT_INBOUND_ADDRESS`       | `support@yourcompany.com`                                                 |
   | `CRON_SECRET`                   | same as in Vault                                                          |
   | `APP_TIMEZONE`                  | optional                                                                  |

4. Click **Deploy**. Wait for it to finish, then note your URL. If you only learn the URL now, update `NEXT_PUBLIC_APP_URL` and **redeploy** (Deployments → ⋯ → Redeploy).
5. **Point everything at the live URL:**
   - Supabase → **Authentication → URL Configuration**: set **Site URL** to your Vercel URL, and make sure `https://your-app.vercel.app/**` is in **Redirect URLs**.
   - Supabase → SQL Editor: update the Vault URL so automatic email sending works:
     ```sql
     select vault.update_secret(id, 'https://your-app.vercel.app')
     from vault.secrets where name = 'mytaskspot_app_url';
     ```
   - Resend → create (or update) the webhook from step 8.4 with the live URL.
6. Test: sign in on the live site, create a ticket, and check that an email arrives within about a minute (**Email log** shows _sent_).

> Every `git push` to `main` redeploys automatically. Any time you change an environment variable in Vercel, you must **redeploy** for it to take effect.

---

## 10. Troubleshooting

| Problem                                                     | What to check                                                                                                                                                                                                                                                                               |
| ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **"Missing environment variable NEXT_PUBLIC_SUPABASE_URL"** | `.env.local` is missing, misnamed (it must be exactly `.env.local`) or in the wrong folder (it belongs next to `package.json`). Restart `npm run dev`. On Vercel: add the variable, then redeploy.                                                                                          |
| **Page says "Something went wrong"** right after setup      | Usually the SQL files haven't all been run, or were run out of order. Re-run 001 → 005 (they're safe to repeat).                                                                                                                                                                            |
| **Can't sign in: "Incorrect email or password"**            | Check the user exists under Authentication → Users and is confirmed. Reset the password there, or use _Forgot password_.                                                                                                                                                                    |
| **Signed in but every page says "You don't have access"**   | Your profile isn't Admin. Re-run the SQL in step 5 and check it says _1 row affected_.                                                                                                                                                                                                      |
| **"Your account has been deactivated"**                     | An Admin deactivated the user. Reactivate them in **User Master**.                                                                                                                                                                                                                          |
| **Invite or reset emails never arrive**                     | Custom SMTP (step 4.3) is required for real users. Also check the spam folder, and _Authentication → Logs_ in Supabase.                                                                                                                                                                     |
| **Invite link says "invalid or has expired"**               | Links expire (24 h by default) and work only once. Use **Resend invite** in User Master. Check the Redirect URLs (step 4.2) and email templates (step 4.4).                                                                                                                                 |
| **Invite link opens localhost on someone else's computer**  | The Supabase **Site URL** still says `localhost`. Change it to your live URL (step 9.5).                                                                                                                                                                                                    |
| **No notification emails**                                  | Open **Email log**. If emails are _pending_: locally, click **Send pending emails now**; online, check the Vault URL/secret (step 9.5) and that `CRON_SECRET` matches. If they're _failed_: read the error (often "domain not verified": check `EMAIL_FROM` uses your verified domain).     |
| **Client emails don't create tickets**                      | Email log → _Received_ tab: is anything there? If not, check the Resend webhook URL and that `email.received` is ticked, and Resend → Webhooks for failed deliveries. A 401 there means `RESEND_WEBHOOK_SECRET` doesn't match. If you use forwarding (Option A), check the forwarding rule. |
| **Emails arrive but are "ignored"**                         | The reason is shown in Email log: auto-reply, blocked domain or sender, hourly limit, or sent from your own address.                                                                                                                                                                        |
| **Scheduled tasks don't create tickets**                    | Check the jobs exist: `select * from cron.job;` and recent runs: `select * from cron.job_run_details order by start_time desc limit 20;`. Make sure the task is **Active** and look at its _Next_ time.                                                                                     |
| **Due-soon / overdue emails not sent**                      | Same as above (job `mytaskspot-target-alerts`). Each alert is sent once per ticket.                                                                                                                                                                                                         |
| **Times look wrong**                                        | The app shows times in each viewer's browser time zone. Emails use `APP_TIMEZONE` (default UTC). Scheduled tasks use the time zone chosen on each task.                                                                                                                                     |
| **`node` or `npm` "is not recognized"**                     | Close and reopen VS Code. If it still fails, reinstall Node.js LTS from nodejs.org.                                                                                                                                                                                                         |
| **`git push` asks for a login or fails**                    | Run `git push` in VS Code's terminal and sign in to GitHub in the browser window that opens.                                                                                                                                                                                                |

### Where to look for errors

- **Supabase:** Logs → _Postgres_ / _Auth_; Database → _cron_ job history.
- **Vercel:** your project → _Logs_.
- **Resend:** _Emails_ (sent), _Receiving_, _Webhooks_ (delivery attempts).
- **The app:** **Email log** (Admins).

---

## 11. Live chat for members

Members (customers) can chat with Customer Service **without an account**.

**How it works**

1. The member opens the chat and enters **name, loyalty card number, email** and the issue. They can attach **screenshots or videos (max 20 MB each)**.
2. A ticket is created straight away (source **Live chat**, level **L1**) and a pop-up with a **Pick up** button appears for every available Customer Service user (team L1). The first to click **Pick up** gets the chat; the others see "X already picked up this chat". If nobody picks it up within 5 minutes it is given out automatically (round-robin). The member gets an acknowledgement email with the ticket number.
3. CS see it in **Live chats** in the menu (a red number shows new messages) and reply there, or on the ticket page. Replies appear in the member's chat within a few seconds.
4. If the member has left the chat, they get the reply **by email** instead. CS get at most one "member replied" email per chat every 15 minutes.
5. Use **Internal note** for staff-only messages. The member never sees these.

**Requirements:** `012_live_chat.sql` has been run (section 3).

**Share the chat**

- Direct link: `https://YOUR-APP-ADDRESS/chat` (for example in an SMS, an email footer or a QR code).
- Chat bubble on your website: paste this line just before `</body>` on any page:

  ```html
  <script src="https://YOUR-APP-ADDRESS/chat-widget.js" async></script>
  ```

  Replace `YOUR-APP-ADDRESS` with your MyTaskSpot address (the same value as `NEXT_PUBLIC_APP_URL`).

**Spam protection (built in):** at most 5 chats per email address and 15 per network per hour, 30 messages per 5 minutes, 40 files per chat, and only image/video files. Blocked contacts can't start chats.
