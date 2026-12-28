# Production/staging reconciliation evidence — 2026-12-28

Status: read-only investigation. No database, Auth, Storage, Edge Function, deployment, or secret changes were made.

## Executive decision

Do **not** push the current staging migration history to production and do **not** deploy the staging `moderate-user` Edge Function to production yet. The environments have meaningful schema and runtime drift. Reconcile on an isolated production-derived clone first, then produce a production-specific forward migration set and an explicit Edge Function rollout plan.

## Migration inventory

Live Supabase migration-history reads on 2026-12-28 returned:

- Production project: 47 entries; earliest version `20261130160422`, latest `20261213102233`.
- Staging project: 71 entries; earliest version `20261203014546`, latest `20261226004456`.
- No version identifiers are shared between the two histories.
- The RC branch migration directory currently contains 24 SQL files. The repository also contains `supabase/production-schema-baseline.sql`, a schema dump, but it is not itself a safe substitute for reconciling live migration history.

The histories are not directly replay-compatible. Version counts alone do not establish schema equivalence.

## Confirmed schema differences

The two projects have the same 22 ordinary public base tables in the production inventory; staging has three additional tables:

- `user_moderation_events`
- `user_moderation_listing_snapshots`
- `user_moderation_operation_locks`

Among the inspected launch-critical tables, the observed column difference is:

- Staging `public.user_reports` includes nullable `message_id uuid`; production does not.

The RC migration `20261227260000_align_user_report_message_integrity.sql` is present in the branch and must be reviewed as part of the production-derived rehearsal. The Admin Dashboard reads `user_reports.*` and uses `report.message_id` to retrieve the specific reported message, so production currently cannot provide that message-level evidence path.

## Confirmed moderation runtime drift

- Production `moderate-user` Edge Function: active, version 2.
- Staging `moderate-user` Edge Function: active, version 3.
- Production has none of the ten public user-moderation lock/transition/reconciliation RPCs used by staging v3.
- Staging v3 uses durable operation locks, idempotency, and Auth/database reconciliation. It must not be deployed to production until its prerequisite tables and functions are safely migrated and tested.
- Staging also has active `cleanup-listing-photos` Edge Function v4; production's Edge Function inventory did not contain that function. Verify every production client call site before launch and deploy only after a reviewed production-specific release plan.

## Confirmed P0 privacy drift

Production still has broad administrator SELECT policies on `public.conversations` and `public.messages` that allow any admin to read all chat content. Staging uses audited, report-scoped, ten-minute access policies. The RC migration `20261227160000_admin_audit_rpc_and_write_hardening.sql` drops the broad policy names and creates the audited replacements. The RC regression test asserts both policy replacements.

This remains a production P0 privacy blocker until the migration is rehearsed against a production-derived clone and safely applied with explicit approval.

## Required safe sequence

1. Obtain an isolated production-derived database clone through an approved backup/restore process. Do not download production Auth records or Storage binaries into this workflow.
2. Record a schema-only baseline and compare tables, columns, constraints, indexes, triggers, RLS policies, grants, functions, extensions, cron jobs, and Storage policies.
3. Map each staging-only object to its source migration and identify dependencies. Do not infer that a migration is safe merely because its SQL is idempotent.
4. Build a production-specific forward migration sequence from the production baseline. Preserve existing production data and review all backfills/constraints separately.
5. Replay the exact sequence on the isolated clone; run advisors, regression tests, and negative authorization tests.
6. Reconcile Edge Function versions only after their database dependencies exist. Verify environment variables and CORS/origin settings without exposing secret values.
7. Obtain explicit approval before any production migration, Edge Function deployment, Auth setting change, or Storage change.

## Current release gates

- [ ] Remove broad production admin chat-read policies using the rehearsed audited policy migration.
- [ ] Add and verify message-level report linkage (`user_reports.message_id`) if required by the chosen moderation UX.
- [ ] Reconcile user moderation lock tables/RPCs and Edge Function v2/v3 behavior.
- [ ] Verify the production photo-cleanup function dependency and client call sites.
- [ ] Run buyer, seller, and admin end-to-end acceptance tests against the production-equivalent clone.
- [ ] Obtain explicit approval for production changes.

## Evidence boundaries

All live checks above were read-only metadata/schema/function/Edge Function inventory queries. No user message content, Auth user records, Storage objects, secrets, or production backups were read or changed. CI evidence for RC commit `6d7af3fb8b9c29145ef94f5c709d568e26332ceb` is tracked separately; CI success does not certify production backend readiness.

### Edge Function source-of-truth gap

The RC branch's `supabase/functions/` directory currently contains only the TBC payment functions and shared code. It does not contain source for either deployed moderation/photo-cleanup function. The live Supabase function code can be inspected read-only, but the two deployed moderation versions are not reproducibly represented in this release branch. Before rollout, bring the approved Edge Function source under version control, review it, and test it against the exact migration set. Do not copy staging's deployed function directly into production.

## Detailed user-moderation migration dependency map (read-only follow-up)

### Production legacy state vs staging current state

The existing `public.user_moderation` table exists in both environments, but its definitions are materially different.

- Production columns: `user_id`, `status`, `suspended_until`, `reason NOT NULL`, `updated_by`, `updated_at`.
- Staging adds nullable `current_event_id`.
- Production status constraint permits only `suspended` and `permanently_banned`; staging permits `active`, `suspended`, and `permanently_banned`.
- Production expiry constraint permits only suspended-with-expiry or permanently-banned-without-expiry. Staging also supports active-without-expiry.
- Staging makes `reason` nullable. This is a schema transition requiring a deliberate backfill/validation plan, not a blind table replacement.

Staging-only tables and their roles:

- `user_moderation_events`: append-only operation/event history, idempotency key, actor, target, action, reason, optional suspension-event link, JSON result details and timestamp.
- `user_moderation_listing_snapshots`: captures which active listings were paused for a suspension/ban and records whether/how each was restored.
- `user_moderation_operation_locks`: durable per-target lock across the separate Supabase Auth HTTP operation, including recovery states and last error.

The three new tables are RLS-enabled. Staging has admin-only SELECT policies on the moderation state/events/snapshots; no browser write policies were observed. The operation-lock table has no browser policy. The current RC migration `20261227200000_restrict_user_moderation_browser_writes.sql` only revokes browser writes on the existing `user_moderation` table; it does **not** create the three missing tables or the RPC suite.

