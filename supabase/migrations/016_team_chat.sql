-- =============================================================================
-- MyTaskSpot 016: Internal team chat
--
-- * Direct (1-to-1) chats and group chats between signed-in users.
-- * Share documents, images and videos (max 20 MB each) - private storage,
--   only members of the chat can open them.
-- * Requesters may only chat with staff (never with other customers) and
--   never see staff email addresses. Only Admins / Customer Service create groups.
-- * Live updates via Supabase Realtime.
--
-- Run AFTER 015. Safe to run more than once.
-- =============================================================================

create table if not exists public.conversations (
  id              uuid primary key default gen_random_uuid(),
  kind            text not null check (kind in ('direct', 'group')),
  name            text check (name is null or char_length(name) between 1 and 80),
  direct_key      text unique,          -- "<smaller uuid>:<larger uuid>" for direct chats
  created_by      uuid references public.profiles (id) on delete set null,
  created_at      timestamptz not null default now(),
  last_message_at timestamptz not null default now()
);

create table if not exists public.conversation_members (
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  user_id         uuid not null references public.profiles (id) on delete cascade,
  role            text not null default 'member' check (role in ('owner', 'member')),
  joined_at       timestamptz not null default now(),
  last_read_at    timestamptz not null default now(),
  primary key (conversation_id, user_id)
);
create index if not exists conversation_members_user_idx on public.conversation_members (user_id);

create table if not exists public.team_messages (
  id              uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  sender_id       uuid references public.profiles (id) on delete set null,
  body            text not null default '' check (char_length(body) <= 10000),
  created_at      timestamptz not null default now()
);
create index if not exists team_messages_conv_idx on public.team_messages (conversation_id, created_at);

create table if not exists public.team_message_files (
  id              uuid primary key default gen_random_uuid(),
  message_id      uuid not null references public.team_messages (id) on delete cascade,
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  storage_path    text not null unique,      -- "<conversation_id>/<uuid>-<file name>"
  file_name       text not null,
  content_type    text,
  size_bytes      integer not null default 0 check (size_bytes between 0 and 20971520),
  created_at      timestamptz not null default now()
);
create index if not exists team_message_files_msg_idx on public.team_message_files (message_id);

-- -----------------------------------------------------------------------------
-- Helpers
-- -----------------------------------------------------------------------------
create or replace function public.is_conversation_member(p_conv uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.conversation_members m
    where m.conversation_id = p_conv and m.user_id = auth.uid()
  ) and public.is_active_user();
$$;

-- People you can chat with. Staff see everyone active; requesters see staff only.
-- Emails are shown to staff only.
create or replace function public.chat_directory()
returns table (id uuid, full_name text, email text, role public.user_role, avatar text, support_level text)
language sql
stable
security definer
set search_path = ''
as $$
  select p.id,
         coalesce(nullif(p.full_name, ''), split_part(p.email, '@', 1)),
         case when public.is_staff() then p.email else null end,
         p.role,
         to_jsonb(p) ->> 'avatar',
         to_jsonb(p) ->> 'support_level'
  from public.profiles p
  where p.is_active
    and p.id <> auth.uid()
    and public.is_active_user()
    and (public.is_staff() or p.role in ('admin', 'agent'))
  order by p.role <> 'admin', coalesce(nullif(p.full_name, ''), p.email);
$$;

-- -----------------------------------------------------------------------------
-- Row Level Security
-- -----------------------------------------------------------------------------
alter table public.conversations        enable row level security;
alter table public.conversation_members enable row level security;
alter table public.team_messages        enable row level security;
alter table public.team_message_files   enable row level security;

drop policy if exists "conversations: members read" on public.conversations;
create policy "conversations: members read" on public.conversations
  for select to authenticated using (public.is_conversation_member(id));

drop policy if exists "conversation_members: members read" on public.conversation_members;
create policy "conversation_members: members read" on public.conversation_members
  for select to authenticated using (public.is_conversation_member(conversation_id));
drop policy if exists "conversation_members: own read marker" on public.conversation_members;
create policy "conversation_members: own read marker" on public.conversation_members
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists "team_messages: members read" on public.team_messages;
create policy "team_messages: members read" on public.team_messages
  for select to authenticated using (public.is_conversation_member(conversation_id));
drop policy if exists "team_messages: members send" on public.team_messages;
create policy "team_messages: members send" on public.team_messages
  for insert to authenticated
  with check (sender_id = auth.uid() and public.is_conversation_member(conversation_id));

drop policy if exists "team_message_files: members read" on public.team_message_files;
create policy "team_message_files: members read" on public.team_message_files
  for select to authenticated using (public.is_conversation_member(conversation_id));
