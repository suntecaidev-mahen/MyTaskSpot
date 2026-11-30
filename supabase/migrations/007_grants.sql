-- =============================================================================
-- MyTaskSpot · 007_grants.sql
-- Table privileges for the API roles. Safe to re-run.
--
-- Newer Supabase projects do NOT automatically grant the API roles access to
-- tables created in the SQL Editor. Without these grants every page fails with
-- "permission denied for table ...". Row Level Security (003) still decides
-- WHICH rows each user can see or change.
--
-- (Already included at the end of 003_rls_policies.sql for new installs; run
--  this file if you ran 001-006 before 2026-12-01.)
-- =============================================================================

grant usage on schema public to authenticated, service_role;

-- Signed-in users: access is limited row-by-row by RLS policies.
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;

-- Server-side service role (User Master, email webhook, email sending).
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;

-- Signed-out visitors get nothing.
revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon;