### RPC inventory and grants

Staging has ten moderation lifecycle/lock/recovery RPCs absent from production:

1. `acquire_user_moderation_lock`
2. `apply_user_moderation`
3. `apply_user_moderation_unlocked`
4. `begin_user_moderation_reconciliation`
5. `finish_user_moderation_reconciliation`
6. `list_user_moderation_operation_locks`
7. `mark_user_moderation_reconciliation`
8. `record_user_moderation_failure`
9. `release_user_moderation_lock`
10. `service_record_moderation_reconciliation_audit`

All are SECURITY DEFINER. The externally callable lifecycle/recovery functions in staging are granted to `service_role` (and not PUBLIC, anon, or authenticated); `apply_user_moderation_unlocked` is owner-only. The separate `admin_moderate_listing` RPC is authenticated-admin scoped in staging. A fresh production function-catalog inventory on 2026-12-28 found no `admin_moderate_listing` function in production, so it must not be assumed present there. The staging `moderate-user` Edge Function independently validates the bearer JWT with Auth, derives the actor from the verified user, and checks `admin_users` before invoking the service-role-only RPCs. The function has `verify_jwt=true`.

### Listing enforcement dependency

Staging has a `BEFORE INSERT OR UPDATE OF status,user_id` trigger on `public.listings` that calls `private.prevent_suspended_listing_activation()`. It takes a per-user advisory transaction lock and rejects activation for currently suspended or permanently banned accounts. Production has no corresponding trigger/function in the inspected inventory. The RC admin-audit migration contains the trigger/function definition, but it depends on the production `user_moderation` table being reconciled to support the staging state semantics.

### Edge Function v2/v3 difference

Read-only source retrieval confirms:

- Production `moderate-user` v2 is 7,055 characters and has no durable operation IDs, operation-lock RPC calls, reconciliation flow, or idempotent event lookup.
- Staging `moderate-user` v3 is 20,469 characters and uses all of those safeguards, plus verified JWT/admin checks and Auth/database state reconciliation.
- Both versions have `verify_jwt=true`; the v3 server-side code derives admin identity from the validated bearer token, not from a caller-supplied admin ID.

### Release-blocking source gap

The current RC migration directory contains no migration creating `user_moderation_events`, `user_moderation_listing_snapshots`, `user_moderation_operation_locks`, or the ten RPCs above. GitHub code search in the repository's default branch also found no source definitions for the operation-lock table or `apply_user_moderation_unlocked`. The current RC branch therefore cannot reproduce staging's moderation v3 database prerequisites from tracked migrations.

Do not deploy staging v3 to production and do not attempt to infer/recreate its large transactional migration from the live function definitions alone. First recover the authoritative reviewed SQL migration/source from its originating branch or PR (including all constraints, indexes, grants, RLS, and functions), then add it to the RC as a production-compatible forward migration. Rehearse against a production-derived clone, including active/suspended/banned state backfill and listing pause/restore negative tests.

No moderation records or individual account data were read; row-count aggregation returned no rows in the metadata query output. No live data or configuration was changed.

## Historical source recovery and staging moderation recovery defects

### Authoritative historical source recovered

The missing migration source was found on the historical PR #16 branch `feat/seller-trust-moderation` (PR: https://github.com/abdulkareem39582-dotcom/GoMarket/pull/16). The integration branch for PR #200 also carries the moderation Edge Function and photo-cleanup function source. This corrects the earlier finding: source is absent from the current RC branch/default-branch code search, but it is recoverable from historical branches.

Relevant PR #16 migration files:

- `20261210000000_seller_trust_moderation.sql`
- `20261211000000_moderation_operation_lock.sql`
- `20261212000000_expired_suspension_recovery.sql`
- `20261213000000_moderation_lock_recovery.sql`
- `20261213020100_atomic_admin_listing_moderation.sql`
- `20261213020200_atomic_admin_report_review.sql`
- `20261213020300_admin_users_acl_hardening.sql`
- `20261213020400_atomic_admin_support_ticket.sql`
- `20261213020500_atomic_admin_seller_verification.sql`
- `20261213060000_atomic_admin_warning_record.sql`
- `20261213070000_admin_audit_log_integrity.sql`
- `20261213080000_seller_verification_access_hardening.sql`
- `20261213090000_service_moderation_audit_rpc.sql`
- `20261213100000_profile_column_privilege_hardening.sql`
- `20261213110000_chat_report_api_privilege_hardening.sql`
- `20261213120000_admin_audit_reconciliation_action.sql`
- `20261213130000_require_stale_moderation_lock_for_recovery.sql`
- `20261214000000_admin_direct_write_hardening.sql`

The staging ledger has similarly named entries such as `moderation_operation_lock`, `expired_suspension_recovery`, and `moderation_lock_recovery`, but with different version identifiers. Do not assume a 1:1 ledger mapping or replay these files as-is. The first seller-trust schema migration is not separately identifiable by name in the current staging ledger; its schema may have been captured by the staging baseline, but that must be verified on the clone.

### New P1: staging recovery lock can be claimed too early

The deployed staging definition of `begin_user_moderation_reconciliation` checks an explicit admin confirmation but does **not** require the lock to be at least 180 seconds old. The historical PR #16 source includes a follow-up migration `20261213130000_require_stale_moderation_lock_for_recovery.sql` that adds:
`acquired_at <= now() - interval '180 seconds'`.

The 180-second guard was designed to exceed the documented 150-second Edge Function execution window by a 30-second margin. Its absence in the live staging function means an admin can claim a reconciliation lock while the original Edge Function invocation may still be running. This is a race risk in staging's cross-system Auth/database moderation workflow. The matching historical migration exists but is not represented in the current RC migration directory and is not present in the staging migration ledger by its source name.

### New P1: staging v3 recovery error can strand a lock

A line-level comparison of the tracked PR #16 `moderate-user` source and the deployed staging v3 source found that staging v3 omits the recovery-branch lock tracking present in the tracked source:

- The tracked source marks the claimed recovery lock as held and records the target/operation IDs, so the outer error handler can return it to `needs_reconciliation`.
- The deployed staging v3 source does not set that recovery-branch lock tracking after `begin_user_moderation_reconciliation`.
- If an unexpected exception occurs after the database lock is changed to `reconciling`, the outer catch does not call the reconciliation marker. The lock can remain `reconciling`, while the begin RPC accepts only `in_progress` or `needs_reconciliation`; this can prevent another recovery attempt.

