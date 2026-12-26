begin;

create or replace function public.admin_record_service_payment_review_note(
  p_order_id uuid,
  p_notes text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_admin_id uuid := auth.uid();
  v_order_user_id uuid;
  v_notes text := nullif(pg_catalog.btrim(coalesce(p_notes,'')),'');
  v_rows bigint;
begin
  if v_admin_id is null or not exists (
    select 1 from public.admin_users a where a.user_id=v_admin_id
  ) then
    raise exception 'Administrator access is required' using errcode='42501';
  end if;

  if p_order_id is null or v_notes is null or pg_catalog.length(v_notes)>1000 then
    raise exception 'A valid payment order and note are required' using errcode='22023';
  end if;

  execute 'select user_id from public.service_payment_orders where id = $1 for update'
    into v_order_user_id using p_order_id;
  get diagnostics v_rows = row_count;
  if v_rows = 0 then
    raise exception 'Payment order was not found' using errcode='P0002';
  end if;

  insert into public.admin_audit_logs(admin_id,target_user_id,action,notes)
  values (
    v_admin_id,
    v_order_user_id,
    'service_payment_review_note',
    pg_catalog.format('Service payment order %s: %s',p_order_id,v_notes)
  );

  return pg_catalog.jsonb_build_object(
    'order_id',p_order_id,
    'action','service_payment_review_note'
  );
end;
$function$;

revoke all on function public.admin_record_service_payment_review_note(uuid,text)
  from public,anon,service_role;
grant execute on function public.admin_record_service_payment_review_note(uuid,text)
  to authenticated;

commit;
