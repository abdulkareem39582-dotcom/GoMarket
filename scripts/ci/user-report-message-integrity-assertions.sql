-- Runtime assertions for chat-report message linkage and recursion-safe RLS.
DO $$
declare
  v_fk record;
  v_policy text;
  v_index text;
  v_owner name;
  v_security_definer boolean;
  v_config text[];
  v_signature regprocedure := 'private.can_submit_chat_report(uuid,uuid,uuid,uuid)'::regprocedure;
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
     or v_policy not ilike '%can_submit_chat_report%'
     or v_policy ilike '%conversations%'
     or v_policy ilike '%messages%' then
    raise exception 'User-report INSERT policy must delegate validation to the recursion-safe private helper: %', v_policy;
  end if;

  select r.rolname, p.prosecdef, p.proconfig
    into v_owner, v_security_definer, v_config
  from pg_proc p
  join pg_roles r on r.oid = p.proowner
  where p.oid = v_signature;

  if v_owner is distinct from 'postgres'
     or v_security_definer is distinct from true
     or not coalesce(v_config @> array['search_path=""'], false) then
    raise exception 'Chat-report helper must be postgres-owned SECURITY DEFINER with an empty fixed search_path';
  end if;

  if has_function_privilege('anon', v_signature, 'EXECUTE')
     or not has_function_privilege('authenticated', v_signature, 'EXECUTE')
     or has_schema_privilege('authenticated', 'private', 'USAGE') then
    raise exception 'Chat-report helper function ACL or private-schema isolation is incorrect';
  end if;

  if has_table_privilege('authenticated', 'private.rate_limit_events', 'SELECT')
     or has_table_privilege('authenticated', 'private.seller_verification_upload_events', 'SELECT') then
    raise exception 'Private table data must remain inaccessible to authenticated users';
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

-- Exercise the actual report INSERT path under authenticated RLS. All rows,
-- including auth-trigger-created profiles, are rolled back at the end.
begin;
create temp table qa_chat_report_ids(
  conversation_id uuid,
  seller_message_id uuid,
  buyer_message_id uuid,
  report_id uuid
);
grant all on qa_chat_report_ids to authenticated;

insert into auth.users (id, email, raw_user_meta_data, email_confirmed_at)
values
  ('11111111-1111-4111-8111-111111111111', 'qa-report-seller@example.invalid', '{"display_name":"QA report seller"}', now()),
  ('22222222-2222-4222-8222-222222222222', 'qa-report-buyer@example.invalid', '{"display_name":"QA report buyer"}', now());

insert into public.listings (
  user_id, title, price, city, category, condition, description, status, currency
)
values (
  '11111111-1111-4111-8111-111111111111',
  'Disposable chat-report smoke listing',
  10, 'Batumi', 'Electronics', 'Used',
  'This listing is rolled back by the smoke test.',
  'active', 'GEL'
);

set local role authenticated;
select set_config('request.jwt.claim.sub', '22222222-2222-4222-8222-222222222222', true);

with created as (
  insert into public.conversations (listing_id, buyer_id, seller_id)
  select id, '22222222-2222-4222-8222-222222222222', '11111111-1111-4111-8111-111111111111'
  from public.listings
  where title = 'Disposable chat-report smoke listing'
  returning id
)
insert into pg_temp.qa_chat_report_ids(conversation_id)
select id from created;

select set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111111', true);

with created as (
  insert into public.messages (conversation_id, sender_id, body)
  select conversation_id, '11111111-1111-4111-8111-111111111111', 'Seller evidence message'
  from pg_temp.qa_chat_report_ids
  returning id
)
update pg_temp.qa_chat_report_ids
set seller_message_id = (select id from created);

select set_config('request.jwt.claim.sub', '22222222-2222-4222-8222-222222222222', true);

with created as (
  insert into public.messages (conversation_id, sender_id, body)
  select conversation_id, '22222222-2222-4222-8222-222222222222', 'Buyer message'
  from pg_temp.qa_chat_report_ids
  returning id
)
update pg_temp.qa_chat_report_ids
set buyer_message_id = (select id from created);

with created as (
  insert into public.user_reports (
    reporter_id, reported_user_id, conversation_id, reason, message_id
  )
  select
    '22222222-2222-4222-8222-222222222222',
    '11111111-1111-4111-8111-111111111111',
    conversation_id,
    'QA report integrity test',
    seller_message_id
  from pg_temp.qa_chat_report_ids
  returning id
)
update pg_temp.qa_chat_report_ids
set report_id = (select id from created);

do $$
declare
  v_count integer;
  v_rejected boolean := false;
begin
  select count(*) into v_count
  from public.user_reports
  where id = (select report_id from pg_temp.qa_chat_report_ids);

  if v_count <> 1 then
    raise exception 'Reporter cannot read their own chat report';
  end if;

  begin
    insert into public.user_reports (
      reporter_id, reported_user_id, conversation_id, reason, message_id
    )
    select
      '22222222-2222-4222-8222-222222222222',
      '11111111-1111-4111-8111-111111111111',
      conversation_id,
      'Attempt to report own message',
      buyer_message_id
    from pg_temp.qa_chat_report_ids;
  exception when insufficient_privilege then
    v_rejected := true;
  end;

  if not v_rejected then
    raise exception 'A reporter was allowed to report their own message as evidence';
  end if;

  v_rejected := false;
  begin
    perform public.admin_update_user_report(
      (select report_id from pg_temp.qa_chat_report_ids),
      'resolved'
    );
  exception when insufficient_privilege then
    v_rejected := true;
  end;

  if not v_rejected then
    raise exception 'A non-admin user was allowed to invoke report moderation';
  end if;

  perform set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111111', true);
  select count(*) into v_count
  from public.user_reports
  where id = (select report_id from pg_temp.qa_chat_report_ids);

  if v_count <> 0 then
    raise exception 'The reported user can read the reporter private report';
  end if;
end
$$;

reset role;
rollback;