The tracked PR #16 source also has an explicit origin allowlist; the deployed staging v3 source currently returns wildcard `Access-Control-Allow-Origin: *`. This is not authentication bypass because the function still verifies JWT and admin membership, but it is an avoidable browser-origin restriction gap. The candidate source must be reconciled and tested before deployment.

### Updated decision

The historical PR #16 source is a recovery reference, not proof that the deployed staging schema/function exactly matches it. The RC branch still lacks the required moderation schema/function migrations. Do not deploy Edge Functions or apply migrations yet. Recover the exact migration sequence as applied to staging, compare it with the historical source, then build and rehearse a production-specific migration set. The 180-second lock-age guard and recovery-error lock handling must be included in that reviewed candidate.

## Follow-up: reconcile staging migration ledger and restore Edge Function source tracking

### Staging migration ledger mapping

The live staging migration ledger contains 71 entries. The moderation-related entries show that the historical PR #16 SQL files were not applied under their original version strings:

- `20261203014546_baseline_current_production_schema` — staging's initial schema baseline; the initial seller-trust moderation objects appear to have been part of the baseline rather than a separately recorded `seller_trust_moderation` migration. Verify this against a production-derived clone before treating it as a replayable migration.
- `20261209222056_moderation_operation_lock` — staging's operation-lock schema/function foundation, corresponding by purpose to the historical `moderation_operation_lock` migration.
- `20261213212415_expired_suspension_recovery` — corresponding by purpose to historical `expired_suspension_recovery`.
- `20261213212422_moderation_lock_recovery` — corresponding by purpose to historical `moderation_lock_recovery`.
- The ledger has no entry corresponding to `require_stale_moderation_lock_for_recovery`; live staging function definition confirms the 180-second predicate is absent.

This provides a clearer mapping of the four historical source migrations, but not proof of byte-for-byte equivalence. The initial baseline's SQL and the actual deployed staging definitions still need a schema-only clone comparison. The 180-second follow-up is a genuine missing hardening step, not just a timestamp rename.

### Edge Function source is now tracked in the RC branch

Recovered from the reviewed historical integration branch and added to the current RC branch:

- `supabase/functions/moderate-user/index.ts` (source commit `d4fc9299b4c627e636edc64771fa96761b656022`)
- `supabase/functions/cleanup-listing-photos/index.ts` (source commit `86fa63028131f3866ae7bee7a6c25afc46556315`)

Added `tests/moderation-edge-function-source-contract.test.js`, covering:
- JWT validation and admin membership based on the verified Auth user.
- CORS origin allowlisting (no wildcard allow-origin response).
- Tracking of a claimed recovery lock so an unexpected exception can move it back to `needs_reconciliation`.
- Listing ownership checks and deletion through the caller JWT so Storage RLS applies.

These files are now source-controlled but have **not** been deployed to either environment. The recovered function source differs from deployed staging v3: the recovered source includes the origin allowlist and recovery lock tracking omitted by the live v3 function. Keep the separate 180-second database guard as a required migration prerequisite; the Edge Function source alone cannot provide that database-side race protection.

### Current branch CI status

The latest RC application/source commit is `9ee34ae8bb064a67458c93a84760ddfa5d5e2a63`. At the last check, the GitHub push workflow had not yet appeared in the run list and the Vercel check was pending. Do not treat the new contract tests as passed until CI executes them.

### Correction: seller-trust moderation foundation is not explained by the tracked baseline

A follow-up inspection of the repository's `supabase/production-schema-baseline.sql` found only the original `public.user_moderation` table definition (status values `suspended` / `permanently_banned`, original expiry constraint, no `current_event_id`) and its admin SELECT policy. It does **not** define `user_moderation_events`, `user_moderation_listing_snapshots`, or the expanded active-state semantics.

The live staging migration ledger also has no `seller_trust_moderation` entry. Its baseline ledger name is `baseline_current_production_schema` (2026-12-03), while the historical seller-trust migration is dated 2026-12-10. The later ledger entries `moderation_operation_lock`, `expired_suspension_recovery`, and `moderation_lock_recovery` explain the lock/recovery layer by purpose, but not the initial events/snapshots tables and user_moderation schema expansion.

Therefore the initial seller-trust moderation schema visible in staging is currently **unattributed to a recorded staging migration**. It may have been applied manually or through an untracked SQL/baseline process; available evidence does not establish which. The earlier statement that these objects were likely included in the 2026-12-03 baseline is withdrawn. This is a migration-provenance gap and must be resolved before any production replay. Do not infer migration order or assume the historical PR #16 file is byte-identical to staging.

## Verification refresh — 28 Dec 2026, after Edge Function source recovery

### Exact-head CI is complete

RC source commit `9580957734d5c22bf7fff6690ec62e5aab6a6ff6` was verified as the branch head. Its workflows have now completed:

- GoMarket CI run `52363042278`: **success**.
  - Node regression suite: **441 passed, 0 failed**.
  - Dependency audit: **0 vulnerabilities**.
  - Production Vite build: success (92 modules transformed).
  - Chromium install and local production preview: success.
  - Playwright homepage/browser smoke: **6 passed** across mobile/tablet/desktop layout, navigation, language switching, and search/filter interaction.
- Separate build workflow `52363042289`: **success**.
- Commit combined status: Vercel **success**.

The browser tests use placeholder Supabase URL/key values and are frontend smoke tests only. They do not prove real Auth, RLS, Storage, buyer/seller chat, or admin workflows. This updates the earlier pending status above; the new source-contract tests are included in the 441 passing regression tests.

### Staging moderation catalog recheck (read-only)

A fresh read-only catalog query on staging confirmed:

- All four expected tables exist: `user_moderation`, `user_moderation_events`, `user_moderation_listing_snapshots`, and `user_moderation_operation_locks`; RLS is enabled on each.
- The event/snapshot tables have the expected admin-only SELECT policies. The operation-lock table has no browser policy.
- Moderation RPC execute grants inspected for `apply_user_moderation`, `begin_user_moderation_reconciliation`, and `mark_user_moderation_reconciliation` are limited to `postgres` and `service_role`; no PUBLIC, anon, or authenticated execute grant appeared.
- The event/snapshot immutable/guard triggers and listing suspended-activation trigger are present.
- The core columns, constraints, partial idempotency index, snapshot indexes, and operation-lock constraints structurally align with the historical seller-trust/operation-lock source inspected. This is a catalog-shape comparison, not byte-for-byte migration provenance.

