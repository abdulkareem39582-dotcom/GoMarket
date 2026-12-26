-- Bring production listing write boundaries in line with the reviewed staging controls.
-- Sellers retain supported listing CRUD, but cannot forge identity/system fields or
-- reactivate/remove the marker from an administrator-hidden listing.
begin;

create or replace function public.guard_moderation_hidden_listing_state()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_actor uuid := auth.uid();
  v_is_admin boolean := false;
  v_was_moderation_hidden boolean := false;
  v_is_moderation_hidden boolean := false;
begin
  -- Trusted server-side maintenance without an end-user JWT is allowed.
  if v_actor is null then
    return new;
  end if;

  select exists (
    select 1 from public.admin_users a where a.user_id = v_actor
  ) into v_is_admin;

  if v_is_admin then
    return new;
  end if;

  v_is_moderation_hidden :=
    coalesce(new.details ->> '_moderationHidden', 'false') = 'true';

  if tg_op = 'INSERT' then
    if v_is_moderation_hidden then
      raise exception 'Only administrators can mark a listing as moderation-hidden'
        using errcode = '42501';
    end if;
    return new;
  end if;

  v_was_moderation_hidden :=
    coalesce(old.details ->> '_moderationHidden', 'false') = 'true';

  if v_was_moderation_hidden
     and (new.status = 'active' or not v_is_moderation_hidden) then
    raise exception 'This listing was hidden by moderation and can only be restored by an administrator'
      using errcode = '42501';
  end if;

  if v_is_moderation_hidden and not v_was_moderation_hidden then
    raise exception 'Only administrators can mark a listing as moderation-hidden'
      using errcode = '42501';
  end if;

  return new;
end;
$function$;

alter function public.guard_moderation_hidden_listing_state() owner to postgres;
revoke all on function public.guard_moderation_hidden_listing_state()
  from public, anon, authenticated;

drop trigger if exists listings_guard_moderation_hidden_state on public.listings;
create trigger listings_guard_moderation_hidden_state
before insert or update of status, details on public.listings
for each row execute function public.guard_moderation_hidden_listing_state();

-- Sellers may request a renewal, but cannot choose an arbitrary expiry.
-- Match the reviewed staging trigger: every authenticated expiry write is
-- replaced with a database-calculated 30-day expiry.
create or replace function public.guard_listing_expiry_write()
returns trigger
language plpgsql
security invoker
set search_path = pg_catalog, public
as $function$
begin
  if auth.uid() is not null
     and new.expires_at is distinct from old.expires_at then
    new.expires_at := pg_catalog.now() + interval '30 days';
  end if;
  return new;
end;
$function$;

alter function public.guard_listing_expiry_write() owner to postgres;
revoke all on function public.guard_listing_expiry_write()
  from public, anon;

drop trigger if exists listings_guard_expiry_write on public.listings;
create trigger listings_guard_expiry_write
before update of expires_at on public.listings
for each row execute function public.guard_listing_expiry_write();

-- Remove table-wide and legacy column-level client INSERT/UPDATE grants.
revoke insert, update on table public.listings
  from public, anon, authenticated;

do $block$
declare
  v_grant record;
begin
  for v_grant in
    select distinct grantee, privilege_type, column_name
    from information_schema.column_privileges
    where table_schema = 'public'
      and table_name = 'listings'
      and grantee in ('PUBLIC', 'anon', 'authenticated')
      and privilege_type in ('INSERT', 'UPDATE')
  loop
    if v_grant.grantee = 'PUBLIC' then
      execute pg_catalog.format(
        'revoke %s (%I) on table public.listings from PUBLIC',
        v_grant.privilege_type, v_grant.column_name
      );
    else
      execute pg_catalog.format(
        'revoke %s (%I) on table public.listings from %I',
        v_grant.privilege_type, v_grant.column_name, v_grant.grantee
      );
    end if;
  end loop;
end;
$block$;

-- Seller create/edit fields used by the current listing form and My Ads workflow.
grant insert (
  user_id, title, price, currency, city, category, condition, description, photo_urls, details
) on table public.listings to authenticated;

grant update (
  title, price, city, category, condition, description, photo_urls, status, details, expires_at, currency
) on table public.listings to authenticated;

-- Anonymous users remain read-only; sellers keep the existing owner-scoped DELETE.
revoke insert, update, delete, truncate, references, trigger, maintain
  on table public.listings from public, anon;
revoke truncate, references, trigger, maintain
  on table public.listings from authenticated;

commit;
