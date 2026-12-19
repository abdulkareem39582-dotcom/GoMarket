-- Restrict private identity-document deletion to the admin who reviewed the request.
-- The dashboard marks the request approved/rejected before deleting the document.
begin;

drop policy if exists "Admins delete reviewed seller verification documents" on storage.objects;

create policy "Admins delete reviewed seller verification documents"
on storage.objects
for delete
to authenticated
using (
  bucket_id = 'seller-verification'
  and exists (
    select 1
    from public.admin_users a
    where a.user_id = (select auth.uid())
  )
  and exists (
    select 1
    from public.seller_verification_requests r
    where r.document_path = objects.name
      and r.status in ('approved', 'rejected')
      and r.reviewed_by = (select auth.uid())
      and r.reviewed_at is not null
  )
);

commit;
