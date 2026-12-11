-- Notify sellers when a free featured promotion receives a final decision.
-- The trigger runs inside the database transaction, so notification creation
-- cannot be skipped by a browser disconnect after an administrator's update.
begin;

create or replace function public.notify_listing_promotion_status()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  notification_title text;
  notification_body text;
begin
  if new.status is not distinct from old.status then
    return new;
  end if;

  case new.status
    when 'active' then
      notification_title := 'Your promotion was approved';
      notification_body := 'Your listing is now featured for seven days.';
    when 'rejected' then
      notification_title := 'Your promotion was not approved';
      notification_body := 'Your promotion request was not approved. You can request again later.';
    when 'expired' then
      notification_title := 'Your featured promotion has ended';
      notification_body := 'Your seven-day featured period has ended.';
    when 'cancelled' then
      notification_title := 'Your featured promotion was cancelled';
      notification_body := 'Your featured placement is no longer active.';
    else
      return new;
  end case;

  insert into public.user_notifications
    (user_id, type, title, body, listing_id, dedupe_key)
  values
    (
      new.seller_id,
      'listing_promotion_' || new.status,
      notification_title,
      notification_body,
      new.listing_id,
      'listing-promotion:' || new.id::text || ':' || new.status
    )
  on conflict (dedupe_key) where dedupe_key is not null do nothing;

  return new;
end;
$$;

revoke all on function public.notify_listing_promotion_status() from public, anon, authenticated;

drop trigger if exists listing_promotion_status_notification on public.listing_promotions;
create trigger listing_promotion_status_notification
after update of status on public.listing_promotions
for each row
execute function public.notify_listing_promotion_status();

commit;
