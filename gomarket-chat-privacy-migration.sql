-- GoMarket account privacy, chat evidence retention, and message deletion safeguards.
-- Apply only after reviewing the development preview; this file is not auto-applied.

create table if not exists public.user_privacy_settings (
  user_id uuid primary key references auth.users(id) on delete cascade,
  show_bio boolean not null default true,
  show_location boolean not null default true,
  hide_notification_previews boolean not null default true,
  updated_at timestamptz not null default now()
);

alter table public.user_privacy_settings enable row level security;
drop policy if exists "Users can view their own privacy settings" on public.user_privacy_settings;
create policy "Users can view their own privacy settings"
  on public.user_privacy_settings for select to authenticated
  using (user_id = (select auth.uid()));
drop policy if exists "Users can create their own privacy settings" on public.user_privacy_settings;
create policy "Users can create their own privacy settings"
  on public.user_privacy_settings for insert to authenticated
  with check (user_id = (select auth.uid()));
drop policy if exists "Users can update their own privacy settings" on public.user_privacy_settings;
create policy "Users can update their own privacy settings"
  on public.user_privacy_settings for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
grant select, insert, update on public.user_privacy_settings to authenticated;

-- Expose only profile fields intended for public seller pages. Bio and location
-- respect each user's privacy choices. The view owner reads the underlying
-- profile table; direct table access is restricted to the owner and admins.
create or replace view public.public_profiles
with (security_barrier = true)
as
select
  p.id,
  p.display_name,
  p.avatar_url,
  case when coalesce(s.show_bio, true) then p.bio else '' end as bio,
  case when coalesce(s.show_location, true) then p.location else '' end as location,
  p.phone_verified,
  p.email_verified,
  p.identity_verified,
  p.created_at
from public.profiles p
left join public.user_privacy_settings s on s.user_id = p.id;

grant select on public.public_profiles to anon, authenticated;

drop policy if exists "Profiles are viewable by everyone" on public.profiles;
drop policy if exists "Users and admins can view profiles" on public.profiles;
create policy "Users and admins can view profiles"
  on public.profiles for select to authenticated
  using (
    id = (select auth.uid())
    or exists (select 1 from public.admin_users a where a.user_id = (select auth.uid()))
  );
grant select on public.profiles to authenticated;
revoke all on public.profiles from anon;

-- A server-side guard is used by both the UI and DELETE RLS policy, so a client
-- cannot bypass the evidence hold by issuing a direct delete request.
create or replace function public.gomarket_conversation_has_open_report(conversation_id_input uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.user_reports r
    where r.conversation_id = conversation_id_input
      and r.status in ('open', 'reviewing')
  );
$$;
revoke all on function public.gomarket_conversation_has_open_report(uuid) from public;
grant execute on function public.gomarket_conversation_has_open_report(uuid) to authenticated;

drop policy if exists "Users can delete their own chat messages" on public.messages;
drop policy if exists "Users can delete own unreported chat messages" on public.messages;
create policy "Users can delete own unreported chat messages"
  on public.messages for delete to authenticated
  using (
    sender_id = (select auth.uid())
    and exists (
      select 1 from public.conversations c
      where c.id = messages.conversation_id
        and ((select auth.uid()) = c.buyer_id or (select auth.uid()) = c.seller_id)
    )
    and not public.gomarket_conversation_has_open_report(messages.conversation_id)
  );

-- Preserve unresolved report records when either account is deleted.
alter table public.user_reports
  add column if not exists evidence_snapshot jsonb;

alter table public.user_reports
  alter column reporter_id drop not null,
  alter column reported_user_id drop not null;

alter table public.user_reports
  drop constraint if exists user_reports_reporter_id_fkey,
  drop constraint if exists user_reports_reported_user_id_fkey;

alter table public.user_reports
  add constraint user_reports_reporter_id_fkey
    foreign key (reporter_id) references auth.users(id) on delete set null,
  add constraint user_reports_reported_user_id_fkey
    foreign key (reported_user_id) references auth.users(id) on delete set null;

create or replace function public.preserve_open_report_evidence_before_user_delete()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.user_reports r
  set evidence_snapshot = jsonb_build_object(
    'captured_at', now(),
    'messages', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', m.id,
        'sender_id', m.sender_id,
        'body', m.body,
        'image_url', m.image_url,
        'audio_url', m.audio_url,
        'created_at', m.created_at
      ) order by m.created_at)
      from public.messages m
      where m.conversation_id = r.conversation_id
    ), '[]'::jsonb)
  )
  where r.status in ('open', 'reviewing')
    and (r.reporter_id = old.id or r.reported_user_id = old.id)
    and r.conversation_id is not null
    and r.evidence_snapshot is null;
  return old;
end;
$$;

drop trigger if exists gomarket_preserve_report_evidence_before_user_delete on auth.users;
create trigger gomarket_preserve_report_evidence_before_user_delete
  before delete on auth.users
  for each row execute function public.preserve_open_report_evidence_before_user_delete();
