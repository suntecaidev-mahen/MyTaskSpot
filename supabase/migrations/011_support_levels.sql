-- =============================================================================
-- MyTaskSpot 011: Support levels (L1 / L2 / L3) and escalation
--
--   L1 = Customer Service            (first line, every new ticket starts here)
--   L2 = Digital & Application team
--   L3 = Backend Development team
--
-- * tickets.support_level  - which bucket the ticket is in (default L1)
-- * profiles.support_level - which team a staff member belongs to (default L1)
-- * escalate_ticket(...)   - moves a ticket to another level with a REQUIRED
--                            handover note (saved as an internal note), and
--                            assigns it round-robin to someone in that team.
-- * Activity "level_changed" + "escalated" emails to the receiving team.
--
-- Run AFTER 010. Safe to run more than once.
-- =============================================================================

do $$ begin
  create type public.support_level as enum ('L1', 'L2', 'L3');
exception when duplicate_object then null; end $$;

alter table public.profiles
  add column if not exists support_level public.support_level not null default 'L1';

alter table public.tickets
  add column if not exists support_level public.support_level not null default 'L1',
  add column if not exists escalated_at  timestamptz;

create index if not exists tickets_level_active_idx
  on public.tickets (support_level) where status not in ('resolved', 'closed');

-- -----------------------------------------------------------------------------
-- Team names (used in notes and emails)
-- -----------------------------------------------------------------------------
create or replace function public.support_level_name(p public.support_level)
returns text
language sql
immutable
set search_path = ''
as $$
  select case p
    when 'L1' then 'Customer Service'
    when 'L2' then 'Digital & Application'
    when 'L3' then 'Backend Development'
  end;
$$;

-- -----------------------------------------------------------------------------
-- Only admins may change someone's team
-- -----------------------------------------------------------------------------
create or replace function public.profiles_level_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.support_level is distinct from old.support_level
     and auth.uid() is not null and not public.is_admin() then
    raise exception 'Only admins can change a user''s support team.' using errcode = '42501';
  end if;
  return new;
end $$;

drop trigger if exists profiles_level_guard on public.profiles;
create trigger profiles_level_guard
  before update on public.profiles
  for each row execute function public.profiles_level_guard();

-- -----------------------------------------------------------------------------
-- Round-robin per level. New tickets keep using L1 (Customer Service).
-- -----------------------------------------------------------------------------
create or replace function public.pick_level_agent(p_level public.support_level)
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
  where role = 'agent' and is_active and is_available and support_level = p_level
  order by last_assigned_at asc nulls first, created_at asc
  limit 1
  for update skip locked;

  if v_id is not null then
    update public.profiles set last_assigned_at = now() where id = v_id;
  end if;
  return v_id;
end $$;

create or replace function public.pick_round_robin_agent()
returns uuid
language sql
security definer
set search_path = ''
as $$
  select public.pick_level_agent('L1');
$$;

-- -----------------------------------------------------------------------------
-- Ticket guard: requesters always start at L1 and can't move levels.
-- (Fires after tickets_before_insert / tickets_before_update - alphabetical.)
-- -----------------------------------------------------------------------------
create or replace function public.tickets_level_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if auth.uid() is not null and not public.is_staff() then
      new.support_level := 'L1';
    end if;
    new.escalated_at := case when new.support_level <> 'L1' then now() else null end;
    return new;
  end if;

  if new.support_level is distinct from old.support_level then
    if auth.uid() is not null and not public.is_staff() then
      raise exception 'Only staff can move a ticket between support levels.' using errcode = '42501';
    end if;
    new.escalated_at := now();
    new.updated_at   := now();
  else
    new.escalated_at := old.escalated_at;
  end if;
  return new;
end $$;

drop trigger if exists tickets_level_guard on public.tickets;
create trigger tickets_level_guard
  before insert or update on public.tickets
  for each row execute function public.tickets_level_guard();

-- -----------------------------------------------------------------------------
-- Activity + emails when the level changes
-- -----------------------------------------------------------------------------
create or replace function public.tickets_level_after()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor   uuid := auth.uid();
  v_payload jsonb;
  v_note    text;
  v_sent    integer := 0;
  r record;
