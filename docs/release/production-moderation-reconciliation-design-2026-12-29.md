# Production moderation reconciliation design — 2026-12-29

## Decision

Do not apply the staging/RC moderation lifecycle migrations directly to production. Production has the legacy moderation table only. The safe next step is a forward-only production compatibility migration, followed by the moderation RPC/trigger layer, rehearsed on a production-derived PostgreSQL clone before any live rollout.

This document is a design and preflight record, not an executable migration or approval to change a live database.

## Read-only inspection evidence

Projects inspected on 2026-12-29:
- Production: `rxfqmhcgdzcyqnaezxfp`
- Staging: `xrkcbyohxnhbafqgrkfa`

No DDL/DML, Auth, Storage, deployment, or migration actions were performed.

### Production legacy state

`public.user_moderation` contains:
- `user_id uuid NOT NULL` (primary key; FK to `auth.users(id)`, cascade delete)
- `status text NOT NULL` (check permits only `suspended`, `permanently_banned`)
- `suspended_until timestamptz NULL`
- `reason text NOT NULL`
- `updated_by uuid NOT NULL` (FK to `auth.users(id)`)
- `updated_at timestamptz NOT NULL DEFAULT now()`

Its expiry check requires a non-null expiry for suspended rows and a null expiry for permanently banned rows. Its only inspected browser policy is authenticated admin SELECT. It has no `current_event_id` column.

Aggregate preflight at inspection time returned zero rows in production `user_moderation`; therefore zero rows violated the current status/expiry constraints, and there were no legacy moderation rows to backfill at that instant. This is a snapshot, not a guarantee for migration day: preflight must be repeated immediately before rehearsal and rollout.

### Staging target structures

Staging has these relations and columns:

**`public.user_moderation_events`**
- `id uuid NOT NULL DEFAULT gen_random_uuid()` primary key
- `operation_id uuid NOT NULL`
- `target_user_id uuid NOT NULL`
- `admin_id uuid NOT NULL`
- `action text NOT NULL` (allowed: `suspend`, `restore`, `ban`, `operation_failed`)
- `reason text NULL`
- `suspension_event_id uuid NULL`
- `details jsonb NOT NULL DEFAULT '{}'`
- `created_at timestamptz NOT NULL DEFAULT now()`
- FKs: admin and target users to `auth.users` with RESTRICT; suspension event self-reference with RESTRICT.
- Restore action requires a non-null `suspension_event_id`.
- Unique partial index on `operation_id` for actions other than `operation_failed`; supporting indexes cover admin/time, target/time, and suspension-event lookups.

**`public.user_moderation_listing_snapshots`**
- `suspension_event_id uuid NOT NULL`
- `listing_id uuid NOT NULL`
- `seller_id uuid NOT NULL`
- `previous_status text NOT NULL` (currently only `active`)
- `paused_at timestamptz NOT NULL DEFAULT now()`
- `paused_updated_at timestamptz NULL`
- `restored_at timestamptz NULL`
- `restore_outcome text NULL` (allowed values: `restored`, `missing`, `owner_changed`, `status_changed`, `modified_after_pause`, `expired`, `skipped`)
- Composite primary key: `(suspension_event_id, listing_id)`.
- FKs to moderation events and `auth.users`, both RESTRICT.
- Supporting indexes cover listing ID and seller/paused time.

**`public.user_moderation_operation_locks`**
- `target_user_id uuid NOT NULL` primary key
- `operation_id uuid NOT NULL UNIQUE`
- `admin_id uuid NOT NULL`
- `action text NOT NULL` (allowed: `suspend`, `ban`, `restore`)
- `state text NOT NULL DEFAULT 'in_progress'` (allowed: `in_progress`, `needs_reconciliation`, `reconciling`)
- `acquired_at timestamptz NOT NULL DEFAULT now()`
- `updated_at timestamptz NOT NULL DEFAULT now()`
- `last_error text NULL`
- `reconciliation_admin_id uuid NULL`
- FKs to target/admin/reconciliation admin in `auth.users`, all RESTRICT.
- Supporting indexes cover admin and non-null reconciliation admin.

Staging's `user_moderation` adds nullable `current_event_id uuid`, with a RESTRICT FK to `user_moderation_events(id)` and a partial index for non-null values. It allows status `active`, `suspended`, and `permanently_banned`; `reason` is nullable; and its expiry check requires expiry only for suspended rows.

