-- =============================================================================
-- MyTaskSpot · 010_sla_watchers.sql
-- Run AFTER 009_priority_p3.sql. Safe to re-run.
--
-- 1. Four SLA levels: P0 Critical · P1 Urgent · P2 Medium · P3 Low
-- 2. Three SLA deadlines per ticket: Response, Initial resolution (workaround),
--    Final resolution (= target_at)
-- 3. Support-hours clock per level (e.g. 8:30-17:30 Mon-Fri), Singapore time,
--    public holidays skipped (Critical runs 24x7). "1 day" = one support day.
-- 4. CC watchers: extra email addresses that receive updates on a ticket
--
-- Changing SLA settings later affects NEW tickets only.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. SLA settings per priority
-- -----------------------------------------------------------------------------
alter table public.priority_settings
  add column if not exists response_minutes integer,
  add column if not exists initial_minutes  integer,
  add column if not exists final_minutes    integer,
  add column if not exists support_24x7     boolean    not null default false,
  add column if not exists support_days     smallint[] not null default array[1,2,3,4,5]::smallint[],
  add column if not exists support_start    time       not null default '08:30',
  add column if not exists support_end      time       not null default '17:30';

insert into public.priority_settings (priority, label, target_hours, sort_order)
values ('P3', 'Low', 135, 3)
on conflict (priority) do nothing;

update public.priority_settings set label = 'Critical', sort_order = 0 where priority = 'P0';
update public.priority_settings set label = 'Urgent',   sort_order = 1 where priority = 'P1';
update public.priority_settings set label = 'Medium',   sort_order = 2 where priority = 'P2';
update public.priority_settings set label = 'Low',      sort_order = 3 where priority = 'P3';

-- Default SLA (from the service level agreement). Only filled the first time,
-- so later edits in Settings are kept if this file is run again.
-- Support day = 9 hours (8:30-17:30) -> 1 day = 540 minutes.
update public.priority_settings set
  response_minutes = 60, initial_minutes = 120, final_minutes = 240,         -- 1h / 2h / 4h
  support_24x7 = true, support_days = array[0,1,2,3,4,5,6]::smallint[]
where priority = 'P0' and response_minutes is null;

update public.priority_settings set
  response_minutes = 180, initial_minutes = 480, final_minutes = 1080,       -- 3h / 8h / 2 days
  support_24x7 = false, support_days = array[0,1,2,3,4,5,6]::smallint[]      -- Sun-Sat
where priority = 'P1' and response_minutes is null;

update public.priority_settings set
  response_minutes = 540, initial_minutes = 1620, final_minutes = 5400,      -- 1 / 3 / 10 days
  support_24x7 = false, support_days = array[1,2,3,4,5,6]::smallint[]        -- Mon-Sat
where priority = 'P2' and response_minutes is null;

update public.priority_settings set
  response_minutes = 1620, initial_minutes = 3240, final_minutes = 8100,     -- 3 / 6 / 15 days
  support_24x7 = false, support_days = array[1,2,3,4,5]::smallint[]          -- Mon-Fri
where priority = 'P3' and response_minutes is null;

-- keep the old hours column in step (shown nowhere, kept for compatibility)
update public.priority_settings set target_hours = round(final_minutes / 60.0, 2) where final_minutes is not null;

alter table public.app_settings
  add column if not exists sla_timezone text not null default 'Asia/Singapore';

-- -----------------------------------------------------------------------------
-- Public holidays (skipped by the support-hours clock; not for 24x7 levels)
-- -----------------------------------------------------------------------------
create table if not exists public.public_holidays (
  holiday_date date primary key,
  name         text not null default '',
  created_at   timestamptz not null default now()
);
alter table public.public_holidays enable row level security;

drop policy if exists "holidays: read" on public.public_holidays;
create policy "holidays: read" on public.public_holidays
  for select to authenticated using (public.is_active_user());
drop policy if exists "holidays: admin insert" on public.public_holidays;
create policy "holidays: admin insert" on public.public_holidays
  for insert to authenticated with check (public.is_admin());
drop policy if exists "holidays: admin update" on public.public_holidays;
create policy "holidays: admin update" on public.public_holidays
  for update to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists "holidays: admin delete" on public.public_holidays;
create policy "holidays: admin delete" on public.public_holidays
  for delete to authenticated using (public.is_admin());

grant select, insert, update, delete on public.public_holidays to authenticated;
grant all on public.public_holidays to service_role;
revoke all on public.public_holidays from anon;

