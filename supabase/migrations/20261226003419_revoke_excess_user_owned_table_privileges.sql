-- Remove inherited table-level DDL privileges from browser-authenticated users.
-- Preserve the CRUD grants required by the existing RLS policies.
revoke references, trigger, truncate, maintain
  on table public.user_blocks, public.user_notifications
  from authenticated;

-- PostgreSQL also tracks column-level REFERENCES grants independently.
-- These were present on every column in both tables in staging.
revoke references (blocker_id, blocked_id, created_at)
  on table public.user_blocks
  from authenticated;

revoke references (body, created_at, dedupe_key, id, listing_id, read_at, title, type, user_id)
  on table public.user_notifications
  from authenticated;

-- Fail the migration if an unexpected ACL state remains or CRUD was lost.
do $$
declare
  v_table text;
  v_column text;
begin
  foreach v_table in array array['user_blocks', 'user_notifications'] loop
    if has_table_privilege('authenticated', format('public.%I', v_table), 'REFERENCES')
       or has_table_privilege('authenticated', format('public.%I', v_table), 'TRIGGER')
       or has_table_privilege('authenticated', format('public.%I', v_table), 'TRUNCATE')
       or has_table_privilege('authenticated', format('public.%I', v_table), 'MAINTAIN') then
      raise exception 'Excess authenticated table privilege remains on public.%', v_table;
    end if;

    if not has_table_privilege('authenticated', format('public.%I', v_table), 'SELECT')
       or not has_table_privilege('authenticated', format('public.%I', v_table), 'INSERT')
       or not has_table_privilege('authenticated', format('public.%I', v_table), 'UPDATE')
       or not has_table_privilege('authenticated', format('public.%I', v_table), 'DELETE') then
      raise exception 'Required authenticated CRUD privilege was lost on public.%', v_table;
    end if;
  end loop;

  foreach v_column in array array['blocker_id', 'blocked_id', 'created_at'] loop
    if has_column_privilege('authenticated', 'public.user_blocks', v_column, 'REFERENCES') then
      raise exception 'Excess authenticated column REFERENCES remains on public.user_blocks.%', v_column;
    end if;
  end loop;

  foreach v_column in array array['body', 'created_at', 'dedupe_key', 'id', 'listing_id', 'read_at', 'title', 'type', 'user_id'] loop
    if has_column_privilege('authenticated', 'public.user_notifications', v_column, 'REFERENCES') then
      raise exception 'Excess authenticated column REFERENCES remains on public.user_notifications.%', v_column;
    end if;
  end loop;
end;
$$;

-- Rollback only if a verified application dependency requires the removed grants:
-- GRANT REFERENCES, TRIGGER, TRUNCATE, MAINTAIN ON TABLE
--   public.user_blocks, public.user_notifications TO authenticated;
-- GRANT REFERENCES (blocker_id, blocked_id, created_at)
--   ON TABLE public.user_blocks TO authenticated;
-- GRANT REFERENCES (body, created_at, dedupe_key, id, listing_id, read_at, title, type, user_id)
--   ON TABLE public.user_notifications TO authenticated;