Staging currently has admin-only SELECT policies on `user_moderation`, `user_moderation_events`, and `user_moderation_listing_snapshots`. The operation-lock table has RLS enabled and no browser policy. Do not add a browser policy to operation locks.

Aggregate row counts in staging at inspection time were zero for the four moderation tables. This is not a reason to skip data-preservation logic.

## Required forward-only migration sequence

1. **Repeat preflight on the rehearsal clone.** Capture current constraints, grants, RLS policies, triggers, indexes, function signatures, and aggregate counts. Abort if the live schema differs from the recorded assumptions.
2. **Create the three missing relations** with the exact target columns, constraints, indexes, owners, and RLS posture above. Keep operation locks inaccessible to browser roles.
3. **Extend the existing table without replacing it.** Add nullable `current_event_id`; relax `reason` to nullable; replace status and expiry constraints to admit `active`; add the FK and partial index. Preserve all existing rows and primary/foreign keys.
4. **Backfill only if preflight discovers legacy rows.** Create a synthetic baseline event for each current restriction, retaining the legacy `updated_by`, status, reason, and expiry. Link `current_event_id` to that event. Do not fabricate listing snapshots: historical listing state cannot be inferred safely. If any legacy row cannot be represented without inventing history, stop and produce a reviewed data-reconciliation plan.
5. **Expand the audit action check** to include the exact moderation/risk/seller-verification actions needed by the RPC layer. Verify every action emitted by installed functions is allowed; do not silently drop unknown historical actions.
6. **Install immutable event/snapshot mutation guards and the exact reviewed moderation RPCs** only after the schema exists. Preserve function owners, pinned search paths, and explicit EXECUTE grants. Internal RPCs that accept an admin UUID must remain inaccessible to browser roles unless the caller identity is independently bound to `auth.uid()`.
7. **Install moderation/listing triggers** in the reviewed order. Confirm account advisory-lock and listing row-lock order, nonblocking activation behavior, and rollback atomicity.
8. **Verify the complete migration chain** against a fresh production-derived clone, then run negative and concurrency tests before considering any production rollout.

## Mandatory rehearsal assertions

- Existing `user_moderation` rows and all unrelated production data remain unchanged.
- Every pre-existing restricted account is represented by a valid current event; no fabricated listing snapshot exists.
- Foreign keys, partial unique indexes, check constraints, and supporting indexes match staging.
- Event and snapshot history cannot be updated or deleted through browser or admin paths.
- Operation locks have no browser SELECT/INSERT/UPDATE/DELETE path.
- Non-admin calls to moderation RPCs fail; browser roles cannot call internal UUID-actor RPCs directly.
- Duplicate operation IDs are idempotent only for the same target/action; conflicting reuse fails.
- Concurrent suspend/ban/restore and listing activation cannot deadlock or bypass account restrictions.
- A failed moderation operation rolls back state/listing/audit writes atomically and leaves only the designed reconciliation record when appropriate.
- Stale-lock recovery requires the reviewed stale-age threshold and explicit confirmation; a fresh in-progress operation cannot be claimed.
- Admin audit actions and the audit table constraint remain consistent.

## Current blocker

The Supabase free project quota is full and branching is Pro-only. No isolated production-derived rehearsal database is available. Do not work around this by applying migrations to staging or production, changing plans, or using staging as a substitute clone. The moderation migration remains unapproved and unexecuted.


## Additional privilege and immutability drift found

A follow-up read-only grant/trigger inspection found an important difference:

- **Superseded observation:** an earlier query recorded authenticated table-level `SELECT`, `INSERT`, `UPDATE`, and `DELETE` on `public.user_moderation`. A later production-only catalog query on 2026-12-29 now shows authenticated `SELECT` only. Treat the later result as current; retain a fresh table- and column-level preflight before any migration because grants can drift.
- Staging exposes no browser table grants for the four moderation tables in the inspected role-grant view. Admin reads are mediated by RLS policies on the moderation state, events, and snapshots. The operation-lock table has no browser policy.
- Staging has immutable-history triggers: moderation events reject UPDATE/DELETE, and listing snapshots use a guard trigger for INSERT/UPDATE/DELETE. Production has neither trigger because the history tables do not yet exist.

