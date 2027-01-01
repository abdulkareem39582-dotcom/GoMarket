# Production moderation forward-port dependency matrix

**Status:** source-review artifact only. Not an active migration and not authorization to change any Supabase project.

## Purpose

Production has the legacy `public.user_moderation` state table but is missing the event history, listing snapshots, operation-lock table, and moderation lifecycle/recovery RPCs present in staging. The historical seller-trust migrations are useful source material, not a replayable production migration chain: production and staging migration histories diverged and their schema states are not interchangeable.

## Historical dependency order recovered from PR #16

| Order | Historical migration | Required role in the domain |
|---|---|---|
| 1 | `20261210000000_seller_trust_moderation.sql` | Creates append-only event history and listing snapshots; evolves existing `user_moderation` to active/suspended/permanently_banned with `current_event_id`; adds history RLS/triggers and the listing activation guard; defines initial moderation transition and failure RPCs. |
| 2 | `20261211000000_moderation_operation_lock.sql` | Adds service-role-only operation locks, acquire/release/failure-mark RPCs, and wraps the transition in a lock-checked function. |
| 3 | `20261212000000_expired_suspension_recovery.sql` | Defines the unlocked transition implementation, including expiry-aware state changes and safe listing snapshot restoration. |
| 4 | `20261213000000_moderation_lock_recovery.sql` | Adds the reconciling lock state and recovery ownership, plus list/begin/mark/finish recovery RPCs. |
| 5 | `20261213130000_require_stale_moderation_lock_for_recovery.sql` | Adds the mandatory 180-second age guard before manual recovery can claim an operation. |

The first four files contain explicit top-level transaction wrappers. The active GoMarket migration convention has already been corrected to avoid manual `BEGIN/COMMIT` wrappers in ordinary Supabase CLI migration files; any forward-port must preserve that convention.

## Required forward-port corrections

1. **Listing lock inversion:** the historical first migration uses blocking `pg_advisory_xact_lock` in a listing BEFORE ROW trigger. The RC implementation must retain the non-blocking `pg_try_advisory_xact_lock` plus SQLSTATE `40001` retry behavior. Never restore the historical blocking trigger.
2. **Manual recovery age:** the fourth migration's initial recovery function permits claiming a recent `in_progress` or `needs_reconciliation` lock. The fifth migration's `acquired_at <= now() - interval '180 seconds'` predicate is mandatory and must be part of the first production-ready recovery definition.
3. **Interrupted recovery:** a recovery claim that changes a lock to `reconciling` must be tracked by the Edge Function so an exception can return it to `needs_reconciliation`. The deployed staging v3 implementation did not track this recovery claim; the RC source does.
4. **Stale reconciling retry:** an interrupted recovery must not be immediately reclaimed. The separate candidate retry path requires a stale `updated_at` age of at least 180 seconds and explicit audited reconciliation.
5. **Browser-origin policy:** retain the configured origin allowlist in the RC Edge Function; do not reintroduce wildcard CORS from the deployed staging implementation.
6. **Evidence RPC:** the final `admin_record_report_evidence_view` definition must lock the report row and reject a null `conversation_id` before writing the audit event.
7. **Privilege model:** lifecycle/recovery RPCs are service-role-only; the unlocked transition remains owner-only. History tables are admin-readable through RLS and not directly writable by API roles. The operation-lock table has no API-facing policy or grants.

## Production-specific prerequisites already observed

- Production has the legacy `user_moderation` table with the older two-state constraints and non-null `reason`; the current table must be evolved in place, not dropped/recreated.
- Production lacks `user_moderation_events`, `user_moderation_listing_snapshots`, `user_moderation_operation_locks`, the ten lifecycle/recovery RPCs, and the suspended-listing activation trigger.
- Production currently has broad legacy chat-evidence SELECT policies. The audited replacement in the RC admin-hardening migration must be applied only after clone rehearsal.
- Production and staging migration ledgers have no shared version identifiers. Do not push staging history, reuse historical PR #16 version identifiers, or assume schema equivalence from migration counts.
- The RC admin-hardening migration does not create the missing moderation history, snapshot, operation-lock, or lifecycle/recovery RPC foundation. Its listing-activation trigger reads only the legacy `user_moderation(user_id, status, suspended_until)` columns already present in production. Treat the trigger and the missing lifecycle foundation as separate rollout components; do not mistake successful installation of the admin-hardening migration for completion of moderation.

## Required clone rehearsal sequence

