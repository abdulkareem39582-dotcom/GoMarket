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
9. **Production report abuse limiting is absent.** Production has no `private.report_rate_limit_events`, no `private.enforce_report_rate_limit()` function, and no INSERT triggers on `user_reports` or `listing_reports`. The generic production rate-limit cleanup job does not clean report events. Staging has the shared 10-per-hour per-user limiter and a separate daily cleanup job; its migration ledger records `20261219011356` and `20261219163536`. The branch contains production candidate migrations `20261227150000_add_report_rate_limits.sql` and `20261228200100_schedule_report_rate_limit_cleanup.sql`. Do not treat staging parity as production evidence.

### Edge Function source comparison

- Production `moderate-user` v2 verifies the caller JWT with Auth and checks current admin membership, but uses wildcard CORS and performs multi-step Auth/database/audit writes directly. Restore deletes the moderation row; audit failure is logged but does not roll back the Auth change. It has no durable operation lock or recovery RPC flow.
- Staging `moderate-user` v4 uses an origin allowlist and depends on the moderation operation-lock, transition, and recovery RPCs that production does not have.
- The current branch's `supabase/functions/moderate-user/index.ts` is not byte-identical to staging v4 either. Do not deploy either source to production based on version number or assumed parity.
- The current branch function calls six RPCs: `acquire_user_moderation_lock`, `apply_user_moderation`, `record_user_moderation_failure`, `release_user_moderation_lock`, `mark_user_moderation_reconciliation`, and `list_user_moderation_operation_locks`. Staging v4 additionally calls `begin_user_moderation_reconciliation`, `finish_user_moderation_reconciliation`, and `service_record_moderation_reconciliation_audit`. Confirm the exact RPC dependency set against the exact Edge Function source selected for any future rollout; do not treat these versions as interchangeable.
- Staging `cleanup-listing-photos` v5 validates the caller with Auth and uses the caller JWT for Storage deletion, leaving Storage RLS as the final deletion gate. It is not deployed in production and depends on the reference-aware Storage policy being installed first.

## 1A. Clone availability and backup route (checked 30 Dec 2026)

The connected Supabase organization `GoMarket` (`yvicjxadmejywiibkksd`) is on the **Free** plan. It currently contains only the production and staging projects; there is no disposable production-derived clone. The production project is in `ap-northeast-1`, Postgres 17.12.

Supabase's documented **Restore to a New Project** workflow requires a paid plan and physical backups enabled. Free-tier projects are instead directed to create logical backups with the Supabase CLI `db dump` and maintain off-site copies. The two existing project slots are already occupied. No project was created, no plan was upgraded, and no project was paused.