The live definition of `begin_user_moderation_reconciliation` still lacks the stale-lock predicate `acquired_at <= now() - interval '180 seconds'`. Its current WHERE clause permits a lock in `in_progress` or `needs_reconciliation` regardless of age. This confirms the recovery race remains present in staging. The 180-second source migration remains absent from the staging ledger and unapplied.

### Edge Function source comparison

The current tracked RC `moderate-user/index.ts` is 21,885 characters and includes:
- A configured browser-origin allowlist.
- Verified Auth JWT and admin membership.
- Recovery lock tracking after a successful `begin_user_moderation_reconciliation` claim, setting `lockHeld`, target ID and operation ID so the outer catch can mark the lock for reconciliation.

The deployed staging v3 function is 20,469 characters and still has wildcard CORS and omits that recovery-claim tracking. The deployed production v2 function is 7,055 characters and is materially older; a fresh source check also confirms it uses wildcard CORS and has no origin allowlist. Both deployed functions still have `verify_jwt=true`. The tracked RC function has not been deployed.

The tracked RC `cleanup-listing-photos/index.ts` exactly matches the currently deployed staging v4 source by content (6,554 characters). It is not present in the production Edge Function inventory. No function was deployed or invoked for cleanup.

### Migration-provenance conclusion

The staging catalog shape strongly corresponds to the historical seller-trust moderation SQL, but the initial seller-trust schema has no matching entry in the staging migration ledger and is not present in the tracked production baseline. The origin of that schema remains unknown. Do not replay the historical migration against production merely because the catalog shape matches; first rehearse a production-specific, forward-only migration chain on a restored production clone and validate existing production data against every new constraint.

### Current release gate

The moderation recovery race, production migration-provenance gap, and production broad admin chat-evidence SELECT policies remain unresolved. The RC is still a source/CI-verified preview candidate, not a production-ready release. No database mutation, migration, Edge Function deployment, merge, or production deployment was performed in this verification pass.

### Historical migration chain is not safe to replay as a bundle

I indexed all 18 SQL files changed in historical PR #16. The files are useful for reconstructing intent, but the entire historical chain must **not** be copied or replayed wholesale into the current production RC:

- The first four files contain the seller-trust moderation foundation, durable operation lock, expired-suspension recovery, and manual lock recovery. These are the core candidates that need a production-specific forward-only adaptation and clone rehearsal.
- The stale-lock guard is a separate fifth prerequisite/fix and is absent from the staging ledger and live function.
- The remaining files overlap with later schema hardening already represented by current RC migrations or live functions/policies: atomic listing/report/support/seller-verification admin RPCs, admin ACL/audit integrity, seller-verification access, profile column privileges, chat/report grants, audit reconciliation action, and admin direct-write hardening.
- Current RC migrations already independently restrict favorites/listing views, conversations/messages, user reports/notifications, profile inserts, seller verification documents, and moderation browser writes. Replaying the old PR #16 privilege files could undo or conflict with the narrower current RC allowlists and policy changes.

The safe approach is to extract only the missing moderation domain behavior, then author new forward-only migrations against the exact production catalog. Do not copy historical version identifiers into the active migration directory and do not assume the historical PR #16 sequence is compatible with the current production migration chain.

### Production moderation data preflight (aggregate only)

A read-only production query found the original `public.user_moderation` table exists with RLS enabled, but the table currently has **zero rows**. The moderation event, listing-snapshot, and operation-lock tables and the moderation lifecycle RPC family remain absent. This reduces immediate data-conversion risk for expanding the status/expiry checks, but does not remove the need for a restored-production-clone rehearsal, migration-provenance resolution, or review of the complete dependency chain.

## Follow-up — My Ads deletion and listing-photo lifecycle, 28 Dec 2026

### Confirmed client-side deletion gap

Source review of `src/App.jsx` found that `deleteAd(item)` deleted the seller's listing row but did not invoke the existing `cleanupRemovedListingPhotos` helper. The current helper already scans other listings and removes only unreferenced owner-folder objects, but was used only when photos were removed during listing edits. This left photos orphaned after full listing deletion.

The old delete handler also treated any error-free DELETE response as success without requesting a returned row. PostgREST can return no error when RLS filters a DELETE to zero rows; cleanup must not proceed unless deletion is confirmed.

### RC fix

The current RC source now:
- Uses `DELETE ... SELECT id ... maybeSingle()` and requires a returned deleted row before continuing.
- Extracts candidate owner-folder photo paths from both `photo_urls` and nested `details`, including legacy direct paths and public URLs embedded in JSON strings.
- Decodes URL-encoded object names and validates the exact owner folder / one-level path shape.
- Runs the existing paginated reference scan after confirmed listing deletion, excluding the deleted listing ID.
- Calls Storage removal only for candidates not found in remaining listing references.
- Catches Storage request exceptions and retains the paths rather than turning a successful listing deletion into a failed UI action.
- Logs cleanup failures without claiming that objects were deleted.

Regression coverage added for nested details extraction, URL decoding, foreign-folder exclusion, Storage request exceptions, and delete confirmation ordering.

### Required rollout dependency

This app change must not be released before the production version of `20261227130000_guard_shared_listing_photo_references.sql` (or a reviewed equivalent) is applied and verified. Staging has the narrow `Users delete unreferenced listing photos in their own folder` Storage DELETE policy backed by `listing_photo_guard.can_delete_unreferenced_listing_photo`. Production still has the older owner-folder-only DELETE policy, which does not independently prevent deletion of a shared photo referenced by a listing the caller cannot see. The helper's client-side scan is defense in depth; the database Storage policy must remain the final authority.

The recovered `cleanup-listing-photos` Edge Function source is not required for this My Ads path: the frontend invokes the existing helper directly through the authenticated Supabase client. No Edge Function deployment is required for this change.

### Exact-head verification

At RC head `049623e3cfeaec21e0c50a8f275c836d95bfe77a`:
- GoMarket CI run `52364219190`: **success**.
- Regression tests: **444 passed, 0 failed**.
- Dependency audit: **0 vulnerabilities**.
- Production build: success.
- Chromium install and local preview: success.
- Playwright browser smoke: **6 passed**.
- Separate build workflow `52364220844`: **success**.
- Vercel commit status: **success**.