The reconciliation must explicitly remove production's direct authenticated INSERT/UPDATE/DELETE privileges from `user_moderation` and verify column-level grants as well as table-level grants. Preserve the admin SELECT policy if still required by the application. After adding event/snapshot tables, install and test the same immutable-history triggers and admin-only SELECT policies. Do not create any browser policy or browser grants on operation locks.

This finding is metadata/grant evidence only; no privilege or policy changes were applied.


## Follow-up production catalog correction — 2026-12-29

A later read-only production table-grant query supersedes the earlier `user_moderation` grant statement above: authenticated currently has SELECT only on `public.user_moderation`. The same later query found authenticated table-level writes still present on `admin_audit_logs`, `conversations` (INSERT only), `listing_reports`, `listings`, `messages`, `seller_verification_requests`, `user_notifications`, and `user_reports`. `profiles` returned no matching anon/authenticated table-level grants; `support_tickets` and `user_moderation` returned SELECT only. Anon returned SELECT on `listings` only among the queried tables.

This is table-level metadata only. It does not replace the separate column-grant, RLS, function ACL, ownership, and runtime checks. The correction is documentation-only; no database privilege was changed.


## Trusted server-role grant correction — 29 Dec 2026

A fresh production-only catalog query including `service_role` found broad direct privileges on `public.user_moderation`: table-level SELECT/INSERT/UPDATE/DELETE/REFERENCES/TRIGGER/TRUNCATE and column-level SELECT/INSERT/UPDATE/REFERENCES on all six legacy columns. The earlier browser-only grant snapshot did not include this role.

The RC migration `20261227200000_restrict_user_moderation_browser_writes.sql` now revokes direct writes and maintenance privileges from `service_role` as well as `PUBLIC`, `anon`, and `authenticated`, and dynamically removes existing column-level INSERT/UPDATE/REFERENCES grants. It intentionally retains service_role SELECT because the trusted `moderate-user` Edge Function reads the current moderation state before it reconciles Auth. The lifecycle write path is the service-role-only SECURITY DEFINER RPC layer; service_role does not need direct table writes.

The production-schema rehearsal postflight now checks both halves of this contract: service_role SELECT remains, and service_role INSERT/UPDATE/DELETE are absent. This is a source change only; no production or staging grants were modified.


## Crash-safe recovery and stale-worker fencing review — 30 Dec 2026

This is a source/catalog review addendum. It is not an executable migration, does not authorize a hosted change, and does not claim behavioral or concurrency tests have run.

### Exact live staging evidence

A fresh read-only inspection of staging project `xrkcbyohxnhbafqgrkfa` returned the following effective function behavior:

1. `begin_user_moderation_reconciliation(p_admin_id, p_target_user_id, p_operation_id, p_confirm_no_active_request)` requires the confirmation boolean and an administrator identity, then atomically changes the exact target/operation row to `reconciling`. Its live predicate accepts only `in_progress` and `needs_reconciliation`; it has no age threshold and does not accept a stale `reconciling` row.
2. `mark_user_moderation_reconciliation(...)` updates the exact target/operation row to `needs_reconciliation` when either `admin_id=p_admin_id` or `reconciliation_admin_id=p_admin_id`. It has **no state predicate and no lease/fencing token predicate**.
3. `release_user_moderation_lock(...)` deletes only the exact target/operation/admin row while its state is `in_progress`.
4. `finish_user_moderation_reconciliation(...)` deletes only the exact target/operation row owned by the matching `reconciliation_admin_id` while its state is `reconciling`.
5. `apply_user_moderation(...)` locks the operation row and requires exact target, operation, original admin, action, and `state='in_progress'` before applying the database transition. This protects the database transition if a recovery claim has already changed the state.
6. The live `user_moderation_operation_locks` table has no generation, lease token, fencing epoch, or separate original-worker/recovery-worker ownership token. Its inspected columns are target_user_id, operation_id, admin_id, action, state, acquired_at, updated_at, last_error, and reconciliation_admin_id.

The RC Edge Function's existing-event retry branch checks operation ID, target, and action, then immediately returns the event details with `ok: true` and `idempotent: true`. It does not inspect the operation-lock row first. This confirms that a committed event with a surviving matching lock can be reported as a completed retry without disclosing the outstanding lock.

### Newly confirmed stale-worker race

The candidate 180-second recovery takeover uses a single conditional UPDATE, which is preferable to a read-then-write claim and prevents two recovery claimants from winning the same row update. However, stale takeover alone does not fence the original worker.

