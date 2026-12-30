-- Disable direct browser initiation of seller identity verification for the Batumi MVP.
-- Keep the private bucket and read/delete policies intact; this does not delete existing
-- requests or objects. Trusted server-side service_role workflows remain possible.
--
-- Both table-level and column-level INSERT grants must be revoked: PostgreSQL column
-- grants survive a table-level REVOKE. Remove the RLS policy as defense in depth.
revoke insert on table public.seller_verification_requests
  from public, anon, authenticated;

revoke insert (
  id,
  user_id,
  document_type,
  document_path,
  status,
  admin_note,
  submitted_at,
  reviewed_at,
  reviewed_by
) on table public.seller_verification_requests
  from public, anon, authenticated;

drop policy if exists "Users can submit own verification requests"
  on public.seller_verification_requests;

-- Storage INSERT is separately authorized by storage.objects RLS; removing the
-- table privilege alone does not stop direct document uploads.
drop policy if exists "Users upload own seller verification documents"
  on storage.objects;