Relevant current Supabase documentation:
- [Restore to a new project](https://supabase.com/docs/guides/platform/clone-project): paid plan + physical backups; database-only copy; Storage objects, Edge Functions, Auth settings, Realtime settings and other configuration require separate handling. Physical restore also copies cron jobs and external-operation extensions that may start immediately.
- [Database backups](https://supabase.com/docs/guides/platform/backups): Pro/Team/Enterprise daily backup behavior; Free projects should use CLI logical dumps and off-site backups.

### Safe options, in preferred order

1. **Paid-plan physical restore to a new project:** only after the user approves the plan/cost. Review the quoted monthly cost before creating anything. Before using the clone, inventory and disable/restrict cron jobs, webhooks, `pg_net`, and any other extension capable of calling external services. Treat the restored Auth data as sensitive production data. Storage objects and Edge Functions still need separate handling; this task's SQL rehearsal can begin with a database clone only if the database is restored completely and those non-database dependencies are accounted for.
2. **Free-plan logical dump to a separately available isolated project:** use `supabase db dump` / PostgreSQL restore with a controlled, secure runner and an independently available target project. The organization currently has no spare project slot. Do not pause staging or create another organization/project as a workaround without explicit approval and a cost/availability check. A logical restore must preserve the relevant auth/schema/roles/extensions and be verified against the production baseline; it is not automatically equivalent to a physical clone.
3. **If neither route is available:** stop at source review and disposable CI. Do not label schema-only CI as production-clone evidence and do not apply any candidate migration to production or staging.

**Current blocker:** no isolated target and no demonstrated production backup export/restore. The next action is to obtain an approved isolated target and backup route, not to run SQL against either existing project.

## 2. Migration and release sequence

### Gate 0 — Build a real production-derived rehearsal target

1. Obtain a current production backup using the approved backup process.
2. Restore it to an isolated, disposable Supabase project. Never use staging as the clone.
3. Record the backup timestamp, restore result, PostgreSQL/Supabase versions, extensions, roles, schemas, buckets, object counts, and migration ledger.
4. Run the existing production moderation baseline preflight and save the complete output.
5. Capture the clone's exact columns, constraints, indexes, grants, RLS policies, triggers, functions, Storage policies, and relevant object references.
6. Confirm that all existing rows and objects are preserved. Stop if the restore is incomplete or any baseline assertion differs unexpectedly.

**Exit condition:** a production-derived clone with reproducible preflight evidence. The existing schema-only CI baseline is useful but is not a substitute for this restore.

### Gate 0A — Shared report abuse rate limit (P1)

Production currently has no shared per-user report rate limiter: the private event table, trigger function, INSERT triggers on both report tables, and report-event cleanup cron job are absent. Staging has a 10-per-hour budget shared across listing and user reports, but staging migration history is not replay-compatible with production.

Use the branch source candidates as reviewed material, not as authority to push staging history:
- `supabase/migrations/20261227150000_add_report_rate_limits.sql`
- `supabase/migrations/20261228200100_schedule_report_rate_limit_cleanup.sql`

The disposable production-schema smoke applies both candidates and exercises the shared budget behavior (ten listing reports consume the same hourly budget and the next user report is rejected); it also checks private-table grants, RLS, trigger presence and the cleanup schedule. These checks passed at source head `d0feea9855c08a69a7bb07b5d893afaa96b291f8`, but schema-only CI is not a production-derived clone.

**Tests before rollout:** production-derived clone; authenticated user can submit up to ten reports total across both report types per hour; the eleventh is rejected without persisting a row; another user has an independent budget; anon and mismatched reporter IDs are rejected; event table is inaccessible to API roles; cleanup retains only the intended two-day event window; repeated scheduling creates one named cron job. Obtain explicit approval before any hosted migration or cron change.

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
- **Resolve the confirmed foreign-key conflict before enabling append-only enforcement.** The production baseline has `admin_audit_logs.report_id` and `target_user_id` foreign keys with `ON DELETE SET NULL`. The append-only `BEFORE UPDATE OR DELETE` trigger rejects those referential-action UPDATEs, so deleting a referenced report or target account fails. Disposable PostgreSQL diagnostic `scripts/ci/admin-audit-append-only-fk-behavior.sql` confirmed both failures (run [52662005956](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52662005956)). Decide and document the intended report/account deletion and audit-retention semantics, then test the chosen schema/trigger design. Do not simply change these FKs to RESTRICT or weaken append-only protection without an explicit retention/privacy decision.
- A disposable-only candidate experiment, `scripts/ci/admin-audit-fk-compatible-trigger-experiment.sql`, passed in the latest production-schema CI [52663130753](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52663130753). The candidate trigger is SECURITY DEFINER, owned by `postgres`, and uses an empty `search_path`; it allows only nested referential-action UPDATEs (`pg_trigger_depth() > 1`) that null `report_id` and/or `target_user_id` after confirming the referenced parent row is actually absent, while every other audit column remains unchanged. Direct audit UPDATE/DELETE remain rejected, and a synthetic unrelated nested trigger attempting to null a still-live report reference is also rejected. Report and target-user deletion then succeed while the immutable audit row remains with null references. The experiment runs in a transaction and rolls back. Treat this as a candidate pattern only; review trigger-depth assumptions and adversarial cases, then rehearse on a production-derived clone before extracting it into a migration.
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


## 6. Scheduled-job audit (read-only, 30 Dec 2026)

- pg_cron 1.6.4 is present in both production and staging.
- `gomarket-listing-expiry-reminders` is active daily at 09:00 UTC in both projects; 7 successful runs and 0 failures were recorded over the last 7 days. The function inserts deduplicated reminders for active listings expiring within 3 days; it does not itself transition listing status. Production `search_public_listings` filters out listings whose `expires_at` has passed; 5 active listings and 0 past-expiry active listings were observed.
- `gomarket-clean-rate-limit-events` is active daily at 03:17 UTC in both projects; 7 successes and 0 failures. Production's command cleans `private.rate_limit_events`, not report-rate-limit events.
- Staging has `gomarket-clean-report-rate-limit-events` at 03:17 UTC (7 successes, 0 failures); production lacks this job because the report limiter table/function/triggers are absent.
- Production alone has `gomarket-promotion-expiry-reminders` hourly (168 successes, 0 failures). It updates active promotion rows to expired and inserts deduplicated notifications; no active promotion rows existed at inspection (1 expired, 2 pending). This is out-of-MVP functionality but remains active. No cron job was disabled or changed.

No cron job, table, trigger, function, row, or hosted setting was changed during this audit.
