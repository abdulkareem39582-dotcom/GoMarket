-- Include optional administrator feedback in rejected promotion notifications.
-- Review and explicitly apply this migration before enabling the notification copy.
begin;
create or replace function public.notify_listing_promotion_status()
returns trigger language plpgsql security definer set search_path = pg_catalog, public
as $$
declare notification_title text; notification_body text; rejection_note text;
begin
  if new.status is not distinct from old.status then return new; end if;
  case new.status
    when 'active' then notification_title := 'Your promotion was approved'; notification_body := 'Your listing is now featured for seven days.';
    when 'rejected' then
      notification_title := 'Your promotion was not approved';
      rejection_note := left(btrim(new.admin_note), 500);
      notification_body := 'Your promotion request was not approved. You can request again later.';
      if coalesce(rejection_note, '') <> '' then notification_body := notification_body || ' Admin feedback: ' || rejection_note; end if;
    when 'expired' then notification_title := 'Your featured promotion has ended'; notification_body := 'Your seven-day featured period has ended.';
    when 'cancelled' then notification_title := 'Your featured promotion was cancelled'; notification_body := 'Your featured placement is no longer active.';
    else return new;
  end case;
  insert into public.user_notifications (user_id,type,title,body,listing_id,dedupe_key)
  values (new.seller_id,'listing_promotion_' || new.status,notification_title,notification_body,new.listing_id,'listing-promotion:' || new.id::text || ':' || new.status)
  on conflict (dedupe_key) where dedupe_key is not null do nothing;
  return new;
end;
$$;
revoke all on function public.notify_listing_promotion_status() from public, anon, authenticated;
commit;
