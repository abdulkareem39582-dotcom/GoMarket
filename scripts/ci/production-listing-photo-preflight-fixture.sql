-- Disposable CI fixture only: model the known production listing-photos bucket
-- and owner-folder-only Storage DELETE policy before reference-aware hardening.
-- No Storage service or object data is created. Never run against hosted projects.
create table if not exists storage.buckets (
  id text primary key,
  name text not null,
  public boolean not null default false
);
insert into storage.buckets (id, name, public)
values ('listing-photos', 'listing-photos', true)
on conflict (id) do update set name = excluded.name, public = excluded.public;

create policy "Users delete photos in their own folder"
  on storage.objects
  for delete
  to authenticated
  using (
    bucket_id = 'listing-photos'
    and coalesce((storage.foldername(name))[1], '') = auth.uid()::text
  );
