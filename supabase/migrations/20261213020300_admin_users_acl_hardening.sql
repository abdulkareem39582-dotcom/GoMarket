-- Admin grants are provisioned out-of-band by trusted database operators.
-- Browser clients may read only their own grant; they must never create,
-- promote, demote, or remove administrator accounts.

begin;

alter table public.admin_users enable row level security;

revoke all privileges on table public.admin_users from public, anon, authenticated;
grant select on table public.admin_users to authenticated;

drop policy if exists "Admins can view their own admin grant" on public.admin_users;
create policy "Admins can view their own admin grant"
  on public.admin_users
  for select
  to authenticated
  using (user_id = (select auth.uid()));

comment on table public.admin_users is
  'Privileged administrator allowlist. Provision and revoke grants only through trusted database-owner operations; browser roles have SELECT-only access to their own row.';

commit;
