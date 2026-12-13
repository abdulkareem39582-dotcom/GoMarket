-- Restrict seller verification request API grants and make document-path
-- cleanup an administrator-verified operation.

begin;

alter table public.seller_verification_requests enable row level security;

revoke all privileges on table public.seller_verification_requests
  from public, anon, authenticated, service_role;
grant select on table public.seller_verification_requests to authenticated;
-- Users may submit only the fields needed for a pending request. They cannot
-- self-approve, set reviewer metadata, or forge a reviewed timestamp.
grant insert (user_id, document_path, document_type)
  on table public.seller_verification_requests to authenticated;

drop policy if exists "Admins can review seller verification requests"
  on public.seller_verification_requests;
drop policy if exists "Admins can view seller verification requests"
  on public.seller_verification_requests;
create policy "Admins can view seller verification requests"
  on public.seller_verification_requests
  for select to authenticated
  using (exists (
    select 1 from public.admin_users a
    where a.user_id = (select auth.uid())
  ));

-- Sellers must be able to see their own submission status and reviewer note.
-- This does not expose another seller's document or private verification data.
drop policy if exists "Users can view their own seller verification requests"
  on public.seller_verification_requests;
create policy "Users can view their own seller verification requests"
  on public.seller_verification_requests
  for select to authenticated
  using (user_id = (select auth.uid()));

create or replace function public.admin_clear_seller_verification_document(
  p_request_id uuid,
  p_expected_document_path text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_admin_id uuid := auth.uid();
  v_request public.seller_verification_requests%rowtype;
begin
  if v_admin_id is null or not exists (
    select 1 from public.admin_users a where a.user_id = v_admin_id
  ) then
    raise exception 'Administrator access is required'
      using errcode = '42501';
  end if;

  if p_request_id is null or p_expected_document_path is null
     or pg_catalog.length(p_expected_document_path) = 0 then
    raise exception 'A request ID and document path are required'
      using errcode = '22023';
  end if;

  select * into v_request
  from public.seller_verification_requests r
  where r.id = p_request_id
  for update;

  if not found then
    raise exception 'Seller verification request was not found'
      using errcode = 'P0002';
  end if;

  if v_request.status not in ('approved', 'rejected')
     or v_request.document_path is distinct from p_expected_document_path then
    raise exception 'The reviewed document reference has changed'
      using errcode = '40001';
  end if;

  update public.seller_verification_requests
  set document_path = null
  where id = v_request.id;

  insert into public.admin_audit_logs(
    admin_id, target_user_id, action, notes
  )
  values (
    v_admin_id,
    v_request.user_id,
    'seller_verification_document_deleted',
    pg_catalog.format('Removed reviewed verification document for request %s.', v_request.id)
  );

  return pg_catalog.jsonb_build_object(
    'request_id', v_request.id,
    'document_path_cleared', true
  );
end;
$function$;

revoke all on function public.admin_clear_seller_verification_document(uuid,text)
  from public, anon, service_role;
grant execute on function public.admin_clear_seller_verification_document(uuid,text)
  to authenticated;

commit;
