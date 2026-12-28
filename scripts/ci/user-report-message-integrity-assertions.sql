-- Runtime assertions for the production chat-report message-link migration.
do $$
declare
  v_fk record;
  v_policy text;
  v_index text;
begin
  select c.confdeltype, c.convalidated
    into v_fk
  from pg_constraint c
  where c.conrelid = 'public.user_reports'::regclass
    and c.conname = 'user_reports_message_id_fkey'
    and c.contype = 'f'
    and c.confrelid = 'public.messages'::regclass;

  if not found or v_fk.confdeltype <> 'n' or not v_fk.convalidated then
    raise exception 'User-report message FK must be validated and ON DELETE SET NULL';
  end if;

  if not exists (
    select 1 from pg_indexes
    where schemaname = 'public'
      and tablename = 'user_reports'
      and indexname = 'user_reports_message_id_idx'
      and indexdef ilike '%(message_id)%'
      and indexdef ilike '%where (message_id is not null)%'
  ) then
    raise exception 'User-report message lookup index is missing or not partial';
  end if;

  select indexdef into v_index
  from pg_indexes
  where schemaname = 'public'
    and tablename = 'user_reports'
    and indexname = 'user_reports_reporter_message_unique';

  if v_index is null
     or v_index not ilike '%unique%'
     or v_index not ilike '%(reporter_id, message_id)%'
     or v_index not ilike '%where (message_id is not null)%' then
    raise exception 'User-report duplicate-message guard index is missing or malformed';
  end if;

  select with_check into v_policy
  from pg_policies
  where schemaname = 'public'
    and tablename = 'user_reports'
    and policyname = 'Users can submit reports about chat participants'
    and cmd = 'INSERT';

  if v_policy is null
     or v_policy not ilike '%message_id is null%'
     or v_policy not ilike '%m.conversation_id = user_reports.conversation_id%'
     or v_policy not ilike '%m.sender_id = user_reports.reported_user_id%'
     or v_policy not ilike '%m.sender_id <>%' 
     or v_policy not ilike '%auth.uid%' then
    raise exception 'User-report INSERT policy does not bind message to conversation and reported participant';
  end if;

  if has_table_privilege('authenticated', 'public.user_reports', 'INSERT')
     or not has_column_privilege('authenticated', 'public.user_reports', 'reporter_id', 'INSERT')
     or not has_column_privilege('authenticated', 'public.user_reports', 'reported_user_id', 'INSERT')
     or not has_column_privilege('authenticated', 'public.user_reports', 'conversation_id', 'INSERT')
     or not has_column_privilege('authenticated', 'public.user_reports', 'reason', 'INSERT')
     or not has_column_privilege('authenticated', 'public.user_reports', 'message_id', 'INSERT')
     or has_column_privilege('authenticated', 'public.user_reports', 'id', 'INSERT')
     or has_column_privilege('authenticated', 'public.user_reports', 'status', 'INSERT')
     or has_column_privilege('authenticated', 'public.user_reports', 'created_at', 'INSERT') then
    raise exception 'User-report INSERT column allowlist is incorrect';
  end if;
end;
$$;
