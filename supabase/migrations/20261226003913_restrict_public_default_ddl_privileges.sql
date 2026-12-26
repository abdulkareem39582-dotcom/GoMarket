-- Public application tables are created by postgres in this project.
-- Keep default browser CRUD grants, but never grant browser roles DDL privileges.
alter default privileges for role postgres in schema public
  revoke references, trigger, truncate, maintain on tables
  from anon, authenticated;

-- Verify the defaults against a disposable table created by the actual owner.
-- Any failed assertion aborts the migration transaction.
do $$
declare
  v_probe constant text := 'public.__gomarket_default_acl_probe_20261226003835';
begin
  if to_regclass(v_probe) is not null then
    raise exception 'Default ACL probe table unexpectedly already exists: %', v_probe;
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
    raise exception 'Browser DDL privileges are still present on a newly created public table';
  end if;

  if not has_table_privilege('anon', v_probe, 'SELECT')
     or not has_table_privilege('anon', v_probe, 'INSERT')
     or not has_table_privilege('anon', v_probe, 'UPDATE')
     or not has_table_privilege('anon', v_probe, 'DELETE')
     or not has_table_privilege('authenticated', v_probe, 'SELECT')
     or not has_table_privilege('authenticated', v_probe, 'INSERT')
     or not has_table_privilege('authenticated', v_probe, 'UPDATE')
     or not has_table_privilege('authenticated', v_probe, 'DELETE') then
    raise exception 'Expected default browser CRUD grants were unexpectedly removed';
  end if;

  if not has_table_privilege('service_role', v_probe, 'REFERENCES')
     or not has_table_privilege('service_role', v_probe, 'TRIGGER')
     or not has_table_privilege('service_role', v_probe, 'TRUNCATE')
     or not has_table_privilege('service_role', v_probe, 'MAINTAIN') then
    raise exception 'Service-role default DDL grants unexpectedly changed';
  end if;

  execute 'drop table ' || v_probe;
end;
$$;

-- Rollback only if a verified application dependency requires these defaults:
-- ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
--   GRANT REFERENCES, TRIGGER, TRUNCATE, MAINTAIN ON TABLES
--   TO anon, authenticated;
