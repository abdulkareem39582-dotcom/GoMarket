# Production forward-port sequence — 30 Dec 2026

**Status:** read-only production audit and implementation/rehearsal plan. This document is not a migration, deployment instruction, or authorization to mutate any hosted environment.

**Scope:** minimum Batumi MVP security and data-integrity controls, plus a separately gated account-moderation/Edge Function track.

## 1. Current evidence baseline

Read-only checks were run against production project `rxfqmhcgdzcyqnaezxfp` and staging project `xrkcbyohxnhbafqgrkfa` on 30 Dec 2026.

| Evidence | Production | Staging |
|---|---|---|
| Migration ledger | 57 entries; latest `20261228233728` | 73 entries; latest `20261228230834` |
| Shared migration version IDs | 0 | 0 |
| `user_moderation` | Legacy two-state table; 0 rows | Evolved moderation state |
| Moderation lifecycle / operation-lock RPCs | Missing | Present |
| `moderate-user` Edge Function | v2, SHA-256 `8efbbac5…` | v4, SHA-256 `2e2c6cf4…` |
| `cleanup-listing-photos` Edge Function | Not listed | v5, SHA-256 `e75d7f6b…` |

Do not replay staging migrations or reuse staging migration history in production. The two ledgers have no shared version IDs.

### Confirmed production catalog findings

1. **Chat evidence access is too broad.** The current policies named `Admins can investigate reported conversations` and `Admins can review reported chat evidence` grant admin SELECT on conversations/messages without a report-evidence audit prerequisite.
2. **Audit-log writes are too broad.** `Admins can create moderation audit logs` remains an INSERT policy on `admin_audit_logs`. The current authenticated role also has table-level INSERT/UPDATE/DELETE grants and column-level INSERT/UPDATE grants; service_role has full table privileges. RLS currently limits the browser role's effective writes through its policies, but the grants are still broader than the intended RPC-only boundary and must be revoked (including column grants). The production catalog has no append-only audit trigger at this check.
3. **Direct admin listing writes remain.** `Admins can moderate listings` remains an UPDATE policy on `listings`.
4. **Seller reactivation guard is absent.** The production `listings` triggers do not include the moderation-hidden marker guard or suspended-account activation guard.
5. **Photo reference protection is absent.** No `listing_photo_guard` schema/functions or listing-photo reference trigger were found. The profile-avatar photo-reference trigger is also absent.
6. **The message read-state insert guard is absent.** Production has a message-content update guard, but no insert trigger enforcing a null initial `read_at`.
7. **Moderation lifecycle foundation is absent.** Production has no event-history/snapshot/operation-lock tables or lifecycle/recovery RPCs. The existing `user_moderation` table has the legacy `suspended` / `permanently_banned` constraint and is empty at this check.
8. **Existing report submission helper remains.** `private.can_submit_chat_report(uuid,uuid,uuid,uuid)` exists as SECURITY DEFINER with empty search_path and authenticated-only EXECUTE. Preserve it unless clone tests demonstrate a specific incompatibility.

### Edge Function source comparison

- Production `moderate-user` v2 verifies the caller JWT with Auth and checks current admin membership, but uses wildcard CORS and performs multi-step Auth/database/audit writes directly. Restore deletes the moderation row; audit failure is logged but does not roll back the Auth change. It has no durable operation lock or recovery RPC flow.
- Staging `moderate-user` v4 uses an origin allowlist and depends on the moderation operation-lock, transition, and recovery RPCs that production does not have.
- The current branch's `supabase/functions/moderate-user/index.ts` is not byte-identical to staging v4 either. Do not deploy either source to production based on version number or assumed parity.
- The current branch function calls six RPCs: `acquire_user_moderation_lock`, `apply_user_moderation`, `record_user_moderation_failure`, `release_user_moderation_lock`, `mark_user_moderation_reconciliation`, and `list_user_moderation_operation_locks`. Staging v4 additionally calls `begin_user_moderation_reconciliation`, `finish_user_moderation_reconciliation`, and `service_record_moderation_reconciliation_audit`. Confirm the exact RPC dependency set against the exact Edge Function source selected for any future rollout; do not treat these versions as interchangeable.
- Staging `cleanup-listing-photos` v5 validates the caller with Auth and uses the caller JWT for Storage deletion, leaving Storage RLS as the final deletion gate. It is not deployed in production and depends on the reference-aware Storage policy being installed first.

## 2. Migration and release sequence

### Gate 0 — Build a real production-derived rehearsal target

