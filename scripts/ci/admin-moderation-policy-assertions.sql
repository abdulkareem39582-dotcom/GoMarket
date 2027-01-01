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

  -- Every browser-callable admin RPC must have the exact SECURITY DEFINER ACL boundary.
  declare
    v_signature text;
    v_oid oid;
    v_owner oid;
    v_security_definer boolean;
    v_config text[];
    v_acl aclitem[];
  begin
    foreach v_signature in array array[
      'public.admin_update_user_report(uuid,text)',
      'public.admin_update_listing_report(uuid,text)',
      'public.admin_review_listing_risk_flag(uuid,text,text)',
      'public.admin_review_seller_verification(uuid,text,text)',
      'public.admin_clear_seller_verification_document(uuid,text)',
      'public.admin_record_report_evidence_view(uuid)',
      'public.admin_moderate_listing(uuid,text)',
      'public.admin_update_support_ticket(uuid,text,boolean,text)',
      'public.admin_record_user_warning(uuid,text)',
      'public.admin_record_service_payment_review_note(uuid,text)'
    ]
    loop
      v_oid := pg_catalog.to_regprocedure(v_signature);
      if v_oid is null then
        raise exception 'Expected admin RPC is missing: %', v_signature;
      end if;

      select p.proowner, p.prosecdef, p.proconfig, p.proacl
        into v_owner, v_security_definer, v_config, v_acl
      from pg_catalog.pg_proc p
      where p.oid = v_oid;

      if v_owner <> (select r.oid from pg_catalog.pg_roles r where r.rolname = 'postgres')
         or v_security_definer is distinct from true
         or not coalesce(v_config @> array['search_path=""'], false) then
        raise exception 'Admin RPC owner/SECURITY DEFINER/search_path contract failed: %',
          v_signature;
      end if;

      if not has_function_privilege('authenticated', v_oid, 'EXECUTE')
         or has_function_privilege('anon', v_oid, 'EXECUTE')
         or has_function_privilege('service_role', v_oid, 'EXECUTE')
         or exists (
           select 1
           from pg_catalog.aclexplode(
             coalesce(v_acl, pg_catalog.acldefault('f', v_owner))
           ) a
           where a.grantee = 0
             and a.privilege_type = 'EXECUTE'
         ) then
        raise exception 'Admin RPC EXECUTE ACL is not authenticated-only: %',
          v_signature;
      end if;
    end loop;
  end;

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

  -- Seller identity verification is out of the Batumi MVP. Unlike support
  -- tickets, browser clients must not be able to initiate a verification request.
  if has_table_privilege(
    'authenticated', 'public.seller_verification_requests', 'INSERT'
  ) or has_column_privilege(
    'authenticated', 'public.seller_verification_requests', 'user_id', 'INSERT'
  ) or has_column_privilege(
    'authenticated', 'public.seller_verification_requests', 'document_path', 'INSERT'
  ) or has_column_privilege(
    'authenticated', 'public.seller_verification_requests', 'document_type', 'INSERT'
  ) or exists (
    select 1
    from pg_policies p
    where p.schemaname = 'public'
      and p.tablename = 'seller_verification_requests'
      and p.cmd = 'INSERT'
  ) then
    raise exception 'Browser seller-verification request submission remains enabled';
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
