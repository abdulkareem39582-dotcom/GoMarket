-- Consolidate the reporter/admin SELECT paths into one permissive policy.
drop policy if exists "Admins can view listing reports" on public.listing_reports;
drop policy if exists "Reporters can view their listing reports" on public.listing_reports;
create policy "Reporters and admins can view listing reports"
  on public.listing_reports for select to authenticated
  using (
    reporter_id = (select auth.uid())
    or exists (select 1 from public.admin_users a where a.user_id = (select auth.uid()))
  );
