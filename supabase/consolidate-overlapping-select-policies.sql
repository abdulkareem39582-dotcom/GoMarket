-- Consolidate overlapping SELECT policies while preserving row-level access.
-- Applied to the GoMarket Supabase project as migration:
-- consolidate_overlapping_select_policies

begin;

drop policy if exists "Users can manage blocks they created" on public.user_blocks;
drop policy if exists "Admins can view all user blocks" on public.user_blocks;
drop policy if exists "Users can see blocks involving them" on public.user_blocks;
create policy "Users and admins can view relevant blocks" on public.user_blocks
for select to authenticated
using (
  blocker_id = (select auth.uid())
  or blocked_id = (select auth.uid())
  or exists (select 1 from public.admin_users a where a.user_id = (select auth.uid()))
);
create policy "Users can create their own blocks" on public.user_blocks
for insert to authenticated with check (blocker_id = (select auth.uid()));
create policy "Users can update their own blocks" on public.user_blocks
for update to authenticated using (blocker_id = (select auth.uid()))
with check (blocker_id = (select auth.uid()));
create policy "Users can delete their own blocks" on public.user_blocks
for delete to authenticated using (blocker_id = (select auth.uid()));

drop policy if exists "Users manage their own contact details" on public.user_contact_details;
drop policy if exists "Chat participants can view shared contact details" on public.user_contact_details;
create policy "Owners and chat participants can view contact details" on public.user_contact_details
for select to authenticated using (
  user_id = (select auth.uid())
  or exists (
    select 1 from public.conversations c
    where (c.buyer_id = (select auth.uid()) or c.seller_id = (select auth.uid()))
      and (c.buyer_id = user_contact_details.user_id or c.seller_id = user_contact_details.user_id)
  )
);
create policy "Users can create their own contact details" on public.user_contact_details
for insert to authenticated with check (user_id = (select auth.uid()));
create policy "Users can update their own contact details" on public.user_contact_details
for update to authenticated using (user_id = (select auth.uid()))
with check (user_id = (select auth.uid()));
create policy "Users can delete their own contact details" on public.user_contact_details
for delete to authenticated using (user_id = (select auth.uid()));

drop policy if exists "Admins can view all user reports" on public.user_reports;
drop policy if exists "Reporters can view their own reports" on public.user_reports;
create policy "Admins and reporters can view relevant reports" on public.user_reports
for select to authenticated using (
  reporter_id = (select auth.uid())
  or exists (select 1 from public.admin_users a where a.user_id = (select auth.uid()))
);

commit;