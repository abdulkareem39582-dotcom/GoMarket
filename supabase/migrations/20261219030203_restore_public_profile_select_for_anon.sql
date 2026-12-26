-- The public seller profile policy is intentionally available to
-- anonymous visitors. Restore the SELECT grant that production already has.
grant select on table public.profiles to anon;
