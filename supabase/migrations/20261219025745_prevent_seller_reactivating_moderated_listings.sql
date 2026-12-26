-- Prevent sellers from clearing an administrator's hidden marker or reactivating a moderated listing.
-- The admin moderation RPC remains the only authenticated path that can set or clear this marker.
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

  -- A seller cannot remove the marker or make a moderation-hidden listing public.
  if v_was_moderation_hidden
     and (new.status = 'active' or not v_is_moderation_hidden) then
    raise exception 'This listing was hidden by moderation and can only be restored by an administrator'
      using errcode = '42501';
  end if;

  -- A seller cannot forge the moderation marker on an ordinary listing.
  if v_is_moderation_hidden and not v_was_moderation_hidden then
    raise exception 'Only administrators can mark a listing as moderation-hidden'
      using errcode = '42501';
  end if;

  return new;
end;
$function$;

revoke all on function public.guard_moderation_hidden_listing_state() from public, anon, authenticated;

drop trigger if exists listings_guard_moderation_hidden_state on public.listings;
create trigger listings_guard_moderation_hidden_state
before insert or update of status, details on public.listings
for each row execute function public.guard_moderation_hidden_listing_state();

commit;
