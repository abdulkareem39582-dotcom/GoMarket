# Production moderation forward-port map — 28 Dec 2026

**Status: source/reconciliation design only. Not a deployable migration. No database changes made.**

## Executive finding

The live production moderation schema is not simply missing the newer event and lock tables. It also lacks the actual transactional moderation RPC layer and suspended-listing activation guard found in staging. Production currently has a legacy state table and a deployed `moderate-user` Edge Function v2 that performs Auth/database work without the newer durable operation protocol.

A fresh catalog query found in production:

- `public.user_moderation` exists, has RLS enabled, and has zero rows.
- Columns are `user_id`, `status`, `suspended_until`, `reason`, `updated_by`, `updated_at`; `reason` is NOT NULL and there is no `current_event_id`.
- Status check only allows `suspended` and `permanently_banned`; expiry check requires suspended-with-expiry or permanently-banned-without-expiry.
- The only table policy is admin-only SELECT.
- `authenticated` currently has table-level INSERT, UPDATE, DELETE, and SELECT grants. The only observed RLS policy is admin-only SELECT, with no browser write policies, so this catalog result does **not** establish a currently exploitable browser write path; the extra grants are still unnecessary privilege and should be revoked as defense in depth by the RC browser-write-revocation migration.
- No public moderation lifecycle/lock/recovery RPCs were found in production's `public` schema. A catalog inventory also found no `admin_moderate_listing` function in production.
- No production event, listing-snapshot, or operation-lock table was found.
- No production suspended-listing activation trigger/function was found.
- Production migration history is still the 47-entry history ending at `20261213102233`; staging has a separate 71-entry history. There are no shared migration version identifiers.

Staging has the three additional moderation tables, the ten lifecycle/recovery RPCs, and `admin_moderate_listing`. Its moderation state table already has the newer nullable `reason`, `active` status, and `current_event_id`. Staging's `begin_user_moderation_reconciliation` still lacks the 180-second stale-lock age predicate; that must be repaired, not copied.

## Production-to-staging object map

| Area | Production | Staging | Forward-port treatment |
|---|---|---|---|
| `user_moderation` | Legacy columns/checks; reason NOT NULL; zero rows | Newer shape with nullable reason, active state, current event FK | ALTER existing table in place; preserve PK/FKs/RLS and admin SELECT policy |
| `user_moderation_events` | Missing | Present, RLS, immutable history trigger | Create from reviewed foundation |
| `user_moderation_listing_snapshots` | Missing | Present, RLS, snapshot guard trigger | Create from reviewed foundation |
| `user_moderation_operation_locks` | Missing | Present, RLS, no browser policy | Create with no API-role table grants |
| Transactional apply/failure RPCs | Missing | Present; service-role execution | Forward-port exact reviewed behavior; do not expose to authenticated |
| Lock acquire/release/mark RPCs | Missing | Present; service-role execution | Create and verify ownership, search_path, and grants |
| List/begin/finish reconciliation RPCs | Missing | Present; service-role execution | Create with stale-lock and interrupted-recovery protections |
| Listing activation guard | Missing | Present | Already included in RC admin-audit migration; do not duplicate in moderation forward-port |
| Admin listing moderation RPC | Missing in production catalog | Present, authenticated-admin scoped | Already created by RC admin-audit migration; keep distinct from account moderation lifecycle |

## Historical sources and overlap controls

Recovered PR #16 sources are stored outside `supabase/migrations/`:

1. `20261210000000_seller_trust_moderation.sql` — events, snapshots, current-state shape, admin SELECT policies, immutable/snapshot guards, listing activation guard, transactional apply/failure RPCs.
2. `20261211000000_moderation_operation_lock.sql` — operation-lock table, acquire/release/mark RPCs, wrapper around the transactional apply RPC.
3. `20261212000000_expired_suspension_recovery.sql` — full transactional transition implementation including expired-suspension handling and snapshot restore outcomes.
4. `20261213000000_moderation_lock_recovery.sql` — reconciling state, reconciliation admin ID, lock listing/claim/mark/finish RPCs.
5. `20261213130000_require_stale_moderation_lock_for_recovery.sql` — 180-second stale-lock gate.

