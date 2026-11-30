-- =============================================================================
-- MyTaskSpot · 002_functions_triggers.sql
-- Helper functions, business-rule triggers, activity log, email queueing,
-- recurring-ticket generator and target-time alert scanner.
-- Run SECOND. Safe to re-run.
--
-- Conventions:
--   * All functions use `set search_path = ''` and fully-qualified names.
--   * auth.uid() is NULL when running as the service role / pg_cron ("system").
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Generic helpers
-- -----------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end $$;

-- Role of the signed-in user (NULL if not signed in or deactivated).
create or replace function public.get_my_role()
returns public.user_role
language sql
stable
security definer
set search_path = ''
as $$
  select role from public.profiles where id = auth.uid() and is_active;
$$;

create or replace function public.is_staff()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(public.get_my_role() in ('admin', 'agent'), false);
$$;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(public.get_my_role() = 'admin', false);
$$;

create or replace function public.is_active_user()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.get_my_role() is not null;
$$;

-- Can the signed-in user see this ticket? (staff: all; requester: own)
create or replace function public.can_view_ticket(p_ticket_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.is_staff()
      or exists (
           select 1 from public.tickets t
           where t.id = p_ticket_id
             and t.reporter_id = auth.uid()
             and public.is_active_user()
         );
$$;

-- Safe text -> uuid cast (returns NULL instead of raising).
create or replace function public.try_uuid(p text)
returns uuid
language plpgsql
immutable
set search_path = ''
as $$
begin
  return p::uuid;
exception when others then
  return null;
end $$;

create or replace function public.profile_display_name(p_id uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(nullif(full_name, ''), email) from public.profiles where id = p_id;
$$;

-- Default target duration for a priority.
create or replace function public.priority_target_interval(p public.ticket_priority)
returns interval
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select make_interval(secs => (target_hours * 3600)::double precision)
       from public.priority_settings where priority = p),
    interval '24 hours'
  );
$$;

-- Session flags (transaction-local) used to bypass guards / emails internally.
create or replace function public.flag_is_on(p_name text)
returns boolean
language sql
stable
set search_path = ''
as $$
  select coalesce(current_setting(p_name, true), '') = 'on';
$$;

-- -----------------------------------------------------------------------------
-- Auth -> profiles sync
-- -----------------------------------------------------------------------------
-- New users start as 'requester'. Admins change roles in the User Master page
-- (or via SQL for the very first admin - see SETUP.md).
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, email, full_name)
  values (
    new.id,
    coalesce(new.email, ''),
    coalesce(new.raw_user_meta_data ->> 'full_name', '')
  )
  on conflict (id) do nothing;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

create or replace function public.handle_user_email_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.email is distinct from old.email then
    update public.profiles set email = coalesce(new.email, '') where id = new.id;
  end if;
  return new;
end $$;

drop trigger if exists on_auth_user_email_changed on auth.users;
create trigger on_auth_user_email_changed
  after update of email on auth.users
  for each row execute function public.handle_user_email_change();

-- -----------------------------------------------------------------------------
-- profiles: guard privileged columns + keep at least one active admin
-- -----------------------------------------------------------------------------
create or replace function public.profiles_before_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.updated_at := now();

  -- Signed-in non-admins may only change their own name, availability and
  -- notification preferences.
  if auth.uid() is not null and not public.is_admin() then
    if new.role is distinct from old.role
       or new.is_active is distinct from old.is_active
       or new.email is distinct from old.email
       or new.invited_by is distinct from old.invited_by then
      raise exception 'Only admins can change roles, status or email.'
        using errcode = '42501';
    end if;
  end if;

  -- Never remove the last active admin.
  if old.role = 'admin' and old.is_active
     and (new.role <> 'admin' or not new.is_active)
     and not exists (
       select 1 from public.profiles
       where role = 'admin' and is_active and id <> old.id
     ) then
    raise exception 'MyTaskSpot needs at least one active Admin.'
      using errcode = 'P0001';
  end if;

  return new;
end $$;

drop trigger if exists profiles_before_update on public.profiles;
create trigger profiles_before_update
  before update on public.profiles
  for each row execute function public.profiles_before_update();

