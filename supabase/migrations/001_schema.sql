-- =============================================================================
-- MyTaskSpot · 001_schema.sql
-- Enums, tables, indexes, default settings rows and the tickets_view.
-- Run FIRST in the Supabase SQL Editor. Safe to re-run (idempotent).
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Enums
-- -----------------------------------------------------------------------------
do $$ begin
  create type public.user_role as enum ('admin', 'agent', 'requester');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.ticket_priority as enum ('P0', 'P1', 'P2');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.ticket_status as enum ('open', 'in_progress', 'on_hold', 'resolved', 'closed');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.ticket_source as enum ('web', 'email', 'recurring');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.recurrence_frequency as enum ('daily', 'weekly', 'monthly');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.comment_visibility as enum ('public', 'internal');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.email_status as enum ('pending', 'sending', 'sent', 'failed', 'cancelled');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.inbound_status as enum ('received', 'processed', 'ignored', 'failed');
exception when duplicate_object then null; end $$;

-- -----------------------------------------------------------------------------
-- profiles: one row per auth user (created automatically by trigger in 002)
-- -----------------------------------------------------------------------------
create table if not exists public.profiles (
  id                uuid primary key references auth.users (id) on delete cascade,
  email             text not null,
  full_name         text not null default '',
  role              public.user_role not null default 'requester',
  is_active         boolean not null default true,
  -- Customer Service users marked unavailable are skipped by round-robin.
  is_available      boolean not null default true,
  -- Per-user email notification switches. Missing key = enabled.
  -- Keys: ticket_created, assigned, status_changed, resolved, client_reply, due_soon, overdue
  notify_prefs      jsonb not null default '{}'::jsonb,
  last_assigned_at  timestamptz,
  invited_by        uuid references public.profiles (id) on delete set null,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);
create unique index if not exists profiles_email_lower_idx on public.profiles (lower(email));
create index if not exists profiles_role_idx on public.profiles (role) where is_active;

-- -----------------------------------------------------------------------------
-- priority_settings: default target time per priority (admin editable)
-- -----------------------------------------------------------------------------
create table if not exists public.priority_settings (
  priority      public.ticket_priority primary key,
  label         text not null,
  target_hours  numeric(7, 2) not null check (target_hours > 0 and target_hours <= 8760),
  sort_order    smallint not null,
  updated_by    uuid references public.profiles (id) on delete set null,
  updated_at    timestamptz not null default now()
);

insert into public.priority_settings (priority, label, target_hours, sort_order) values
  ('P0', 'High',   4,  0),
  ('P1', 'Medium', 24, 1),
  ('P2', 'Low',    72, 2)
on conflict (priority) do nothing;

-- -----------------------------------------------------------------------------
-- app_settings: single-row table of global settings
-- -----------------------------------------------------------------------------
create table if not exists public.app_settings (
  id                      boolean primary key default true check (id),
  -- "Due soon" when remaining time <= this fraction of the full target window.
  due_soon_ratio          numeric(3, 2) not null default 0.25 check (due_soon_ratio > 0 and due_soon_ratio < 1),
  -- Email-to-ticket
  email_default_priority  public.ticket_priority not null default 'P1',
  urgent_keywords         text[] not null default array['urgent', 'critical', 'outage', 'system down'],
  blocked_domains         text[] not null default array[]::text[],
  max_tickets_per_sender_per_hour integer not null default 10 check (max_tickets_per_sender_per_hour > 0),
  -- Which ticket sources get auto-assigned by round-robin when no assignee is given.
  auto_assign_sources     public.ticket_source[] not null default array['email']::public.ticket_source[],
  updated_by              uuid references public.profiles (id) on delete set null,
  updated_at              timestamptz not null default now()
);

insert into public.app_settings (id) values (true) on conflict (id) do nothing;