-- -----------------------------------------------------------------------------
-- 2. Ticket columns
-- -----------------------------------------------------------------------------
alter table public.tickets
  add column if not exists response_due_at   timestamptz,
  add column if not exists initial_due_at    timestamptz,
  add column if not exists first_response_at timestamptz,
  add column if not exists workaround_at     timestamptz,
  add column if not exists hold_sla_minutes  numeric not null default 0,
  add column if not exists cc_emails         text[]  not null default array[]::text[];

do $$ begin
  alter table public.tickets add constraint tickets_cc_emails_max check (cardinality(cc_emails) <= 10);
exception when duplicate_object then null; end $$;

-- -----------------------------------------------------------------------------
-- 3. Support-hours clock
-- -----------------------------------------------------------------------------
create or replace function public.sla_tz()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select sla_timezone from public.app_settings where id), 'Asia/Singapore');
$$;

-- p_start + p_minutes of SUPPORT time for this priority.
create or replace function public.sla_add(p_start timestamptz, p_minutes numeric, p_priority public.ticket_priority)
returns timestamptz
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  s           public.priority_settings%rowtype;
  tz          text := public.sla_tz();
  v_local     timestamp;
  v_day       date;
  v_ws        timestamp;
  v_we        timestamp;
  v_cur       timestamp;
  v_remaining numeric := greatest(coalesce(p_minutes, 0), 0);
  v_avail     numeric;
  i           integer := 0;
begin
  select * into s from public.priority_settings where priority = p_priority;
  if not found or s.support_24x7 or s.support_end <= s.support_start
     or coalesce(array_length(s.support_days, 1), 0) = 0 then
    return p_start + make_interval(secs => (v_remaining * 60)::double precision);
  end if;

  v_local := p_start at time zone tz;
  loop
    i := i + 1;
    if i > 4000 then
      raise exception 'SLA calculation exceeded 4000 days (check support days / holidays).';
    end if;
    v_day := v_local::date;
    if extract(dow from v_day)::smallint = any(s.support_days)
       and not exists (select 1 from public.public_holidays h where h.holiday_date = v_day) then
      v_ws  := v_day + s.support_start;
      v_we  := v_day + s.support_end;
      v_cur := greatest(v_local, v_ws);
      if v_cur < v_we then
        v_avail := extract(epoch from (v_we - v_cur)) / 60;
        if v_remaining <= v_avail then
          return (v_cur + make_interval(secs => (v_remaining * 60)::double precision)) at time zone tz;
        end if;
        v_remaining := v_remaining - v_avail;
      end if;
    end if;
    v_local := (v_day + 1)::timestamp;
  end loop;
end $$;

-- Minutes of SUPPORT time between two moments for this priority.
create or replace function public.sla_minutes_between(p_from timestamptz, p_to timestamptz, p_priority public.ticket_priority)
returns numeric
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  s       public.priority_settings%rowtype;
  tz      text := public.sla_tz();
  v_a     timestamp;
  v_b     timestamp;
  v_day   date;
  v_total numeric := 0;
  v_s     timestamp;
  v_e     timestamp;
  i       integer := 0;
begin
  if p_to is null or p_from is null or p_to <= p_from then return 0; end if;
  select * into s from public.priority_settings where priority = p_priority;
  if not found or s.support_24x7 or s.support_end <= s.support_start
     or coalesce(array_length(s.support_days, 1), 0) = 0 then
    return extract(epoch from (p_to - p_from)) / 60;
  end if;

  v_a := p_from at time zone tz;
  v_b := p_to at time zone tz;
  v_day := v_a::date;
  while v_day <= v_b::date loop
    i := i + 1;
    exit when i > 4000;
    if extract(dow from v_day)::smallint = any(s.support_days)
       and not exists (select 1 from public.public_holidays h where h.holiday_date = v_day) then
      v_s := greatest(v_a, v_day + s.support_start);
      v_e := least(v_b, v_day + s.support_end);
      if v_e > v_s then
        v_total := v_total + extract(epoch from (v_e - v_s)) / 60;
      end if;
    end if;
    v_day := v_day + 1;
  end loop;
  return v_total;
end $$;

