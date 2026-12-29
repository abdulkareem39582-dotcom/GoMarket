# Production chat-security forward-port rehearsal plan — 29 Dec 2026

**Purpose:** Prepare a production-specific, clone-only rehearsal for the live privilege gaps recorded in `live-chat-security-comparison-2026-12-29.md`.

**Status:** Planning artifact only. No production or staging mutations. Not an instruction to run `supabase db push`, replay the staging migration tail, or apply SQL to a hosted project.

## 1. Production gaps to close

Read-only live catalog inspection confirms production currently has:
- Authenticated table-level INSERT on `conversations`, `messages`, and `user_reports`.
- Authenticated INSERT on message system-managed fields `id`, `created_at`, and `read_at`.
- Authenticated table-level UPDATE and DELETE on `user_reports`, plus direct status UPDATE.
- No `read_at IS NULL` check in the message INSERT policy.
- No recent `report_evidence_viewed` audit gate on admin SELECT access to conversations/messages.

The chat-report helper itself is already hardened in both environments. The `user_reports.message_id` column, validated `ON DELETE SET NULL` FK, and the two expected indexes are present in both. Revalidate all of these against a fresh production-derived clone before writing any rollout migration.

## 2. Mandatory preconditions

Do not start until all conditions are met:

1. Obtain a fresh production-derived backup under the approved backup process. The existing synthetic archive rehearsal is not a production backup.
2. Verify backup integrity and record the exact source project, extraction time, schema/migration ledger, PostgreSQL version, and checksums.
3. Restore to an isolated clone with no production credentials, outbound mail, payment integrations, external webhooks, or public network exposure.
4. Verify the clone's migration ledger and schema objects against the live read-only inventory. Do not treat migration names as unique identities; production and staging have divergent version IDs and SQL histories.
5. Record object-level preflight snapshots for policies, table/column grants, helper function owners/ACLs/search_path, triggers, indexes, constraints, and Storage policy metadata.
6. Ensure all test data is synthetic and that test-only Auth identities cannot reach production or staging.

If a production-derived restore cannot be performed, stop. A staging clone or synthetic schema baseline is not an acceptable substitute for this gate.

## 3. Candidate SQL review order

The following is a **candidate dependency order for clone rehearsal**, not a final production migration sequence. Review each SQL file against the restored clone and resolve every pre-existing object/definition before execution.

| Order | RC migration | Expected purpose |
|---:|---|---|
| 1 | `20261227160000_admin_audit_rpc_and_write_hardening.sql` | Route moderation writes through audited admin RPCs; remove direct report UPDATE/DELETE; add evidence-view audit gate and RPC. |
| 2 | `20261227220000_restrict_conversation_and_message_insert_grants.sql` | Remove broad/legacy conversation and message INSERT/UPDATE grants; restore narrow participant and message payload allowlists. |
| 3 | `20261227230000_restrict_user_report_insert_columns.sql` | Remove broad user-report INSERT and restore reporter-controlled column allowlist only. |
| 4 | `20261227250000_require_unread_message_insert.sql` | Require newly inserted messages to start with `read_at IS NULL`, preserving sender, participant, and block checks. |
| 5 | `20261229200000_fix_conversation_listing_rls_recursion.sql` | Break the conversation/listing RLS recursion with a narrow privileged helper. |
| 6 | `20261229210000_fix_chat_report_rls_recursion.sql` | Break the report/message/conversation RLS cycle with the private chat-report validation helper. |

Before any SQL is applied, inspect the full file and all dependencies. The candidate order must be revised if the production clone contains drift, pre-existing policies, or objects with different definitions. Do not copy staging migration version IDs into production's ledger. Create a separately reviewed production-specific forward-only migration set after the clone rehearsal succeeds.

## 4. Required post-migration privilege assertions

Run the repository's disposable schema assertions and extend them with exact catalog snapshots for the clone. At minimum:

- `authenticated` has no table-level INSERT on conversations/messages/user_reports.
- Conversation INSERT is restricted to buyer/listing/seller identifiers; id and timestamps remain database-managed.
- Message INSERT is restricted to conversation/sender/body and supported attachment/reply fields; id, created_at, read_at are not insertable.
- Only the intended recipient read-receipt update path can update `messages.read_at`; clients cannot update message body or sender identity.
- `user_reports` has no direct authenticated UPDATE or DELETE; status is changed only by audited admin RPC.
- User-report INSERT cannot set id, status, or created_at.
- Message INSERT policy contains `read_at IS NULL` and retains participant/sender/block checks.
- Admin conversation/message SELECT requires an audit row for the same admin/report with `report_evidence_viewed` within ten minutes.
- All ten admin RPCs deny anonymous and non-admin callers; service-role behavior matches the explicit intended contract.
- Private helper ownership, SECURITY DEFINER, empty search_path, EXECUTE ACL, and schema USAGE remain least-privilege.
- Report FK/index integrity and nullable message reference remain valid.

The new `scripts/ci/production-privilege-assertions.sql` contains the core conversation/message/report privilege and evidence-gate checks. The disposable production-schema smoke currently passes on the RC head.

## 5. Required behavioral tests

Use real Auth-issued JWTs against the isolated clone's GoTrue/PostgREST stack:

1. Buyer creates a conversation for an active listing; seller receives it; outsider cannot read it.
2. Buyer and seller exchange text messages; outsider cannot read or insert into that conversation.
3. Forged sender ID, client-supplied message ID/timestamp/read_at, and initially-read message are rejected.
4. Recipient can set read_at; sender/outsider cannot change message content or system fields through update.
5. Either participant can submit a valid report referencing a message in the same conversation; unrelated message, wrong participant, or wrong conversation is rejected.
6. A report remains valid if its referenced message is later removed; nullable reference and `ON DELETE SET NULL` behavior are preserved.
7. Non-admin cannot execute moderation/evidence RPCs or read reported chat evidence.
8. Admin must call the evidence-view RPC first; the matching report's conversation/messages become readable only during the ten-minute audit window.
9. Admin moderation state changes produce exactly one appropriate audit event; direct table writes remain denied.
10. Concurrent report updates and evidence-view requests preserve row-lock and audit consistency.

## 6. Acceptance and release gates

A clone rehearsal is accepted only when:
- All migration SQL applies cleanly from the captured production state.
- All catalog privilege/policy/function assertions pass.
- All real-JWT behavior tests pass.
- Existing listing, profile, storage, moderation, search, and backup/restore regressions pass.
- A second clean restore and replay produces the same result.
- A reviewer signs off the exact production-specific migration files and rollback/forward-recovery plan.

After that, prepare a separate deployment change and request explicit user approval. Do not merge PR #267, change hosted projects, or deploy as part of this rehearsal.

## 7. Evidence boundary

The current RC push and PR CI logs record **592 Node regression tests passed, 0 failed, and 7 Playwright browser smoke tests passed**. The disposable production-schema smoke and real Auth-issued Supabase JWT authorization smoke also passed. These tests run against isolated local environments. The Android debug workflow is intentionally skipped for pull-request events; it is configured to run on `main` pushes or manual dispatch, and no Android APK build is evidenced for this RC head.

These results do not establish production-derived backup recovery, hosted staging acceptance, production deployment readiness, or successful real buyer/seller/admin workflows.
