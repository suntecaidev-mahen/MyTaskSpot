-- =============================================================================
-- MyTaskSpot 017: Customers (CRM phase 1)
--
-- * One customer list: email / chat members (contacts) + requester accounts
--   (a contact is kept in step with every requester profile).
-- * Extra fields: phone, company, tags (VIP, Carpark user, ...).
-- * Customer notes (staff only).
-- * customers_view: ticket counts, open tickets, live chats, last contact.
-- * import_customers(): bulk add / update from Excel or CSV (match on email).
--
-- Run AFTER 016. Safe to run more than once.
-- =============================================================================

alter table public.contacts
  add column if not exists phone      text,
  add column if not exists company    text,
  add column if not exists tags       text[] not null default array[]::text[],
  add column if not exists created_by uuid references public.profiles (id) on delete set null;

do $$ begin
  alter table public.contacts add constraint contacts_phone_len   check (phone is null or char_length(phone) <= 40);
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.contacts add constraint contacts_company_len check (company is null or char_length(company) <= 120);
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.contacts add constraint contacts_tags_max    check (cardinality(tags) <= 20);
exception when duplicate_object then null; end $$;

create index if not exists contacts_name_idx    on public.contacts (lower(coalesce(name, '')));
create index if not exists contacts_card_idx    on public.contacts (loyalty_card);
create index if not exists contacts_tags_idx    on public.contacts using gin (tags);

-- Clean a tag list: trimmed, unique (case-insensitive), max 30 chars each, max 20
create or replace function public.clean_tags(p text[])
returns text[]
language sql
immutable
set search_path = ''
as $$
  select coalesce(array_agg(t order by pos), array[]::text[])
  from (
    select t, pos
    from (
      -- first spelling wins: "VIP" and " vip " are the same tag
      select distinct on (lower(t)) t, pos
      from (
        select left(btrim(x), 30) as t, ord as pos
        from unnest(coalesce(p, array[]::text[])) with ordinality u(x, ord)
        where btrim(x) <> ''
      ) a
      order by lower(t), pos
    ) b
    order by pos
    limit 20
  ) q;
$$;

create or replace function public.contacts_before_write()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.email   := lower(btrim(new.email));
  new.name    := nullif(btrim(coalesce(new.name, '')), '');
  new.phone   := nullif(btrim(coalesce(new.phone, '')), '');
  new.company := nullif(btrim(coalesce(new.company, '')), '');
  new.loyalty_card := nullif(btrim(coalesce(new.loyalty_card, '')), '');
  new.tags    := public.clean_tags(new.tags);
  if tg_op = 'INSERT' and new.created_by is null then
    new.created_by := auth.uid();
  end if;
  return new;
end $$;

drop trigger if exists contacts_before_write on public.contacts;
create trigger contacts_before_write
  before insert or update on public.contacts
  for each row execute function public.contacts_before_write();

-- -----------------------------------------------------------------------------
-- Requester accounts are customers too: keep a contact for each
-- -----------------------------------------------------------------------------
create or replace function public.profiles_sync_contact()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.role = 'requester' then
    insert into public.contacts (email, name)
    values (lower(new.email), nullif(new.full_name, ''))
    on conflict ((lower(email))) do update
      set name = coalesce(public.contacts.name, excluded.name);
  end if;
  return new;
end $$;

drop trigger if exists profiles_sync_contact on public.profiles;
create trigger profiles_sync_contact
  after insert or update of role, email, full_name on public.profiles
  for each row execute function public.profiles_sync_contact();

insert into public.contacts (email, name)
select lower(p.email), nullif(p.full_name, '')
from public.profiles p
where p.role = 'requester'
on conflict ((lower(email))) do nothing;

-- -----------------------------------------------------------------------------
-- Customer notes
-- -----------------------------------------------------------------------------
create table if not exists public.customer_notes (
  id          uuid primary key default gen_random_uuid(),
  contact_id  uuid not null references public.contacts (id) on delete cascade,
  author_id   uuid references public.profiles (id) on delete set null default auth.uid(),
  body        text not null check (char_length(body) between 1 and 5000),
  created_at  timestamptz not null default now()
);
create index if not exists customer_notes_contact_idx on public.customer_notes (contact_id, created_at desc);

alter table public.customer_notes enable row level security;
drop policy if exists "customer_notes: staff read" on public.customer_notes;
create policy "customer_notes: staff read" on public.customer_notes
  for select to authenticated using (public.is_staff());
drop policy if exists "customer_notes: staff add" on public.customer_notes;
create policy "customer_notes: staff add" on public.customer_notes
  for insert to authenticated with check (public.is_staff() and author_id = auth.uid());
drop policy if exists "customer_notes: author or admin delete" on public.customer_notes;
create policy "customer_notes: author or admin delete" on public.customer_notes
  for delete to authenticated using (public.is_staff() and (author_id = auth.uid() or public.is_admin()));