The Playwright suite remains placeholder-Supabase frontend smoke, not real buyer/seller/Auth/Storage/RLS acceptance. No live test listing was deleted, no Storage object was accessed or removed, and no database migration or deployment was performed.

## Historical moderation source archived and production Edge Function v2 audited — 28 Dec 2026

### Non-executable source archive added

Five historical PR #16 moderation SQL files are now archived under
`supabase/reconciliation-source/historical-pr16/`, deliberately outside
`supabase/migrations/`. Each file carries an explicit archival-only warning,
original historical branch, and original Git blob SHA. The README explains the
scope, environment gaps, and clone-rehearsal requirements.

The archived files cover the moderation event/snapshot foundation, durable
operation locks, expired-suspension recovery, manual reconciliation, and the
180-second stale-lock guard. They are reference material only; they have not
been added to the active migration inventory and must not be executed directly.

A new regression test checks that the archived files stay outside the active
migration directory, retain the warning markers, and that the stale-lock source
continues to require the 180-second age predicate plus service-role-only RPC
execution.

### Production Edge Function v2 is a separate unsafe legacy path

A fresh read-only inspection of the deployed production `moderate-user` v2
source (7,055 characters; `verify_jwt=true`) confirms it:
- Writes `user_moderation` directly through the service-role client instead
  of the transactional moderation RPC.
- Applies or removes the Supabase Auth ban before writing/deleting the database
  state row.
- Has no durable operation ID, per-target operation lock, idempotent retry
  record, or reconciliation workflow.
- Logs audit failures but still returns success after the Auth/database change.

This creates an Auth/database divergence window if the subsequent database
write fails. The currently tracked RC v3 source uses durable lock/RPC calls,
JWT-derived admin identity, an origin allowlist, and recovery-lock tracking.
However, production lacks the tables/RPCs required by v3, so deploying v3
before the database foundation is rehearsed and applied would break moderation.
Do not deploy either function as part of this pass.

### Audit action constraint compatibility

Production's current `admin_audit_logs_action_check` is narrower than staging
and omits newer admin actions, including moderation reconciliation, seller
verification, and listing-risk review. The current RC migration
`20261227160000_admin_audit_rpc_and_write_hardening.sql` explicitly replaces
that constraint with the union required by the new RPCs. This compatibility
fix is present in the RC migration source; it has not been applied to production.

### Updated production migration conclusion

Production's existing moderation state table has zero rows, but it is still
the legacy shape. The current RC migration directory does not contain the
historical moderation foundation/operation-lock chain. The five archived
historical files now make the source recoverable, but they are not a
production-ready chain: migration-ledger reconciliation, clone rehearsal,
forward-only adaptation, and approval remain mandatory.

## Interrupted manual-recovery lock retry — RC source fix and candidate, 28 Dec 2026

### Additional defect found in the tracked RC Edge Function

Reviewing the tracked RC v3 recovery branch found that it called
`mark_user_moderation_reconciliation` but ignored the returned boolean.
The helper also set its local `lockHeld` flag to false even when the RPC
returned an error. A false result (no matching row) or transient RPC failure
could therefore leave the durable lock in `reconciling` while the Edge
Function stopped tracking it. The historical `begin_user_moderation_reconciliation`
function only accepted `in_progress` and `needs_reconciliation`, so that
lock could not be claimed again.

### RC source correction

The tracked RC Edge Function now:
- Requires both no RPC error and a positive `true` result before considering
  reconciliation state persisted.
- Keeps the local lock-tracking flag set when persistence fails.
- Throws into the outer error handler so it makes a second best-effort
  persistence attempt.
- Routes every explicit recovery failure through the same checked helper.
- Does not silently clear its local lock state after a failed release/mark.

A regression test covers the positive-return requirement, recovery-path use
of the checked helper, and outer catch retry. This is a source-only change.

### Separate non-active SQL candidate

A new proposed repair is stored at
`supabase/reconciliation-candidates/20261228_retry_stale_reconciling_moderation_locks.sql`,
outside `supabase/migrations/`. It preserves the original 180-second
`acquired_at` age check for `in_progress` and
`needs_reconciliation` states, and permits reclaiming a `reconciling`
lock only when its `updated_at` is at least 180 seconds old. This gives an
interrupted recovery request time to finish before another administrator
can take over, while allowing a later retry after a crash.

The candidate is not an active migration and has not been applied. It depends
on the moderation operation-lock schema and RPC foundation, which production
does not currently have. It must be rehearsed on a restored production clone
and reviewed together with the full moderation transition before promotion
into an active migration chain.

### Safety boundary

No staging/production database was changed. No migration was applied and no
Edge Function was deployed. The deployed staging and production Edge Function
versions remain unchanged.

### Exact-head verification for moderation recovery source correction

The RC application/source commit `b65fb5b20d06c07022be7ac192b9c407d983328e`
completed GoMarket CI run `52365578441` successfully:

- Node regression tests: **448 passed, 0 failed**.
- Dependency audit: **0 vulnerabilities**.
- Vite production build: **92 modules transformed; build passed**.
- Chromium install and local production preview: passed.
- Playwright homepage/browser smoke: **6 passed**.
- Separate GoMarket build workflow `52365578543`: **success**.
- Vercel check on the source commit: **success**.

The 448-test run includes the new moderation lock-retention and stale-reconciliation-candidate contract tests. The current branch head has since advanced with documentation-only commits; no application source changed after this verified source commit. As with earlier runs, CI uses placeholder Supabase environment values and does not prove real database/Auth/Storage behavior.

## Backup-script CLI v3 compatibility check — 28 Dec 2026

A static review against the current Supabase CLI v3 documentation found that
hosted `storage cp` commands require explicit confirmation in unattended
runs. The Storage backup script now passes `--yes` for its remote-source to
local-destination copy operation, so a scheduled/non-interactive backup will
not stop at a hosted-project confirmation prompt. A regression contract asserts
that the explicit remote project target, recursive copy, experimental flag,
and `--yes` are all present.

The scripts remain **unexecuted**. No production backup or Storage binary
download was performed. The database archive excludes Auth users and Storage
binaries; the separate Storage archive includes binaries but not object/bucket
metadata, which is included in the database archive. Neither archive is
off-site or restore-tested. These scripts are not evidence of a completed
backup or recovery capability until an approved staging backup and restore
rehearsal is completed.

### Exact verification for Storage backup CLI v3 flag update

