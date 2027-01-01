# Live chat-security comparison — 29 Dec 2026

**Status:** Read-only production/staging catalog inspection. No database, Storage, Auth, secrets, or deployment changes were made. This document records the current live catalog observations and supersedes conflicting earlier assumptions in the 2026-12-29 report preflight note.

## Projects inspected

- Production: `rxfqmhcgdzcyqnaezxfp`
- Staging: `xrkcbyohxnhbafqgrkfa`
- Source reviewed: RC branch `fix/batumi-mvp-rc-20261228`

## Confirmed live differences

| Control | Production | Staging | Assessment |
|---|---|---|---|
| Authenticated table-level INSERT on `conversations` | Granted | Not granted | Production still has broad INSERT capability |
| Authenticated table-level INSERT on `messages` | Granted | Not granted | Production still has broad INSERT capability |
| Authenticated INSERT on `messages.id`, `created_at`, `read_at` | Granted | Not granted | Production permits client-supplied system fields at the SQL privilege layer |
| Message INSERT policy requires `read_at IS NULL` | No | Yes | Production policy is weaker |
| Authenticated table-level INSERT on `user_reports` | Granted | Not granted | Production still has broad INSERT capability |
| Authenticated table-level UPDATE on `user_reports` | Granted | Not granted | Production still has direct report-update capability |
| Authenticated table-level DELETE on `user_reports` | Granted | Not granted | Production still has direct report-delete capability |
| Authenticated INSERT on report `id`, `status`, `created_at` | Granted | Not granted | Production allows client-supplied system fields |
| Authenticated UPDATE on report `status` | Granted | Not granted | Production still permits direct status writes |
| Admin conversation/message evidence SELECT requires recent `report_evidence_viewed` audit row | No | Yes | Production does not enforce the staging evidence-access gate |
| Chat-report INSERT policy delegates to `private.can_submit_chat_report` | Yes | Yes | Same policy helper pattern is present in both |
| Chat-report helper owner/security/search_path | postgres / SECURITY DEFINER / empty search_path | Same | Helper hardening matches |
| Chat-report helper EXECUTE ACL | authenticated only (plus owner) | Same | No anon EXECUTE; private schema USAGE is not granted to authenticated |
| Conversation/listing recursion helper | Present; postgres-owned SECURITY DEFINER, empty search_path | Present; same | Helper definition matches |

## Important correction to the earlier report preflight

The earlier `production-report-migration-preflight-2026-12-29.md` stated that production lacked `user_reports.message_id`. The fresh live catalog query on 29 Dec shows that the column **does exist** in production and staging. The production report policy also calls `private.can_submit_chat_report(conversation_id, reporter_id, reported_user_id, message_id)`. Treat the earlier statement that production lacks the column as stale; the exact FK/index state should be independently checked before any rollout.

## Source-level explanation

The RC includes these relevant migrations:

- `20261227220000_restrict_conversation_and_message_insert_grants.sql`: revokes broad conversation/message INSERT and legacy column-level grants, then restores the narrow participant/message payload allowlists.
- `20261227230000_restrict_user_report_insert_columns.sql`: removes broad user-report INSERT and restores only reporter-controlled columns.
- `20261227250000_require_unread_message_insert.sql`: adds the `read_at IS NULL` check to the message INSERT policy.
- `20261227160000_admin_audit_rpc_and_write_hardening.sql`: routes moderation writes through authenticated, `auth.uid()`-derived SECURITY DEFINER RPCs; removes direct report UPDATE/DELETE and adds audit-backed moderation workflows.
- `20261229210000_fix_chat_report_rls_recursion.sql`: delegates chat-report validation to a narrow private SECURITY DEFINER helper.
- `20261229200000_fix_conversation_listing_rls_recursion.sql`: uses a narrow helper to break the listings/conversations RLS cycle.

## Forward-port plan — no hosted changes

1. Take a fresh production-derived backup and rehearse against an isolated clone. Do not use staging as a production clone.
2. Reconcile the actual live schema and current migration ledger with the clone. The earlier report preflight is not sufficient for the present state.
3. Apply the conversation/message grant hardening and unread-message policy to the clone; assert the table-level and column-level INSERT privileges are removed before narrow grants are restored.
4. Apply the report INSERT allowlist and audited moderation-write hardening to the clone; assert table-level INSERT/UPDATE/DELETE are absent for authenticated, and no client INSERT/UPDATE on `id`, `status`, or timestamps remains.
5. Verify all ten admin RPCs, including non-admin/anonymous/service-role denials, admin positive path, audit row creation, and evidence-read gate timing.
6. Verify participant message send/read receipt, blocked conversation denial, chat-report valid/invalid evidence, report privacy, message deletion with retained report, and outsider isolation under real Auth-issued JWTs.
7. Only after clone acceptance, prepare a production-specific forward-only migration sequence and a separately approved rollout plan.

## Evidence boundary

These findings are from read-only `pg_policies`, function metadata/definitions, `information_schema.column_privileges`, and effective `has_table_privilege` / `has_column_privilege` checks. No customer rows, message bodies, report descriptions, Auth records, or Storage objects were queried. No hosted mutation or live acceptance test was performed.
