  -- =============================================================================
  -- MyTaskSpot 014: In-app pop-up notifications
  -- When a ticket is assigned to someone (by an admin, round-robin for new
  -- chats / emails, or by escalation) they get a pop-up in the corner of the
  -- screen - live if they are online, otherwise the next time they open the app.
  -- Run AFTER 013. Safe to run more than once.
  -- =============================================================================

  create table if not exists public.notifications (
    id          uuid primary key default gen_random_uuid(),
    user_id     uuid not null references public.profiles (id) on delete cascade,
    ticket_id   uuid references public.tickets (id) on delete cascade,
    kind        text not null default 'assigned',
    title       text not null,
    body        text not null default '',
    data        jsonb not null default '{}'::jsonb,
    created_at  timestamptz not null default now(),
    read_at     timestamptz
  );
  create index if not exists notifications_user_unread_idx
    on public.notifications (user_id, created_at desc) where read_at is null;

  alter table public.notifications enable row level security;

  drop policy if exists "notifications: own read" on public.notifications;
  create policy "notifications: own read" on public.notifications
    for select to authenticated using (user_id = auth.uid());
  drop policy if exists "notifications: own mark read" on public.notifications;
  create policy "notifications: own mark read" on public.notifications
    for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

  grant select, update on public.notifications to authenticated;
  grant all on public.notifications to service_role;
  revoke all on public.notifications from anon;

  -- Users may only set read_at
  create or replace function public.notifications_guard()
  returns trigger
  language plpgsql
  security definer
  set search_path = ''
  as $$
  begin
    if auth.uid() is not null
      and (new.user_id, new.ticket_id, new.kind, new.title, new.body, new.data, new.created_at)
          is distinct from
          (old.user_id, old.ticket_id, old.kind, old.title, old.body, old.data, old.created_at) then
      raise exception 'Only the read status of a notification can be changed.' using errcode = '42501';
    end if;
    return new;
  end $$;

  drop trigger if exists notifications_guard on public.notifications;
  create trigger notifications_guard
    before update on public.notifications
    for each row execute function public.notifications_guard();

  -- -----------------------------------------------------------------------------
  -- New assignee -> notification
  -- -----------------------------------------------------------------------------
  create or replace function public.tickets_notify_assignee()
  returns trigger
  language plpgsql
  security definer
  set search_path = ''
  as $$
  declare
    v_actor uuid := auth.uid();
    v_by    text;
  begin
    if new.assignee_id is null or new.assignee_id is not distinct from v_actor then
      return new;
    end if;
    if tg_op = 'UPDATE' and new.assignee_id is not distinct from old.assignee_id then
      return new;
    end if;

    v_by := case
      when v_actor is not null then public.profile_display_name(v_actor)
      when new.source::text = 'chat'  then 'Live chat (automatic)'
      when new.source::text = 'email' then 'Email (automatic)'
      else 'MyTaskSpot'
    end;

    insert into public.notifications (user_id, ticket_id, kind, title, body, data)
    values (
      new.assignee_id,
      new.id,
      'assigned',
      new.title,
      case when new.source::text = 'chat' then 'New live chat assigned to you'
          else 'Ticket assigned to you' end,
      jsonb_build_object(
        'ticket_key', new.ticket_key,
        'priority',   new.priority,
        'source',     new.source,
        'level',      to_jsonb(new) -> 'support_level',
        'by',         v_by
      )
    );
    return new;
  end $$;

  drop trigger if exists tickets_notify_assignee on public.tickets;
  create trigger tickets_notify_assignee
    after insert or update of assignee_id on public.tickets
    for each row execute function public.tickets_notify_assignee();

  revoke execute on function public.tickets_notify_assignee() from public, anon, authenticated;
  revoke execute on function public.notifications_guard() from public, anon, authenticated;

  -- Live delivery through Supabase Realtime (skipped if Realtime isn't available)
  do $$ begin
    alter publication supabase_realtime add table public.notifications;
  exception
    when duplicate_object then null;
    when undefined_object then null;
  end $$;
