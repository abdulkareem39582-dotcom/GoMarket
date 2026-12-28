-- Assert that administrator writes use audited RPCs rather than direct
-- browser UPDATE policies or table/column grants.
do $$
declare
  v_policy record;
  v_table text;
begin
  for v_policy in
    select * from (values
      ('user_reports', 'Admins can update user reports'),
      ('listing_reports', 'Admins can update listing reports'),
      ('listings', 'Admins can moderate listings'),
      ('seller_verification_requests', 'Admins can review seller verification requests'),
      ('support_tickets', 'Admins respond to support tickets')
    ) as expected(tablename, policyname)
  loop
    if exists (
      select 1
      from pg_policies p
      where p.schemaname = 'public'
        and p.tablename = v_policy.tablename
        and p.policyname = v_policy.policyname
        and p.cmd in ('UPDATE', 'ALL')
    ) then
      raise exception 'Legacy direct admin UPDATE policy remains: %.%',
        v_policy.tablename, v_policy.policyname;
    end if;
  end loop;

  foreach v_table in array array[
    'user_reports',
    'listing_reports',
    'seller_verification_requests',
    'support_tickets'
  ]
  loop
    if exists (
      select 1
      from information_schema.role_table_grants g
      where g.table_schema = 'public'
        and g.table_name = v_table
        and g.grantee in ('PUBLIC', 'anon', 'authenticated')
        and g.privilege_type = 'UPDATE'
    ) then
      raise exception 'Browser table-level UPDATE grant remains on public.%', v_table;
    end if;

    if exists (
      select 1
      from information_schema.column_privileges c
      where c.table_schema = 'public'
        and c.table_name = v_table
        and c.grantee in ('PUBLIC', 'anon', 'authenticated')
        and c.privilege_type = 'UPDATE'
    ) then
      raise exception 'Browser column-level UPDATE grant remains on public.%', v_table;
    end if;
  end loop;

  -- Removing the admin policy must not remove the seller's owner-scoped edit path.
  if not exists (
    select 1 from pg_policies p
    where p.schemaname = 'public'
      and p.tablename = 'listings'
      and p.policyname = 'Owners can update listings'
      and p.cmd = 'UPDATE'
      and p.roles @> array['authenticated']::name[]
  ) then
    raise exception 'Seller owner-scoped listing UPDATE policy is missing';
  end if;

  if not has_column_privilege(
    'authenticated', 'public.seller_verification_requests', 'user_id', 'INSERT'
  ) or not has_column_privilege(
    'authenticated', 'public.seller_verification_requests', 'document_path', 'INSERT'
  ) or not has_column_privilege(
    'authenticated', 'public.seller_verification_requests', 'document_type', 'INSERT'
  ) then
    raise exception 'Seller verification submission INSERT allowlist is incomplete';
  end if;

  if not has_column_privilege(
    'authenticated', 'public.support_tickets', 'user_id', 'INSERT'
  ) or not has_column_privilege(
    'authenticated', 'public.support_tickets', 'email', 'INSERT'
  ) or not has_column_privilege(
    'authenticated', 'public.support_tickets', 'subject', 'INSERT'
  ) or not has_column_privilege(
    'authenticated', 'public.support_tickets', 'category', 'INSERT'
  ) or not has_column_privilege(
    'authenticated', 'public.support_tickets', 'message', 'INSERT'
  ) then
    raise exception 'Support ticket submission INSERT allowlist is incomplete';
  end if;
end;
$$;