-- -----------------------------------------------------------------------------
-- contacts: external clients who email in (they do not log in)
-- -----------------------------------------------------------------------------
create table if not exists public.contacts (
  id          uuid primary key default gen_random_uuid(),
  email       text not null,
  name        text,
  is_blocked  boolean not null default false,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create unique index if not exists contacts_email_lower_idx on public.contacts (lower(email));

-- -----------------------------------------------------------------------------
-- issue_series: a recurring problem; tickets are linked occurrences
-- -----------------------------------------------------------------------------
create table if not exists public.issue_series (
  id                uuid primary key default gen_random_uuid(),
  title             text not null check (char_length(title) between 1 and 200),
  description       text not null default '',
  default_priority  public.ticket_priority not null default 'P1',
  occurrence_count  integer not null default 0,
  first_seen_at     timestamptz,
  last_seen_at      timestamptz,
  is_active         boolean not null default true,
  created_by        uuid references public.profiles (id) on delete set null,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);
create index if not exists issue_series_last_seen_idx on public.issue_series (last_seen_at desc nulls last);

-- -----------------------------------------------------------------------------
-- recurring_templates: scheduled work that generates tickets (via pg_cron)
-- -----------------------------------------------------------------------------
create table if not exists public.recurring_templates (
  id              uuid primary key default gen_random_uuid(),
  series_id       uuid not null references public.issue_series (id) on delete cascade,
  title           text not null check (char_length(title) between 1 and 200),
  description     text not null default '',
  priority        public.ticket_priority not null default 'P1',
  assignee_id     uuid references public.profiles (id) on delete set null,
  frequency       public.recurrence_frequency not null,
  interval_count  smallint not null default 1 check (interval_count between 1 and 365),
  weekday         smallint check (weekday between 0 and 6),        -- 0 = Sunday (weekly only)
  day_of_month    smallint check (day_of_month between 1 and 31),  -- monthly only; clamped to month end
  time_of_day     time not null default '09:00',
  timezone        text not null default 'UTC',
  next_run_at     timestamptz,                                     -- set by trigger (002)
  last_run_at     timestamptz,
  is_active       boolean not null default true,
  created_by      uuid references public.profiles (id) on delete set null,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  constraint recurring_templates_weekly_needs_weekday
    check (frequency <> 'weekly' or weekday is not null),
  constraint recurring_templates_monthly_needs_day
    check (frequency <> 'monthly' or day_of_month is not null)
);
create index if not exists recurring_templates_due_idx
  on public.recurring_templates (next_run_at) where is_active;

-- -----------------------------------------------------------------------------
-- tickets
-- -----------------------------------------------------------------------------
create sequence if not exists public.ticket_number_seq start 1;

create table if not exists public.tickets (
  id                    uuid primary key default gen_random_uuid(),
  number                bigint not null unique default nextval('public.ticket_number_seq'),
  -- MTS-0001 ... MTS-9999, then MTS-10000 (never truncated)
  ticket_key            text generated always as (
                          'MTS-' || case when number < 10000 then lpad(number::text, 4, '0') else number::text end
                        ) stored unique,
  title                 text not null check (char_length(title) between 1 and 200),
  description           text not null default '' check (char_length(description) <= 50000),
  priority              public.ticket_priority not null default 'P1',
  status                public.ticket_status not null default 'open',
  source                public.ticket_source not null default 'web',
  -- Recurring
  is_recurring          boolean not null default false,
  series_id             uuid references public.issue_series (id) on delete set null,
  template_id           uuid references public.recurring_templates (id) on delete set null,
  occurrence_number     integer,
  -- People
  reporter_id           uuid references public.profiles (id) on delete set null,
  contact_id            uuid references public.contacts (id) on delete set null,
  assignee_id           uuid references public.profiles (id) on delete set null,
  -- Target time. Set target_at = NULL on insert/update to (re)apply the priority default.
  target_at             timestamptz not null,
  target_overridden     boolean not null default false,
  hold_started_at       timestamptz,
  total_hold_seconds    bigint not null default 0,
  -- Lifecycle
  resolved_at           timestamptz,
  closed_at             timestamptz,
  due_soon_notified_at  timestamptz,
  overdue_notified_at   timestamptz,
  -- Email threading (Message-ID of the original inbound email)
  email_message_id      text,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  search_vector         tsvector generated always as (
                          to_tsvector('english'::regconfig, coalesce(title, '') || ' ' || coalesce(description, ''))
                        ) stored
);

create index if not exists tickets_status_idx      on public.tickets (status);
create index if not exists tickets_priority_idx    on public.tickets (priority);
create index if not exists tickets_assignee_idx    on public.tickets (assignee_id);
create index if not exists tickets_reporter_idx    on public.tickets (reporter_id);
create index if not exists tickets_contact_idx     on public.tickets (contact_id);
create index if not exists tickets_series_idx      on public.tickets (series_id);
create index if not exists tickets_created_idx     on public.tickets (created_at desc);
create index if not exists tickets_active_target_idx
  on public.tickets (target_at) where status not in ('resolved', 'closed');
create index if not exists tickets_search_idx      on public.tickets using gin (search_vector);
create index if not exists tickets_email_msg_idx   on public.tickets (email_message_id) where email_message_id is not null;

-- -----------------------------------------------------------------------------
-- ticket_comments (public replies and internal notes)
-- -----------------------------------------------------------------------------
create table if not exists public.ticket_comments (
  id                 uuid primary key default gen_random_uuid(),
  ticket_id          uuid not null references public.tickets (id) on delete cascade,
  author_id          uuid references public.profiles (id) on delete set null,
  author_contact_id  uuid references public.contacts (id) on delete set null,
  visibility         public.comment_visibility not null default 'public',
  body               text not null check (char_length(body) between 1 and 20000),
  source             public.ticket_source not null default 'web',
  email_message_id   text,
  is_edited          boolean not null default false,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);
create index if not exists ticket_comments_ticket_idx on public.ticket_comments (ticket_id, created_at);

-- -----------------------------------------------------------------------------
-- ticket_activity (audit trail, written only by triggers)
-- -----------------------------------------------------------------------------
create table if not exists public.ticket_activity (
  id          bigint generated always as identity primary key,
  ticket_id   uuid not null references public.tickets (id) on delete cascade,
  actor_id    uuid references public.profiles (id) on delete set null,  -- NULL = system / email
  action      text not null,  -- created, updated, status_changed, priority_changed, assigned, target_changed, series_linked, commented, internal_note
  field       text,
  old_value   text,
  new_value   text,
  created_at  timestamptz not null default now()
);
create index if not exists ticket_activity_ticket_idx on public.ticket_activity (ticket_id, created_at);

-- -----------------------------------------------------------------------------
-- ticket_attachments (files stored in the private 'ticket-attachments' bucket)
-- -----------------------------------------------------------------------------
create table if not exists public.ticket_attachments (
  id            uuid primary key default gen_random_uuid(),
  ticket_id     uuid not null references public.tickets (id) on delete cascade,
  comment_id    uuid references public.ticket_comments (id) on delete set null,
  storage_path  text not null unique,   -- "<ticket_id>/<uuid>-<filename>"
  file_name     text not null,
  content_type  text,
  size_bytes    integer not null default 0,
  uploaded_by   uuid references public.profiles (id) on delete set null,
  created_at    timestamptz not null default now()
);
create index if not exists ticket_attachments_ticket_idx on public.ticket_attachments (ticket_id);

-- -----------------------------------------------------------------------------
-- inbound_emails (raw log of emails received via the Resend webhook)
-- -----------------------------------------------------------------------------
create table if not exists public.inbound_emails (
  id                 uuid primary key default gen_random_uuid(),
  provider_email_id  text unique,             -- Resend's id; used to ignore duplicate webhooks
  message_id         text,                    -- RFC 5322 Message-ID header
  from_email         text not null,
  from_name          text,
  to_email           text,
  subject            text,
  text_body          text,
  html_body          text,
  headers            jsonb not null default '{}'::jsonb,
  status             public.inbound_status not null default 'received',
  ticket_id          uuid references public.tickets (id) on delete set null,
  comment_id         uuid references public.ticket_comments (id) on delete set null,
  error              text,
  received_at        timestamptz not null default now(),
  processed_at       timestamptz
);
create unique index if not exists inbound_emails_message_id_idx
  on public.inbound_emails (message_id) where message_id is not null;
create index if not exists inbound_emails_from_idx on public.inbound_emails (lower(from_email), received_at desc);

-- -----------------------------------------------------------------------------
-- email_outbox (queued notifications; sent by /api/cron/dispatch-emails)
-- -----------------------------------------------------------------------------
create table if not exists public.email_outbox (
  id                    uuid primary key default gen_random_uuid(),
  ticket_id             uuid references public.tickets (id) on delete cascade,
  event                 text not null,  -- ticket_created, acknowledgement, assigned, status_changed, resolved, public_reply, client_reply, due_soon, overdue
  recipient_email       text not null,
  recipient_profile_id  uuid references public.profiles (id) on delete set null,
  recipient_contact_id  uuid references public.contacts (id) on delete set null,
  payload               jsonb not null default '{}'::jsonb,
  dedupe_key            text unique,
  status                public.email_status not null default 'pending',
  attempts              smallint not null default 0,
  next_attempt_at       timestamptz not null default now(),
  last_error            text,
  provider_message_id   text,
  sent_at               timestamptz,
  created_at            timestamptz not null default now()
);
create index if not exists email_outbox_pending_idx
  on public.email_outbox (next_attempt_at) where status = 'pending';
create index if not exists email_outbox_created_idx on public.email_outbox (created_at desc);

-- -----------------------------------------------------------------------------
-- Helper used by tickets_view: reads the due-soon ratio without requiring the
-- caller to have SELECT on app_settings (which is staff-only under RLS).
-- -----------------------------------------------------------------------------
create or replace function public.get_due_soon_ratio()
returns numeric
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select due_soon_ratio from public.app_settings where id), 0.25);
$$;

