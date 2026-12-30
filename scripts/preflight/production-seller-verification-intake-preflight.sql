-- READ-ONLY preflight for the legacy seller-verification browser intake baseline.
-- Run against a production-derived disposable database before the disablement migration.
-- No DDL, DML, grants, policy changes, or Storage operations are performed.

do $preflight$
declare
  v_authenticated_oid oid;
  v_request_policy_count integer;
  v_storage_policy_count integer;
  v_request_insert_privilege boolean;
begin
  if to_regclass('public.seller_verification_requests') is null
     or to_regclass('storage.objects') is null then
    raise exception 'Seller-verification request or Storage relation is missing';
  end if;

  select oid into v_authenticated_oid
  from pg_roles where rolname = 'authenticated';
  if v_authenticated_oid is null then
    raise exception 'authenticated role is missing';
  end if;

  if not exists (
    select 1 from pg_class
    where oid = 'public.seller_verification_requests'::regclass
      and relrowsecurity is true
  ) or not exists (
    select 1 from pg_class
    where oid = 'storage.objects'::regclass
      and relrowsecurity is true
  ) then
    raise exception 'RLS must be enabled on seller-verification requests and Storage objects';
  end if;

  v_request_insert_privilege :=
    has_table_privilege('authenticated', 'public.seller_verification_requests', 'INSERT')
    or exists (
      select 1 from information_schema.column_privileges
      where table_schema = 'public'
        and table_name = 'seller_verification_requests'
        and grantee = 'authenticated'
        and privilege_type = 'INSERT'
    );

  if not v_request_insert_privilege then
    raise exception 'Expected legacy authenticated seller-verification INSERT privilege is missing';
  end if;

  select count(*) into v_request_policy_count
  from pg_policy p
  where p.polrelid = 'public.seller_verification_requests'::regclass
    and p.polname = 'Users can submit own verification requests'
    and p.polcmd in ('a', '*')
    and exists (
      select 1 from unnest(p.polroles) as policy_role(role_oid)
      where policy_role.role_oid = 0 or policy_role.role_oid = v_authenticated_oid
    );

  select count(*) into v_storage_policy_count
  from pg_policy p
  where p.polrelid = 'storage.objects'::regclass
    and p.polname = 'Users upload own seller verification documents'
    and p.polcmd in ('a', '*')
    and exists (
      select 1 from unnest(p.polroles) as policy_role(role_oid)
      where policy_role.role_oid = 0 or policy_role.role_oid = v_authenticated_oid
    );

  if v_request_policy_count <> 1 or v_storage_policy_count <> 1 then
    raise exception 'Expected legacy seller-verification request and Storage INSERT policies (requests %, Storage %)',
      v_request_policy_count, v_storage_policy_count;
  end if;
end;
$preflight$;

-- Policy/grant names and expressions only; no request rows, document paths, or user IDs.
select
  p.polrelid::regclass as relation_name,
  p.polname as policy_name,
  p.polcmd as command,
  array(
    select case when role_oid = 0 then 'PUBLIC' else pg_catalog.pg_get_userbyid(role_oid) end
    from unnest(p.polroles) as policy_role(role_oid)
    order by 1
  ) as applies_to,
  pg_catalog.pg_get_expr(p.polqual, p.polrelid) as using_expression,
  pg_catalog.pg_get_expr(p.polwithcheck, p.polrelid) as check_expression
from pg_policy p
where p.polrelid in (
  'public.seller_verification_requests'::regclass,
  'storage.objects'::regclass
)
and p.polcmd in ('a', '*')
order by p.polrelid::regclass::text, p.polname;

select grantee, privilege_type, count(*) as column_grant_count
from information_schema.column_privileges
where table_schema = 'public'
  and table_name = 'seller_verification_requests'
  and grantee in ('PUBLIC', 'anon', 'authenticated', 'service_role')
  and privilege_type = 'INSERT'
group by grantee, privilege_type
order by grantee, privilege_type;
