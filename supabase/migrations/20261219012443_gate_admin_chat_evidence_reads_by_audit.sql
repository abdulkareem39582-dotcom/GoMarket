-- Admins must create an evidence-access audit entry before reading reported chat content.
begin;

drop policy if exists "Admins can investigate reported conversations" on public.conversations;
create policy "Admins can investigate audited reported conversations"
on public.conversations
for select
to authenticated
using (
  exists (
    select 1 from public.admin_users a
    where a.user_id = (select auth.uid())
  )
  and exists (
    select 1
    from public.user_reports r
    join public.admin_audit_logs audit on audit.report_id = r.id
    where r.conversation_id = conversations.id
      and audit.admin_id = (select auth.uid())
      and audit.action = 'report_evidence_viewed'
      and audit.created_at >= pg_catalog.now() - interval '10 minutes'
  )
);

drop policy if exists "Admins can review reported chat evidence" on public.messages;
create policy "Admins can review audited reported chat evidence"
on public.messages
for select
to authenticated
using (
  exists (
    select 1 from public.admin_users a
    where a.user_id = (select auth.uid())
  )
  and exists (
    select 1
    from public.user_reports r
    join public.admin_audit_logs audit on audit.report_id = r.id
    where r.conversation_id = messages.conversation_id
      and audit.admin_id = (select auth.uid())
      and audit.action = 'report_evidence_viewed'
      and audit.created_at >= pg_catalog.now() - interval '10 minutes'
  )
);

commit;
