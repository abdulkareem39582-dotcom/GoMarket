-- Minimal Supabase Auth compatibility layer for a schema-only production migration smoke test.
-- This database is disposable and contains no production user data.
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;

create schema auth;
create table auth.users (
  id uuid primary key,
  email text,
  raw_user_meta_data jsonb not null default '{}'::jsonb,
  email_confirmed_at timestamptz,
  phone_confirmed_at timestamptz
);

create function auth.uid()
returns uuid
language sql
stable
as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;

grant usage on schema auth to anon, authenticated, service_role;
grant execute on function auth.uid() to anon, authenticated, service_role;
grant select, insert, update, delete on auth.users to service_role;

-- Minimal Supabase Storage compatibility layer for the listing-photo guard migration.
-- The smoke test validates database contracts only; no Storage service or objects exist.
create schema storage;
create table storage.objects (
  id bigint generated always as identity primary key,
  bucket_id text not null,
  name text not null
);
alter table storage.objects enable row level security;

create function storage.foldername(p_name text)
returns text[]
language sql
immutable
strict
set search_path = ''
as $$
  select case
    when pg_catalog.strpos(p_name, '/') = 0 then array[]::text[]
    else pg_catalog.string_to_array(
      pg_catalog.regexp_replace(p_name, '/[^/]*$', ''),
      '/'
    )
  end
$$;

grant usage on schema storage to authenticated, service_role;
grant select, insert, update, delete on storage.objects to authenticated, service_role;
grant execute on function storage.foldername(text) to authenticated, service_role;