Application/scripts source commit `e373de7b134d0fde68446666e1de191cae9c9d92`
completed:
- GoMarket CI run `52366040493`: **success**.
- Automated regression tests: **448 passed, 0 failed**.
- Dependency audit: **0 vulnerabilities**.
- Production build: **success**.
- Chromium install and local preview: **success**.
- Playwright browser smoke: **6 passed**.
- Separate GoMarket build run `52366040436`: **success**.
- Vercel check: **success**.

This verifies the script's static contract and the app's frontend smoke suite; it does not execute either PowerShell backup script or perform a real Supabase backup/restore. The branch head after this source commit advanced only through documentation updates.

## Fresh production moderation catalog verification — 28 Dec 2026

A new read-only catalog inventory refined the earlier production/staging comparison:

- Production's `user_moderation` table still has only six legacy columns; `reason` is NOT NULL, status allows only `suspended` / `permanently_banned`, and the expiry check has no `active` state. The table has zero rows.
- The only production RLS policy on this table is admin-only SELECT, with no browser write policies observed. `authenticated` nevertheless retains table-level INSERT, UPDATE, and DELETE grants (as well as SELECT). This does not establish an effective browser write path under the current RLS policy, but the extra grants are unnecessary privilege; the unapplied RC migration `20261227200000_restrict_user_moderation_browser_writes.sql` revokes them as defense in depth.
- Production has no `user_moderation_events`, `user_moderation_listing_snapshots`, or `user_moderation_operation_locks` tables, and no public account-moderation lifecycle/lock/recovery RPCs.
- A complete production `public` / `private` function inventory also found no `admin_moderate_listing` RPC. Staging has this authenticated-admin-scoped listing moderation RPC.
- The current RC migration `20261227160000_admin_audit_rpc_and_write_hardening.sql` defines `admin_moderate_listing`, the moderation-hidden listing guard, and `private.prevent_suspended_listing_activation()` plus its trigger. These definitions are present in RC source but absent from production's live catalog because the migration is not applied. Do not duplicate them in the new account-moderation forward-port.
- Production's existing admin-only `user_moderation` SELECT policy is intact. The current production state table is not safe to treat as the staging moderation implementation merely because its name matches.

See `docs/release/production-moderation-forward-port-2026-12-28.md` for the object-by-object map, overlap controls, dependency order, and clone acceptance matrix.

## Fresh chat insert-grant drift verification — 28 Dec 2026

A read-only comparison of production and staging `information_schema.role_table_grants`,
`information_schema.column_privileges`, and RLS policies found a further P1
message-integrity issue in production:

- Production still has table-level `INSERT` on `public.messages` for
  `authenticated`, plus legacy column-level INSERT grants for `id`,
  `created_at`, and `read_at`.
- Production's current `Participants can send messages as themselves` INSERT
  policy checks sender identity, conversation membership, and blocking, but
  does **not** require `read_at IS NULL`.
- Therefore an authenticated participant can currently insert their own
  message with a forged non-null `read_at` value and create a false "Seen"
  receipt. The table-level grant also allows client-supplied message IDs and
  creation timestamps. This is a live integrity risk, not merely unnecessary
  privilege.
- Staging has no authenticated table-level message INSERT grant; it grants only
  `conversation_id, sender_id, body, image_url, audio_url, reply_to_id`.
  Staging's INSERT policy additionally requires `read_at IS NULL`.
- Production's conversations table also retains broad authenticated table-level
  INSERT/UPDATE/DELETE grants and legacy INSERT/UPDATE column grants. Its RLS
  inventory has no conversation UPDATE or DELETE policy, but table-level INSERT
  allows client-supplied conversation ID and creation timestamp under the
  participant INSERT policy. Staging retains only SELECT table privilege and
  the exact three-column INSERT grant.

The RC already contains the two forward-only fixes:

1. `20261227220000_restrict_conversation_and_message_insert_grants.sql`
   revokes broad table-level grants and iterates legacy column-level grants
   before restoring only the supported conversation and message INSERT
   allowlists.
2. `20261227250000_require_unread_message_insert.sql` adds the explicit
   `read_at IS NULL` predicate to the message INSERT policy.
3. `tests/conversation-message-column-privileges-migration.test.js` and
   `tests/message-insert-unread-rls-migration.test.js` cover the SQL contracts.

Neither migration has been applied to production. Until both are applied and
verified, forged read receipts and client-controlled message/conversation
metadata remain release blockers. The 10-minute audited administrator evidence
policy is a separate P0 privacy fix in
`20261227160000_admin_audit_rpc_and_write_hardening.sql`.

No message content or user records were read; this finding is based only on
catalog grants and policy definitions.

## Fresh administrator write-boundary drift — 28 Dec 2026

A broader read-only inventory of production/staging table grants and RLS policies
found that production still has authenticated table-level write grants which
combine with admin-only RLS policies to permit direct administrator writes that
bypass the audited RPC path:

- `admin_audit_logs`: production authenticated INSERT is permitted by the
  existing "Admins can create moderation audit logs" policy. An admin can
  directly insert an audit row rather than using the intended server-derived
  audited RPC. UPDATE/DELETE have no permissive RLS policy and immutable
  triggers also protect existing rows, but direct INSERT remains an audit
  integrity gap.
- `user_reports` and `listing_reports`: production has authenticated UPDATE
  grants and admin UPDATE policies, allowing direct status changes outside the
  audited decision RPCs.
- `listing_risk_flags`: production has authenticated UPDATE grant and an
  admin UPDATE policy constrained to reviewed/dismissed outcomes, allowing
  direct review writes outside the audited RPC.
- `seller_verification_requests`: production has authenticated UPDATE and
  DELETE table grants; its admin UPDATE policy allows direct verification
  decisions outside the audited RPC. No DELETE policy was observed.
- `admin_users`: production has authenticated INSERT/UPDATE/DELETE grants,
  but the only observed RLS policy is SELECT of the current user's own admin
  grant. No browser write policy was observed, so this is excess privilege,
  not evidence of a working self-promotion path.

Staging does not grant authenticated table-level INSERT/UPDATE/DELETE on the
first five tables listed above; its corresponding RLS policy inventory retains
admin read/decision policies but the direct table privileges are absent.

The RC migration
`20261227160000_admin_audit_rpc_and_write_hardening.sql` already contains the
forward-only hardening: it revokes direct audit-log writes, removes the direct
audit INSERT policy, revokes direct report/risk/support/verification writes
(including legacy column grants), and routes decisions through SECURITY DEFINER
RPCs that derive the actor from `auth.uid()` and verify `admin_users`.

