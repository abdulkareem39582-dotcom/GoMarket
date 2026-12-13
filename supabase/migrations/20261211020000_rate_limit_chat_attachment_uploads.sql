-- Rate-limit authenticated chat attachment uploads to reduce storage abuse.
begin;

create table if not exists private.chat_attachment_upload_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  bucket_id text not null check (bucket_id in ('chat-photos', 'chat-audio')),
  occurred_at timestamptz not null default now()
);

alter table private.chat_attachment_upload_events enable row level security;

revoke all on table private.chat_attachment_upload_events from public, anon, authenticated;

create index if not exists chat_attachment_upload_events_user_bucket_time_idx
  on private.chat_attachment_upload_events (user_id, bucket_id, occurred_at desc);

create or replace function private.enforce_chat_attachment_upload_rate_limit()
returns trigger
language plpgsql
security definer
set search_path to 'pg_catalog', 'public', 'private'
as $$
declare
  actor uuid := auth.uid();
  recent_count integer;
  upload_limit integer;
begin
  if new.bucket_id not in ('chat-photos', 'chat-audio') then
    return new;
  end if;

  -- Trusted server-side uploads without an end-user JWT are not user uploads.
  if actor is null then
    return new;
  end if;

  if (storage.foldername(new.name))[1] is distinct from actor::text then
    raise exception 'Chat attachments must use the signed-in user folder'
      using errcode = '42501';
  end if;

  upload_limit := case new.bucket_id
    when 'chat-photos' then 30
    when 'chat-audio' then 10
    else 0
  end;

  perform pg_advisory_xact_lock(
    hashtextextended(actor::text || ':' || new.bucket_id || ':chat-upload', 0)
  );

  delete from private.chat_attachment_upload_events
  where user_id = actor
    and bucket_id = new.bucket_id
    and occurred_at < now() - interval '24 hours';

  select count(*) into recent_count
  from private.chat_attachment_upload_events
  where user_id = actor
    and bucket_id = new.bucket_id
    and occurred_at > now() - interval '24 hours';

  if recent_count >= upload_limit then
    raise exception 'You have reached the chat attachment upload limit. Please try again in 24 hours.'
      using errcode = 'P0001';
  end if;

  insert into private.chat_attachment_upload_events (user_id, bucket_id)
  values (actor, new.bucket_id);

  return new;
end;
$$;

alter function private.enforce_chat_attachment_upload_rate_limit() owner to postgres;
revoke all on function private.enforce_chat_attachment_upload_rate_limit() from public, anon, authenticated;

drop trigger if exists enforce_chat_attachment_upload_rate_limit on storage.objects;

create trigger enforce_chat_attachment_upload_rate_limit
before insert on storage.objects
for each row
when (new.bucket_id in ('chat-photos', 'chat-audio'))
execute function private.enforce_chat_attachment_upload_rate_limit();

commit;