Concrete sequence:

1. Original operation owns a lock in `in_progress` under administrator A.
2. Recovery administrator B claims the stale row and changes it to `reconciling`, setting `reconciliation_admin_id=B`.
3. The original worker resumes and calls `mark_user_moderation_reconciliation` with administrator A.
4. The live mark function still matches `admin_id=A`, because it does not restrict state or check a fencing token. It can change B's `reconciling` row back to `needs_reconciliation`.
5. B's `finish_user_moderation_reconciliation` then cannot delete the row because it requires `state='reconciling'`.

This does not show that the original worker can delete B's lock: the release RPC is restricted to `in_progress`, and the finish RPC is restricted to B's reconciliation ownership. It does show that the original worker can invalidate the recovery state transition and prevent clean completion. Treat this as a confirmed source-level recovery race, not a reproduced runtime exploit.

### Required design correction

Do not ship the 180-second candidate alone. Rehearse a forward-only design with the following properties:

- Add a monotonically increasing lock generation/fencing epoch (or an equivalent unguessable lease token) to the lock row.
- Initial acquisition returns the generation to the original worker.
- Every state-mutating RPC used by the original worker requires the exact expected generation and the expected state. In particular, mark/release/apply must not mutate a lock after recovery has taken ownership.
- Recovery claims the exact stale target/operation row with one conditional UPDATE, increments the generation, records the recovery owner, and returns the new generation.
- Recovery audit and finish calls require the recovery generation and owner. A stale recovery worker must not finish or mutate a later recovery attempt.
- The idempotent event path must inspect the exact matching lock. If the event exists and the matching lock remains, report that the database moderation event committed but lock cleanup/reconciliation is still pending. Do not reapply Auth or silently report the whole operation as fully complete.
- A retry with no committed event but an existing lock for the same operation must be distinguished from a different operation's lock. It must not start a second Auth request or take over automatically.
- Stale `reconciling` takeover must use a conditional compare-and-set on the exact row and a reviewed inactivity threshold. It must not delete the lock as a shortcut.

**External Auth limitation:** a database fencing epoch prevents stale workers from changing database lock state, but it cannot revoke an Auth HTTP request already sent to Supabase Auth. Before allowing takeover, the design must establish a defensible upper bound for the original Edge Function execution and any in-flight Auth request, then wait beyond that bound. If the external request's completion cannot be bounded, the recovery process must explicitly account for possible late Auth writes and perform a final read-after-write reconciliation before releasing the lock. Do not claim database fencing alone solves the two-system race.

### Required adversarial rehearsal

Use an isolated disposable PostgreSQL environment and a controllable/mock Auth boundary to test:

- Original worker attempts mark after recovery takeover: rejected by stale generation.
- Original worker attempts release after recovery takeover: no effect.
- Original worker attempts apply after recovery takeover: rejected.
- Two recovery claimants race: exactly one generation increment/claim succeeds.
- Old recovery worker attempts finish after a later recovery takeover: rejected.
- A committed event with matching surviving lock returns committed-but-reconciliation-pending, not unqualified completion.
- Same operation ID with a different target/action is rejected.
- Same target with a different operation lock is never modified by an idempotent retry.
- Auth request completion is delayed across recovery takeover; final Auth state converges to the database state before lock release.
- Crash at each boundary between Auth update, database RPC, audit insertion, and lock finalization.

Source-contract tests alone are insufficient for the concurrency and external-request cases. Mark them NOT RUN until executed against the disposable rehearsal environment.

### Evidence status — 30 Dec 2026

- **Discovered / source-verified:** live staging RPC predicates and RC Edge Function idempotent-return ordering.
- **Discovered / catalog-verified:** no fencing generation/token column exists in the live staging operation-lock table.
- **Source-verified:** the existing stale-recovery candidate is a single conditional UPDATE, but it does not by itself fence a resumed original worker.
- **NOT RUN:** adversarial concurrent-worker tests, delayed Auth-response tests, crash-injection tests, and production-derived migration rehearsal.
- **Not implemented:** no code, migration, function, grant, Auth, Storage, deployment, or hosted setting was changed in this review.
- **No commit SHA or PR was created by this addendum.**

The RC PR remains draft and unmerged. Production and staging were inspected read-only only.


## Supabase Edge Function runtime bound and external Auth uncertainty — 30 Dec 2026