This is a **P1 administrator audit-integrity blocker** until the migration is
rehearsed and applied. Do not infer that a non-admin can write these records;
the observed RLS policies still require admin membership. No rows or audit
content were read, and no live writes were performed.

## Profile creation privilege drift and regression coverage — 28 Dec 2026

Production still has authenticated column-level INSERT grants on every profile
field, including `email_verified`, `phone_verified`, and
`identity_verified`, together with the RLS policy "Users can insert their own
profile". The Auth `on_auth_user_created` SECURITY DEFINER trigger currently
creates the profile row and derives `email_verified` from
`auth.users.email_confirmed_at`; the phone-sync trigger derives phone/email
verification flags from Auth state. Because the normal signup trigger creates
the row, this catalog finding alone does not prove an ordinary account can
forge its existing profile. It does mean any account with a missing profile
could use the browser insert path to create its own row with client-supplied
trust flags.

Staging has no authenticated profile INSERT privileges or self-insert policy.
The unapplied RC migration `20261227190000_restrict_profile_client_insert.sql`
revokes table and legacy column INSERT grants and drops the browser self-insert
policy, leaving profile creation to the trusted Auth trigger.

Added `tests/profile-insert-privilege-migration.test.js` to assert all browser
INSERT grant paths and the self-insert policy are removed. The test is source
contract coverage; no profile or Auth data was read or modified.

## Fresh production listing write-boundary drift — 28 Dec 2026

A read-only comparison of production/staging listing grants and RLS policies
found a high-priority lifecycle and ownership-control gap:

- Production grants `authenticated` table-level INSERT and UPDATE on
  `public.listings`, with column-level INSERT/UPDATE grants for every listing
  column, including `id`, `user_id`, `status`, `created_at`,
  `updated_at`, and `expires_at`.
- The production seller INSERT policy checks only
  `user_id = auth.uid()`. Without the RC column allowlist, a seller can supply
  client-controlled listing IDs/timestamps/status/expiry on creation, including
  a null or arbitrary far-future expiry that the public listing SELECT policy
  treats as non-expired.
- The production owner UPDATE policy checks only that the resulting
  `user_id = auth.uid()`. There is no database trigger in production currently
  protecting the administrator-hidden marker or forcing expiry to be
  database-calculated. Thus an owner can change `status` on a hidden listing
  back to active, and can write arbitrary expiry timestamps.
- Production also retains the authenticated `Admins can moderate listings`
  UPDATE policy. Together with table-level UPDATE, this permits admin direct
  listing changes outside the audited RPC, including fields such as owner ID.
- Staging has no authenticated table-level listing INSERT/UPDATE grant. Its
  column-level allowlists exclude system identity/timestamp/owner fields, and
  its listing guard triggers and audited moderation RPC are present.

The RC migration
`20261227160000_admin_audit_rpc_and_write_hardening.sql` already provides the
forward-only repair: revoke table-wide and legacy column INSERT/UPDATE grants,
restore the exact seller form allowlists, enforce hidden-listing marker
integrity, calculate renewal expiry in the database, remove direct admin
moderation UPDATE policy, and route admin moderation through the audited RPC.
It also installs the suspended/permanently-banned seller activation guard.

This is a **P1 listing lifecycle/ownership-integrity blocker** until rehearsed
and applied. It is not evidence that a seller can update another seller's row:
the owner policy still checks the resulting owner ID. It does mean the current
production policy set does not yet enforce the same immutable/system-field
boundary as staging. No listing rows or user content were read or changed.

### Exact-head CI for profile privilege regression coverage

The source/test commit `d58b7a4fe8908cf7b4de3d6e0a5a06d6d22e8cdd`
completed GoMarket CI run `52367881341` successfully:

- Automated regression tests: **451 passed, 0 failed**.
- Dependency audit: **0 vulnerabilities**.
- Production build: **success** (92 modules transformed).
- Chromium installation and local production preview: **success**.
- Playwright browser smoke: **6 passed**.
- Separate build workflow `52367881291`: **success**.

This source commit adds three regression tests for the trusted profile-creation boundary. The later branch commits are documentation-only. CI uses placeholder Supabase values and does not prove live backend behavior or that any migration has been applied.

## Fresh production report-insert system-field drift — 28 Dec 2026

A read-only grant comparison found production still grants authenticated
table-level INSERT on `user_reports` and `listing_reports`, plus legacy
column INSERT privileges for system fields:

- `user_reports`: `id`, `created_at`, and `status` are insertable by the
  reporter. The INSERT RLS policy validates reporter identity and conversation
  participants but does not constrain initial report status. A reporter can
  therefore create a report pre-marked as resolved/dismissed, potentially
  hiding it from the normal pending moderation queue.
- `listing_reports`: `id`, `created_at`, and `status` are insertable.
  The INSERT RLS policy validates reporter identity, active listing, and
  non-self-reporting but does not constrain initial report status. A reporter
  can similarly submit a report already marked as reviewed/resolved.
- Staging has no table-level INSERT grants for either table. Its column
  allowlists omit `id`, `created_at`, and `status`; for `user_reports`,
  staging additionally allows `message_id` subject to the message/conversation/
  reported-author integrity policy.

RC forward-only fixes:
- `20261227230000_restrict_user_report_insert_columns.sql` removes broad and
  legacy user-report INSERT grants, then restores only reporter, reported user,
  conversation, reason and message reference fields.
- `20261228200000_restrict_listing_report_insert_columns.sql` removes broad
  listing-report INSERT grants and restores only reporter, listing, reason,
  and details fields.
- `20261227160000_admin_audit_rpc_and_write_hardening.sql` revokes direct
  browser UPDATE/DELETE paths so report decisions use audited RPCs.

These are **P1 moderation-integrity blockers** until applied and verified.
No report rows or report contents were read or changed.

### Latest branch status after security-drift documentation

Latest RC branch head: `21f19221456ff3b49ac59324489c649d857f499d`.
Its Vercel check is **success**. The source/test commit
`d58b7a4fe8908cf7b4de3d6e0a5a06d6d22e8cdd` has successful full GoMarket CI
(`451 passed, 0 failed`, zero dependency vulnerabilities, production build
success, Playwright 6/6) and a successful separate build workflow. Commits
after that source/test commit only update release/reconciliation documentation.
No migrations, live database changes, Storage/Auth changes, merges, or
production deployments occurred.