-- -----------------------------------------------------------------------------
-- updated_at triggers for simple tables
-- -----------------------------------------------------------------------------
drop trigger if exists priority_settings_updated_at on public.priority_settings;
create trigger priority_settings_updated_at before update on public.priority_settings
  for each row execute function public.set_updated_at();

drop trigger if exists app_settings_updated_at on public.app_settings;
create trigger app_settings_updated_at before update on public.app_settings
  for each row execute function public.set_updated_at();

drop trigger if exists contacts_updated_at on public.contacts;
create trigger contacts_updated_at before update on public.contacts
  for each row execute function public.set_updated_at();

drop trigger if exists issue_series_updated_at on public.issue_series;
create trigger issue_series_updated_at before update on public.issue_series
  for each row execute function public.set_updated_at();

-- -----------------------------------------------------------------------------
-- Round-robin: pick the next available, active Customer Service user (agent)
-- -----------------------------------------------------------------------------
create or replace function public.pick_round_robin_agent()
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  select id into v_id
  from public.profiles
  where role = 'agent' and is_active and is_available
  order by last_assigned_at asc nulls first, created_at asc
  limit 1
  for update skip locked;

  if v_id is not null then
    update public.profiles set last_assigned_at = now() where id = v_id;
  end if;
  return v_id;
end $$;

