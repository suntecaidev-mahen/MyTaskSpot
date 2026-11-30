-- =============================================================================
-- MyTaskSpot · 005_cron_jobs.sql
-- Scheduled jobs (pg_cron) and the email-dispatch HTTP call (pg_net).
-- Run FIFTH. Safe to re-run.
--
-- BEFORE running this file (see SETUP.md, step 3):
--   1. Supabase Dashboard -> Database -> Extensions: enable "pg_cron" and "pg_net".
--   2. Store your app URL and CRON_SECRET in Supabase Vault (SQL Editor):
--
--        select vault.create_secret('https://your-app.vercel.app', 'mytaskspot_app_url');
--        select vault.create_secret('the-same-value-as-CRON_SECRET', 'mytaskspot_cron_secret');
--
--      (To change them later: Dashboard -> Project Settings -> Vault, or
--       `select vault.update_secret(id, 'new value') from vault.secrets where name = '...';`)
--
-- Jobs:
--   mytaskspot-recurring       every 15 min  create tickets from due recurring templates
--   mytaskspot-target-alerts   every 5 min   queue "due soon" / "overdue" emails
--   mytaskspot-dispatch-emails every minute  ask the app to send queued emails
-- =============================================================================

create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;

-- -----------------------------------------------------------------------------
-- Ask the Next.js app to send pending emails. Only calls out when there is
-- something to send and both Vault secrets exist.
-- -----------------------------------------------------------------------------
create or replace function public.trigger_email_dispatch()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_url    text;
  v_secret text;
begin
  if not exists (
    select 1 from public.email_outbox
    where status = 'pending' and next_attempt_at <= now()
  ) then
    return;
  end if;

  select decrypted_secret into v_url
  from vault.decrypted_secrets where name = 'mytaskspot_app_url';
  select decrypted_secret into v_secret
  from vault.decrypted_secrets where name = 'mytaskspot_cron_secret';

  if v_url is null or v_secret is null then
    raise notice 'MyTaskSpot: Vault secrets mytaskspot_app_url / mytaskspot_cron_secret are not set; skipping email dispatch.';
    return;
  end if;

  perform net.http_post(
    url     := rtrim(v_url, '/') || '/api/cron/dispatch-emails',
    headers := jsonb_build_object(
                 'Content-Type', 'application/json',
                 'Authorization', 'Bearer ' || v_secret
               ),
    body    := '{}'::jsonb,
    timeout_milliseconds := 30000
  );
end $$;

revoke execute on function public.trigger_email_dispatch() from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- (Re)schedule jobs
-- -----------------------------------------------------------------------------
select cron.unschedule(jobid)
from cron.job
where jobname in ('mytaskspot-recurring', 'mytaskspot-target-alerts', 'mytaskspot-dispatch-emails');

select cron.schedule('mytaskspot-recurring',       '*/15 * * * *', $$select public.generate_recurring_tickets();$$);
select cron.schedule('mytaskspot-target-alerts',   '*/5 * * * *',  $$select public.scan_target_alerts();$$);
select cron.schedule('mytaskspot-dispatch-emails', '* * * * *',    $$select public.trigger_email_dispatch();$$);

-- Check: select jobname, schedule, active from cron.job where jobname like 'mytaskspot-%';
-- Logs:  select * from cron.job_run_details order by start_time desc limit 20;
