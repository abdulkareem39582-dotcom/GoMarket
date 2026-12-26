-- Read-only ACL regression probe for the staging privilege-hardening change.
-- Run before and after the corrective migration. No data or schema is modified.
with targets(table_name) as (
  values ('user_blocks'::text), ('user_notifications'::text)
),
roles(role_name) as (
  values ('anon'::text), ('authenticated'::text), ('service_role'::text)
),
privileges(privilege_name) as (
  values
    ('SELECT'::text), ('INSERT'::text), ('UPDATE'::text), ('DELETE'::text),
    ('TRUNCATE'::text), ('REFERENCES'::text), ('TRIGGER'::text), ('MAINTAIN'::text)
)
select
  t.table_name,
  r.role_name,
  p.privilege_name,
  has_table_privilege(r.role_name, format('public.%I', t.table_name), p.privilege_name) as granted,
  case
    when r.role_name in ('anon', 'authenticated')
      and p.privilege_name in ('TRUNCATE', 'REFERENCES', 'TRIGGER', 'MAINTAIN')
    then not has_table_privilege(r.role_name, format('public.%I', t.table_name), p.privilege_name)
    else null
  end as browser_hardening_check
from targets t
cross join roles r
cross join privileges p
order by t.table_name, r.role_name, p.privilege_name;

-- Column-level REFERENCES grants are separate from table-level grants.
-- This query must return zero rows for browser roles after hardening.
select
  table_name,
  grantee,
  privilege_type,
  column_name
from information_schema.column_privileges
where table_schema = 'public'
  and table_name in ('user_blocks', 'user_notifications')
  and grantee in ('anon', 'authenticated')
  and privilege_type = 'REFERENCES'
order by table_name, grantee, column_name;

-- Future public tables created by postgres must not inherit browser DDL privileges.
-- This query must return zero rows after the default-privilege hardening migration.
select
  d.defaclrole::regrole::text as creator_role,
  case a.grantee when 0 then 'PUBLIC' else pg_get_userbyid(a.grantee) end as grantee,
  a.privilege_type
from pg_default_acl d
cross join lateral aclexplode(d.defaclacl) a
where d.defaclnamespace = 'public'::regnamespace
  and d.defaclobjtype = 'r'
  and d.defaclrole = 'postgres'::regrole
  and a.grantee in ('anon'::regrole, 'authenticated'::regrole)
  and a.privilege_type in ('REFERENCES', 'TRIGGER', 'TRUNCATE', 'MAINTAIN')
order by grantee, a.privilege_type;
