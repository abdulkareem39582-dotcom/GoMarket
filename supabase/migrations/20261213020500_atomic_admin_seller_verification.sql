-- Make seller identity-verification decisions and their audit events atomic.

begin;

create or replace function public.admin_review_seller_verification(
  p_request_id uuid,
  p_status text,
  p_admin_note text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_admin_id uuid := auth.uid();
  v_request public.seller_verification_requests%rowtype;
  v_action text;
  v_note text := nullif(pg_catalog.btrim(p_admin_note), '');
begin
  if v_admin_id is null
     or not exists (
       select 1 from public.admin_users a where a.user_id = v_admin_id
     ) then
    raise exception 'Administrator access is required'
      using errcode = '42501';
  end if;

  if p_request_id is null
     or p_status is null
     or p_status not in ('approved','rejected')
     or (p_status = 'rejected' and v_note is null)
     or pg_catalog.length(coalesce(v_note,'')) > 1000 then
    raise exception 'A valid verification decision and note are required'
      using errcode = '22023';
  end if;

  select * into v_request
  from public.seller_verification_requests r
  where r.id = p_request_id
  for update;

  if not found then
    raise exception 'Verification request was not found'
      using errcode = 'P0002';
  end if;

  if v_request.status <> 'pending' then
    raise exception 'Only pending verification requests can be reviewed'
      using errcode = '23514';
  end if;

  v_action := case
    when p_status = 'approved' then 'seller_identity_verified'
    else 'seller_identity_verification_rejected'
  end;

  update public.seller_verification_requests
  set status = p_status,
      reviewed_at = pg_catalog.now(),
      reviewed_by = v_admin_id,
      admin_note = v_note
  where id = p_request_id;

  insert into public.admin_audit_logs(admin_id, target_user_id, action, notes)
  values (
    v_admin_id,
    v_request.user_id,
    v_action,
    coalesce(v_note, 'Seller identity verification approved.')
  );

  return pg_catalog.jsonb_build_object(
    'request_id', p_request_id,
    'user_id', v_request.user_id,
    'status', p_status,
    'document_path', v_request.document_path,
    'action', v_action
  );
end;
$function$;

revoke all on function public.admin_review_seller_verification(uuid,text,text)
  from public, anon, service_role;
grant execute on function public.admin_review_seller_verification(uuid,text,text)
  to authenticated;

commit;
