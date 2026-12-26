-- Prevent suspended or permanently banned accounts from publishing active listings.
begin;
create or replace function private.prevent_suspended_listing_activation()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if new.status = 'active' then
    perform pg_catalog.pg_advisory_xact_lock(
      pg_catalog.hashtextextended(new.user_id::text, 0)
    );
    if exists (
      select 1 from public.user_moderation m
      where m.user_id = new.user_id
        and (
          m.status = 'permanently_banned'
          or (m.status = 'suspended' and m.suspended_until > pg_catalog.now())
        )
    ) then
      raise exception 'This account is restricted from publishing active listings'
        using errcode = '42501';
    end if;
  end if;
  return new;
end;
$function$;
alter function private.prevent_suspended_listing_activation() owner to postgres;
revoke all on function private.prevent_suspended_listing_activation()
  from public, anon, authenticated;
drop trigger if exists listings_block_suspended_activation on public.listings;
create trigger listings_block_suspended_activation
before insert or update of status, user_id on public.listings
for each row execute function private.prevent_suspended_listing_activation();
commit;
