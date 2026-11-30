-- =============================================================================
-- MyTaskSpot · 004_storage.sql
-- Private storage bucket for ticket attachments (e.g. screenshots from emails).
-- Run FOURTH. Safe to re-run.
--
-- File path convention:  <ticket_id>/<random-uuid>-<original-file-name>
-- Max file size: 10 MB.
-- =============================================================================

insert into storage.buckets (id, name, public, file_size_limit)
values ('ticket-attachments', 'ticket-attachments', false, 10485760)
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit;

-- Read: anyone who can see the ticket.
drop policy if exists "ticket-attachments: read" on storage.objects;
create policy "ticket-attachments: read" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'ticket-attachments'
    and public.can_view_ticket(public.try_uuid((storage.foldername(name))[1]))
  );

-- Upload: anyone who can see the ticket (staff, or the requester who reported it).
drop policy if exists "ticket-attachments: upload" on storage.objects;
create policy "ticket-attachments: upload" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'ticket-attachments'
    and public.can_view_ticket(public.try_uuid((storage.foldername(name))[1]))
  );

-- Delete: admins only (uploads from the app go through the attachments table).
drop policy if exists "ticket-attachments: admin delete" on storage.objects;
create policy "ticket-attachments: admin delete" on storage.objects
  for delete to authenticated
  using (bucket_id = 'ticket-attachments' and public.is_admin());