These files are historical source, not a replay plan. The first foundation migration also touches listing-report reason constraints and indexes; the later recovery migration revokes direct execute on trigger entry points. Review each statement against the current production catalog before forward-porting.

Current RC migrations already own overlapping security work:

- `20261227160000_admin_audit_rpc_and_write_hardening.sql` replaces the production audit-action constraint, adds audited admin RPC/policy hardening, creates `admin_moderate_listing`, and includes both listing moderation guards (`guard_moderation_hidden_listing_state` and `private.prevent_suspended_listing_activation`). These are absent from the current production catalog because the migration is not applied; do not duplicate their definitions in a new moderation migration.
- `20261227200000_restrict_user_moderation_browser_writes.sql` revokes browser table and column writes from `user_moderation`, retaining authenticated SELECT under the admin-only RLS policy.

Do not replay historical PR #16 privilege files or broad admin ACL migrations over these newer allowlists. Keep the production migration sequence forward-only and unique; do not copy historical version IDs into the active migration folder.

## Required migration architecture

A production migration chain should be built only after a restored production clone is available:

1. **Baseline and ownership inventory:** capture exact production schema, grants, policies, constraints, triggers, function bodies, and migration ledger on the clone.
2. **Existing state-table transition:** make `reason` nullable, expand status to include `active`, update the expiry constraint, add `current_event_id` and its FK/index. Preserve zero-row fact as observed, but still test rollback and constraints.
3. **Event and snapshot foundation:** create immutable event history and per-suspension listing snapshots; admin-only SELECT; no browser INSERT/UPDATE/DELETE; protect snapshot transitions with reviewed triggers.
4. **Transactional moderation core:** install the full reviewed `apply_user_moderation_unlocked` implementation and a lock-checking wrapper; preserve idempotency and all listing pause/restore safeguards.
5. **Durable operation locks:** create the lock table with a single lock per target, unique operation ID, strict service-role-only RPCs, and no browser table grants.
6. **Recovery protocol:** install list/begin/mark/finish RPCs. Require the original operation lock to be at least 180 seconds old before claim; permit retry of a `reconciling` lock only when its `updated_at` is at least 180 seconds old. A claim must serialize against apply/finish.
7. **Listing activation protection:** use the guard already present in `20261227160000_admin_audit_rpc_and_write_hardening.sql`; do not add a duplicate trigger/function. The forward-port uses `pg_try_advisory_xact_lock` and returns SQLSTATE `40001` on contention instead of waiting inside a BEFORE ROW trigger. A listing UPDATE already holds its row lock at that point, while moderation takes the advisory lock before listing row locks; blocking here can invert the lock order and deadlock. Verify the fail-fast behavior on both INSERT and status/user_id UPDATE paths under concurrent clone tests.
8. **Audit and authorization:** align action constraint with current RC; all service-only RPCs must derive/validate the admin against `admin_users`, reject self/admin targets, and have `search_path = ''`, explicit ownership, and exact EXECUTE grants.
9. **Edge Function compatibility:** only after database rehearsal, deploy the reviewed RC `moderate-user` source with verified JWT, admin derived from verified bearer token, configured origin allowlist, idempotency, durable locks, and checked reconciliation recovery.

## Read-only schema postflight gate

After the forward-port candidate migrations are applied to an **isolated restored production clone**, run:

```bash
psql "$CLONE_DATABASE_URL" -v ON_ERROR_STOP=1 \
  -f supabase/reconciliation-candidates/20261228_production_moderation_postflight.sql
```

This query is read-only and intentionally lives outside `supabase/migrations/`. It reports catalog-only checks for:

- All four moderation tables and RLS enabled.
- The migrated `user_moderation` columns and state/expiry constraints.
- Exactly one authenticated admin-scoped SELECT policy on current state and each history table; no current-state write policies, no event/snapshot write policies, and no policies on the operation-lock table.
- The restrictive current-event foreign key, partial unique successful-operation index, and operation-lock primary/unique keys plus recovery-state column.
- No API-role grants on the operation-lock table.
- All ten expected lifecycle/recovery RPCs, SECURITY DEFINER status, fixed search paths, and exact service-role execution boundaries.
- Audited, ten-minute, report-scoped admin access to conversation/message evidence, plus the report-locking audit RPC and its null-conversation guard.
- Both 180-second recovery gates: original operation age and stale interrupted-recovery age.
- Immutable history/snapshot triggers, the suspended-listing activation guard, and the listing-report reason constraint.

