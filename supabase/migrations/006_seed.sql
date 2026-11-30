-- =============================================================================
-- MyTaskSpot · 006_seed.sql   (OPTIONAL)
-- Sample tickets so the dashboard has something to show.
--
-- Run LAST, and only AFTER you have created your first Admin user
-- (SETUP.md step 5). No emails are sent for sample data.
-- Every sample ticket's description ends with "(Sample data)".
-- To remove the samples later, run the snippet at the bottom of this file.
-- =============================================================================

do $$
declare
  v_admin    uuid;
  v_contact1 uuid;
  v_contact2 uuid;
  v_series   uuid;
  v_backup   uuid;
  v_t1       uuid;
  v_t3       uuid;
begin
  select id into v_admin
  from public.profiles
  where role = 'admin' and is_active
  order by created_at
  limit 1;

  if v_admin is null then
    raise exception 'No admin found. Create your first Admin user (SETUP.md step 5) before running the seed.';
  end if;

  if exists (select 1 from public.tickets where description like '%(Sample data)') then
    raise notice 'Sample data already present - nothing to do.';
    return;
  end if;

  -- Don't queue emails for sample data.
  perform set_config('mytaskspot.suppress_notifications', 'on', true);

  -- Contacts (external clients)
  insert into public.contacts (email, name) values ('alex.client@example.com', 'Alex Client')
  on conflict ((lower(email))) do update set name = excluded.name
  returning id into v_contact1;
  insert into public.contacts (email, name) values ('priya.buyer@example.com', 'Priya Buyer')
  on conflict ((lower(email))) do update set name = excluded.name
  returning id into v_contact2;

  -- P0, from email, in progress, already OVERDUE (created 6h ago, target 4h)
  insert into public.tickets (title, description, priority, status, source, contact_id, assignee_id, created_at)
  values ('Payment gateway returning 502 errors',
          'Customers see "Bad gateway" at checkout since this morning. (Sample data)',
          'P0', 'in_progress', 'email', v_contact1, v_admin, now() - interval '6 hours')
  returning id into v_t1;

  -- P0, open, DUE SOON (created 3.5h ago, 30 min left)
  insert into public.tickets (title, description, priority, status, reporter_id, created_at)
  values ('Warehouse scanner offline',
          'Handheld scanner #3 cannot connect to Wi-Fi. (Sample data)',
          'P0', 'open', v_admin, now() - interval '210 minutes');

  -- P1, web, open, on track
  insert into public.tickets (title, description, priority, status, reporter_id, assignee_id, created_at)
  values ('Customer cannot reset password',
          'Reset email never arrives for one customer account. (Sample data)',
          'P1', 'open', v_admin, v_admin, now() - interval '2 hours')
  returning id into v_t3;

  -- P1, on hold (clock paused), from email
  insert into public.tickets (title, description, priority, status, source, contact_id, assignee_id, created_at)
  values ('Invoice PDF shows wrong VAT rate',
          'Invoice INV-2041 shows 18% VAT instead of 20%. Waiting for finance to confirm. (Sample data)',
          'P1', 'on_hold', 'email', v_contact2, v_admin, now() - interval '10 hours');

  -- P2, open, on track
  insert into public.tickets (title, description, priority, status, reporter_id, created_at)
  values ('Update onboarding guide screenshots',
          'The guide still shows the old dashboard. (Sample data)',
          'P2', 'open', v_admin, now() - interval '1 day');

  -- P1, resolved
  insert into public.tickets (title, description, priority, status, reporter_id, assignee_id, created_at, resolved_at)
  values ('VPN disconnects every 30 minutes',
          'Fixed by updating the VPN client. (Sample data)',
          'P1', 'resolved', v_admin, v_admin, now() - interval '3 days', now() - interval '2 days');

  -- Recurring issue series with three occurrences
  insert into public.issue_series (title, description, default_priority, created_by)
  values ('Office printer jams on floor 2', 'Same printer keeps jamming; vendor visit pending.', 'P2', v_admin)
  returning id into v_series;

  insert into public.tickets (title, description, priority, status, reporter_id, series_id, created_at, resolved_at)
  values ('Printer jam - floor 2', 'Cleared paper jam. (Sample data)', 'P2', 'closed', v_admin, v_series,
          now() - interval '20 days', now() - interval '19 days');
  insert into public.tickets (title, description, priority, status, reporter_id, series_id, created_at, resolved_at)
  values ('Printer jam - floor 2 again', 'Jammed again; replaced roller. (Sample data)', 'P2', 'resolved', v_admin, v_series,
          now() - interval '10 days', now() - interval '9 days');
  insert into public.tickets (title, description, priority, status, reporter_id, assignee_id, series_id, created_at)
  values ('Printer jam - floor 2 (3rd time)', 'Jammed for the third time this month. (Sample data)', 'P2', 'open',
          v_admin, v_admin, v_series, now() - interval '1 day');

  -- Recurring work template (weekly, Monday 09:00 UTC)
  insert into public.issue_series (title, description, default_priority, created_by)
  values ('Weekly backup verification', 'Check that last night''s backups completed and can be restored.', 'P1', v_admin)
  returning id into v_backup;

  insert into public.recurring_templates
    (series_id, title, description, priority, assignee_id, frequency, weekday, time_of_day, timezone, created_by)
  values
    (v_backup, 'Verify weekly server backups',
     'Open the backup dashboard, confirm all jobs succeeded, and test-restore one file. (Sample data)',
     'P1', v_admin, 'weekly', 1, '09:00', 'UTC', v_admin);

  -- Comments
  insert into public.ticket_comments (ticket_id, author_id, visibility, body)
  values (v_t1, v_admin, 'public', 'We are investigating with the payment provider and will update you within the hour.');
  insert into public.ticket_comments (ticket_id, author_id, visibility, body)
  values (v_t1, v_admin, 'internal', 'Provider status page shows a partial outage in EU region.');
  insert into public.ticket_comments (ticket_id, author_contact_id, visibility, body, source)
  values (v_t1, v_contact1, 'public', 'Thanks - it is still failing for about half of our customers.', 'email');
  insert into public.ticket_comments (ticket_id, author_id, visibility, body)
  values (v_t3, v_admin, 'public', 'Could you confirm the email address on the account?');

  raise notice 'Sample data created.';
end $$;

-- -----------------------------------------------------------------------------
-- To REMOVE the sample data, run this (uncomment first):
-- -----------------------------------------------------------------------------
-- delete from public.tickets where description like '%(Sample data)';
-- delete from public.recurring_templates where description like '%(Sample data)';
-- delete from public.issue_series where title in ('Office printer jams on floor 2', 'Weekly backup verification');
-- delete from public.contacts where email in ('alex.client@example.com', 'priya.buyer@example.com');