1. Restore a production backup to an isolated non-production clone. Do not use production or staging as a rehearsal target.
2. Run `supabase/reconciliation-candidates/20261228_production_moderation_baseline_preflight.sql`; save its output.
3. Apply a newly authored, production-specific forward-only migration sequence to the clone only. The sequence must preserve the existing `user_moderation` table and rows, use the corrected trigger/recovery definitions above, and avoid historical version identifiers.
4. Run `supabase/reconciliation-candidates/20261228_production_moderation_postflight.sql`; every check must pass.
5. Run behavioral tests using isolated test accounts: non-admin denial; admin actor derivation; duplicate operation idempotency; suspend/ban/restore; expired suspension; listing created/reactivated during suspension; listing update concurrent with moderation; recovery rejected before 180 seconds; recovery accepted after 180 seconds; interrupted recovery becomes retryable only after 180 seconds; immutable history; no browser writes.
6. Apply the RC audited chat-evidence and admin-write boundaries on the clone, then verify broad legacy policies are absent and reported evidence requires a recent audit by the same admin.
7. Record migration output, postflight output, concurrency results, and buyer/seller/admin smoke results. Stop on any unexpected row count, failed assertion, lock timeout/deadlock, privilege drift, or data loss.

## Release gate

This document is a dependency/rehearsal specification, not a migration and not proof of successful application. No production or staging changes are authorized by it. A live rollout still requires explicit approval after clone rehearsal, and must be performed as a separately reviewed operation.

## Read-only production data compatibility check — 29 Dec 2026

A fresh aggregate-only query against production and staging returned the following for `public.user_moderation`:

| Aggregate | Production | Staging |
|---|---:|---:|
| Total rows | 0 | 0 |
| Rows outside legacy status values | 0 | 0 |
| Null reasons | 0 | 0 |
| Suspended rows without expiry | 0 | 0 |
| Permanently banned rows with expiry | 0 | 0 |

This confirms there are currently no moderation-state rows to transform in either environment and no observed row-level conflicts with the legacy constraints. It does **not** remove the requirement to preserve the table, rehearse constraints and triggers on an isolated clone, or recheck immediately before a future migration. The query read aggregate counts only; it did not retrieve account IDs, reasons, or other user-level records.


## Disposable schema-only rehearsal result — 29 Dec 2026

The production-specific candidate at `supabase/reconciliation-candidates/20261229_production_moderation_lifecycle_forward_port.sql` has now been applied successfully in GitHub Actions to the checked-in schema-only production baseline. It remains outside `supabase/migrations/` and is explicitly marked as a rehearsal artifact, not an executable deployment migration.

Latest exact-head evidence (RC commit `596729d94895013d67a996b4946c31c813f6c30c`):
- Production schema migration smoke run **52414245152**: success.
- GoMarket CI run **52414245165**: success, including regression tests, backup-script syntax, dependency audit, production build, and Playwright browser smoke.
- GoMarket build run **52414245181**: success.
- Android debug run **52414245302**: intentionally skipped.
- Vercel check: failed because the Hobby build-rate limit was reached; no plan upgrade was made.

The disposable SQL behavior test creates synthetic Auth/admin/listing fixtures and cleans them before the workflow continues. It exercises suspend, idempotent retry, restore safety after a later listing edit, permanent-ban activation blocking, stale operation recovery, stale interrupted-recovery retry, and rejection of a recent recovery attempt. Postflight verifies all ten service RPCs, SECURITY DEFINER ownership/search_path/ACLs, RLS, constraints, history immutability, and least-privilege grants.

**Scope limitation:** this is a schema-only baseline rehearsal, not a full restore of a current production backup. It contains no production account rows and does not test the live Edge Function against production Auth. It does not replace the required full production-derived backup restore, real non-admin/admin JWT negative tests, concurrent listing/moderation tests, or live buyer/seller/admin acceptance. The candidate must remain outside active migrations until those gates and a separate reviewed rollout plan are complete.

No live production or staging database, Storage, Auth, Edge Function, secrets, configuration, or deployment changes were made. PR #267 remains draft and unmerged.


### Concurrent listing/moderation lock-order regression

A two-session shell regression was added at `scripts/ci/moderation-lock-order-concurrency.sh`. Session A acquires the exact seller advisory-lock key used by the moderation/listing guard, then waits before touching the listing row. Session B attempts to activate the hidden listing and must receive SQLSTATE `40001` immediately from the `pg_try_advisory_xact_lock` guard. If the trigger regresses to a blocking advisory lock, the test fails rather than silently accepting the deadlock/serialization path.

The test ran successfully as step 13 in production schema migration smoke **52414542532** (commit `5b13a0c7809bba43331720aa61f5ea0955d6e872`). Full GoMarket CI including Playwright also passed on that commit (**52414542297**); latest-head regression tests passed on `e7f28d51a0fbd2102e0c8fa36cdcb675a04b1daa`. The latest-head CI was still running its repeated Chromium/browser stage when this note was written; the preceding full browser run was successful.


**Latest-head CI correction:** GoMarket CI run **52414556921** on `e7f28d51a0fbd2102e0c8fa36cdcb675a04b1daa` subsequently completed successfully, including Playwright browser smoke. The current branch head `024e961606d4563afe6eb29bda6de7f859afc1e3` differs only by documentation updates after that tested source head.