-- -----------------------------------------------------------------------------
-- tickets_view: tickets + display names + live target state.
-- security_invoker = true means Row Level Security of the caller still applies.
--   target_state: done | paused | overdue | due_soon | on_track
-- -----------------------------------------------------------------------------
create or replace view public.tickets_view
with (security_invoker = true) as
select
  t.*,
  rp.full_name   as reporter_name,
  rp.email       as reporter_email,
  ap.full_name   as assignee_name,
  ap.email       as assignee_email,
  c.name         as contact_name,
  c.email        as contact_email,
  s.title        as series_title,
  s.occurrence_count as series_occurrence_count,
  case
    when t.status in ('resolved', 'closed') then 'done'
    when t.status = 'on_hold' then 'paused'
    when now() >= t.target_at then 'overdue'
    when (t.target_at - now())
         <= (t.target_at - t.created_at - make_interval(secs => t.total_hold_seconds)) * public.get_due_soon_ratio()
      then 'due_soon'
    else 'on_track'
  end as target_state,
  (t.status not in ('resolved', 'closed', 'on_hold') and now() >= t.target_at) as is_overdue,
  (t.resolved_at is not null and t.resolved_at > t.target_at) as resolved_late
from public.tickets t
left join public.profiles rp on rp.id = t.reporter_id
left join public.profiles ap on ap.id = t.assignee_id
left join public.contacts c  on c.id  = t.contact_id
left join public.issue_series s on s.id = t.series_id;