grant select, insert, delete on public.customer_notes to authenticated;
grant all on public.customer_notes to service_role;
revoke all on public.customer_notes from anon;

-- -----------------------------------------------------------------------------
-- customers_view: contacts + support history numbers (staff only via RLS)
-- A customer's tickets = tickets from the contact (email / chat) or from a
-- requester account with the same email.
-- -----------------------------------------------------------------------------
drop view if exists public.customers_view;
create view public.customers_view
with (security_invoker = true) as
select
  c.*,
  coalesce(s.total, 0)      as ticket_count,
  coalesce(s.open_count, 0) as open_count,
  coalesce(s.chat_count, 0) as chat_count,
  s.last_ticket_at,
  greatest(c.updated_at, s.last_ticket_at) as last_contact_at,
  (select p.id from public.profiles p
    where lower(p.email) = lower(c.email) and p.role = 'requester' limit 1) as account_id
from public.contacts c
left join lateral (
  select count(*)::int as total,
         count(*) filter (where t.status not in ('resolved', 'closed'))::int as open_count,
         count(*) filter (where t.source::text = 'chat')::int as chat_count,
         max(greatest(t.created_at, t.updated_at)) as last_ticket_at
  from public.tickets t
  where t.contact_id = c.id
     or t.reporter_id in (select p.id from public.profiles p
                          where lower(p.email) = lower(c.email) and p.role = 'requester')
) s on true;

grant select on public.customers_view to authenticated, service_role;
revoke all on public.customers_view from anon;

-- All tags in use (for the filter list)
create or replace function public.customer_tags()
returns table (tag text, uses integer)
language sql
stable
set search_path = ''
as $$
  select t, count(*)::int
  from public.contacts, unnest(tags) t
  group by t
  order by count(*) desc, t
  limit 200;
$$;

-- -----------------------------------------------------------------------------
-- Bulk import (staff). p_rows: [{email, name, phone, loyalty_card, company, tags:[..]}]
-- Existing customers (same email) are updated; empty cells never wipe data;
-- tags are added to the existing ones.
-- -----------------------------------------------------------------------------
create or replace function public.import_customers(p_rows jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  r       jsonb;
  v_email text;
  v_ins   integer := 0;
  v_upd   integer := 0;
  v_skip  integer := 0;
  v_bad   jsonb := '[]'::jsonb;
  v_n     integer := 0;
  v_new   boolean;
begin
  if auth.uid() is null or not public.is_staff() or not public.is_active_user() then
    raise exception 'Only Admins and Customer Service can import customers.' using errcode = '42501';
  end if;
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) > 5000 then
    raise exception 'Import up to 5,000 customers at a time.' using errcode = 'P0001';
  end if;

  for r in select * from jsonb_array_elements(p_rows) loop
    v_n := v_n + 1;
    v_email := lower(btrim(coalesce(r ->> 'email', '')));
    if v_email !~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' or char_length(v_email) > 254 then
      v_skip := v_skip + 1;
      if jsonb_array_length(v_bad) < 50 then
        v_bad := v_bad || jsonb_build_object('row', v_n, 'reason', 'Missing or invalid email');
      end if;
      continue;
    end if;
    begin
      insert into public.contacts (email, name, phone, loyalty_card, company, tags)
      values (
        v_email,
        left(r ->> 'name', 200),
        left(r ->> 'phone', 40),
        left(r ->> 'loyalty_card', 40),
        left(r ->> 'company', 120),
        coalesce(array(select jsonb_array_elements_text(coalesce(r -> 'tags', '[]'::jsonb))), array[]::text[])
      )
      on conflict ((lower(email))) do update set
        name         = coalesce(nullif(btrim(excluded.name), ''), public.contacts.name),
        phone        = coalesce(nullif(btrim(excluded.phone), ''), public.contacts.phone),
        loyalty_card = coalesce(nullif(btrim(excluded.loyalty_card), ''), public.contacts.loyalty_card),
        company      = coalesce(nullif(btrim(excluded.company), ''), public.contacts.company),
        tags         = public.contacts.tags || excluded.tags
      returning (xmax = 0) into v_new;
      if v_new then v_ins := v_ins + 1; else v_upd := v_upd + 1; end if;
    exception when others then
      v_skip := v_skip + 1;
      if jsonb_array_length(v_bad) < 50 then
        v_bad := v_bad || jsonb_build_object('row', v_n, 'reason', sqlerrm);
      end if;
    end;
  end loop;

  return jsonb_build_object('added', v_ins, 'updated', v_upd, 'skipped', v_skip, 'problems', v_bad);
end $$;

revoke execute on function public.import_customers(jsonb) from public, anon;
grant  execute on function public.import_customers(jsonb) to authenticated, service_role;
grant  execute on function public.customer_tags() to authenticated, service_role;
revoke execute on function public.profiles_sync_contact() from public, anon, authenticated;
