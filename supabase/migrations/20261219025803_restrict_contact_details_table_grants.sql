-- Keep contact details available only to authenticated owners and
-- participants allowed by the existing RLS policy. Match production's
-- least-privilege table grants and remove inherited anon/DDL privileges.
revoke all privileges on table public.user_contact_details from anon, authenticated;
grant select, insert, update, delete on table public.user_contact_details to authenticated;