drop policy if exists "team_message_files: sender attaches" on public.team_message_files;
create policy "team_message_files: sender attaches" on public.team_message_files
  for insert to authenticated
  with check (
    public.is_conversation_member(conversation_id)
    and exists (select 1 from public.team_messages m
                where m.id = message_id and m.sender_id = auth.uid()
                  and m.conversation_id = team_message_files.conversation_id)
    and storage_path like conversation_id::text || '/%'
  );

grant select on public.conversations to authenticated;
grant select, update on public.conversation_members to authenticated;
grant select, insert on public.team_messages to authenticated;
grant select, insert on public.team_message_files to authenticated;
grant all on public.conversations, public.conversation_members, public.team_messages, public.team_message_files to service_role;
revoke all on public.conversations, public.conversation_members, public.team_messages, public.team_message_files from anon;

-- Members may only move their own read marker
create or replace function public.conversation_members_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is not null and not public.flag_is_on('mytaskspot.system_update')
     and (new.conversation_id, new.user_id, new.role, new.joined_at)
         is distinct from (old.conversation_id, old.user_id, old.role, old.joined_at) then
    raise exception 'Only the read status can be changed.' using errcode = '42501';
  end if;
  return new;
end $$;

drop trigger if exists conversation_members_guard on public.conversation_members;
create trigger conversation_members_guard
  before update on public.conversation_members
  for each row execute function public.conversation_members_guard();

-- New message: bump the conversation and the sender's read marker
create or replace function public.team_messages_after_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.conversations set last_message_at = new.created_at where id = new.conversation_id;
  perform set_config('mytaskspot.system_update', 'on', true);
  update public.conversation_members set last_read_at = new.created_at
  where conversation_id = new.conversation_id and user_id = new.sender_id;
  perform set_config('mytaskspot.system_update', 'off', true);
  return new;
end $$;

drop trigger if exists team_messages_after_insert on public.team_messages;
create trigger team_messages_after_insert
  after insert on public.team_messages
  for each row execute function public.team_messages_after_insert();