1. Obtain a current production backup using the approved backup process.
2. Restore it to an isolated, disposable Supabase project. Never use staging as the clone.
3. Record the backup timestamp, restore result, PostgreSQL/Supabase versions, extensions, roles, schemas, buckets, object counts, and migration ledger.
4. Run the existing production moderation baseline preflight and save the complete output.
5. Capture the clone's exact columns, constraints, indexes, grants, RLS policies, triggers, functions, Storage policies, and relevant object references.
6. Confirm that all existing rows and objects are preserved. Stop if the restore is incomplete or any baseline assertion differs unexpectedly.

**Exit condition:** a production-derived clone with reproducible preflight evidence. The existing schema-only CI baseline is useful but is not a substitute for this restore.

### Gate 1 — Report-gated, audited chat evidence

Create a narrow production-specific forward migration from the reviewed source, not by replaying the whole consolidated migration.

Required behavior:

- Keep participant access unchanged.
- Remove the broad admin SELECT policies from `conversations` and `messages`.
- Add an audited admin SELECT policy that requires current admin membership and a matching `user_reports` row for the conversation, plus a recent `report_evidence_viewed` audit event created by the same admin.
- Use the reviewed `admin_record_report_evidence_view(uuid)` RPC shape: derive actor from `auth.uid()`, verify admin membership, lock the report row, reject missing reports and null `conversation_id`, then append the audit event.
- Keep the RPC SECURITY DEFINER with empty search_path and tightly scoped EXECUTE grants. No caller-supplied admin ID.
- Verify that the report UI invokes the audit RPC before fetching evidence and that a failed audit call fails closed.

**Tests:** buyer/seller participant access; unrelated admin denied; admin denied before audit; admin allowed after audit; different admin denied; expired audit window denied; report with null conversation denied; non-admin EXECUTE denied; participant access unaffected.

### Gate 2 — Admin audit write boundary

In a separate narrow migration:

- Revoke browser-role INSERT/UPDATE/DELETE/TRUNCATE on `admin_audit_logs`, including all residual column-level write grants; preserve only the required admin SELECT path. Keep service_role as a trusted backend role, but verify that no browser request can inherit or invoke it.
- Drop the direct admin INSERT policy.
- Preserve intended admin SELECT under the existing admin-only read policy.
- Make audit rows append-only (reject UPDATE/DELETE).
- Verify every required admin workflow writes its audit event through an authenticated, actor-derived SECURITY DEFINER RPC.

Do not blindly import the current consolidated admin migration: it contains 23 CREATE OR REPLACE definitions (including repeated definitions) and includes seller-verification and service-payment functions that are outside the Batumi MVP. Extract only the RPCs and grants needed for enabled MVP admin actions. Do not remove a write path until its replacement RPC is present and tested.

**Tests:** authenticated admin direct INSERT denied; non-admin denied; anon denied; browser UPDATE/DELETE denied; each enabled admin action creates exactly one correctly attributed audit event; failed RPC leaves the business row unchanged.

### Gate 3 — Seller protection for administrator-hidden listings

Use the marker-based guard `public.guard_moderation_hidden_listing_state()` as the MVP control:

- Sellers cannot set or remove `details._moderationHidden`.
- Sellers cannot reactivate a listing marked as administrator-hidden.
- Admin listing decisions use the audited `admin_moderate_listing(uuid,text)` RPC.
- Remove direct admin listing UPDATE policy only after the RPC and its grants are installed and tested.
- Preserve ordinary seller updates and existing expiry behavior.

Do **not** install `private.prevent_suspended_listing_activation()` as a stand-alone MVP fix. It is an account-suspension guard and belongs with the full moderation lifecycle foundation; enabling it without a complete, tested lifecycle creates a partial feature with unclear operator recovery.

**Tests:** seller cannot reactivate hidden-by-admin listing; seller cannot forge/remove marker; seller can edit an ordinary listing; admin can hide/restore only allowed states; expired listing cannot be restored; direct admin table UPDATE denied; RPC is audited; lock-order/concurrency regression passes.

### Gate 4 — Listing-photo reference-aware deletion

Use the reviewed source in `supabase/migrations/20261227130000_guard_shared_listing_photo_references.sql` as source material, not as a pre-approved production migration.

Split the rollout into independently testable pieces:

1. Listing-photo path parser, per-object lock convention, listing attachment validation, and Storage DELETE policy that denies deletion while referenced by any listing (including hidden listings).
2. Profile-avatar trigger and avatar-specific validation only after the clone inventory proves the existing avatar URL/path formats and upload behavior are compatible.

