-- Paid featured listing activation, linked idempotently to a verified service payment.
-- Review and apply only after the paid-service order table and listing_promotions table exist.

begin;

alter table public.listing_promotions
  add column if not exists service_payment_order_id uuid
  references public.service_payment_orders(id) on delete restrict;

create unique index if not exists listing_promotions_service_payment_order_uidx
  on public.listing_promotions (service_payment_order_id)
  where service_payment_order_id is not null;


-- Expire old rows before a new request so the one-open-promotion index
-- cannot permanently block a listing after its seven-day feature ends.
create or replace function public.expire_listing_promotions_before_insert()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $
begin
  update public.listing_promotions
  set status = 'expired'
  where listing_id = new.listing_id
    and status = 'active'
    and expires_at is not null
    and expires_at <= now();
  return new;
end;
$;

revoke all on function public.expire_listing_promotions_before_insert() from public, anon, authenticated;

drop trigger if exists listing_promotions_expire_before_insert on public.listing_promotions;
create trigger listing_promotions_expire_before_insert
before insert on public.listing_promotions
for each row execute function public.expire_listing_promotions_before_insert();

create or replace function public.activate_paid_listing_promotion(p_order_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  payment_order public.service_payment_orders%rowtype;
  existing_promotion public.listing_promotions%rowtype;
  inserted_promotion_id uuid;
  activation_start timestamptz := now();
begin
  select * into payment_order
  from public.service_payment_orders
  where id = p_order_id
  for update;

  if not found then
    return jsonb_build_object('ok', false, 'result', 'order_not_found');
  end if;

  -- A later provider-confirmed full or partial refund removes the paid feature.
  -- Keep the order and promotion history; never delete financial records.
  if payment_order.status in ('refunded', 'partially_refunded') then
    update public.listing_promotions
    set status = 'cancelled',
        expires_at = least(coalesce(expires_at, now()), now()),
        admin_note = concat_ws(' ', nullif(admin_note, ''),
          'Automatically deactivated after provider-confirmed refund.')
    where service_payment_order_id = payment_order.id
      and status = 'active';
    return jsonb_build_object('ok', true, 'result', 'deactivated_after_refund');
  end if;

  if payment_order.status <> 'succeeded' or payment_order.paid_at is null then
    return jsonb_build_object('ok', false, 'result', 'payment_not_verified');
  end if;

  if payment_order.service_code <> 'featured_7_days' then
    return jsonb_build_object('ok', false, 'result', 'unsupported_service');
  end if;

  if not exists (
    select 1 from public.listings l
    where l.id = payment_order.listing_id
      and l.user_id = payment_order.user_id
      and l.status = 'active'
  ) then
    return jsonb_build_object('ok', false, 'result', 'listing_not_eligible');
  end if;

  update public.listing_promotions
  set status = 'expired'
  where listing_id = payment_order.listing_id
    and status = 'active'
    and expires_at is not null
    and expires_at <= activation_start;

  select * into existing_promotion
  from public.listing_promotions
  where service_payment_order_id = payment_order.id
  limit 1;

  if found then
    return jsonb_build_object(
      'ok', true,
      'result', 'already_activated',
      'promotion_id', existing_promotion.id,
      'expires_at', existing_promotion.expires_at
    );
  end if;

  -- Do not override an existing free request or active promotion.
  if exists (
    select 1 from public.listing_promotions p
    where p.listing_id = payment_order.listing_id
      and p.status in ('pending', 'active')
      and (p.expires_at is null or p.expires_at > activation_start)
  ) then
    return jsonb_build_object('ok', false, 'result', 'existing_promotion');
  end if;

  insert into public.listing_promotions (
    listing_id, seller_id, promotion_type, status,
    requested_at, reviewed_at, starts_at, expires_at,
    service_payment_order_id, admin_note
  ) values (
    payment_order.listing_id, payment_order.user_id, 'featured', 'active',
    activation_start, activation_start, activation_start,
    activation_start + interval '7 days',
    payment_order.id, 'Activated automatically after verified TBC payment.'
  )
  on conflict do nothing
  returning id into inserted_promotion_id;

  if inserted_promotion_id is null then
    select * into existing_promotion
    from public.listing_promotions
    where service_payment_order_id = payment_order.id
    limit 1;

    if found then
      return jsonb_build_object(
        'ok', true,
        'result', 'already_activated',
        'promotion_id', existing_promotion.id,
        'expires_at', existing_promotion.expires_at
      );
    end if;

    return jsonb_build_object('ok', false, 'result', 'promotion_conflict');
  end if;

  return jsonb_build_object(
    'ok', true,
    'result', 'activated',
    'promotion_id', inserted_promotion_id,
    'expires_at', activation_start + interval '7 days'
  );
end;
$$;

revoke all on function public.activate_paid_listing_promotion(uuid) from public, anon, authenticated;
grant execute on function public.activate_paid_listing_promotion(uuid) to service_role;

commit;
