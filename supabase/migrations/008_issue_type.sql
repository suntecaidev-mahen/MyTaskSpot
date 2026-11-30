-- =============================================================================
-- MyTaskSpot · 008_issue_type.sql
-- "Issue type: First time / Recurring" on the ticket form.
-- Lets Requesters flag a new ticket as Recurring (is_recurring = true);
-- staff then link it to the right recurring issue. Safe to re-run.
--
-- (Already included in 002_functions_triggers.sql for new installs; run this
--  file if you ran 002 before 2026-12-01.)
-- =============================================================================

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