Official Supabase Edge Function limits documentation was checked on 2026-12-30:

- Maximum worker wall-clock duration: 150 seconds on Free; 400 seconds on Pro and above.
- Request idle timeout: 150 seconds.
- The worker wall-clock duration includes time waiting for I/O and external API calls.

Source: https://supabase.com/docs/guides/functions/limits (updated 2026-12-04).

### Consequence for the 180-second recovery candidate

The candidate's 180-second stale threshold is **not a universal worker-expiry guarantee**: it exceeds the documented Free worker wall-clock limit, but not the 400-second Pro-and-above limit. It is therefore unsafe to describe 180 seconds as proof that the original worker cannot resume.

A threshold greater than 400 seconds would exceed the documented hosted Edge worker wall-clock limit, but it still would not, by itself, prove that an already-dispatched external Auth HTTP request cannot finish after the Edge worker is terminated or its client connection is interrupted. The reviewed limits documentation specifies Edge worker limits, not a hard maximum execution time or cancellation guarantee for the downstream Auth service.

### Stronger safety rule

Do not automatically perform a second, potentially conflicting Auth write solely because a lock is old.

The lock protocol should persist the external-call phase (at minimum: acquired / Auth request may have been dispatched / Auth response observed / DB transition committed). If a process dies after an Auth request may have been dispatched but before its result is durably recorded, classify the Auth outcome as **indeterminate**. Read-after-write verification is necessary but not sufficient to prove that an earlier request cannot still complete later.

For an indeterminate external request, keep the target locked and require an explicit reconciliation procedure that does not issue a competing Auth write until the prior request's completion/cancellation is established by evidence. If the Auth API provides no way to establish that fact, do not claim automatic recovery is safe; preserve the lock and escalate for manual/provider-assisted resolution. A database generation token fences stale database mutations, not already-dispatched Auth requests.

### Updated evidence status

- **Official platform limit checked:** maximum Edge worker wall-clock is plan-dependent (150s Free / 400s Pro+); request idle timeout 150s.
- **Not established:** downstream Auth request cancellation/completion bound after worker termination.
- **Design conclusion:** neither 180 seconds nor a guessed 450-second timeout is sufficient evidence for safe automatic takeover of every stale operation.
- **NOT RUN:** delayed/late Auth completion fault-injection and concurrent recovery tests.



## RC Edge Function call-order review — 30 Dec 2026

A direct source read of `supabase/functions/moderate-user/index.ts` at RC head `757a3dc3da219ccbbfa71fdd467ec53576e1d7b0` confirms the following order. This is source inspection, not an executed fault-injection test.

### Normal moderation request

1. Verify the caller JWT with `auth.getUser(token)`, then check the caller's `admin_users` membership.
2. Query `user_moderation_events` for the operation ID before acquiring a lock. If a matching target/action event exists, return its details as `ok: true, idempotent: true` immediately. The branch does not query the matching operation-lock row.
3. Acquire the durable per-target lock through `acquire_user_moderation_lock`.
4. Read the target Auth user and capture the previous `banned_until`.
5. Dispatch `auth.admin.updateUserById(...)` to apply the requested Auth ban state.
6. If Auth reports success, call `apply_user_moderation(...)` to commit the database transition/event.
7. Release the lock. If release fails, attempt to mark the operation for reconciliation.

The Auth request is therefore an external side effect before the database event commits. A crash or lost response after step 5 can leave the Auth result uncertain while the database event is absent. A crash after step 6 can leave a committed event and surviving lock; the current early idempotent return can conceal that surviving lock on retry.

### Recovery request

1. Verify the admin and require `confirm_no_active_request === true` from the request body.
2. Call `begin_user_moderation_reconciliation` to claim the lock.
3. Read the current database moderation state.
4. Dispatch another `auth.admin.updateUserById(...)` to set Auth to the state derived from the database.
5. Read Auth with `getUserById` and compare the observed ban expiry with the desired state.
6. Write the reconciliation audit record, then call `finish_user_moderation_reconciliation` to delete the lock.

The client-supplied confirmation is not independent proof that the original worker or its already-dispatched Auth request has stopped. The recovery path currently issues a new Auth write after claiming the database lock. Database fencing would prevent a stale original worker from committing a later database transition, but would not cancel or order an Auth request already dispatched by that worker. Consequently, even a recovery read-after-write match cannot prove that a delayed earlier Auth write will not subsequently overwrite it.