Keep legacy references readable and deletable only when genuinely unreferenced. Preserve owner-folder checks. Ensure listing attachment and Storage deletion serialize on the same normalized object path, with deterministic lock ordering.

**Tests:** referenced active/hidden listing photo retained; unreferenced owner photo can be deleted; another user's path denied; nested/invalid paths denied; URL percent-encoding handled; legacy references remain valid; concurrent attach/delete cannot orphan a listing; concurrent multi-photo operations do not deadlock. Separately test avatar attach, replace, clear, and deletion races before enabling the avatar trigger.

### Gate 5 — Message initial read-state integrity

Add a narrow insert-time guard only after confirming the existing client contract: a newly inserted message must have `read_at IS NULL`. Keep the existing received-message read-update policy and content-protection trigger.

**Tests:** sender cannot insert a pre-read message; receiver can mark a received message read; sender cannot mark own message read; no message content mutation is introduced by read updates.

### Gate 6 — Edge Function rollout

**`cleanup-listing-photos`:** only consider deploying the reviewed v5-derived function after Gates 0 and 4 pass. Confirm production `APP_ORIGIN` / `APP_ORIGINS` values, bucket name, JWT verification, owner-folder path validation, caller-JWT Storage deletion, and exact Storage policy behavior. Exercise allowed and disallowed browser origins, invalid/expired JWTs, other-user paths, referenced paths, and partial delete results against the clone. A function deployment is a live production change and requires separate explicit approval.

**`moderate-user`:** do not deploy staging v4 or branch source yet. Both depend on RPCs absent from production, and the two sources are not identical. The production v2 implementation is legacy and has non-atomic Auth/database/audit transitions. If account suspension/ban/restore is not part of the Batumi MVP, keep these actions unavailable in the release UI and do not expand this function's surface.

If account moderation is later required, complete the separate lifecycle track below, then rehearse the exact Edge Function source and all environment/origin dependencies against the production-derived clone before requesting approval for deployment.

## 3. Separate, deferred account-moderation lifecycle track

The existing candidate `supabase/reconciliation-candidates/20261229_production_moderation_lifecycle_forward_port.sql` is a disposable CI rehearsal artifact. It has top-level transaction wrappers, assumes prerequisite RC admin migrations, and is intentionally outside `supabase/migrations/`. It is not a deployable production migration.

Only if account suspension/ban/restore becomes an explicit MVP requirement:

1. Reconcile the production legacy `user_moderation` table in place; never drop/recreate it.
2. Add event history, exact listing snapshots, operation locks, service-role-only lifecycle RPCs, and audited recovery RPCs as a production-specific forward-only bundle.
3. Preserve the mandatory 180-second stale-lock recovery guard and stale interrupted-recovery retry guard.
4. Preserve the non-blocking `pg_try_advisory_xact_lock` listing guard and SQLSTATE `40001` retry behavior. Never restore the historical blocking trigger.
5. Test Auth/database split-brain, compensation failure, uncertain Auth outcomes, duplicate operation IDs, lock fencing/ownership, interrupted recovery, and concurrent listing writes.
6. Test real signed JWTs through an isolated Supabase Auth gateway; PostgreSQL claim-setting tests alone are not sufficient.
7. Deploy the exact matching Edge Function only after its RPC dependencies, origin allowlist, environment variables, and recovery runbook are verified.

## 4. Required evidence package before any live rollout request

- Production backup ID/time and successful isolated restore evidence.
- Baseline and postflight output from the production-derived clone.
- Exact migration SQL, dependency order, idempotency behavior, and rollback/restore plan.
- Table/column privilege and RLS policy snapshots before/after.
- Trigger/function ownership, SECURITY DEFINER, empty search_path, and EXECUTE ACL checks.
- Positive and negative tests using separate buyer, seller, admin, and non-admin identities with real JWTs.
- Storage reference/concurrency tests and message/report privacy tests.
- Edge Function source hash, version, environment-variable names/origin values (never secret values), JWT configuration, and endpoint tests.
- Backup/restore recovery rehearsal and operator runbook.
- Explicitly reviewed deployment order and separate user approval for each hosted production mutation.

## 5. Current status

- Production and staging catalog/ledger inspection: **investigated**.
- Existing migration and candidate source review: **investigated**.
- Production-derived full backup restore: **not done**.
- Production-specific minimal migration bundle: **not authored or tested**.
- Signed-JWT/Auth gateway tests: **not done**.
- Edge Function forward-port/deployment: **not done**.
- Hosted production/staging mutations: **none performed in this work**.

**Release readiness remains 62/100 provisional.** No readiness increase is justified by a planning document or catalog inspection alone.