-- -----------------------------------------------------------------------------
-- Actions (RPC)
-- -----------------------------------------------------------------------------
-- Open (or create) a 1-to-1 chat
create or replace function public.start_direct_chat(p_user uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me   uuid := auth.uid();
  v_key  text;
  v_conv uuid;
  v_other public.profiles%rowtype;
begin
  if v_me is null or not public.is_active_user() then
    raise exception 'Please sign in.' using errcode = '42501';
  end if;
  if p_user = v_me then
    raise exception 'Choose someone else to chat with.' using errcode = 'P0001';
  end if;
  select * into v_other from public.profiles where id = p_user and is_active;
  if not found then
    raise exception 'That person is not available.' using errcode = 'P0001';
  end if;
  if not public.is_staff() and v_other.role not in ('admin', 'agent') then
    raise exception 'You can chat with our staff only.' using errcode = '42501';
  end if;

  v_key := least(v_me::text, p_user::text) || ':' || greatest(v_me::text, p_user::text);
  select id into v_conv from public.conversations where direct_key = v_key;
  if v_conv is null then
    insert into public.conversations (kind, direct_key, created_by)
    values ('direct', v_key, v_me)
    on conflict (direct_key) do nothing
    returning id into v_conv;
    if v_conv is null then
      select id into v_conv from public.conversations where direct_key = v_key;
    end if;
    insert into public.conversation_members (conversation_id, user_id, role)
    values (v_conv, v_me, 'owner'), (v_conv, p_user, 'member')
    on conflict do nothing;
  end if;
  return v_conv;
end $$;

-- Create a group (Admins / Customer Service)
create or replace function public.create_team_group(p_name text, p_members uuid[])
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me   uuid := auth.uid();
  v_conv uuid;
  v_name text := btrim(coalesce(p_name, ''));
begin
  if v_me is null or not public.is_staff() or not public.is_active_user() then
    raise exception 'Only Admins and Customer Service can create groups.' using errcode = '42501';
  end if;
  if char_length(v_name) not between 1 and 80 then
    raise exception 'Give the group a name (max 80 characters).' using errcode = 'P0001';
  end if;

  insert into public.conversations (kind, name, created_by)
  values ('group', v_name, v_me)
  returning id into v_conv;

  insert into public.conversation_members (conversation_id, user_id, role)
  values (v_conv, v_me, 'owner');
  insert into public.conversation_members (conversation_id, user_id)
  select v_conv, p.id from public.profiles p
  where p.id = any(coalesce(p_members, array[]::uuid[])) and p.is_active and p.id <> v_me
  on conflict do nothing;
  return v_conv;
end $$;

-- Add people to a group (group owner or any admin)
create or replace function public.add_team_group_members(p_conv uuid, p_members uuid[])
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_n integer;
begin
  if not exists (select 1 from public.conversations c where c.id = p_conv and c.kind = 'group') then
    raise exception 'Group not found.' using errcode = 'P0002';
  end if;
  if not (public.is_admin() or exists (
      select 1 from public.conversation_members m
      where m.conversation_id = p_conv and m.user_id = auth.uid() and m.role = 'owner')) then
    raise exception 'Only the group owner or an admin can add people.' using errcode = '42501';
  end if;
  insert into public.conversation_members (conversation_id, user_id)
  select p_conv, p.id from public.profiles p
  where p.id = any(coalesce(p_members, array[]::uuid[])) and p.is_active
  on conflict do nothing;
  get diagnostics v_n = row_count;
  return v_n;
end $$;

-- Leave a group
create or replace function public.leave_team_group(p_conv uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.conversation_members m
  using public.conversations c
  where c.id = m.conversation_id and c.kind = 'group'
    and m.conversation_id = p_conv and m.user_id = auth.uid();
end $$;

-- My chats with last message preview and unread count
create or replace function public.my_team_chats()
returns table (
  id uuid, kind text, name text, last_message_at timestamptz,
  unread integer, member_count integer,
  other_id uuid, other_name text, other_avatar text, other_role public.user_role,
  last_body text, last_sender text, last_has_files boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  select c.id, c.kind, c.name, c.last_message_at,
    (select count(*)::int from public.team_messages t
      where t.conversation_id = c.id and t.created_at > me.last_read_at
        and t.sender_id is distinct from auth.uid()),
    (select count(*)::int from public.conversation_members x where x.conversation_id = c.id),
    o.id,
    coalesce(nullif(o.full_name, ''), split_part(o.email, '@', 1)),
    to_jsonb(o) ->> 'avatar',
    o.role,
    lm.body,
    coalesce(nullif(lp.full_name, ''), split_part(lp.email, '@', 1)),
    exists (select 1 from public.team_message_files f where f.message_id = lm.id)
  from public.conversation_members me
  join public.conversations c on c.id = me.conversation_id
  left join lateral (
    select p.* from public.conversation_members om
    join public.profiles p on p.id = om.user_id
    where c.kind = 'direct' and om.conversation_id = c.id and om.user_id <> auth.uid()
    limit 1
  ) o on true
  left join lateral (
    select t.* from public.team_messages t
    where t.conversation_id = c.id
    order by t.created_at desc limit 1
  ) lm on true
  left join public.profiles lp on lp.id = lm.sender_id
  where me.user_id = auth.uid() and public.is_active_user()
  order by c.last_message_at desc;
$$;

create or replace function public.team_chat_unread()
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(sum((
    select count(*) from public.team_messages t
    where t.conversation_id = me.conversation_id and t.created_at > me.last_read_at
      and t.sender_id is distinct from auth.uid())), 0)::int
  from public.conversation_members me
  where me.user_id = auth.uid();
$$;

-- -----------------------------------------------------------------------------
-- Private file storage (only chat members can upload / open)
-- -----------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit)
values ('team-chat', 'team-chat', false, 20971520)
on conflict (id) do update set public = false, file_size_limit = 20971520;

drop policy if exists "team-chat: members read" on storage.objects;
create policy "team-chat: members read" on storage.objects
  for select to authenticated
  using (bucket_id = 'team-chat'
         and public.is_conversation_member(public.try_uuid((storage.foldername(name))[1])));

drop policy if exists "team-chat: members upload" on storage.objects;
create policy "team-chat: members upload" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'team-chat'
              and public.is_conversation_member(public.try_uuid((storage.foldername(name))[1])));

-- -----------------------------------------------------------------------------
-- Permissions + Realtime
-- -----------------------------------------------------------------------------
revoke execute on function public.team_messages_after_insert() from public, anon, authenticated;
revoke execute on function public.conversation_members_guard() from public, anon, authenticated;
grant execute on function public.chat_directory(), public.my_team_chats(), public.team_chat_unread(),
  public.start_direct_chat(uuid), public.create_team_group(text, uuid[]),
  public.add_team_group_members(uuid, uuid[]), public.leave_team_group(uuid),
  public.is_conversation_member(uuid) to authenticated;
revoke execute on function public.chat_directory(), public.my_team_chats(), public.team_chat_unread(),
  public.start_direct_chat(uuid), public.create_team_group(text, uuid[]),
  public.add_team_group_members(uuid, uuid[]), public.leave_team_group(uuid) from anon;

do $$ begin
  alter publication supabase_realtime add table public.team_messages;
exception
  when duplicate_object then null;
  when undefined_object then null;
end $$;
