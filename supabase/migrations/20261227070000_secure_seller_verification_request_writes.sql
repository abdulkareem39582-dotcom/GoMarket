-- Keep seller verification requests append-only for browser users after submission.
-- Sellers may submit a pending request; review and document cleanup are performed
-- only by the audited SECURITY DEFINER RPCs.
begin;

revoke insert, update, delete on table public.seller_verification_requests
  from public, anon, authenticated;

do $block$
declare
  v_grant record;
begin
  for v_grant in
    select distinct grantee, privilege_type, column_name
    from information_schema.column_privileges
    where table_schema = 'public'
      and table_name = 'seller_verification_requests'
      and grantee in ('PUBLIC', 'anon', 'authenticated')
      and privilege_type in ('INSERT', 'UPDATE')
  loop
    if v_grant.grantee = 'PUBLIC' then
      execute pg_catalog.format(
        'revoke %s (%I) on table public.seller_verification_requests from PUBLIC',
        v_grant.privilege_type, v_grant.column_name
      );
    else
      execute pg_catalog.format(
        'revoke %s (%I) on table public.seller_verification_requests from %I',
        v_grant.privilege_type, v_grant.column_name, v_grant.grantee
      );
    end if;
  end loop;
end;
$block$;

-- Preserve the exact seller submission fields used by SellerProfile.jsx.
-- Status, request ID, timestamps and review fields come from database defaults/RPC.
grant insert (user_id, document_path, document_type)
  on table public.seller_verification_requests to authenticated;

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
    raise exception 'Administrator access is required' using errcode = '42501';
  end if;

  if p_request_id is null
     or nullif(pg_catalog.btrim(p_expected_document_path), '') is null then
    raise exception 'A request ID and document path are required' using errcode = '22023';
  end if;

  select * into v_request
    from public.seller_verification_requests
   where id = p_request_id
   for update;

  if not found then
    raise exception 'Seller verification request was not found' using errcode = 'P0002';
  end if;

  if v_request.status not in ('approved', 'rejected')
     or v_request.document_path is distinct from p_expected_document_path then
    raise exception 'The reviewed document reference has changed'
      using errcode = '40001';
  end if;

  update public.seller_verification_requests
     set document_path = null
   where id = p_request_id;

  insert into public.admin_audit_logs (
    admin_id, target_user_id, action, notes
  )
  values (
    v_admin_id,
    v_request.user_id,
    'seller_verification_document_deleted',
    pg_catalog.format(
      'Removed reviewed verification document for request %s.',
      p_request_id
    )
  );

  return pg_catalog.jsonb_build_object(
    'request_id', p_request_id,
    'document_path_cleared', true
  );
end;
$function$;

alter function public.admin_clear_seller_verification_document(uuid, text)
  owner to postgres;
revoke all on function public.admin_clear_seller_verification_document(uuid, text)
  from public, anon, service_role;
grant execute on function public.admin_clear_seller_verification_document(uuid, text)
  to authenticated;

commit;