### Required source and fault-injection assertions before implementation

- An idempotent retry with a committed matching event must also inspect the exact target/operation lock. If the lock remains, return an explicit committed-but-cleanup-pending result and expose the operation ID; do not report unqualified full completion.
- A recovery claim must not authorize a second Auth write while the original request's external outcome is indeterminate. The state machine must represent this indeterminate phase explicitly and preserve the lock.
- A normal worker that resumes after recovery takeover must fail every database state mutation using its stale generation, including mark, release, and apply.
- A recovery worker from an earlier generation must fail audit and finish after a later recovery claim.
- Inject termination/lost responses immediately before dispatch, after dispatch but before Auth response, after Auth response but before durable phase update, after DB commit but before response, and after audit but before lock finalization.
- Delay the original Auth request until after the recovery path's read-after-write verification; verify that the system does not release the lock or claim convergence while the late write can still apply.
- Exercise duplicate operation ID with same target/action, conflicting target/action, and a different operation lock for the same target.
- Test both a normal HTTP error response and a transport-level ambiguous outcome; do not treat them as equivalent.

**Implementation gate:** do not add a timeout-only recovery path or allow automatic competing Auth writes unless a documented Auth-side completion/cancellation guarantee or an independently enforceable serialization mechanism is demonstrated. If no such guarantee exists, manual/provider-assisted resolution is the safe fallback. This is a design constraint, not a claim that the current Auth API provides such a mechanism.

### Evidence status

- **Source-verified:** normal and recovery call ordering above, including Auth-before-DB for normal actions and a new Auth write during recovery.
- **Source-verified:** matching committed-event retry returns before checking operation locks.
- **NOT RUN:** no delayed-Auth fault injection, worker-crash simulation, or concurrent recovery test was executed.
- **Not implemented:** no Edge Function, migration, RPC, hosted project, Auth state, or deployment was changed by this review.


## Runtime safeguard update — 30 Dec 2026

The `moderate-user` Edge Function no longer accepts an `action: "reconcile"` request. The previous recovery path treated a caller-supplied `confirm_no_active_request: true` value as sufficient to begin a second Supabase Auth write. That value is only an assertion by the caller; it cannot establish that an earlier Auth HTTP request was cancelled or can no longer complete.

Until Supabase Auth provides a verifiable completion/cancellation boundary for a potentially dispatched request, an unresolved operation lock must remain in place and be escalated for manual/provider-assisted investigation. The Edge Function now accepts only `suspend`, `ban`, and `restore` actions. The lock-list endpoint remains read-only. This is an intentional availability trade-off to prevent a second conflicting Auth write; it does not resolve existing locks automatically.


## Admin UI: unresolved operation visibility and operator handling — 30 Dec 2026

The admin dashboard exposes the durable operation-lock list as a **read-only** operational view:

- A dashboard-wide alert appears when lock status cannot be loaded or one or more unresolved locks exist. It links administrators to the Users tab and offers a read-only refresh.
- The Users tab shows each lock's action, state, target user ID, operation ID, original administrator, acquisition/update timestamps, and last recorded error. The current lock-list response does not expose a recovery-administrator field, so the UI does not infer or display one.
- A failed lock-list request leaves the lock snapshot untrusted and blocks new suspend/ban/restore actions. A visible lock for the target also blocks a new action before the confirmation prompt.
- Ambiguous Edge Function failures refresh the lock list, retain the original operation identity, and show the operation ID. The browser does not offer a reconciliation button or dispatch a second Auth write.
- The list endpoint verifies administrator membership before returning lock records. It does not mutate locks or moderation state.

**Operator rule:** treat every displayed lock as unresolved, including an old in_progress lock or a committed event whose lock cleanup remains pending. Record the target ID, operation ID, action, state, timestamps, and last error for investigation. Do not start another action, generate a new operation ID, or infer that an Auth request stopped from the lock age or a matching current Auth read. Keep the lock in place until the original request's completion/cancellation can be established through an authoritative mechanism; otherwise escalate for manual/provider-assisted resolution.

**Evidence boundary:** this section documents source-level UI and Edge Function behavior plus regression contracts. It does not claim an authenticated browser session was used to exercise the dashboard against a live project, nor that any unresolved live lock has been resolved. No hosted database, Auth, Storage, or deployment change is authorized by this UI.
