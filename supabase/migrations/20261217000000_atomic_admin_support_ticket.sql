-- Keep customer-support ticket changes and their audit events atomic.
-- Browser callers are authenticated; the function independently verifies admin membership.

begin;

create or replace function public.admin_update_support_ticket(
  p_ticket_id uuid,
  p_status text,
  p_update_reply boolean,
  p_admin_reply text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_admin_id uuid := auth.uid();
  v_ticket public.support_tickets%rowtype;
  v_action text;
begin
  if v_admin_id is null
     or not exists (
       select 1 from public.admin_users a where a.user_id = v_admin_id
     ) then
    raise exception 'Administrator access is required'
      using errcode = '42501';
  end if;

  if p_ticket_id is null
     or p_status is null
     or p_status not in ('open','in_progress','resolved')
     or p_update_reply is null
     or (p_update_reply and (p_admin_reply is null or pg_catalog.length(p_admin_reply) > 5000)) then
    raise exception 'A valid ticket update is required'
      using errcode = '22023';
  end if;

  select * into v_ticket
  from public.support_tickets t
  where t.id = p_ticket_id
  for update;

  if not found then
    raise exception 'Support ticket was not found'
      using errcode = 'P0002';
  end if;

  v_action := case
    when p_update_reply then 'support_ticket_replied'
    when p_status = 'resolved' then 'support_ticket_resolved'
    else 'support_ticket_reopened'
  end;

  update public.support_tickets
  set status = p_status,
      admin_reply = case when p_update_reply then p_admin_reply else admin_reply end,
      updated_at = pg_catalog.now()
  where id = p_ticket_id;

  insert into public.admin_audit_logs(admin_id, target_user_id, action, notes)
  values (
    v_admin_id,
    v_ticket.user_id,
    v_action,
    'Support ticket ' || p_ticket_id::text || ': ' || pg_catalog.replace(v_action, '_', ' ') || '.'
  );

  return pg_catalog.jsonb_build_object(
    'ticket_id', p_ticket_id,
    'user_id', v_ticket.user_id,
    'status', p_status,
    'action', v_action
  );
end;
$function$;

revoke all on function public.admin_update_support_ticket(uuid,text,boolean,text)
  from public, anon, service_role;
grant execute on function public.admin_update_support_ticket(uuid,text,boolean,text)
  to authenticated;

commit;
