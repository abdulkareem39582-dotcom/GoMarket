-- Minimal local-only schema needed to exercise the real Supabase Storage HTTP API.
-- This fixture is loaded only into the disposable Supabase stack in CI.
create table public.profiles (
  id uuid primary key,
  avatar_url text
);

create table public.listings (
  id uuid primary key,
  user_id uuid not null,
  title text not null,
  price numeric not null,
  city text not null,
  category text not null,
  condition text not null,
  status text not null,
  photo_urls text[] not null default array[]::text[],
  details jsonb not null default '{}'::jsonb
);

alter table public.listings enable row level security;

grant select on public.listings to authenticated;
grant update (photo_urls, details) on public.listings to authenticated;

create policy "CI listing owners can view their listings"
  on public.listings
  for select
  to authenticated
  using (user_id = (select auth.uid()));

create policy "CI listing owners can update photo references"
  on public.listings
  for update
  to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- Supabase's local stack may ship with starter policies that do not exist in
-- GoMarket production. Remove every pre-existing DELETE/ALL policy, then
-- recreate the exact legacy owner-folder policy that the candidate migration
-- is designed to replace. This prevents an unrelated permissive policy from
-- invalidating the Storage RLS test.
do $drop_storage_delete_policies$
declare
  v_policy record;
begin
  for v_policy in
    select policyname
    from pg_catalog.pg_policies
    where schemaname = 'storage'
      and tablename = 'objects'
      and cmd in ('DELETE', 'ALL')
  loop
    execute pg_catalog.format(
      'drop policy %I on storage.objects',
      v_policy.policyname
    );
  end loop;
end
$drop_storage_delete_policies$;

create policy "Users delete photos in their own folder"
  on storage.objects
  for delete
  to authenticated
  using (
    bucket_id = 'listing-photos'
    and coalesce((storage.foldername(name))[1], '') = (select auth.uid())::text
  );
