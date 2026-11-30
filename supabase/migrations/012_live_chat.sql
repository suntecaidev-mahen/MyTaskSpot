-- =============================================================================
-- MyTaskSpot 012: Live chat for members
--
-- A member opens the public chat link (or the chat bubble on your website),
-- enters name, loyalty card number, email and the issue (+ screenshots/videos).
-- That immediately creates a ticket (source = 'chat') assigned round-robin to
-- Customer Service (L1). Messages in the chat are the ticket's public
-- conversation, so CS can answer from the Live chats inbox or the ticket page.
--
-- Members never get database access: the app's server talks to the database
-- for them after checking their secret chat key (only its hash is stored).
--
-- Run AFTER 011. Safe to run more than once.
-- =============================================================================

alter type public.ticket_source add value if not exists 'chat';

alter table public.contacts
  add column if not exists loyalty_card text;

-- Screenshots / videos up to 20 MB
update storage.buckets
set file_size_limit = greatest(coalesce(file_size_limit, 0), 20971520)
where id = 'ticket-attachments';

-- -----------------------------------------------------------------------------
-- chat_sessions: one per chat (= one ticket)
-- -----------------------------------------------------------------------------
create table if not exists public.chat_sessions (
  id                      uuid primary key default gen_random_uuid(),
  ticket_id               uuid not null unique references public.tickets (id) on delete cascade,
  contact_id              uuid references public.contacts (id) on delete set null,
  token_hash              text not null,
  member_name             text not null check (char_length(member_name) between 1 and 100),
  member_email            text not null check (char_length(member_email) between 3 and 254),
  loyalty_card            text not null check (char_length(loyalty_card) between 1 and 40),
  ip_hash                 text,
  status                  text not null default 'open' check (status in ('open', 'ended')),
  member_last_seen_at     timestamptz not null default now(),
  member_last_message_at  timestamptz not null default now(),
  staff_last_message_at   timestamptz,
  staff_last_read_at      timestamptz,
  created_at              timestamptz not null default now(),
  ended_at                timestamptz
);
create index if not exists chat_sessions_recent_idx on public.chat_sessions (member_last_message_at desc);
create index if not exists chat_sessions_email_idx  on public.chat_sessions (lower(member_email), created_at);
create index if not exists chat_sessions_ip_idx     on public.chat_sessions (ip_hash, created_at);

alter table public.chat_sessions enable row level security;

drop policy if exists "chat_sessions: staff read" on public.chat_sessions;
create policy "chat_sessions: staff read" on public.chat_sessions
  for select to authenticated using (public.is_staff());
drop policy if exists "chat_sessions: staff update" on public.chat_sessions;
create policy "chat_sessions: staff update" on public.chat_sessions
  for update to authenticated using (public.is_staff()) with check (public.is_staff());

grant select, update on public.chat_sessions to authenticated;
grant all on public.chat_sessions to service_role;
revoke all on public.chat_sessions from anon;

-- Staff may only change their read marker / end the chat
create or replace function public.chat_sessions_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is not null then
    if (new.ticket_id, new.contact_id, new.token_hash, new.member_name, new.member_email,
        new.loyalty_card, new.ip_hash, new.created_at, new.member_last_seen_at, new.member_last_message_at)
       is distinct from
       (old.ticket_id, old.contact_id, old.token_hash, old.member_name, old.member_email,
        old.loyalty_card, old.ip_hash, old.created_at, old.member_last_seen_at, old.member_last_message_at) then
      raise exception 'Only the read status of a chat can be changed.' using errcode = '42501';
    end if;
  end if;
  if new.status = 'ended' and old.status <> 'ended' then
    new.ended_at := now();
  end if;
  return new;
end $$;

drop trigger if exists chat_sessions_guard on public.chat_sessions;
create trigger chat_sessions_guard
  before update on public.chat_sessions
  for each row execute function public.chat_sessions_guard();

-- Keep "last message" times in step with the conversation
create or replace function public.comments_chat_after()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.visibility <> 'public' then
    return new;
  end if;
  if new.author_contact_id is not null then
    update public.chat_sessions
    set member_last_message_at = new.created_at
    where ticket_id = new.ticket_id;
  elsif new.author_id is not null
        and exists (select 1 from public.profiles where id = new.author_id and role in ('admin', 'agent')) then
    update public.chat_sessions
    set staff_last_message_at = new.created_at,
        staff_last_read_at    = greatest(coalesce(staff_last_read_at, new.created_at), new.created_at)
    where ticket_id = new.ticket_id;
  end if;
  return new;
end $$;

drop trigger if exists comments_chat_after on public.ticket_comments;
create trigger comments_chat_after
  after insert on public.ticket_comments
  for each row execute function public.comments_chat_after();

-- -----------------------------------------------------------------------------
-- start_chat_ticket: called by the app server only (service role)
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

  -- Spam protection
  if (select count(*) from public.chat_sessions s
      where lower(s.member_email) = v_email and s.created_at > now() - interval '1 hour') >= 5 then
    raise exception 'You have started several chats in the last hour. Please continue in your existing chat or try again later.' using errcode = 'P0001';
  end if;
  if p_ip_hash is not null
     and (select count(*) from public.chat_sessions s
          where s.ip_hash = p_ip_hash and s.created_at > now() - interval '1 hour') >= 15 then
    raise exception 'Too many chats from this network. Please try again later.' using errcode = 'P0001';
  end if;

  -- Contact (the member)
  select * into v_contact from public.contacts c where lower(c.email) = v_email;
  if found then
    if v_contact.is_blocked then
      raise exception 'Sorry, we can''t start a chat for this email address.' using errcode = 'P0001';
    end if;
    update public.contacts
    set name = v_name, loyalty_card = v_card
    where id = v_contact.id;
  else
    insert into public.contacts (email, name, loyalty_card)
    values (v_email, v_name, v_card)
    returning * into v_contact;
  end if;

  select email_default_priority into v_prio from public.app_settings where id;
  v_first := split_part(v_desc, E'\n', 1);

  insert into public.tickets (title, description, priority, source, contact_id, assignee_id)
  values (
    left('Chat: ' || v_first, 200),
    format(E'Live chat from %s\nLoyalty card: %s\nEmail: %s\n\n%s', v_name, v_card, v_email, v_desc),
    coalesce(v_prio, 'P2'),
    'chat',
    v_contact.id,
    public.pick_round_robin_agent()
  )
  returning * into v_ticket;

  insert into public.chat_sessions (ticket_id, contact_id, token_hash, member_name, member_email, loyalty_card, ip_hash)
  values (v_ticket.id, v_contact.id, p_token_hash, v_name, v_email, v_card, p_ip_hash)
  returning id into v_session;

  return query select v_session, v_ticket.id, v_ticket.ticket_key;
end $$;

revoke execute on function public.start_chat_ticket(text, text, text, text, text, text) from public, anon, authenticated;
grant  execute on function public.start_chat_ticket(text, text, text, text, text, text) to service_role;
revoke execute on function public.comments_chat_after() from public, anon, authenticated;
revoke execute on function public.chat_sessions_guard() from public, anon, authenticated;
