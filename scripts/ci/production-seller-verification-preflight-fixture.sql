-- Disposable CI fixture only: model the legacy seller-verification Storage
-- upload policy observed in hosted catalogs. No objects or document data are created.
-- Never run this fixture against hosted projects.
create policy "Users upload own seller verification documents"
  on storage.objects
  for insert
  to authenticated
  with check (
    bucket_id = 'seller-verification'
    and coalesce((storage.foldername(name))[1], '') = auth.uid()::text
  );
