-- GoMarket production hardening: protect verification and immutable chat content,
-- and add indexes for foreign keys identified by Supabase's performance advisor.

create or replace function public.guard_profile_phone_verification()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (select auth.uid()) is not null then
    if tg_op = 'INSERT' and new.phone_verified is distinct from false then
      raise exception 'Phone verification can only be set by the authentication system';
    elsif tg_op = 'UPDATE' and new.phone_verified is distinct from old.phone_verified then
      raise exception 'Phone verification can only be set by the authentication system';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists guard_profile_phone_verification on public.profiles;
create trigger guard_profile_phone_verification
before insert or update of phone_verified on public.profiles
for each row execute function public.guard_profile_phone_verification();

revoke execute on function public.guard_profile_phone_verification() from public, anon, authenticated;

create or replace function public.protect_message_content_from_read_updates()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.body is distinct from old.body
     or new.sender_id is distinct from old.sender_id
     or new.conversation_id is distinct from old.conversation_id
     or new.image_url is distinct from old.image_url
     or new.audio_url is distinct from old.audio_url
     or new.created_at is distinct from old.created_at then
    raise exception 'Message content cannot be edited';
  end if;
  return new;
end;
$$;

revoke execute on function public.protect_message_content_from_read_updates() from public, anon, authenticated;

create index if not exists admin_audit_logs_admin_id_idx on public.admin_audit_logs (admin_id);
create index if not exists admin_audit_logs_report_id_idx on public.admin_audit_logs (report_id);
create index if not exists admin_audit_logs_target_user_id_idx on public.admin_audit_logs (target_user_id);
create index if not exists favorites_listing_id_idx on public.favorites (listing_id);
create index if not exists messages_sender_id_idx on public.messages (sender_id);
create index if not exists user_blocks_blocked_id_idx on public.user_blocks (blocked_id);
create index if not exists user_reports_conversation_id_idx on public.user_reports (conversation_id);
create index if not exists user_reports_reported_user_id_idx on public.user_reports (reported_user_id);
create index if not exists user_reports_reporter_id_idx on public.user_reports (reporter_id);
