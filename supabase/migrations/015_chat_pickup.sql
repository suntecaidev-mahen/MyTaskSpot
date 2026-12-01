-- =============================================================================
-- MyTaskSpot 015: Live chat "pick up"
--
-- * A new member chat is NOT auto-assigned any more. Every available Customer
--   Service agent (team L1) gets a pop-up with a "Pick up" button.
-- * claim_chat(): the first agent to click gets the chat (row lock = only one
--   winner). Everyone else's pop-up changes to "X already picked up this chat".
-- * If an admin assigns the chat instead, the pop-ups update the same way.
-- * Safety net: a chat nobody picks up within 5 minutes is given out by
--   round-robin (pg_cron, every minute).
--
-- Run AFTER 014. Safe to run more than once.
-- =============================================================================

-- Allow internal (trigger) updates of notification content
create or replace function public.notifications_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is not null
     and not public.flag_is_on('mytaskspot.system_update')
     and (new.user_id, new.ticket_id, new.kind, new.title, new.body, new.data, new.created_at)
         is distinct from
         (old.user_id, old.ticket_id, old.kind, old.title, old.body, old.data, old.created_at) then
    raise exception 'Only the read status of a notification can be changed.' using errcode = '42501';
  end if;
  return new;
end $$;

-- -----------------------------------------------------------------------------
-- Pop-up to every available CS agent (fallback: admins) for a waiting chat
-- -----------------------------------------------------------------------------
create or replace function public.broadcast_chat_waiting(p_ticket_id uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_t     public.tickets%rowtype;
  v_s     public.chat_sessions%rowtype;
  v_count integer := 0;
begin
  select * into v_t from public.tickets where id = p_ticket_id;
  select * into v_s from public.chat_sessions where ticket_id = p_ticket_id;
  if not found then return 0; end if;

  insert into public.notifications (user_id, ticket_id, kind, title, body, data)
  select p.id, v_t.id, 'chat_waiting', v_t.title, 'New live chat waiting',
         jsonb_build_object(
           'ticket_key', v_t.ticket_key,
           'priority',   v_t.priority,
           'source',     v_t.source,
           'member',     v_s.member_name,
           'by',         'Live chat'
         )
  from public.profiles p
  where p.role = 'agent' and p.is_active and p.is_available and p.support_level = 'L1';
  get diagnostics v_count = row_count;

  if v_count = 0 then
    insert into public.notifications (user_id, ticket_id, kind, title, body, data)
    select p.id, v_t.id, 'chat_waiting', v_t.title, 'New live chat waiting',
           jsonb_build_object(
             'ticket_key', v_t.ticket_key,
             'priority',   v_t.priority,
             'source',     v_t.source,
             'member',     v_s.member_name,
             'by',         'Live chat (no CS agent available)'
           )
    from public.profiles p
    where p.role = 'admin' and p.is_active;
    get diagnostics v_count = row_count;
  end if;
  return v_count;
end $$;

-- -----------------------------------------------------------------------------
-- start_chat_ticket: same as 012, but leaves the chat unassigned + broadcasts
-- -----------------------------------------------------------------------------
create or replace function public.start_chat_ticket(
  p_name        text,
  p_email       text,
  p_card        text,
  p_description text,
  p_token_hash  text,
  p_ip_hash     text default null
)
returns table (session_id uuid, ticket_id uuid, ticket_key text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name    text := btrim(coalesce(p_name, ''));
  v_email   text := lower(btrim(coalesce(p_email, '')));
  v_card    text := btrim(coalesce(p_card, ''));
  v_desc    text := btrim(coalesce(p_description, ''));
  v_contact public.contacts%rowtype;
  v_prio    public.ticket_priority;
  v_ticket  public.tickets%rowtype;
  v_session uuid;
  v_first   text;
begin
  if char_length(v_name) not between 1 and 100 then
    raise exception 'Please enter your name.' using errcode = 'P0001';
  end if;
  if v_email !~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' or char_length(v_email) > 254 then
    raise exception 'Please enter a valid email address.' using errcode = 'P0001';
  end if;
  if char_length(v_card) not between 1 and 40 then
    raise exception 'Please enter your loyalty card number.' using errcode = 'P0001';
  end if;
  if char_length(v_desc) not between 5 and 5000 then
    raise exception 'Please describe the issue (5 to 5,000 characters).' using errcode = 'P0001';
  end if;

  if (select count(*) from public.chat_sessions s
      where lower(s.member_email) = v_email and s.created_at > now() - interval '1 hour') >= 5 then
    raise exception 'You have started several chats in the last hour. Please continue in your existing chat or try again later.' using errcode = 'P0001';
  end if;
  if p_ip_hash is not null
     and (select count(*) from public.chat_sessions s
          where s.ip_hash = p_ip_hash and s.created_at > now() - interval '1 hour') >= 15 then
    raise exception 'Too many chats from this network. Please try again later.' using errcode = 'P0001';
  end if;

  select * into v_contact from public.contacts c where lower(c.email) = v_email;
  if found then
    if v_contact.is_blocked then
      raise exception 'Sorry, we can''t start a chat for this email address.' using errcode = 'P0001';
    end if;
    update public.contacts set name = v_name, loyalty_card = v_card where id = v_contact.id;
  else
    insert into public.contacts (email, name, loyalty_card)
    values (v_email, v_name, v_card)
    returning * into v_contact;
  end if;

  select email_default_priority into v_prio from public.app_settings where id;
  v_first := split_part(v_desc, E'\n', 1);

  -- Unassigned on purpose: agents pick it up (see claim_chat)
  insert into public.tickets (title, description, priority, source, contact_id)
  values (
    left('Chat: ' || v_first, 200),
    format(E'Live chat from %s\nLoyalty card: %s\nEmail: %s\n\n%s', v_name, v_card, v_email, v_desc),
    coalesce(v_prio, 'P2'),
    'chat',
    v_contact.id
  )
  returning * into v_ticket;

  insert into public.chat_sessions (ticket_id, contact_id, token_hash, member_name, member_email, loyalty_card, ip_hash)
  values (v_ticket.id, v_contact.id, p_token_hash, v_name, v_email, v_card, p_ip_hash)
  returning id into v_session;

  perform public.broadcast_chat_waiting(v_ticket.id);

  return query select v_session, v_ticket.id, v_ticket.ticket_key;
end $$;

-- -----------------------------------------------------------------------------
-- claim_chat: first agent wins
-- -----------------------------------------------------------------------------
create or replace function public.claim_chat(p_ticket_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_t public.tickets%rowtype;
begin
  if auth.uid() is null or not public.is_staff() or not public.is_active_user() then
    raise exception 'Only Customer Service and Admins can pick up chats.' using errcode = '42501';
  end if;

  select * into v_t from public.tickets where id = p_ticket_id for update;
  if not found then
    raise exception 'Chat not found.' using errcode = 'P0002';
  end if;

  if v_t.assignee_id is not null then
    return jsonb_build_object(
      'ok', v_t.assignee_id = auth.uid(),
      'by', public.profile_display_name(v_t.assignee_id),
      'ticket_key', v_t.ticket_key
    );
  end if;

  update public.tickets set assignee_id = auth.uid() where id = p_ticket_id;
  return jsonb_build_object('ok', true, 'by', public.profile_display_name(auth.uid()), 'ticket_key', v_t.ticket_key);
end $$;

-- -----------------------------------------------------------------------------
-- Assignment trigger (replaces 014): personal pop-up for the new assignee +
-- "already picked up by X" on everyone's waiting-chat pop-ups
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
  v_name  text;
begin
  if new.assignee_id is null then
    return new;
  end if;
  if tg_op = 'UPDATE' and new.assignee_id is not distinct from old.assignee_id then
    return new;
  end if;

  -- Waiting-chat pop-ups: show who took it
  if tg_op = 'UPDATE' then
    v_name := public.profile_display_name(new.assignee_id);
    perform set_config('mytaskspot.system_update', 'on', true);
    update public.notifications
    set data = data || jsonb_build_object('claimed_by', v_name, 'claimed_by_id', new.assignee_id, 'claimed_at', now())
    where ticket_id = new.id and kind = 'chat_waiting' and not (data ? 'claimed_by');
    perform set_config('mytaskspot.system_update', 'off', true);
  end if;

  if new.assignee_id is not distinct from v_actor then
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

-- -----------------------------------------------------------------------------
-- Safety net: chats nobody picked up within 5 minutes -> round-robin
-- -----------------------------------------------------------------------------
create or replace function public.assign_waiting_chats()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
  v_agent uuid;
  v_done integer := 0;
begin
  for r in
    select t.id
    from public.tickets t
    join public.chat_sessions s on s.ticket_id = t.id
    where t.assignee_id is null
      and t.status not in ('resolved', 'closed')
      and s.created_at < now() - interval '5 minutes'
      and s.created_at > now() - interval '7 days'
    order by s.created_at
    for update of t skip locked
  loop
    v_agent := public.pick_round_robin_agent();
    exit when v_agent is null;
    update public.tickets set assignee_id = v_agent where id = r.id;
    v_done := v_done + 1;
  end loop;
  return v_done;
end $$;

revoke execute on function public.broadcast_chat_waiting(uuid) from public, anon, authenticated;
revoke execute on function public.assign_waiting_chats() from public, anon, authenticated;
revoke execute on function public.start_chat_ticket(text, text, text, text, text, text) from public, anon, authenticated;
grant  execute on function public.start_chat_ticket(text, text, text, text, text, text) to service_role;
revoke execute on function public.claim_chat(uuid) from public, anon;
grant  execute on function public.claim_chat(uuid) to authenticated, service_role;

-- Every minute (only if pg_cron is installed - see 005)
do $$ begin
  if exists (select 1 from pg_namespace where nspname = 'cron') then
    perform cron.unschedule('mytaskspot-chat-fallback')
    where exists (select 1 from cron.job where jobname = 'mytaskspot-chat-fallback');
    perform cron.schedule('mytaskspot-chat-fallback', '* * * * *', 'select public.assign_waiting_chats();');
  end if;
end $$;
