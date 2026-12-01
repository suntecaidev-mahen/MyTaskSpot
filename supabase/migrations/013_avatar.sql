-- =============================================================================
-- MyTaskSpot 013: Profile picture choice
-- Each user picks their own picture on the Profile page:
--   'initials' (letters, default) · 'man' · 'woman'
-- Run AFTER 012. Safe to run more than once.
-- =============================================================================

alter table public.profiles
  add column if not exists avatar text not null default 'initials';

do $$ begin
  alter table public.profiles
    add constraint profiles_avatar_check check (avatar in ('initials', 'man', 'woman'));
exception when duplicate_object then null; end $$;
