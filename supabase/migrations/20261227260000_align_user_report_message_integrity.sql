-- Align chat-report message references and validation with staging.
-- A reported message must belong to the report conversation and be authored by
-- the reported user; deleting a message preserves the report with a null ref.

alter table public.user_reports
  add column if not exists message_id uuid;

-- Reset broad and legacy column-level INSERT grants before restoring the
-- exact report submission fields. Table-level REVOKE alone does not remove
-- column grants that may have been issued by earlier production migrations.
revoke insert on table public.user_reports from public, anon, authenticated;

do $block$
declare
  v_grant record;
begin
  for v_grant in
    select distinct column_name, grantee
    from information_schema.column_privileges
    where table_schema = 'public'
      and table_name = 'user_reports'
      and privilege_type = 'INSERT'
      and grantee in ('PUBLIC', 'anon', 'authenticated')
  loop
    if v_grant.grantee = 'PUBLIC' then
      execute pg_catalog.format(
        'revoke insert (%I) on table public.user_reports from PUBLIC',
        v_grant.column_name
      );
    else
      execute pg_catalog.format(
        'revoke insert (%I) on table public.user_reports from %I',
        v_grant.column_name, v_grant.grantee
      );
    end if;
  end loop;
end;
$block$;

-- Only report identity, context, reason, and optional reported-message
-- reference are client supplied. ID, status, and timestamps remain database-owned.
grant insert (reporter_id, reported_user_id, conversation_id, reason, message_id)
  on table public.user_reports to authenticated;

do $block$
begin
  if not exists (
    select 1
    from pg_constraint
    where conrelid = 'public.user_reports'::regclass
      and conname = 'user_reports_message_id_fkey'
  ) then
    alter table public.user_reports
      add constraint user_reports_message_id_fkey
      foreign key (message_id)
      references public.messages(id)
      on delete set null;
  end if;
end;
$block$;

create index if not exists user_reports_message_id_idx
  on public.user_reports(message_id)
  where message_id is not null;

create unique index if not exists user_reports_reporter_message_unique
  on public.user_reports(reporter_id, message_id)
  where message_id is not null;

alter policy "Users can submit reports about chat participants"
on public.user_reports
with check (
  reporter_id = (select auth.uid())
  and exists (
    select 1
    from public.conversations c
    where c.id = user_reports.conversation_id
      and (
        (c.buyer_id = user_reports.reporter_id and c.seller_id = user_reports.reported_user_id)
        or
        (c.seller_id = user_reports.reporter_id and c.buyer_id = user_reports.reported_user_id)
      )
  )
  and (
    message_id is null
    or exists (
      select 1
      from public.messages m
      where m.id = user_reports.message_id
        and m.conversation_id = user_reports.conversation_id
        and m.sender_id = user_reports.reported_user_id
        and m.sender_id <> (select auth.uid())
    )
  )
);