**Every row must pass.** Any false result, missing object, SQL error, unexpected overload, or unexpected privilege is a stop condition. Save the output with the clone rehearsal evidence. This is not a production command and does not replace behavioral tests or Edge Function/Auth reconciliation tests.

## Latest comparative staging postflight — 28 Dec 2026

The same expanded read-only catalog postflight was also executed against live staging for comparison. **21 of 25 checks passed; four known recovery, lock-order, and audit checks failed**:

1. `manual reconciliation requires 180-second original-operation age` — staging's live `begin_user_moderation_reconciliation` still permits an `in_progress` or `needs_reconciliation` lock to be claimed without checking `acquired_at`.
2. `interrupted recovery can only be reclaimed after 180 seconds` — staging does not yet permit safe stale-`reconciling` retry after `updated_at` ages 180 seconds.
3. `listing activation guard fails fast on moderation lock contention` — staging still calls blocking `pg_advisory_xact_lock` in the listing BEFORE ROW trigger. The RC migration changes this to `pg_try_advisory_xact_lock` and SQLSTATE `40001`, but that source fix is not deployed.
4. `chat evidence audit RPC locks the report and rejects reports without conversations` — staging's deployed RPC locks the report and records the audit event, but does not reject a report whose `conversation_id` is null. The RC migration includes this validation.

The remaining 21 checks passed, including both ten-minute audited conversation/message policies with the legacy broad policies absent, all four tables/RLS, admin-only read policies, no direct browser/service-role writes to history, restrictive current-event FK, partial unique operation index, lock-table keys and no API grants, and all ten RPCs with service-role-only execution and fixed search paths.

This is a read-only catalog comparison, not behavioral concurrency testing and not authorization to alter staging. Do not deploy the candidate recovery function or RC trigger until the full migration sequence has been rehearsed and explicitly approved.

## Mandatory clone test matrix

- Suspend an ordinary account; assert event row, state row, exact listing snapshots, paused listings, and audit linkage commit atomically.
- Reject missing/invalid reason, invalid duration, missing target, self-target, and admin-target.
- Ban an account; assert listings cannot be reactivated while banned.
- Restore an account; restore only snapshot-owned listings that remain eligible and unchanged; preserve deleted, owner-changed, status-changed, modified, and expired outcomes.
- Expired suspension recovery is idempotent and cannot restore a listing changed after pause.
- Reuse an operation ID; assert no duplicate successful event and no double Auth side effect.
- Run concurrent operations against the same target; exactly one acquires the lock.
- Attempt reconciliation before 180 seconds; it must fail. Attempt after 180 seconds; it may claim only the matching operation.
- Simulate interrupted reconciliation; a second claim must be rejected until the prior `reconciling.updated_at` is at least 180 seconds old.
- Simulate Auth update failure, database failure, audit failure, false-returning RPC, and Edge Function exception; assert lock remains recoverable and no false success is reported.
- Verify anon/authenticated cannot execute service-only RPCs or write moderation tables; authenticated admins can only read allowed moderation state/history.
- Verify listing activation guard blocks suspended/permanently banned sellers and does not block active sellers.
- Verify all admin read access to reported chat evidence remains audited and scoped.

## Release blockers / dependencies

- Production's broad admin conversation/message read policies remain a P0 privacy blocker until the audited replacement migration is rehearsed and applied.
- Production moderation remains legacy until the complete forward-port is rehearsed and applied.
- Production Storage shared-photo reference guard must be applied and verified before shipping My Ads cleanup.
- The production Edge Function v2 must not be replaced by RC v3 until its database dependencies are in place.
- No staging/production migration, function deployment, Storage/Auth change, or test-data write is authorized by this design document.

## Evidence boundary

All production/staging checks above were read-only catalog, migration-history, function inventory, and metadata queries. No user message content, Auth records, Storage objects, secrets, or backups were read. No database, Storage, Auth, Edge Function, or configuration writes were made.
