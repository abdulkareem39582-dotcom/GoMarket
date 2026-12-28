-- Align chat-report message references and validation with staging.
-- A reported message must belong to the report conversation and be authored by
-- the reported user; deleting a message preserves the report with a null ref.
begin;

alter table public.user_reports
  add column if not exists message_id uuid;

grant insert (message_id)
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

commit;
