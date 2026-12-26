-- Require all administrator listing decisions to use the audited RPC.
begin;
drop policy if exists "Admins can moderate listings" on public.listings;

create or replace function public.admin_moderate_listing(p_listing_id uuid, p_status text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_admin_id uuid := auth.uid();
  v_listing public.listings%rowtype;
  v_details jsonb;
begin
  if v_admin_id is null or not exists (
    select 1 from public.admin_users a where a.user_id = v_admin_id
  ) then
    raise exception 'Administrator access is required' using errcode = '42501';
  end if;

  if p_listing_id is null or p_status is null or p_status not in ('hidden', 'active') then
    raise exception 'A listing ID and supported moderation status are required'
      using errcode = '22023';
  end if;

  select * into v_listing
  from public.listings
  where id = p_listing_id
  for update;

  if not found then
    raise exception 'Listing was not found' using errcode = 'P0002';
  end if;

  if p_status = 'hidden' and v_listing.status <> 'active' then
    raise exception 'Only active listings can be hidden by moderation'
      using errcode = '23514';
  end if;

  if p_status = 'active' then
    if v_listing.status <> 'hidden' then
      raise exception 'Only hidden listings can be restored' using errcode = '23514';
    end if;
    if v_listing.expires_at is not null and v_listing.expires_at <= pg_catalog.now() then
      raise exception 'Expired listings cannot be restored' using errcode = '23514';
    end if;
  end if;

  v_details := coalesce(v_listing.details, '{}'::jsonb)
    - '_sellerPaused' - '_sellerPauseModerationClear';
  if p_status = 'hidden' then
    v_details := v_details || pg_catalog.jsonb_build_object('_moderationHidden', true);
  else
    v_details := v_details - '_moderationHidden';
  end if;

  update public.listings
  set status = p_status, details = v_details
  where id = p_listing_id;

  insert into public.admin_audit_logs(admin_id, target_user_id, action, notes)
  values (
    v_admin_id,
    v_listing.user_id,
    case when p_status = 'hidden' then 'listing_hidden' else 'listing_restored' end,
    pg_catalog.format(
      'Listing "%s" (%s) was %s by an administrator.',
      v_listing.title, v_listing.id, p_status
    )
  );

  return pg_catalog.jsonb_build_object(
    'listing_id', v_listing.id,
    'user_id', v_listing.user_id,
    'title', v_listing.title,
    'status', p_status
  );
end;
$function$;

alter function public.admin_moderate_listing(uuid, text) owner to postgres;
revoke all on function public.admin_moderate_listing(uuid, text)
  from public, anon, service_role;
grant execute on function public.admin_moderate_listing(uuid, text) to authenticated;
commit;
