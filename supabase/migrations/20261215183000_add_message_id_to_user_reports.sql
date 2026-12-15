-- Allow a user report to identify the exact chat message that triggered it.
-- Keep the report after message deletion, but clear the FK so the evidence record remains safe.
begin;

alter table public.user_reports
  add column if not exists message_id uuid;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'user_reports_message_id_fkey'
      and conrelid = 'public.user_reports'::regclass
  ) then
    alter table public.user_reports
      add constraint user_reports_message_id_fkey
      foreign key (message_id) references public.messages(id) on delete set null;
  end if;
end
$$;

create index if not exists user_reports_message_id_idx
  on public.user_reports (message_id)
  where message_id is not null;

create unique index if not exists user_reports_reporter_message_unique
  on public.user_reports (reporter_id, message_id)
  where message_id is not null;

-- Existing access is column-scoped, so explicitly grant access to the new field.
grant insert (message_id) on table public.user_reports to authenticated;
grant select (message_id) on table public.user_reports to authenticated;

drop policy if exists "Users can submit reports about chat participants" on public.user_reports;

create policy "Users can submit reports about chat participants"
on public.user_reports
for insert
to authenticated
with check (
  reporter_id = (select auth.uid())
  and exists (
    select 1
    from public.conversations c
    where c.id = user_reports.conversation_id
      and (
        (c.buyer_id = user_reports.reporter_id and c.seller_id = user_reports.reported_user_id)
        or (c.seller_id = user_reports.reporter_id and c.buyer_id = user_reports.reported_user_id)
      )
  )
  and (
    user_reports.message_id is null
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
