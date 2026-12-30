-- Assert critical privilege boundaries after applying the selected RC migrations.
do $$
declare
  v_probe constant text := 'public.__gomarket_ci_default_acl_probe';
begin

  if has_table_privilege('authenticated', 'public.seller_verification_requests', 'INSERT')
     or has_column_privilege('authenticated', 'public.seller_verification_requests', 'id', 'INSERT')
     or has_column_privilege('authenticated', 'public.seller_verification_requests', 'user_id', 'INSERT')
     or has_column_privilege('authenticated', 'public.seller_verification_requests', 'document_type', 'INSERT')
     or has_column_privilege('authenticated', 'public.seller_verification_requests', 'document_path', 'INSERT')
     or has_column_privilege('authenticated', 'public.seller_verification_requests', 'status', 'INSERT')
     or has_column_privilege('authenticated', 'public.seller_verification_requests', 'admin_note', 'INSERT')
     or has_column_privilege('authenticated', 'public.seller_verification_requests', 'submitted_at', 'INSERT')
     or has_column_privilege('authenticated', 'public.seller_verification_requests', 'reviewed_at', 'INSERT')
     or has_column_privilege('authenticated', 'public.seller_verification_requests', 'reviewed_by', 'INSERT') then
    raise exception 'Authenticated browser INSERT remains on seller verification requests';
  end if;

  if not has_table_privilege('authenticated', 'public.seller_verification_requests', 'SELECT') then
    raise exception 'Seller verification request SELECT was unexpectedly removed';
  end if;

  if exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'seller_verification_requests'
      and cmd = 'INSERT'
  ) then
    raise exception 'Seller verification request INSERT policy remains';
  end if;

  if exists (
    select 1 from pg_policies
    where schemaname = 'storage'
      and tablename = 'objects'
      and cmd = 'INSERT'
      and (
        with_check is null
        or with_check not ilike '%bucket_id%'
        or with_check ilike '%seller-verification%'
      )
  ) then
    raise exception 'Seller verification Storage uploads are not fully disabled or an unscoped Storage INSERT policy exists';
  end if;
  if has_table_privilege('authenticated', 'public.profiles', 'INSERT')
     or has_table_privilege('authenticated', 'public.profiles', 'DELETE') then
    raise exception 'Profile browser INSERT/DELETE privilege remains';
  end if;

  if not exists (
    select 1 from pg_trigger t
    where t.tgrelid = 'auth.users'::regclass
      and t.tgname = 'on_auth_user_created'
      and t.tgenabled = 'O'
      and not t.tgisinternal
  ) then
    raise exception 'Trusted auth profile trigger missing after migration';
  end if;

  if has_table_privilege('authenticated', 'public.user_moderation', 'INSERT')
     or has_table_privilege('authenticated', 'public.user_moderation', 'UPDATE')
     or has_table_privilege('authenticated', 'public.user_moderation', 'DELETE') then
    raise exception 'Browser write privilege remains on user_moderation';
  end if;

  if not has_table_privilege('authenticated', 'public.user_notifications', 'SELECT')
     or has_table_privilege('authenticated', 'public.user_notifications', 'INSERT')
     or has_table_privilege('authenticated', 'public.user_notifications', 'UPDATE')
     or not has_column_privilege('authenticated', 'public.user_notifications', 'user_id', 'INSERT')
     or not has_column_privilege('authenticated', 'public.user_notifications', 'type', 'INSERT')
     or not has_column_privilege('authenticated', 'public.user_notifications', 'title', 'INSERT')
     or not has_column_privilege('authenticated', 'public.user_notifications', 'body', 'INSERT')
     or not has_column_privilege('authenticated', 'public.user_notifications', 'read_at', 'UPDATE')
     or has_column_privilege('authenticated', 'public.user_notifications', 'id', 'INSERT')
     or has_column_privilege('authenticated', 'public.user_notifications', 'created_at', 'INSERT')
     or has_column_privilege('authenticated', 'public.user_notifications', 'read_at', 'INSERT')
     or has_column_privilege('authenticated', 'public.user_notifications', 'body', 'UPDATE') then
    raise exception 'Notification column allowlists do not match the expected admin-create/read-own contract';
  end if;

  if has_table_privilege('authenticated', 'public.user_reports', 'INSERT')
     or not has_column_privilege('authenticated', 'public.user_reports', 'reporter_id', 'INSERT')
     or not has_column_privilege('authenticated', 'public.user_reports', 'message_id', 'INSERT')
     or has_column_privilege('authenticated', 'public.user_reports', 'id', 'INSERT')
     or has_column_privilege('authenticated', 'public.user_reports', 'status', 'INSERT')
     or has_column_privilege('authenticated', 'public.user_reports', 'created_at', 'INSERT') then
    raise exception 'User-report INSERT allowlist is incorrect';
  end if;

  if has_table_privilege('authenticated', 'public.conversations', 'INSERT')
     or has_table_privilege('authenticated', 'public.conversations', 'UPDATE')
     or not has_column_privilege('authenticated', 'public.conversations', 'buyer_id', 'INSERT')
     or not has_column_privilege('authenticated', 'public.conversations', 'listing_id', 'INSERT')
     or not has_column_privilege('authenticated', 'public.conversations', 'seller_id', 'INSERT')
     or has_column_privilege('authenticated', 'public.conversations', 'id', 'INSERT')
     or has_column_privilege('authenticated', 'public.conversations', 'created_at', 'INSERT') then
    raise exception 'Conversation INSERT allowlist is incorrect';
  end if;

  if has_table_privilege('authenticated', 'public.messages', 'INSERT')
     or not has_column_privilege('authenticated', 'public.messages', 'conversation_id', 'INSERT')
     or not has_column_privilege('authenticated', 'public.messages', 'sender_id', 'INSERT')
     or not has_column_privilege('authenticated', 'public.messages', 'body', 'INSERT')
     or has_column_privilege('authenticated', 'public.messages', 'id', 'INSERT')
     or has_column_privilege('authenticated', 'public.messages', 'created_at', 'INSERT')
     or has_column_privilege('authenticated', 'public.messages', 'read_at', 'INSERT')
     or not has_column_privilege('authenticated', 'public.messages', 'read_at', 'UPDATE')
     or has_column_privilege('authenticated', 'public.messages', 'body', 'UPDATE') then
    raise exception 'Message INSERT/read-receipt column allowlists are incorrect';
  end if;

  if has_table_privilege('authenticated', 'public.user_reports', 'UPDATE')
     or has_table_privilege('authenticated', 'public.user_reports', 'DELETE')
     or has_column_privilege('authenticated', 'public.user_reports', 'status', 'UPDATE') then
    raise exception 'User reports must be immutable to direct browser UPDATE/DELETE';
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'conversations'
      and policyname = 'Admins can investigate audited reported conversations'
      and cmd = 'SELECT'
      and qual ilike '%report_evidence_viewed%'
      and qual ilike '%00:10:00%'
  ) or not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'messages'
      and policyname = 'Admins can review audited reported chat evidence'
      and cmd = 'SELECT'
      and qual ilike '%report_evidence_viewed%'
      and qual ilike '%00:10:00%'
  ) then
    raise exception 'Admin chat evidence reads must require a recent report_evidence_viewed audit event';
  end if;

  if to_regclass(v_probe) is not null then
    raise exception 'Default ACL probe table unexpectedly exists';
  end if;
  execute 'create table ' || v_probe || ' (id bigint primary key)';
  if has_table_privilege('anon', v_probe, 'REFERENCES')
     or has_table_privilege('anon', v_probe, 'TRIGGER')
     or has_table_privilege('anon', v_probe, 'TRUNCATE')
     or has_table_privilege('anon', v_probe, 'MAINTAIN')
     or has_table_privilege('authenticated', v_probe, 'REFERENCES')
     or has_table_privilege('authenticated', v_probe, 'TRIGGER')
     or has_table_privilege('authenticated', v_probe, 'TRUNCATE')
     or has_table_privilege('authenticated', v_probe, 'MAINTAIN') then
    raise exception 'Browser DDL privileges remain on a newly created public table';
  end if;
  if not has_table_privilege('anon', v_probe, 'SELECT')
     or not has_table_privilege('anon', v_probe, 'INSERT')
     or not has_table_privilege('authenticated', v_probe, 'SELECT')
     or not has_table_privilege('authenticated', v_probe, 'INSERT') then
    raise exception 'Expected default browser CRUD grants were removed';
  end if;
  execute 'drop table ' || v_probe;
end;
$$;
