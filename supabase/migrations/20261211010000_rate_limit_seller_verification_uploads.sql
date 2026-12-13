-- Limit repeated uploads to the private seller identity-document bucket.
-- This protects storage from authenticated upload abuse while preserving the
-- existing per-user folder policy and private document access.
begin;

create table if not exists private.seller_verification_upload_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  occurred_at timestamptz not null default now()
);

alter table private.seller_verification_upload_events enable row level security;

revoke all on table private.seller_verification_upload_events from public, anon, authenticated;

create index if not exists seller_verification_upload_events_user_time_idx
  on private.seller_verification_upload_events (user_id, occurred_at desc);

create or replace function private.enforce_seller_verification_upload_rate_limit()
returns trigger
language plpgsql
security definer
set search_path to 'pg_catalog', 'public', 'private'
as $$
declare
  actor uuid := auth.uid();
  recent_count integer;
begin
  if new.bucket_id <> 'seller-verification' then
    return new;
  end if;

  -- Trusted server-side uploads without an end-user JWT are not user uploads.
  if actor is null then
    return new;
  end if;

  if (storage.foldername(new.name))[1] is distinct from actor::text then
    raise exception 'Seller verification uploads must use the signed-in user folder'
      using errcode = '42501';
  end if;

  perform pg_advisory_xact_lock(
    hashtextextended(actor::text || ':seller-verification-upload', 0)
  );

  delete from private.seller_verification_upload_events
  where user_id = actor
    and occurred_at < now() - interval '24 hours';

  select count(*) into recent_count
  from private.seller_verification_upload_events
  where user_id = actor
    and occurred_at > now() - interval '24 hours';

  if recent_count >= 5 then
    raise exception 'You have reached the identity document upload limit. Please try again in 24 hours.'
      using errcode = 'P0001';
  end if;

  insert into private.seller_verification_upload_events (user_id)
  values (actor);

  return new;
end;
$$;

alter function private.enforce_seller_verification_upload_rate_limit() owner to postgres;
revoke all on function private.enforce_seller_verification_upload_rate_limit() from public, anon, authenticated;

drop trigger if exists enforce_seller_verification_upload_rate_limit on storage.objects;

create trigger enforce_seller_verification_upload_rate_limit
before insert on storage.objects
for each row
when (new.bucket_id = 'seller-verification')
execute function private.enforce_seller_verification_upload_rate_limit();

commit;