### Runtime administrator RPC authorization rehearsal — 29 Dec 2026

Added `scripts/ci/admin-rpc-negative-authz-assertions.sql` and wired it into the disposable PostgreSQL smoke workflow. It now executes all ten browser-facing administrator RPCs under four caller conditions:
- authenticated non-admin identity claim — all ten rejected;
- authenticated role with no identity claim — all ten rejected;
- anonymous role — EXECUTE denied for all ten;
- service_role — EXECUTE denied for all ten.

A synthetic administrator identity also successfully called `admin_update_user_report`; the report status changed to `reviewing` and exactly one matching `report_marked_reviewing` audit event was recorded. The synthetic Auth users, admin membership, report, audit row and report-rate-limit event are contained in a single transaction and rolled back.

Exact source commit `d63c4002dc3a8fe4f11563ef904dc67db602830e`, production schema smoke run **52415772303**: **success**. The run also passed the lifecycle, concurrent lock-order, moderation postflight, conversation recursion, privilege, photo, report rate-limit, search and cron checks.

**Scope limitation:** the CI Auth compatibility function maps PostgreSQL request claim settings to `auth.uid()`; these are database-role/claim-path integration tests, not cryptographically signed JWTs issued and validated by the live Supabase Auth gateway. Signed-JWT positive/negative tests and buyer/seller/admin browser acceptance remain blocked on an approved isolated Supabase environment. No production or staging changes were made.


**Full RC validation update:** GoMarket CI run **52415778073** on source commit `d63c4002dc3a8fe4f11563ef904dc67db602830e` completed successfully, including regression tests, PowerShell backup-script parsing, dependency audit, production build and Playwright browser smoke. Standalone GoMarket build **52415778112** passed. Production schema smoke **52415778046** also completed successfully on the same source commit. Current branch head `44e0cbad4d8b1f7e8d7b1aac6d1eac93384b7c38` adds only this documentation record. Vercel remains failed due the Hobby build-rate limit; no deployment or plan upgrade was performed.


### Service-role direct-write boundary runtime rehearsal — 29 Dec 2026

Extended `scripts/ci/moderation-lifecycle-behavior-assertions.sql` to execute as `service_role` and verify:
- SELECT succeeds against `user_moderation`, `user_moderation_events`, and `user_moderation_listing_snapshots`, preserving the trusted Edge Function's read path.
- Direct INSERT and UPDATE on current moderation state are rejected.
- Direct INSERT and DELETE on append-only moderation events are rejected.
- Direct INSERT on moderation listing snapshots is rejected.

The synthetic database fixtures are rolled back/cleaned within the disposable workflow. This tests the actual PostgreSQL role grants, not only catalog snapshots.

Exact source head `a26d4ef65b9471c34fabd141290a63bb65b8e440` passed:
- Production schema migration smoke **52416249200**.
- GoMarket CI **52416249133**, including Playwright browser smoke.
- Standalone build **52416249066**.
- Push-triggered CI **52416242682** and build **52416242554** also passed.

No production or staging mutations were made. This remains a schema-only disposable rehearsal, not a full backup restore or signed-JWT test through the Supabase Auth gateway.


### Admin unresolved-lock queue: live dependency verification — 30 Dec 2026

The release-candidate admin Users view now exposes unresolved moderation operation locks. The panel calls the `moderate-user` Edge Function with `action: "list"`; the Edge Function must verify the caller JWT and current `admin_users` membership before using its service-role client to call `list_user_moderation_operation_locks(p_admin_id)`. The UI fails closed when this response is unavailable and does not expose an automatic recovery action.

Read-only catalog verification on 30 Dec 2026:

- **Staging** (`xrkcbyohxnhbafqgrkfa`): `public.list_user_moderation_operation_locks(uuid)` exists. It is `SECURITY DEFINER`, uses an empty `search_path`, and its ACL is limited to `postgres` and `service_role`. Runtime privilege checks returned `anon=false`, `authenticated=false`, `service_role=true`. The function checks that the supplied admin ID exists in `public.admin_users` and returns only target/operation/admin/action/state/timestamp/error metadata.
- **Production** (`rxfqmhcgdzcyqnaezxfp`): a read-only catalog query found none of the following RPCs: `list_user_moderation_operation_locks`, `acquire_user_moderation_lock`, `apply_user_moderation`, `release_user_moderation_lock`, or `mark_user_moderation_reconciliation`.

**Release gate:** do not deploy the new admin UI or matching Edge Function to production independently of the complete, production-derived and rehearsed moderation schema/RPC forward-port. Otherwise the lock-list call will fail; the frontend must continue to block moderation actions rather than treating the missing endpoint as an empty queue. The staging RPC's restricted ACL is a required invariant to preserve in the production migration.

This was catalog inspection only. No SQL writes, migrations, Edge Function deployments, Auth changes, Storage changes, or production/staging mutations were performed.