-- All three deadlines for a ticket created at p_created (+ extra support minutes for holds).
create or replace function public.sla_deadlines(
  p_created  timestamptz,
  p_priority public.ticket_priority,
  p_extra    numeric,
  out response_due timestamptz,
  out initial_due  timestamptz,
  out final_due    timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  s public.priority_settings%rowtype;
begin
  select * into s from public.priority_settings where priority = p_priority;
  response_due := public.sla_add(p_created, coalesce(s.response_minutes, 60) + coalesce(p_extra, 0), p_priority);
  initial_due  := public.sla_add(p_created, coalesce(s.initial_minutes, 240) + coalesce(p_extra, 0), p_priority);
  final_due    := public.sla_add(p_created,
                    coalesce(s.final_minutes, (s.target_hours * 60)::integer, 1440) + coalesce(p_extra, 0),
                    p_priority);
end $$;

-- Clean up a CC list: trimmed, lower-case, valid-looking, unique, max 10.
create or replace function public.clean_emails(p text[])
returns text[]
language sql
immutable
set search_path = ''
as $$
  select coalesce(array_agg(e order by first_pos), array[]::text[])
  from (
    select lower(btrim(x)) as e, min(ord) as first_pos
    from unnest(coalesce(p, array[]::text[])) with ordinality as u(x, ord)
    where btrim(x) ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'
    group by lower(btrim(x))
    order by min(ord)
    limit 10
  ) q;
$$;

-- -----------------------------------------------------------------------------
-- 4. Watchers (CC) notifications
-- -----------------------------------------------------------------------------
create or replace function public.notify_watchers(
  p_ticket_id uuid,
  p_event     text,
  p_payload   jsonb default '{}'::jsonb,
  p_only      text[] default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cc      text[];
  v_client  text;
  v_report  text;
  e         text;
begin
  select t.cc_emails, lower(c.email), lower(p.email)
    into v_cc, v_client, v_report
  from public.tickets t
  left join public.contacts c on c.id = t.contact_id
  left join public.profiles p on p.id = t.reporter_id
  where t.id = p_ticket_id;

  foreach e in array coalesce(v_cc, array[]::text[]) loop
    continue when p_only is not null and not (e = any(p_only));
    continue when e = v_client or e = v_report;
    perform public.enqueue_email(
      p_ticket_id, p_event, e, null, null,
      coalesce(p_payload, '{}'::jsonb) || jsonb_build_object('watcher', true), null);
  end loop;
end $$;

-- -----------------------------------------------------------------------------
-- 5. Ticket triggers (replace the versions from 002 / 008)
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
  d record;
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
      new.first_response_at := null;
      new.workaround_at     := null;
      -- Requesters may flag "Issue type: Recurring"; staff link the series later.
      new.is_recurring      := coalesce(new.is_recurring, false);
    elsif new.reporter_id is null and new.contact_id is null then
      new.reporter_id := v_uid;
    end if;
  end if;

  new.cc_emails := public.clean_emails(new.cc_emails);
  new.hold_sla_minutes := 0;

  -- SLA deadlines
  select * into d from public.sla_deadlines(new.created_at, new.priority, 0);
  new.response_due_at := d.response_due;
  new.initial_due_at  := d.initial_due;
  if new.target_at is null then
    new.target_at := d.final_due;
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
  if new.status = 'in_progress' then
    new.first_response_at := coalesce(new.first_response_at, new.created_at);
  end if;
  if new.status in ('resolved', 'closed') then
    new.resolved_at       := coalesce(new.resolved_at, now());
    new.first_response_at := coalesce(new.first_response_at, new.resolved_at);
    new.workaround_at     := coalesce(new.workaround_at, new.resolved_at);
  end if;
  if new.status = 'closed' then
    new.closed_at := coalesce(new.closed_at, now());
  end if;

  return new;
end $$;

create or replace function public.tickets_before_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_hold_secs bigint;
  v_hold_sla  numeric;
  d           record;
  v_recalc    boolean := false;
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
       or new.target_overridden is distinct from old.target_overridden
       or new.response_due_at   is distinct from old.response_due_at
       or new.initial_due_at    is distinct from old.initial_due_at
       or new.first_response_at is distinct from old.first_response_at
       or new.workaround_at     is distinct from old.workaround_at
       or new.hold_sla_minutes  is distinct from old.hold_sla_minutes then
      raise exception 'Requesters can only edit the title, description and CC emails.' using errcode = '42501';
    end if;
  end if;

  -- Immutable columns
  new.created_at := old.created_at;
  new.number     := old.number;
  new.cc_emails  := public.clean_emails(new.cc_emails);

  -- Final target: explicit reset / manual override / priority change
  if new.target_at is null then
    new.target_overridden := false;
    v_recalc := true;
  elsif new.target_at is distinct from old.target_at then
    new.target_overridden := true;
  end if;
  if new.priority is distinct from old.priority then
    v_recalc := true;
  end if;

  -- On Hold pause / resume (pauses the support-hours clock)
  if new.status = 'on_hold' and old.status <> 'on_hold' then
    new.hold_started_at := now();
  elsif old.status = 'on_hold' and new.status <> 'on_hold' then
    if old.hold_started_at is not null then
      v_hold_secs := greatest(0, floor(extract(epoch from (now() - old.hold_started_at))))::bigint;
      v_hold_sla  := public.sla_minutes_between(old.hold_started_at, now(), new.priority);
      new.total_hold_seconds := old.total_hold_seconds + v_hold_secs;
      new.hold_sla_minutes   := old.hold_sla_minutes + v_hold_sla;
      if new.target_overridden and new.target_at is not null then
        new.target_at := public.sla_add(new.target_at, v_hold_sla, new.priority);
      end if;
      v_recalc := true;
    end if;
    new.hold_started_at := null;
  end if;

  if v_recalc then
    select * into d from public.sla_deadlines(new.created_at, new.priority, new.hold_sla_minutes);
    new.response_due_at := d.response_due;
    new.initial_due_at  := d.initial_due;
    if not new.target_overridden or new.target_at is null then
      new.target_at := d.final_due;
      new.target_overridden := false;
    end if;
  end if;

  -- SLA milestones
  if new.status = 'in_progress' and old.status <> 'in_progress' then
    new.first_response_at := coalesce(new.first_response_at, now());
  end if;
  if new.status in ('resolved', 'closed') and old.status not in ('resolved', 'closed') then
    new.resolved_at       := now();
    new.first_response_at := coalesce(new.first_response_at, now());
    new.workaround_at     := coalesce(new.workaround_at, now());
  end if;

  -- Closed / reopen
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
      if new.template_id is null and new.is_recurring is not distinct from old.is_recurring then
        new.is_recurring := false;
      end if;
    end if;
  end if;

  -- Only bump updated_at for meaningful changes
  if (new.title, new.description, new.priority, new.status, new.assignee_id, new.reporter_id,
      new.contact_id, new.target_at, new.series_id, new.is_recurring, new.workaround_at, new.cc_emails)
     is distinct from
     (old.title, old.description, old.priority, old.status, old.assignee_id, old.reporter_id,
      old.contact_id, old.target_at, old.series_id, old.is_recurring, old.workaround_at, old.cc_emails) then
    new.updated_at := now();
  else
    new.updated_at := old.updated_at;
  end if;

  return new;
end $$;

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
  v_added text[];
begin
  if tg_op = 'DELETE' then
    perform public.refresh_series_stats(old.series_id);
    return old;
  end if;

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

    if new.source <> 'recurring' then
      perform public.notify_client(new.id, 'acknowledgement', '{}'::jsonb, null);
    end if;
    perform public.notify_admins(new.id, 'ticket_created', '{}'::jsonb,
                                 array_remove(array[v_actor, new.assignee_id], null));
    if new.assignee_id is not null and new.assignee_id is distinct from v_actor then
      perform public.notify_profile(new.id, 'assigned', new.assignee_id, jsonb_build_object('on_create', true));
    end if;
    if cardinality(new.cc_emails) > 0 then
      perform public.notify_watchers(new.id, 'watcher_added');
    end if;
    return new;
  end if;

  -- UPDATE: activity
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
  if new.workaround_at is not null and old.workaround_at is null and new.status not in ('resolved', 'closed') then
    insert into public.ticket_activity (ticket_id, actor_id, action, field)
    values (new.id, v_actor, 'workaround_provided', 'workaround_at');
  end if;
  if new.cc_emails is distinct from old.cc_emails then
    insert into public.ticket_activity (ticket_id, actor_id, action, field, old_value, new_value)
    values (new.id, v_actor, 'cc_changed', 'cc_emails',
            array_to_string(old.cc_emails, ', '), array_to_string(new.cc_emails, ', '));
    select coalesce(array_agg(e), array[]::text[]) into v_added
    from unnest(new.cc_emails) e where not (e = any(old.cc_emails));
    if cardinality(v_added) > 0 then
      perform public.notify_watchers(new.id, 'watcher_added', '{}'::jsonb, v_added);
    end if;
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
      perform public.notify_watchers(new.id, 'resolved', v_payload);
      if new.assignee_id is distinct from v_actor then
        perform public.notify_profile(new.id, 'resolved', new.assignee_id, v_payload);
      end if;
    elsif not v_is_done then
      if not public.flag_is_on('mytaskspot.system_update') then
        perform public.notify_client(new.id, 'status_changed', v_payload, v_actor);
        perform public.notify_watchers(new.id, 'status_changed', v_payload);
      end if;
      if new.assignee_id is distinct from v_actor then
        perform public.notify_profile(new.id, 'status_changed', new.assignee_id, v_payload);
      end if;
    end if;
  end if;

  return new;
end $$;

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
    if v_ticket.assignee_id is not null then
      perform public.notify_profile(new.ticket_id, 'client_reply', v_ticket.assignee_id, v_payload);
    else
      perform public.notify_admins(new.ticket_id, 'client_reply', v_payload);
    end if;

    if v_ticket.status in ('on_hold', 'resolved') then
      perform set_config('mytaskspot.system_update', 'on', true);
      update public.tickets set status = 'open' where id = new.ticket_id;
      perform set_config('mytaskspot.system_update', 'off', true);
    end if;
  else
    -- Staff public reply: email the client and CC watchers; counts as the SLA response.
    perform public.notify_client(new.ticket_id, 'public_reply', v_payload, new.author_id);
    perform public.notify_watchers(new.ticket_id, 'public_reply', v_payload);
    if v_ticket.first_response_at is null and v_author_role is distinct from 'requester' then
      perform set_config('mytaskspot.system_update', 'on', true);
      update public.tickets set first_response_at = now() where id = new.ticket_id;
      perform set_config('mytaskspot.system_update', 'off', true);
    end if;
  end if;

  return new;
end $$;

-- -----------------------------------------------------------------------------
-- 6. Backfill existing tickets with the new SLA deadlines
-- -----------------------------------------------------------------------------
update public.tickets t
set response_due_at = d.response_due,
    initial_due_at  = d.initial_due,
    first_response_at = case when t.status in ('resolved', 'closed') then coalesce(t.first_response_at, t.resolved_at)
                             when t.status = 'in_progress' then coalesce(t.first_response_at, t.updated_at)
                             else t.first_response_at end,
    workaround_at = case when t.status in ('resolved', 'closed') then coalesce(t.workaround_at, t.resolved_at)
                         else t.workaround_at end,
    -- NULL = "recalculate from the SLA" (done by the update trigger) for open, non-custom targets
    target_at = case when not t.target_overridden and t.status not in ('resolved', 'closed')
                     then null else t.target_at end
from public.tickets t2
cross join lateral public.sla_deadlines(t2.created_at, t2.priority, 0) d
where t.id = t2.id and t.response_due_at is null;

-- -----------------------------------------------------------------------------
-- 7. tickets_view with SLA milestone states
--    response_state / initial_state: met | met_late | paused | overdue | pending
-- -----------------------------------------------------------------------------
drop view if exists public.tickets_view;
create view public.tickets_view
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
  (t.resolved_at is not null and t.resolved_at > t.target_at) as resolved_late,
  case
    when t.first_response_at is not null then
      case when t.first_response_at <= t.response_due_at then 'met' else 'met_late' end
    when t.status = 'on_hold' then 'paused'
    when now() >= t.response_due_at then 'overdue'
    else 'pending'
  end as response_state,
  case
    when t.workaround_at is not null then
      case when t.workaround_at <= t.initial_due_at then 'met' else 'met_late' end
    when t.status = 'on_hold' then 'paused'
    when now() >= t.initial_due_at then 'overdue'
    else 'pending'
  end as initial_state
from public.tickets t
left join public.profiles rp on rp.id = t.reporter_id
left join public.profiles ap on ap.id = t.assignee_id
left join public.contacts c  on c.id  = t.contact_id
left join public.issue_series s on s.id = t.series_id;

grant select on public.tickets_view to authenticated;
grant select on public.tickets_view to service_role;
revoke all on public.tickets_view from anon;

-- -----------------------------------------------------------------------------
-- Lock down internal helpers (callable from triggers only)
-- -----------------------------------------------------------------------------
revoke execute on function public.notify_watchers(uuid, text, jsonb, text[]) from public, anon, authenticated;
grant execute on function public.sla_tz() to authenticated, service_role;