-- -----------------------------------------------------------------------------
-- Issue series statistics (count, first/last seen) - recomputed from tickets
-- -----------------------------------------------------------------------------
create or replace function public.refresh_series_stats(p_series_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_series_id is null then return; end if;
  update public.issue_series s
  set occurrence_count = x.cnt,
      first_seen_at    = x.first_seen,
      last_seen_at     = x.last_seen
  from (
    select count(*)::int as cnt, min(created_at) as first_seen, max(created_at) as last_seen
    from public.tickets where series_id = p_series_id
  ) x
  where s.id = p_series_id;
end $$;

-- Next occurrence number for a series (locks the series row to avoid races).
create or replace function public.next_occurrence_number(p_series_id uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_n integer;
begin
  perform 1 from public.issue_series where id = p_series_id for update;
  select coalesce(max(occurrence_number), 0) + 1 into v_n
  from public.tickets where series_id = p_series_id;
  return v_n;
end $$;

-- -----------------------------------------------------------------------------
-- Email queue helpers
-- -----------------------------------------------------------------------------
-- Raw enqueue. Silently skipped when notifications are suppressed (seed data).
create or replace function public.enqueue_email(
  p_ticket_id   uuid,
  p_event       text,
  p_email       text,
  p_profile_id  uuid default null,
  p_contact_id  uuid default null,
  p_payload     jsonb default '{}'::jsonb,
  p_dedupe_key  text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_email is null or btrim(p_email) = ''
     or public.flag_is_on('mytaskspot.suppress_notifications') then
    return;
  end if;

  insert into public.email_outbox
    (ticket_id, event, recipient_email, recipient_profile_id, recipient_contact_id, payload, dedupe_key)
  values
    (p_ticket_id, p_event, btrim(p_email), p_profile_id, p_contact_id, coalesce(p_payload, '{}'::jsonb), p_dedupe_key)
  on conflict (dedupe_key) do nothing;
end $$;

-- Notify a staff/requester profile, honouring active status and preferences.
create or replace function public.notify_profile(
  p_ticket_id    uuid,
  p_event        text,
  p_profile_id   uuid,
  p_payload      jsonb default '{}'::jsonb,
  p_dedupe_prefix text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email  text;
  v_active boolean;
  v_prefs  jsonb;
begin
  if p_profile_id is null then return; end if;

  select email, is_active, notify_prefs
    into v_email, v_active, v_prefs
  from public.profiles where id = p_profile_id;

  if not found or not v_active then return; end if;
  if coalesce((v_prefs ->> p_event)::boolean, true) = false then return; end if;

  perform public.enqueue_email(
    p_ticket_id, p_event, v_email, p_profile_id, null, p_payload,
    case when p_dedupe_prefix is null then null else p_dedupe_prefix || ':' || p_profile_id::text end
  );
end $$;

-- Notify every active admin except the given profiles.
create or replace function public.notify_admins(
  p_ticket_id     uuid,
  p_event         text,
  p_payload       jsonb default '{}'::jsonb,
  p_exclude       uuid[] default array[]::uuid[],
  p_dedupe_prefix text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
begin
  for r in
    select id from public.profiles
    where role = 'admin' and is_active and not (id = any(coalesce(p_exclude, array[]::uuid[])))
  loop
    perform public.notify_profile(p_ticket_id, p_event, r.id, p_payload, p_dedupe_prefix);
  end loop;
end $$;

-- Notify the ticket's client: the email contact, or the reporter if they are a Requester.
create or replace function public.notify_client(
  p_ticket_id uuid,
  p_event     text,
  p_payload   jsonb default '{}'::jsonb,
  p_exclude   uuid default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_contact_id  uuid;
  v_reporter_id uuid;
  v_email       text;
  v_blocked     boolean;
begin
  select contact_id, reporter_id into v_contact_id, v_reporter_id
  from public.tickets where id = p_ticket_id;

  if v_contact_id is not null then
    select email, is_blocked into v_email, v_blocked from public.contacts where id = v_contact_id;
    if found and not v_blocked then
      perform public.enqueue_email(p_ticket_id, p_event, v_email, null, v_contact_id, p_payload, null);
    end if;
  elsif v_reporter_id is not null
        and v_reporter_id is distinct from p_exclude
        and exists (select 1 from public.profiles where id = v_reporter_id and role = 'requester') then
    perform public.notify_profile(p_ticket_id, p_event, v_reporter_id, p_payload, null);
  end if;
end $$;

-- -----------------------------------------------------------------------------
-- tickets: BEFORE INSERT
--   * requesters can only create plain web tickets for themselves
--   * default target time from priority
--   * round-robin auto-assignment
--   * series occurrence numbering
-- -----------------------------------------------------------------------------
create or replace function public.tickets_before_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_auto_sources public.ticket_source[];
begin
  if v_uid is not null then
    if not public.is_active_user() then
      raise exception 'Your account is not active.' using errcode = '42501';
    end if;

    if not public.is_staff() then
      -- Requester: force safe values.
      new.reporter_id       := v_uid;
      new.contact_id        := null;
      new.assignee_id       := null;
      new.status            := 'open';
      new.source            := 'web';
      new.target_at         := null;
      new.series_id         := null;
      new.template_id       := null;
      -- Requesters may flag "Issue type: Recurring"; staff link the series later.
      new.is_recurring      := coalesce(new.is_recurring, false);
    elsif new.reporter_id is null and new.contact_id is null then
      new.reporter_id := v_uid;
    end if;
  end if;

  -- Target time
  if new.target_at is null then
    new.target_at := new.created_at + public.priority_target_interval(new.priority);
    new.target_overridden := false;
  else
    new.target_overridden := true;
  end if;

  -- Round-robin auto-assignment
  if new.assignee_id is null then
    select auto_assign_sources into v_auto_sources from public.app_settings where id;
    if new.source = any(coalesce(v_auto_sources, array[]::public.ticket_source[])) then
      new.assignee_id := public.pick_round_robin_agent();
    end if;
  end if;

  -- Recurring links
  if new.series_id is not null then
    new.occurrence_number := public.next_occurrence_number(new.series_id);
    new.is_recurring := true;
  end if;
  if new.template_id is not null then
    new.is_recurring := true;
  end if;

  -- Lifecycle stamps
  if new.status = 'on_hold' then
    new.hold_started_at := now();
  end if;
  if new.status in ('resolved', 'closed') then
    new.resolved_at := coalesce(new.resolved_at, now());
  end if;
  if new.status = 'closed' then
    new.closed_at := coalesce(new.closed_at, now());
  end if;

  return new;
end $$;

drop trigger if exists tickets_before_insert on public.tickets;
create trigger tickets_before_insert
  before insert on public.tickets
  for each row execute function public.tickets_before_insert();

-- -----------------------------------------------------------------------------
-- tickets: BEFORE UPDATE
--   * requester column guard (title/description only, while Open)
--   * target recompute / override / reset (set target_at = NULL to reset)
--   * On Hold pauses the clock (hold time is added to target_at on resume)
--   * resolved/closed timestamps, reopen handling
-- -----------------------------------------------------------------------------
create or replace function public.tickets_before_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_hold_secs bigint;
begin
  -- Requester guard (skipped for staff, system and internal updates)
  if auth.uid() is not null
     and not public.is_staff()
     and not public.flag_is_on('mytaskspot.system_update') then
    if old.status <> 'open' then
      raise exception 'You can only edit a ticket while it is Open.' using errcode = '42501';
    end if;
    if new.priority      is distinct from old.priority
       or new.status       is distinct from old.status
       or new.assignee_id  is distinct from old.assignee_id
       or new.reporter_id  is distinct from old.reporter_id
       or new.contact_id   is distinct from old.contact_id
       or new.source       is distinct from old.source
       or new.series_id    is distinct from old.series_id
       or new.template_id  is distinct from old.template_id
       or new.is_recurring is distinct from old.is_recurring
       or new.target_at    is distinct from old.target_at
       or new.target_overridden is distinct from old.target_overridden then
      raise exception 'Requesters can only edit the title and description.' using errcode = '42501';
    end if;
  end if;

  -- Immutable columns
  new.created_at := old.created_at;
  new.number     := old.number;

  -- Target time
  if new.target_at is null then
    -- explicit reset to the priority default
    new.target_at := new.created_at + public.priority_target_interval(new.priority)
                     + make_interval(secs => new.total_hold_seconds::double precision);
    new.target_overridden := false;
  elsif new.target_at is distinct from old.target_at then
    new.target_overridden := true;
  elsif new.priority is distinct from old.priority and not old.target_overridden then
    new.target_at := new.created_at + public.priority_target_interval(new.priority)
                     + make_interval(secs => new.total_hold_seconds::double precision);
  end if;

  -- On Hold pause / resume
  if new.status = 'on_hold' and old.status <> 'on_hold' then
    new.hold_started_at := now();
  elsif old.status = 'on_hold' and new.status <> 'on_hold' then
    if old.hold_started_at is not null then
      v_hold_secs := greatest(0, floor(extract(epoch from (now() - old.hold_started_at))))::bigint;
      new.total_hold_seconds := old.total_hold_seconds + v_hold_secs;
      new.target_at := new.target_at + make_interval(secs => v_hold_secs::double precision);
    end if;
    new.hold_started_at := null;
  end if;

  -- Resolved / closed stamps and reopen
  if new.status in ('resolved', 'closed') and old.status not in ('resolved', 'closed') then
    new.resolved_at := now();
  end if;
  if new.status = 'closed' and old.status <> 'closed' then
    new.closed_at := now();
  elsif new.status <> 'closed' then
    new.closed_at := null;
  end if;
  if new.status not in ('resolved', 'closed') and old.status in ('resolved', 'closed') then
    new.resolved_at := null;
    new.due_soon_notified_at := null;
    new.overdue_notified_at := null;
  end if;

  -- A new target re-arms the due-soon / overdue alerts
  if new.target_at is distinct from old.target_at then
    new.due_soon_notified_at := null;
    new.overdue_notified_at := null;
  end if;

  -- Series link changes
  if new.series_id is distinct from old.series_id then
    if new.series_id is not null then
      new.occurrence_number := public.next_occurrence_number(new.series_id);
      new.is_recurring := true;
    else
      new.occurrence_number := null;
      if new.template_id is null then
        new.is_recurring := false;
      end if;
    end if;
  end if;

  -- Only bump updated_at for meaningful changes (not alert bookkeeping)
  if (new.title, new.description, new.priority, new.status, new.assignee_id, new.reporter_id,
      new.contact_id, new.target_at, new.series_id, new.is_recurring)
     is distinct from
     (old.title, old.description, old.priority, old.status, old.assignee_id, old.reporter_id,
      old.contact_id, old.target_at, old.series_id, old.is_recurring) then
    new.updated_at := now();
  else
    new.updated_at := old.updated_at;
  end if;

  return new;
end $$;

drop trigger if exists tickets_before_update on public.tickets;
create trigger tickets_before_update
  before update on public.tickets
  for each row execute function public.tickets_before_update();

-- -----------------------------------------------------------------------------
-- tickets: AFTER INSERT / UPDATE / DELETE
--   * activity log
--   * series statistics
--   * email notifications
-- -----------------------------------------------------------------------------
create or replace function public.tickets_after_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_payload jsonb;
  v_was_done boolean;
  v_is_done boolean;
begin
  -- ---------------- DELETE ----------------
  if tg_op = 'DELETE' then
    perform public.refresh_series_stats(old.series_id);
    return old;
  end if;

  -- ---------------- INSERT ----------------
  if tg_op = 'INSERT' then
    insert into public.ticket_activity (ticket_id, actor_id, action, field, new_value)
    values (new.id, v_actor, 'created', 'source', new.source::text);

    if new.assignee_id is not null then
      insert into public.ticket_activity (ticket_id, actor_id, action, field, new_value)
      values (new.id, v_actor, 'assigned', 'assignee', public.profile_display_name(new.assignee_id));
    end if;

    if new.series_id is not null then
      perform public.refresh_series_stats(new.series_id);
    end if;

    -- Emails
    if new.source <> 'recurring' then
      perform public.notify_client(new.id, 'acknowledgement', '{}'::jsonb, null);
    end if;
    perform public.notify_admins(new.id, 'ticket_created', '{}'::jsonb,
                                 array_remove(array[v_actor, new.assignee_id], null));
    if new.assignee_id is not null and new.assignee_id is distinct from v_actor then
      perform public.notify_profile(new.id, 'assigned', new.assignee_id, jsonb_build_object('on_create', true));
    end if;

    return new;
  end if;

  -- ---------------- UPDATE ----------------
  if new.title is distinct from old.title then
    insert into public.ticket_activity (ticket_id, actor_id, action, field, old_value, new_value)
    values (new.id, v_actor, 'updated', 'title', old.title, new.title);
  end if;

  if new.description is distinct from old.description then
    insert into public.ticket_activity (ticket_id, actor_id, action, field)
    values (new.id, v_actor, 'updated', 'description');
  end if;

  if new.priority is distinct from old.priority then
    insert into public.ticket_activity (ticket_id, actor_id, action, field, old_value, new_value)
    values (new.id, v_actor, 'priority_changed', 'priority', old.priority::text, new.priority::text);
  end if;

  if new.status is distinct from old.status then
    insert into public.ticket_activity (ticket_id, actor_id, action, field, old_value, new_value)
    values (new.id, v_actor, 'status_changed', 'status', old.status::text, new.status::text);
  end if;

  if new.assignee_id is distinct from old.assignee_id then
    insert into public.ticket_activity (ticket_id, actor_id, action, field, old_value, new_value)
    values (new.id, v_actor, 'assigned', 'assignee',
            public.profile_display_name(old.assignee_id), public.profile_display_name(new.assignee_id));
  end if;

  if new.target_at is distinct from old.target_at then
    insert into public.ticket_activity (ticket_id, actor_id, action, field, old_value, new_value)
    values (new.id, v_actor, 'target_changed', 'target_at',
            to_char(old.target_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
            to_char(new.target_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'));
  end if;

  if new.series_id is distinct from old.series_id then
    insert into public.ticket_activity (ticket_id, actor_id, action, field, old_value, new_value)
    values (new.id, v_actor, 'series_linked', 'series',
            (select title from public.issue_series where id = old.series_id),
            (select title from public.issue_series where id = new.series_id));
    perform public.refresh_series_stats(old.series_id);
    perform public.refresh_series_stats(new.series_id);
  end if;

  -- Emails: assignment
  if new.assignee_id is distinct from old.assignee_id
     and new.assignee_id is not null
     and new.assignee_id is distinct from v_actor then
    perform public.notify_profile(new.id, 'assigned', new.assignee_id, '{}'::jsonb);
  end if;

  -- Emails: status
  if new.status is distinct from old.status then
    v_was_done := old.status in ('resolved', 'closed');
    v_is_done  := new.status in ('resolved', 'closed');
    v_payload  := jsonb_build_object('old_status', old.status, 'new_status', new.status);

    if v_is_done and not v_was_done then
      perform public.notify_client(new.id, 'resolved', v_payload, v_actor);
      if new.assignee_id is distinct from v_actor then
        perform public.notify_profile(new.id, 'resolved', new.assignee_id, v_payload);
      end if;
    elsif not v_is_done then
      -- Don't email the client about a re-open caused by their own reply.
      if not public.flag_is_on('mytaskspot.system_update') then
        perform public.notify_client(new.id, 'status_changed', v_payload, v_actor);
      end if;
      if new.assignee_id is distinct from v_actor then
        perform public.notify_profile(new.id, 'status_changed', new.assignee_id, v_payload);
      end if;
    end if;
    -- resolved -> closed: no email (avoids noise)
  end if;

  return new;
end $$;

drop trigger if exists tickets_after_change on public.tickets;
create trigger tickets_after_change
  after insert or update or delete on public.tickets
  for each row execute function public.tickets_after_change();

-- -----------------------------------------------------------------------------
-- ticket_comments
-- -----------------------------------------------------------------------------
create or replace function public.comments_before_update()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.body is distinct from old.body then
    new.is_edited := true;
  end if;
  -- these never change after creation
  new.ticket_id         := old.ticket_id;
  new.author_id         := old.author_id;
  new.author_contact_id := old.author_contact_id;
  new.created_at        := old.created_at;
  new.updated_at        := now();
  return new;
end $$;

drop trigger if exists comments_before_update on public.ticket_comments;
create trigger comments_before_update
  before update on public.ticket_comments
  for each row execute function public.comments_before_update();

create or replace function public.comments_after_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ticket       public.tickets%rowtype;
  v_author_role  public.user_role;
  v_payload      jsonb := jsonb_build_object('comment_id', new.id);
  v_client_reply boolean := false;
begin
  select * into v_ticket from public.tickets where id = new.ticket_id;

  insert into public.ticket_activity (ticket_id, actor_id, action, field, new_value)
  values (new.ticket_id, new.author_id,
          case when new.visibility = 'internal' then 'internal_note' else 'commented' end,
          'comment',
          case when new.author_contact_id is not null
               then (select coalesce(nullif(name, ''), email) from public.contacts where id = new.author_contact_id)
               else null end);

  if new.visibility = 'internal' then
    return new;
  end if;

  if new.author_contact_id is not null then
    v_client_reply := true;
  elsif new.author_id is not null then
    select role into v_author_role from public.profiles where id = new.author_id;
    if v_author_role = 'requester' then
      v_client_reply := true;
    end if;
  end if;

  if v_client_reply then
    -- Client replied: tell the assignee (or admins if nobody is assigned).
    if v_ticket.assignee_id is not null then
      perform public.notify_profile(new.ticket_id, 'client_reply', v_ticket.assignee_id, v_payload);
    else
      perform public.notify_admins(new.ticket_id, 'client_reply', v_payload);
    end if;

    -- A client reply re-opens a ticket that was waiting (On Hold) or Resolved.
    if v_ticket.status in ('on_hold', 'resolved') then
      perform set_config('mytaskspot.system_update', 'on', true);
      update public.tickets set status = 'open' where id = new.ticket_id;
      perform set_config('mytaskspot.system_update', 'off', true);
    end if;
  else
    -- Staff public reply: email the client.
    perform public.notify_client(new.ticket_id, 'public_reply', v_payload, new.author_id);
  end if;

  return new;
end $$;

drop trigger if exists comments_after_insert on public.ticket_comments;
create trigger comments_after_insert
  after insert on public.ticket_comments
  for each row execute function public.comments_after_insert();

-- -----------------------------------------------------------------------------
-- Recurring schedule maths
-- Times are interpreted in the template's timezone so "09:00 every Monday"
-- stays 09:00 local time across daylight-saving changes.
-- -----------------------------------------------------------------------------
-- Day `p_dom` of the month starting at p_month_start, clamped to the month end.
create or replace function public.month_day(p_month_start date, p_dom integer)
returns date
language sql
immutable
set search_path = ''
as $$
  select p_month_start + (least(
           p_dom,
           extract(day from (p_month_start + interval '1 month' - interval '1 day'))::integer
         ) - 1);
$$;

-- First run strictly after p_from.
create or replace function public.template_first_run(
  p_frequency public.recurrence_frequency,
  p_weekday   smallint,
  p_dom       smallint,
  p_time      time,
  p_tz        text,
  p_from      timestamptz
)
returns timestamptz
language plpgsql
stable
set search_path = ''
as $$
declare
  v_local timestamp := p_from at time zone p_tz;
  v_date  date := v_local::date;
  v_cand  timestamp;
begin
  if p_frequency = 'daily' then
    v_cand := v_date + p_time;
    if v_cand <= v_local then v_cand := (v_date + 1) + p_time; end if;

  elsif p_frequency = 'weekly' then
    v_date := v_date + ((p_weekday - extract(dow from v_date)::integer + 7) % 7);
    v_cand := v_date + p_time;
    if v_cand <= v_local then v_cand := v_cand + interval '7 days'; end if;

  else -- monthly
    v_cand := public.month_day(date_trunc('month', v_local)::date, p_dom) + p_time;
    if v_cand <= v_local then
      v_cand := public.month_day((date_trunc('month', v_local) + interval '1 month')::date, p_dom) + p_time;
    end if;
  end if;

  return v_cand at time zone p_tz;
end $$;

-- The scheduled run after p_prev (one interval later).
create or replace function public.template_advance(t public.recurring_templates, p_prev timestamptz)
returns timestamptz
language plpgsql
stable
set search_path = ''
as $$
declare
  v_local timestamp := p_prev at time zone t.timezone;
  v_cand  timestamp;
begin
  if t.frequency = 'daily' then
    v_cand := (v_local::date + t.interval_count) + t.time_of_day;
  elsif t.frequency = 'weekly' then
    v_cand := (v_local::date + 7 * t.interval_count) + t.time_of_day;
  else
    v_cand := public.month_day(
                (date_trunc('month', v_local) + make_interval(months => t.interval_count))::date,
                t.day_of_month) + t.time_of_day;
  end if;
  return v_cand at time zone t.timezone;
end $$;

create or replace function public.recurring_templates_before_write()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  -- Validates the timezone name (raises a clear error if unknown).
  perform now() at time zone new.timezone;

  if new.frequency <> 'weekly'  then new.weekday := null; end if;
  if new.frequency <> 'monthly' then new.day_of_month := null; end if;

  if tg_op = 'INSERT'
     or new.next_run_at is null
     or new.frequency      is distinct from old.frequency
     or new.interval_count is distinct from old.interval_count
     or new.weekday        is distinct from old.weekday
     or new.day_of_month   is distinct from old.day_of_month
     or new.time_of_day    is distinct from old.time_of_day
     or new.timezone       is distinct from old.timezone
     or (new.is_active and not old.is_active) then
    new.next_run_at := public.template_first_run(
      new.frequency, new.weekday, new.day_of_month, new.time_of_day, new.timezone, now());
  end if;

  if tg_op = 'UPDATE' then
    new.updated_at := now();
  end if;
  return new;
end $$;

drop trigger if exists recurring_templates_before_write on public.recurring_templates;
create trigger recurring_templates_before_write
  before insert or update on public.recurring_templates
  for each row execute function public.recurring_templates_before_write();

-- -----------------------------------------------------------------------------
-- Generator: create tickets for templates that are due. Called by pg_cron
-- every 15 minutes (005_cron_jobs.sql). If runs were missed, only ONE ticket
-- is created and the schedule jumps to the next future run.
-- -----------------------------------------------------------------------------
create or replace function public.generate_recurring_tickets()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  t       public.recurring_templates%rowtype;
  v_next  timestamptz;
  v_count integer := 0;
begin
  for t in
    select * from public.recurring_templates
    where is_active and next_run_at is not null and next_run_at <= now()
    order by next_run_at
    for update skip locked
  loop
    insert into public.tickets
      (title, description, priority, assignee_id, series_id, template_id, source, reporter_id)
    values
      (t.title, t.description, t.priority, t.assignee_id, t.series_id, t.id, 'recurring', t.created_by);

    v_next := t.next_run_at;
    loop
      v_next := public.template_advance(t, v_next);
      exit when v_next > now();
    end loop;

    update public.recurring_templates
    set last_run_at = now(), next_run_at = v_next
    where id = t.id;

    v_count := v_count + 1;
  end loop;
  return v_count;
end $$;

-- -----------------------------------------------------------------------------
-- Target alerts: queue "due soon" / "overdue" emails once per ticket/target.
-- Called by pg_cron every 5 minutes.
-- -----------------------------------------------------------------------------
create or replace function public.scan_target_alerts()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  r        record;
  v_ratio  numeric := public.get_due_soon_ratio();
  v_count  integer := 0;
  v_key    text;
begin
  for r in
    select id, assignee_id, target_at, due_soon_notified_at, overdue_notified_at
    from public.tickets
    where status in ('open', 'in_progress')
      and overdue_notified_at is null
      and now() >= target_at
                   - (target_at - created_at - make_interval(secs => total_hold_seconds::double precision)) * v_ratio
  loop
    v_key := r.id::text || ':' || extract(epoch from r.target_at)::bigint::text;

    if now() >= r.target_at then
      perform public.notify_profile(r.id, 'overdue', r.assignee_id, '{}'::jsonb, 'overdue:' || v_key);
      perform public.notify_admins(r.id, 'overdue', '{}'::jsonb,
                                   array_remove(array[r.assignee_id], null), 'overdue:' || v_key);
      update public.tickets
      set overdue_notified_at = now(),
          due_soon_notified_at = coalesce(due_soon_notified_at, now())
      where id = r.id;
      v_count := v_count + 1;
    elsif r.due_soon_notified_at is null then
      perform public.notify_profile(r.id, 'due_soon', r.assignee_id, '{}'::jsonb, 'due_soon:' || v_key);
      perform public.notify_admins(r.id, 'due_soon', '{}'::jsonb,
                                   array_remove(array[r.assignee_id], null), 'due_soon:' || v_key);
      update public.tickets set due_soon_notified_at = now() where id = r.id;
      v_count := v_count + 1;
    end if;
  end loop;
  return v_count;
end $$;

-- -----------------------------------------------------------------------------
-- Dashboard statistics (SECURITY INVOKER: respects the caller's RLS)
-- -----------------------------------------------------------------------------
create or replace function public.get_dashboard_stats()
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select jsonb_build_object(
    'by_priority', (
      select coalesce(jsonb_object_agg(p.priority::text, (
        select count(*) from public.tickets t
        where t.priority = p.priority and t.status not in ('resolved', 'closed')
      )), '{}'::jsonb)
      from public.priority_settings p
    ),
    'by_status', (
      select coalesce(jsonb_object_agg(s::text, (
        select count(*) from public.tickets t where t.status = s
      )), '{}'::jsonb)
      from unnest(enum_range(null::public.ticket_status)) s
    ),
    'overdue',        (select count(*) from public.tickets_view where target_state = 'overdue'),
    'due_soon',       (select count(*) from public.tickets_view where target_state = 'due_soon'),
    'my_open',        (select count(*) from public.tickets
                        where assignee_id = auth.uid() and status not in ('resolved', 'closed')),
    'unassigned',     (select count(*) from public.tickets
                        where assignee_id is null and status not in ('resolved', 'closed')),
    'recurring_open', (select count(*) from public.tickets
                        where is_recurring and status not in ('resolved', 'closed')),
    'resolved_7d',    (select count(*) from public.tickets
                        where resolved_at >= now() - interval '7 days'),
    'active_series',  (select count(*) from public.issue_series where is_active)
  );
$$;

-- -----------------------------------------------------------------------------
-- Lock down internal functions so they can't be called via the API (/rpc).
-- Triggers and pg_cron still run them.
-- -----------------------------------------------------------------------------
revoke execute on function public.pick_round_robin_agent()                         from public, anon, authenticated;
revoke execute on function public.refresh_series_stats(uuid)                       from public, anon, authenticated;
revoke execute on function public.next_occurrence_number(uuid)                     from public, anon, authenticated;
revoke execute on function public.enqueue_email(uuid, text, text, uuid, uuid, jsonb, text) from public, anon, authenticated;
revoke execute on function public.notify_profile(uuid, text, uuid, jsonb, text)    from public, anon, authenticated;
revoke execute on function public.notify_admins(uuid, text, jsonb, uuid[], text)   from public, anon, authenticated;
revoke execute on function public.notify_client(uuid, text, jsonb, uuid)           from public, anon, authenticated;
revoke execute on function public.generate_recurring_tickets()                     from public, anon, authenticated;
revoke execute on function public.scan_target_alerts()                             from public, anon, authenticated;
revoke execute on function public.profile_display_name(uuid)                       from public, anon;
revoke execute on function public.get_dashboard_stats()                            from public, anon;
grant  execute on function public.profile_display_name(uuid)                       to authenticated, service_role;
grant  execute on function public.get_dashboard_stats()                            to authenticated, service_role;