## Fresh Storage listing-photo deletion policy drift — 28 Dec 2026

A read-only comparison of `storage.objects` RLS policies and the narrow
`storage.buckets` metadata found a material production safety gap:

- Both environments have the same four buckets and matching privacy/size/MIME
  configuration: public `listing-photos`; private `chat-audio`,
  `chat-photos`, and `seller-verification`.
- Production listing-photo DELETE policy is still
  `Users delete photos in their own folder`, which only checks the first path
  segment against `auth.uid()`. It does not check whether a listing or profile
  avatar still references the object.
- Production has no `listing_photo_guard` schema or
  `can_delete_unreferenced_listing_photo(text,text)` function.
- Staging has replaced the broad owner-folder DELETE policy with
  `Users delete unreferenced listing photos in their own folder`. Its
  SECURITY DEFINER guard verifies authenticated owner-folder scope, serializes
  deletion with listing/avatar reference changes using an advisory transaction
  lock, and refuses deletion while any listing or profile avatar references
  the object.
- The chat media policies are materially equivalent across environments:
  private bucket reads require conversation participation and no active block;
  upload paths are owner/conversation scoped. Seller-verification buckets are
  private, owner-readable, admin-readable, and admin deletion is limited to
  reviewed documents.

The RC forward-only migration
`20261227130000_guard_shared_listing_photo_references.sql` creates the
reference guard, listing and avatar write triggers, and replaces the broad
production DELETE policy. Existing RC regression coverage is in
`tests/listing-photo-reference-guard-migration.test.js`.

This is a **P1 Storage data-integrity blocker** for the My Ads photo-cleanup
change: applying the client cleanup before the database guard could delete an
image still referenced by another listing or profile avatar. The client-side
reference scan is defense in depth only; the Storage RLS guard must be final
authority. Migration rehearsal and production application remain outstanding.
No object names, file contents, or Storage binaries were read, and no Storage
operation or policy change was performed.

## Supabase Security Advisor and Auth hardening review — 28 Dec 2026

Fresh Supabase security issue checks completed for production and staging:

- **Critical security findings: 0** in both projects (security check status
  complete).
- Production warning findings:
  - Leaked-password protection is disabled.
  - `public.get_seller_follower_count(uuid)` is SECURITY DEFINER and executable
    by anon/authenticated. Its body returns only `count(*)` from
    `seller_follows`, has an empty search path, and exposes no follower
    identities. This is an intentional public aggregate feature, not evidence
    of private-row disclosure; retain as a documented exception unless product
    requirements change.
- Staging additionally reports 10 administrator SECURITY DEFINER RPCs
  executable by authenticated users. Catalog/source inspection confirms each
  derives the actor from `auth.uid()` and checks membership in
  `admin_users` before acting. This is the intended signed-in-admin RPC
  pattern; the linter warning is about callable role scope, not proof that a
  non-admin can execute successfully. `admin_record_report_evidence_view`
  writes the audit event before the audited evidence policy grants access.
- The same follower-count aggregate warning appears in staging.

Leaked-password protection remains a genuine Auth hardening recommendation
for production and staging. It is an Auth dashboard/configuration change,
not a SQL migration; it has deliberately **not** been toggled. Explicit
approval is required before changing Auth settings. The security check's
zero-critical result does not waive the separately documented P0/P1
production-versus-staging policy and grant drift.

## Full public column parity pass — 28 Dec 2026

A fresh client-side comparison of all `information_schema.columns` rows
found 157 public columns in production and 185 in staging. There are no
unexplained type, nullability, default, or UDT differences. The complete
difference set is limited to the previously identified moderation expansion
and report-message reference:

- `user_moderation.current_event_id`: staging only.
- `user_moderation.reason`: NOT NULL in production, nullable in staging.
- The 3 staging-only moderation tables:
  `user_moderation_events` (9 columns),
  `user_moderation_listing_snapshots` (8 columns), and
  `user_moderation_operation_locks` (9 columns).
- `user_reports.message_id`: staging only.

This is a column-level parity result only. It does not prove parity of
constraints, indexes, triggers, RLS, grants, functions, extensions, or Auth
configuration; those are being tracked separately. It confirms the known
moderation schema expansion and report-message field are the only public
column deltas found in this comparison.

## Supabase performance and health checks — 28 Dec 2026

Fresh warning-level Performance and Health checks completed for both projects:

- Health findings: **0** in production and staging; both checks completed.
- Performance warnings: 6 in production and 5 in staging, all the
  `multiple_permissive_policies` advisory. Most are expected access paths
  (owner, participant, public, and administrator SELECT) rather than policy
  defects. The production chat/listing UPDATE policy warnings disappear in
  staging because staging already has the audited chat evidence policy and
  does not retain direct administrator listing UPDATE.
- One actual redundant staging policy was identified:
  `Users can view own verification requests` and
  `Users can view their own seller verification requests` have identical
  authenticated SELECT predicates on `seller_verification_requests`.
  Production has only the first. This is a staging-only performance cleanup,
  not a production access gap or launch blocker; no policy was dropped.
- Other multiple-policy warnings correspond to separate intended roles/access
  paths for listing promotions, public/owner/admin listings, participant chat,
  and seller verification review.

No performance or health changes were applied.

## Final report moderation transition regression coverage — 28 Dec 2026

The consolidated admin migration contains earlier and final definitions of the
report moderation RPCs. The final definitions already reject updates unless
the report is currently `open` or `reviewing`; the new regression test now
explicitly checks the **last** definition of both
`admin_update_user_report` and `admin_update_listing_report`, preventing a
future weaker final override from silently passing source review.

Test: `tests/admin-audit-rpc-client-contract.test.js`.

Exact-head commit `8850825ef028f518a86cdf99906e756fd1b899d1` completed
GoMarket CI run `52369575266` successfully:
- Automated tests: **452 passed, 0 failed**.
- Dependency audit: **0 vulnerabilities**.
- Production build: **success** (92 modules transformed).
- Chromium install and local production preview: **success**.
- Playwright browser smoke: **6 passed**.
- Separate build workflow `52369575477`: **success**.

The Vercel check on this commit still reports the known Hobby build-rate-limit
failure. GitHub Actions has independently built and browser-tested this exact
commit; no paid upgrade was made. The Vercel status does not alter production
or prove a production deployment.