begin
  if new.support_level is not distinct from old.support_level then
    return new;
  end if;

  insert into public.ticket_activity (ticket_id, actor_id, action, field, old_value, new_value)
  values (new.id, v_actor, 'level_changed', 'support_level',
          old.support_level::text, new.support_level::text);

  v_note := current_setting('mytaskspot.handover_note', true);
  v_payload := jsonb_build_object(
    'old_level', old.support_level,
    'new_level', new.support_level,
    'team', public.support_level_name(new.support_level),
    'note', left(coalesce(v_note, ''), 2000),
    'by', public.profile_display_name(v_actor)
  );

  -- Everyone in the receiving team (the new assignee also gets the "assigned" email)
  for r in
    select id from public.profiles
    where role = 'agent' and is_active and support_level = new.support_level
      and id is distinct from v_actor
  loop
    perform public.notify_profile(new.id, 'escalated', r.id, v_payload);
    v_sent := v_sent + 1;
  end loop;

  -- Nobody in that team yet: tell the admins so it isn't missed
  if v_sent = 0 then
    perform public.notify_admins(new.id, 'escalated', v_payload,
                                 array_remove(array[v_actor], null));
  end if;

  return new;
end $$;

drop trigger if exists tickets_level_after on public.tickets;
create trigger tickets_level_after
  after update of support_level on public.tickets
  for each row execute function public.tickets_level_after();

-- -----------------------------------------------------------------------------
-- escalate_ticket: the one way the app moves tickets between levels
--   p_assignee_id NULL = round-robin within the receiving team
-- -----------------------------------------------------------------------------
create or replace function public.escalate_ticket(
  p_ticket_id   uuid,
  p_level       public.support_level,
  p_note        text,
  p_assignee_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_t        public.tickets%rowtype;
  v_assignee uuid;
  v_note     text := btrim(coalesce(p_note, ''));
begin
  if auth.uid() is null or not public.is_staff() or not public.is_active_user() then
    raise exception 'Only Customer Service and Admins can escalate tickets.' using errcode = '42501';
  end if;

  select * into v_t from public.tickets where id = p_ticket_id for update;
  if not found then
    raise exception 'Ticket not found.' using errcode = 'P0002';
  end if;
  if v_t.status in ('resolved', 'closed') then
    raise exception 'Reopen the ticket before moving it to another level.' using errcode = 'P0001';
  end if;
  if v_t.support_level = p_level then
    raise exception 'The ticket is already at %.', p_level using errcode = 'P0001';
  end if;
  if char_length(v_note) < 5 then
    raise exception 'Add a handover note so the next team has all the information.' using errcode = 'P0001';
  end if;
  if char_length(v_note) > 10000 then
    raise exception 'The handover note is too long (max 10,000 characters).' using errcode = 'P0001';
  end if;

  if p_assignee_id is not null then
    if not exists (select 1 from public.profiles
                   where id = p_assignee_id and is_active and role in ('agent', 'admin')) then
      raise exception 'That person can''t be assigned.' using errcode = 'P0001';
    end if;
    v_assignee := p_assignee_id;
  else
    v_assignee := public.pick_level_agent(p_level);
  end if;

  -- Handover note (internal, never emailed to the client)
  insert into public.ticket_comments (ticket_id, author_id, visibility, body)
  values (p_ticket_id, auth.uid(), 'internal',
          format('%s from %s (%s) to %s (%s)',
                 case when p_level > v_t.support_level then 'Escalated' else 'Moved back' end,
                 v_t.support_level, public.support_level_name(v_t.support_level),
                 p_level, public.support_level_name(p_level))
          || E'\n\n' || v_note);

  perform set_config('mytaskspot.handover_note', v_note, true);
  update public.tickets
  set support_level = p_level,
      assignee_id   = v_assignee
  where id = p_ticket_id;
  perform set_config('mytaskspot.handover_note', '', true);

  return v_assignee;
end $$;

-- -----------------------------------------------------------------------------
-- tickets_view: re-create so it includes the new columns + last activity time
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
  end as initial_state,
  greatest(t.updated_at,
           (select max(a.created_at) from public.ticket_activity a where a.ticket_id = t.id)
  ) as last_activity_at
from public.tickets t
left join public.profiles rp on rp.id = t.reporter_id
left join public.profiles ap on ap.id = t.assignee_id
left join public.contacts c  on c.id  = t.contact_id
left join public.issue_series s on s.id = t.series_id;

grant select on public.tickets_view to authenticated;
grant select on public.tickets_view to service_role;
revoke all on public.tickets_view from anon;

-- -----------------------------------------------------------------------------
-- Permissions
-- -----------------------------------------------------------------------------
revoke execute on function public.pick_level_agent(public.support_level) from public, anon, authenticated;
revoke execute on function public.escalate_ticket(uuid, public.support_level, text, uuid) from public, anon;
grant  execute on function public.escalate_ticket(uuid, public.support_level, text, uuid) to authenticated, service_role;
grant  execute on function public.support_level_name(public.support_level) to authenticated, service_role;
