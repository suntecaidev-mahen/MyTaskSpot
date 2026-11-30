-- =============================================================================
-- MyTaskSpot · 003_rls_policies.sql
-- Row Level Security. Run THIRD. Safe to re-run.
--
-- Who can do what:
--   Admin             everything, incl. settings, user roles, deleting tickets
--   Agent (Customer   see/edit all tickets, comments, contacts, recurring series
--          Service)   and templates
--   Requester         create tickets; see/edit (title+description, while Open)
--                     only tickets they reported; public comments on them
--   anon              nothing
-- Column-level rules (e.g. requesters can't change status) are enforced by the
-- triggers in 002. The service role (server-side only) bypasses RLS.
-- =============================================================================

alter table public.profiles            enable row level security;
alter table public.priority_settings   enable row level security;
alter table public.app_settings        enable row level security;
alter table public.contacts            enable row level security;
alter table public.issue_series        enable row level security;
alter table public.recurring_templates enable row level security;
alter table public.tickets             enable row level security;
alter table public.ticket_comments     enable row level security;
alter table public.ticket_activity     enable row level security;
alter table public.ticket_attachments  enable row level security;
alter table public.inbound_emails      enable row level security;
alter table public.email_outbox        enable row level security;

-- -----------------------------------------------------------------------------
-- profiles
-- -----------------------------------------------------------------------------
drop policy if exists "profiles: signed-in users can read" on public.profiles;
create policy "profiles: signed-in users can read" on public.profiles
  for select to authenticated
  using (public.is_active_user());

drop policy if exists "profiles: update self or admin" on public.profiles;
create policy "profiles: update self or admin" on public.profiles
  for update to authenticated
  using (id = auth.uid() or public.is_admin())
  with check (id = auth.uid() or public.is_admin());
-- No insert/delete policies: profiles are created by trigger, removed via auth.

-- -----------------------------------------------------------------------------
-- priority_settings
-- -----------------------------------------------------------------------------
drop policy if exists "priority_settings: read" on public.priority_settings;
create policy "priority_settings: read" on public.priority_settings
  for select to authenticated
  using (true);

drop policy if exists "priority_settings: admin update" on public.priority_settings;
create policy "priority_settings: admin update" on public.priority_settings
  for update to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- -----------------------------------------------------------------------------
-- app_settings
-- -----------------------------------------------------------------------------
drop policy if exists "app_settings: staff read" on public.app_settings;
create policy "app_settings: staff read" on public.app_settings
  for select to authenticated
  using (public.is_staff());

drop policy if exists "app_settings: admin update" on public.app_settings;
create policy "app_settings: admin update" on public.app_settings
  for update to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- -----------------------------------------------------------------------------
-- contacts (external email clients) - staff only
-- -----------------------------------------------------------------------------
drop policy if exists "contacts: staff read" on public.contacts;
create policy "contacts: staff read" on public.contacts
  for select to authenticated using (public.is_staff());

drop policy if exists "contacts: staff insert" on public.contacts;
create policy "contacts: staff insert" on public.contacts
  for insert to authenticated with check (public.is_staff());

drop policy if exists "contacts: staff update" on public.contacts;
create policy "contacts: staff update" on public.contacts
  for update to authenticated using (public.is_staff()) with check (public.is_staff());

drop policy if exists "contacts: admin delete" on public.contacts;
create policy "contacts: admin delete" on public.contacts
  for delete to authenticated using (public.is_admin());

-- -----------------------------------------------------------------------------
-- issue_series - everyone signed in can read titles; staff manage
-- -----------------------------------------------------------------------------
drop policy if exists "issue_series: read" on public.issue_series;
create policy "issue_series: read" on public.issue_series
  for select to authenticated using (public.is_active_user());

drop policy if exists "issue_series: staff insert" on public.issue_series;
create policy "issue_series: staff insert" on public.issue_series
  for insert to authenticated with check (public.is_staff());

drop policy if exists "issue_series: staff update" on public.issue_series;
create policy "issue_series: staff update" on public.issue_series
  for update to authenticated using (public.is_staff()) with check (public.is_staff());

drop policy if exists "issue_series: admin delete" on public.issue_series;
create policy "issue_series: admin delete" on public.issue_series
  for delete to authenticated using (public.is_admin());

-- -----------------------------------------------------------------------------
-- recurring_templates - staff only
-- -----------------------------------------------------------------------------
drop policy if exists "recurring_templates: staff all" on public.recurring_templates;
create policy "recurring_templates: staff all" on public.recurring_templates
  for all to authenticated
  using (public.is_staff())
  with check (public.is_staff());

-- -----------------------------------------------------------------------------
-- tickets
-- -----------------------------------------------------------------------------
drop policy if exists "tickets: read" on public.tickets;
create policy "tickets: read" on public.tickets
  for select to authenticated
  using (public.is_staff() or (reporter_id = auth.uid() and public.is_active_user()));

drop policy if exists "tickets: insert" on public.tickets;
create policy "tickets: insert" on public.tickets
  for insert to authenticated
  with check (public.is_staff() or (reporter_id = auth.uid() and public.is_active_user()));

drop policy if exists "tickets: update" on public.tickets;
create policy "tickets: update" on public.tickets
  for update to authenticated
  using (public.is_staff() or (reporter_id = auth.uid() and status = 'open' and public.is_active_user()))
  with check (public.is_staff() or (reporter_id = auth.uid() and public.is_active_user()));

drop policy if exists "tickets: admin delete" on public.tickets;
create policy "tickets: admin delete" on public.tickets
  for delete to authenticated
  using (public.is_admin());

-- -----------------------------------------------------------------------------
-- ticket_comments
-- -----------------------------------------------------------------------------
drop policy if exists "comments: read" on public.ticket_comments;
create policy "comments: read" on public.ticket_comments
  for select to authenticated
  using (
    public.is_staff()
    or (visibility = 'public' and public.can_view_ticket(ticket_id))
  );

drop policy if exists "comments: insert" on public.ticket_comments;
create policy "comments: insert" on public.ticket_comments
  for insert to authenticated
  with check (
    author_id = auth.uid()
    and author_contact_id is null
    and public.can_view_ticket(ticket_id)
    and (public.is_staff() or visibility = 'public')
  );

drop policy if exists "comments: author update" on public.ticket_comments;
create policy "comments: author update" on public.ticket_comments
  for update to authenticated
  using (author_id = auth.uid())
  with check (author_id = auth.uid() and (public.is_staff() or visibility = 'public'));

drop policy if exists "comments: author or admin delete" on public.ticket_comments;
create policy "comments: author or admin delete" on public.ticket_comments
  for delete to authenticated
  using (author_id = auth.uid() or public.is_admin());

-- -----------------------------------------------------------------------------
-- ticket_activity - read-only (written by triggers). Requesters don't see
-- internal-note entries.
-- -----------------------------------------------------------------------------
drop policy if exists "activity: read" on public.ticket_activity;
create policy "activity: read" on public.ticket_activity
  for select to authenticated
  using (
    public.is_staff()
    or (action <> 'internal_note' and public.can_view_ticket(ticket_id))
  );

-- -----------------------------------------------------------------------------
-- ticket_attachments
-- -----------------------------------------------------------------------------
drop policy if exists "attachments: read" on public.ticket_attachments;
create policy "attachments: read" on public.ticket_attachments
  for select to authenticated
  using (public.can_view_ticket(ticket_id));

drop policy if exists "attachments: insert" on public.ticket_attachments;
create policy "attachments: insert" on public.ticket_attachments
  for insert to authenticated
  with check (uploaded_by = auth.uid() and public.can_view_ticket(ticket_id));

drop policy if exists "attachments: uploader or admin delete" on public.ticket_attachments;
create policy "attachments: uploader or admin delete" on public.ticket_attachments
  for delete to authenticated
  using (uploaded_by = auth.uid() or public.is_admin());

-- -----------------------------------------------------------------------------
-- inbound_emails - staff read only (written by the server with the service role)
-- -----------------------------------------------------------------------------
drop policy if exists "inbound_emails: staff read" on public.inbound_emails;
create policy "inbound_emails: staff read" on public.inbound_emails
  for select to authenticated using (public.is_staff());

-- -----------------------------------------------------------------------------
-- email_outbox - admins can view and retry/cancel
-- -----------------------------------------------------------------------------
drop policy if exists "email_outbox: admin read" on public.email_outbox;
create policy "email_outbox: admin read" on public.email_outbox
  for select to authenticated using (public.is_admin());

drop policy if exists "email_outbox: admin update" on public.email_outbox;
create policy "email_outbox: admin update" on public.email_outbox
  for update to authenticated using (public.is_admin()) with check (public.is_admin());

-- -----------------------------------------------------------------------------
-- Grants: anon gets nothing; the view is readable by signed-in users (RLS of
-- the underlying tables still applies because it is security_invoker).
-- -----------------------------------------------------------------------------
-- Newer Supabase projects don't auto-grant API roles on tables created in the
-- SQL Editor, so grant explicitly. RLS above still limits which rows are visible.
grant usage on schema public to authenticated, service_role;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon;
grant select on public.tickets_view to authenticated;
