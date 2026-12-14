# Step 2 — Seller trust moderation implementation

**Status:** Implemented on PR #16; initial moderation and cross-system lock versions are on staging. The expired-suspension recovery migration is branch-only and awaits staging approval/validation.  
**Branch:** `feat/seller-trust-moderation`  
**Production changes:** None.  
**Staging:** Original migration and durable operation-lock migration applied; `moderate-user` deployed with `verify_jwt=true` and is ACTIVE (version 2).

## 1. Live read-only preflight

On 2026-12-10, the exact SELECT-only query at
`supabase/verify-moderation-live-catalog.readonly.sql` was executed against
the GoMarket production Supabase project after explicit user authorization.
The original multi-statement execution returned only the final statement's
result through the connector, so the eight SELECT statements were then run
individually. Additional focused SELECTs were used to make the key catalog
results unambiguous.

### Verified live schema

- `public.user_moderation` columns include:
  `user_id`, `status`, `suspended_until`, `reason`, `updated_by`,
  `updated_at`.
- `user_moderation_status_check` currently permits only
  `suspended` and `permanently_banned`; it does **not** permit `active`.
- `user_moderation_expiry_check` requires a non-NULL expiry for suspended
  users and NULL expiry for permanently banned users.
- `user_moderation` has a primary key on `user_id`.
- `listing_reports.reason` currently permits
  `scam`, `counterfeit`, `prohibited_item`, `misleading`, `duplicate`,
  `wrong_category`, and `other`; harassment is not yet permitted.
- `user_reports.reason` is free text with a 3–1000 character constraint.
  No enum migration is needed for user-report reason labels.
- `admin_audit_logs.action` already permits
  `account_suspended`, `account_banned`, and `account_restored`.
- Existing report queue indexes do not include the requested composite
  `(status, created_at)` indexes.
- Existing listing indexes include `listings_status_created_at_idx` and
  `listings_user_created_idx`.

### Verified live security configuration

- RLS is enabled on `listings`, `user_moderation`, `listing_reports`,
  `user_reports`, and `admin_users`; `relforcerowsecurity` is false.
- Listing INSERT policy checks that `user_id = auth.uid()`, but does not
  check moderation status.
- Owner UPDATE policy checks ownership in USING and WITH CHECK, but does not
  check moderation status.
- Public listing SELECT policy restricts visibility to active, unexpired
  listings (or listings with NULL expiry).
- `user_moderation` has an admin-only SELECT policy.
- No live listing trigger that checks user moderation status was returned.
- Existing listing triggers include rate limiting, expiry refresh, updated-at,
  and listing risk scanning. The migration adds a separate activation guard.

### Live aggregate data

- `listings`: 5 rows with status `active`.
- No grouped rows were returned for `user_moderation`, `listing_reports`,
  or `user_reports`; the moderation and report queues were empty at the time
  of the read-only query.
- No records were changed by the preflight.

The live catalog confirms that the existing listing RLS policies do not
provide suspension enforcement. The migration therefore adds a database
trigger as a second line of defence, in addition to the existing owner RLS
policies.

### Staging read-only preflight — 2026-12-10

The staging project was inspected using SELECT-only catalog and count queries.
No staging schema or data was changed.

- The same moderation/report/listing tables and expected columns exist.
- The same status and expiry constraints exist on `user_moderation`.
- `user_moderation.reason` is currently NOT NULL; the migration intentionally
  relaxes this so restored `active` rows can clear the reason.
- The same listing report reason CHECK excludes `harassment`.
- Listing INSERT and owner UPDATE policies still check ownership only and do
  not check moderation status.
- No suspension-activation trigger is currently present.
- The `private` schema, `auth.users`, and required tables exist.
- Staging has zero listings, zero listing reports, zero user reports, and zero
  moderation rows. It is clean but does not provide representative data for
  snapshot/restore testing.
- No Edge Functions are currently deployed to staging.

Supabase staging advisors also report pre-existing issues:
- Four exposed `SECURITY DEFINER` functions callable by anon/authenticated:
  `handle_new_user()`, `rls_auto_enable()`,
  `sync_profile_phone_verification()`, and
  `sync_seller_identity_verification()`.
- One private table with RLS enabled and no policies
  (`private.rate_limit_events`).
- Several unrelated performance lints, including unindexed foreign keys and
  multiple permissive policies.

These advisor findings predate this moderation migration and are not being
changed as part of PR #16. They should be triaged separately.

### Staging migration and Edge Function deployment — 2026-12-10

After user approval, the migration was first executed inside a transaction that
was rolled back as a syntax/DDL preflight. It then applied successfully to the
staging project `xrkcbyohxnhbafqgrkfa`. No production SQL was executed.

Post-apply checks confirmed:
- Both moderation history/snapshot tables and both RPC functions exist.
- `user_moderation_status_check` now permits `active`,
  `suspended`, and `permanently_banned`.
- The listing activation guard trigger is installed.
- Anonymous and authenticated roles cannot execute either privileged RPC;
  `service_role` can.
- History tables have RLS enabled; authenticated reads are subject to the
  admin-only policies. Direct service-role INSERT is not granted.
- Report queue indexes and moderation FK indexes exist.
- Staging still has zero listings, moderation rows, events, and snapshots.

The `moderate-user` Edge Function was deployed to staging only, with
`verify_jwt=true`. The durable-lock update is ACTIVE (version 2). Post-apply
catalog checks confirm the lock table, RLS, acquire/release/reconciliation
functions, and guarded wrapper exist. They also confirm service role can
execute the wrapper but cannot execute the renamed underlying transition;
anon/authenticated cannot execute the acquire function. The authenticated
request flows remain untested because staging has no test admin or target
accounts and the connected tools do not expose a function invocation action.

**Runtime limitation:** The connected Supabase tools can deploy and retrieve
the function, but do not provide a function invocation action. No staging
admin/test user was created, so the authenticated `list`, suspend, ban, and
restore request flows have not yet been exercised end-to-end. Treat the
function as deployed/compiled, not fully behavior-tested.

### Additional retry-safety correction

The Edge Function now checks for an already committed operation ID before
calling Supabase Auth. This prevents a sequential retry of a successful
temporary suspension from extending the Auth ban beyond the original
database expiry. The transactional RPC still enforces the unique successful
operation ID as the final idempotency guard.

## 2. Files prepared in this PR

### Moderation migrations through `20261213000000_moderation_lock_recovery.sql`

Review-only migration draft that:

1. Adds `harassment` to the listing-report reason constraint.
2. Adds `(status, created_at DESC)` indexes for listing and user report queues.
3. Creates append-only `user_moderation_events`.
4. Creates per-event `user_moderation_listing_snapshots`.
5. Extends `user_moderation` to support explicit `active` state and a
   `current_event_id` pointer; restore no longer deletes the current-state row.
6. Restricts history-table access and makes event history immutable to API roles.
7. Adds a trigger that blocks active listing creation/reactivation while the
   seller is currently suspended or permanently banned.
8. Adds service-role-only RPCs for transactional state changes and failure
   event recording.
9. Adds a durable per-target lock spanning Auth and database changes, plus a
   guarded RPC wrapper that requires the exact operation lock.
9. Adds a durable per-target operation lock and wraps the transactional RPC
   so only the matching locked operation can change moderation state.
10. Allows a new suspension after expiry and carries unresolved prior listing
    snapshots forward, while also pausing listings created after expiry.
11. Preserves original listing edit timestamps for inherited snapshots so
    previously modified listings remain ineligible for automatic restoration.
12. Adds an index for the operation-lock admin foreign key.
13. Adds an explicit recovery state and service-role-only RPCs to list, claim,
    and finish a stuck moderation-lock recovery.
14. Row-locks the operation during the database transition so recovery cannot
    claim it while that transaction is in progress.

**Staging only:** The first two migrations have been applied to staging and
verified. The third and fourth migrations (`20261212000000_expired_suspension_recovery.sql`
and `20261213000000_moderation_lock_recovery.sql`) are branch-only and have
not been applied to staging or production.
Do not apply it to production until code review and authenticated runtime
validation are complete.

### `supabase/functions/moderate-user/index.ts`

Version-controlled replacement for the currently deployed v2 function; the branch adds lock listing and explicit reconciliation.

It:
- Verifies the bearer JWT with Supabase Auth.
- Checks the caller against `admin_users`.
- Prevents self-moderation and moderation of another admin.
- Validates target IDs, operation IDs, reasons, and allowed suspension periods.
- Keeps the service-role key server-side.
- Uses the restricted database RPC for moderation state changes.
- Preserves the current moderation row on restore.
- Acquires a durable per-target database lock before changing Supabase Auth.
- Holds that lock across the Auth request and transactional database RPC.
- Releases the lock only after confirmed success or successful compensation.
- Retains the lock for manual reconciliation after ambiguous transport
  failures, failed compensation, or unexpected function errors.
- Records failed operations for later reconciliation.
- Lists active/stuck operation locks for administrators.
- Requires explicit confirmation that the original Edge Function invocation
  has stopped before beginning recovery.
- Reconciles Auth to the database's current moderation state, verifies the Auth
  result, writes an admin audit record, and only then clears the exact lock.
- Returns paused, restored, and skipped listing counts.
- Retains the existing `action: "list"` interface used by the admin dashboard.

The Edge Function has been deployed to staging only after the initial and
operation-lock migrations were applied. Supabase reports it ACTIVE (version 2);
authenticated request flows remain untested.

### Frontend and tests

- `src/AdminDashboard.jsx`: includes a UUID operation ID with moderation
  requests so retries can be idempotent.
- `src/ReportListing.jsx`: stores harassment as its own report reason rather
  than mapping it to `other`.
- `src/lib/seller-trust-utils.js`: prevents suspension of a permanently
  banned account and permits the reversible restore transition from permanent
  ban state.
- `tests/seller-trust.test.js`: adds permanent-ban transition coverage.

## 3. Data model and safety properties

### Current state

`user_moderation` remains one row per user. Supported states are:

- `active`
- `suspended`
- `permanently_banned`

Restoration sets the row to `active`, clears the expiry and current event
pointer, and records who performed the action. It does not delete the row.

### Append-only events

`user_moderation_events` records suspension, restoration, ban, and failed
operation events. Each successful request has a unique operation ID. A restore
event references the exact suspension/ban event it reverses.

### Exact listing snapshots

Listings active when a suspension/ban is applied are captured and hidden.
When a temporary suspension expires and the seller is suspended or banned
again, unresolved snapshots from the prior event are copied to the new event;
newly active listings are captured too. The old snapshot's original edit
baseline is preserved.

Restoration is restricted to snapshots for the current moderation event. A
listing is restored only if:
- It still belongs to the same seller.
- It is still hidden.
- Its `updated_at` still matches the value recorded when moderation hid it.
- It has not expired.

This avoids restoring listings the seller subsequently changed, sold, or
otherwise modified. Skipped snapshots are marked with a reason and included
in the response count. The system does not bulk-restore every hidden listing.

### Database enforcement

The activation trigger uses the same per-user advisory lock as the moderation
RPC. It blocks active listing inserts/updates while the account is suspended
and the suspension has not expired, or while permanently banned. Expired
temporary suspensions no longer block new activity, but listings hidden by the
previous suspension remain hidden until an explicit restore operation.

## 4. Auth and database consistency

Supabase Auth ban/unban calls cannot be part of a Postgres transaction. The
new additive migration introduces a durable, non-expiring lock row keyed by
target user. The Edge Function acquires it before calling Auth and holds it
through the database transition. The public moderation RPC is wrapped so it
rejects calls without the exact matching lock (admin, target, action, and
operation ID). Only the wrapper is executable by service role; the renamed
underlying transition is not directly executable by API roles.

The lock is intentionally fail-closed rather than lease-expiring. If the
function crashes or a network result is ambiguous, a later request cannot
race a stale operation. The row is marked `needs_reconciliation` where
possible and remains until an operator verifies the Auth ban expiry against
the `user_moderation` state and resolves it. This trades temporary moderation
availability for consistency. Confirmed failures with successful compensation
and failure logging release the lock. A database transport failure without a
definitive Postgres error code does not trigger blind Auth compensation; it
retains the lock for review.

The RPCs live in the exposed `public` schema so the Edge Function can invoke
them through Supabase PostgREST. They independently check the supplied admin
ID against `admin_users`. Only `service_role` receives EXECUTE; browser roles
cannot call them. Their table writes run under the SECURITY DEFINER owner.

## 5. Manual moderation-lock recovery procedure

1. Open Admin Dashboard → Users and locate the stuck operation.
2. Inspect Supabase Edge Function logs and verify the original invocation has
   fully terminated; do not use recovery while it may still be running.
3. Confirm the target user ID and exact operation ID shown in the dashboard.
4. Confirm recovery. The server atomically moves the lock to `reconciling`;
   the normal moderation RPC row-lock prevents recovery from overtaking a
   database transition already in progress.
5. The Edge Function reads `user_moderation` as the source of truth, sets the
   Auth ban/unban to match active, unexpired suspended, or permanently banned
   state, reads Auth again to verify the result, writes an audit record, and
   deletes only the matching `reconciling` lock.
6. If any read, Auth update, verification, audit write, or lock release fails,
   the lock remains (or returns to `needs_reconciliation`) and another review
   is required. There is no force-delete or automatic timeout path.

**Important:** A database cannot prove that a remote Edge Function HTTP request
has stopped. The explicit administrator confirmation is therefore mandatory;
never recover a lock merely because it looks old.

## 6. Remaining review and validation items before production

1. Review the expired-suspension and lock-recovery migrations and run their staging preflight.
2. Invoke the staging function with an authenticated admin and test target account.
3. Verify PostgREST RPC invocation with the service role in the deployed Edge Function.
4. Test the Auth compensation path, including a previously banned account.
5. Test repeated operation IDs and mismatched operation reuse.
6. Test active, seller-hidden, sold, expired, and modified listing snapshots, including a second suspension and a ban after temporary suspension expiry.
7. Test concurrent listing creation against a suspension operation.
8. Verify the audit log and append-only event stream.
9. Confirm the deployed Edge Function environment contains `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`.

## 7. Code-review finding and branch mitigation

The original review identified a race because Auth updates occurred before
the database-only advisory lock. PR #16 now contains an additive migration
and Edge Function change that serialize each target across both systems with
a durable non-expiring lock. The transactional RPC also verifies the exact
lock before applying a state transition.

The durable-lock mitigation is applied to staging and catalog/grant checks
passed, but authenticated concurrent-action tests remain outstanding. The
expired-suspension recovery migration is branch-only and has not been applied
to staging. Stale locks intentionally block further moderation until manual
reconciliation; this is a fail-closed recovery path, not an automatic lease
timeout.

## 8. Additional Supabase function ACL hardening

The staging security advisor identified four existing SECURITY DEFINER trigger
functions with inherited anon/authenticated execute grants:
`handle_new_user()`, `rls_auto_enable()`,
`sync_profile_phone_verification()`, and
`sync_seller_identity_verification()`.

The recovery migration revokes direct SQL/API execution from PUBLIC,
`anon`, `authenticated`, and `service_role` for these trigger-only
entry points. Their existing triggers/event trigger remain the intended callers.
The migration also explicitly restricts the new recovery marker RPC to
`service_role`; it must not be exposed as a public RPC.

Staging advisor findings for `private.rate_limit_events` and
`public.user_moderation_operation_locks` having RLS enabled without policies
are intentional fail-closed configurations: the former is accessed through
privileged server-side code, and the latter is accessed through service-role
RPCs only. Do not add permissive browser policies just to silence the lint.
## 9. Atomic admin listing moderation

The admin dashboard previously updated a listing and then inserted its audit
row as a separate browser request. A failed audit insert could therefore leave
a completed hide/restore action without a corresponding audit event.

The new branch-only migration `20261213020100_atomic_admin_listing_moderation.sql`
adds `admin_moderate_listing(uuid,text)`. It derives the actor from `auth.uid()`,
checks `admin_users`, locks the target listing, permits only active→hidden or
unexpired hidden→active transitions, applies the moderation marker, and inserts
the audit row in the same transaction. The dashboard now uses this RPC and
sends the seller notification separately; a notification failure does not
roll back or misrepresent the already-committed moderation/audit transaction.
The RPC is executable by authenticated callers only and independently checks
admin membership. It does not accept an admin ID from the browser.

Regression contract coverage checks the authorization, row lock, expiry guard,
transactional audit insertion, and dashboard RPC usage. The migration is
branch-only and has not been applied to staging or production.
## 10. Atomic admin report and risk review

The admin dashboard previously updated user reports, listing reports, and
listing risk flags in one browser request, then inserted the corresponding
audit event in another. This allowed a moderation decision to commit without
its audit trail if the second request failed.

The branch-only migration `20261213020200_atomic_admin_report_review.sql` adds
three authenticated RPCs. Each derives the actor from `auth.uid()`, verifies
admin membership, row-locks the report/flag, validates the requested status,
updates the review record, and inserts its audit event in one transaction.
The risk-flag RPC also sets reviewer identity/time server-side and bounds
the optional internal note. The Admin Dashboard now calls these RPCs rather
than directly updating the review tables or inserting audit rows.

Regression contract coverage checks all three RPCs, row locks, audit inserts,
permissions, and frontend use. The migration remains branch-only and has not
been applied to staging or production.
## 11. Administrator allowlist protection

Read-only inspection of staging found `admin_users` had broad table-level
privileges granted to `anon` and `authenticated`, even though RLS currently
exposes only a self-read policy. The absence of write policies prevented
browser writes through RLS, but the grants were broader than necessary.

The branch-only migration `20261213020300_admin_users_acl_hardening.sql`
revokes all table privileges from `PUBLIC`, `anon`, and `authenticated`,
then grants authenticated users SELECT only. The SELECT policy remains
restricted to `user_id = auth.uid()`. Administrator provisioning and
revocation must be performed by a trusted database operator, not by a
browser client. No application-side admin-promotion flow was found in the
reviewed branch files.

Regression contract coverage checks the grants and self-only policy. This
migration has not been applied to staging or production.
## 12. Atomic admin support-ticket updates

Support-ticket replies, resolve, and reopen actions previously updated the ticket
and wrote the audit event through separate browser requests. The branch-only
migration `20261213020400_atomic_admin_support_ticket.sql` adds
`admin_update_support_ticket(uuid,text,boolean,text)`. It derives the actor
from `auth.uid()`, verifies administrator membership, locks the ticket,
validates the status and reply length, and writes the ticket change plus audit
event in one transaction. The dashboard now uses this RPC; the reply text is
not copied into the audit log. The migration has not been applied to staging
or production.

Regression contract coverage checks authorization, row locking, reply bounds,
atomic audit insertion, browser-role grants, and dashboard RPC usage.

## 13. Atomic seller identity-verification decisions

Seller identity approval/rejection previously changed the request row and wrote
the audit event in separate browser requests. The branch-only migration
`20261213020500_atomic_admin_seller_verification.sql` adds
`admin_review_seller_verification(uuid,text,text)`. It derives the actor from
`auth.uid()`, verifies admin membership, locks the pending request, validates
the decision and note length, and commits the status/reviewer fields plus audit
event together. The dashboard uses this RPC. Private document deletion and the
seller notification remain separate post-decision actions; failures are shown
without misrepresenting the already-committed decision/audit event. The note
is bounded and the audit log does not store the document itself.

Regression contracts cover authorization, pending-state enforcement, row
locking, note bounds, atomic audit insertion, grants, and dashboard RPC use.
The migration remains branch-only and has not been deployed to staging or
production.

## 14. Atomic admin warning records

The dashboard's warning action previously inserted directly into the audit table
from the browser. The branch-only migration
`20261213060000_atomic_admin_warning_record.sql` adds
`admin_record_user_warning(uuid,text)`. It derives the admin identity from
`auth.uid()`, verifies the admin allowlist, locks the referenced user report,
bounds the optional internal note to 1,000 characters, and inserts the warning
audit event using the report's authoritative reported-user ID. The dashboard
uses this RPC and allows cancellation without recording anything. No automatic
user notification is sent. The migration has not been deployed to staging or
production.

## 15. Admin audit-log integrity

A read-only staging catalog inspection found that `admin_audit_logs` had
broad table-level grants to API roles, even though its RLS policies limited
normal authenticated access. The branch-only migration
`20261213070000_admin_audit_log_integrity.sql` removes direct INSERT/UPDATE/
DELETE/TRUNCATE privileges from browser and service API roles, retains
admin-filtered SELECT for the dashboard, removes the direct-insert policy,
and adds a database trigger rejecting row updates/deletes. Existing
`SECURITY DEFINER` moderation RPCs remain the trusted append path.

The dashboard's report-evidence access event now uses
`admin_record_report_evidence_view(uuid)`, which derives the actor from
`auth.uid()`, verifies admin membership, locks the report, and writes the
audit row. Regression contracts cover privileges, policy removal, append-only
guard, actor verification, and dashboard RPC usage. This migration has not
been applied to staging or production.

## 16. Seller verification access hardening

A read-only staging catalog inspection found that the seller verification
request table had broad API-role table grants, despite RLS restricting rows.
The branch-only migration `20261213080000_seller_verification_access_hardening.sql`
revokes broad privileges and grants authenticated users only SELECT and INSERT,
matching the seller submission/status view flows. Admin decisions remain on
the administrator-verified review RPC rather than direct table UPDATE.

After a reviewed document is successfully removed from private Storage, the
dashboard now calls `admin_clear_seller_verification_document(uuid,text)`.
The RPC verifies the current admin, locks the request, checks its reviewed
status and expected path, clears the stale path, and records the cleanup in
the audit log. The migration has not been applied to staging or production.
Regression contracts cover grants, row locking, admin verification, path
matching, audit logging, and removal of direct dashboard table updates.

## 17. Service-role reconciliation audit path

The audit-log grant tightening also required changing the moderation Edge
Function: its reconciliation path previously inserted directly into
`admin_audit_logs` with the service-role client. The branch-only migration
`20261213090000_service_moderation_audit_rpc.sql` adds a narrow service-role
RPC that verifies the administrator grant and the matching lock in
`reconciling` state before appending the audit record. The Edge Function now
uses that RPC; it no longer writes directly to the audit table. Regression
contracts assert the state check, restricted execute grant, and absence of
direct audit inserts. This migration and Edge Function change are not deployed.

## 18. Public profile data and Auth lifecycle hardening

A read-only staging catalog review found broad table-level API grants on
`profiles`, allowing more operations and columns than the UI needs. The
branch-only migration `20261213100000_profile_column_privilege_hardening.sql`
revokes those grants and allows public profile reads only for the fields the
website displays, while authenticated users can update only display name,
avatar, bio, and location. Verification flags remain readable for the public
badges but cannot be edited by browser clients. Direct profile INSERT is
removed from the API.

The same inspection found the trusted `handle_new_user()` function but no
trigger attached to `auth.users`. The migration restores profile creation
on signup and adds Auth-driven email/phone verification synchronization
triggers. Existing profile verification flags are reconciled against Auth
confirmation timestamps. The staging catalog showed no users missing profile
rows at inspection time. This migration is branch-only and has not been
applied to staging or production. Regression contracts cover grants and
trigger wiring.

## 19. Explicit safety boundary

The production preflight was SELECT-only and did not modify data. The first
two migrations and Edge Function v2 are deployed to staging only; the third
and fourth migrations and the newer Edge Function source remain branch-only. Authenticated runtime flows remain untested. No production migration, function deployment,
or data write has been performed. PR #16 remains draft and unmerged. PR #12,
PR #15, and `main` were not modified by this work.


## 20. Chat and report API privilege hardening

A read-only staging catalog review found broad table-level grants on the
conversation, message, reaction, and report tables, including grants to the
anonymous API role. RLS already denied anonymous access to the private rows,
but the grants were wider than the application needs. The branch-only
migration `20261213110000_chat_report_api_privilege_hardening.sql` removes
those broad grants and gives authenticated clients only the operations used
by the website.

Message INSERT is limited to the fields used by text, photo, and voice sends;
message UPDATE is limited to `read_at`, with the existing trigger protecting
immutable message content. Reactions can be read, inserted, and deleted, but
not updated. Reporters and admins retain SELECT through existing RLS policies;
report submission is column-limited. Direct report UPDATE policies are removed
because admin decisions already use the atomic, audited report RPCs.

The migration is branch-only and has not been applied to staging or production.
Regression contracts cover anonymous-role revocations, narrow chat grants,
read-status-only message updates, and removal of direct report updates.


## Current-main consolidation — PR #149 (2026-12-15)

The integration candidate is now the Draft PR:
https://github.com/abdulkareem39582-dotcom/GoMarket/pull/149

It is based on current `main` (base SHA `50fcdfbf37dae220245ac72f8f33342d0b0ab670`) and selectively ports moderation handlers rather than replacing the newer Admin Dashboard, Messages, or Seller Profile files wholesale. The current-main CSV exports, marketplace analytics, service-payment reconciliation/review notes, seller follows, chat themes/audio, and keyboard accessibility are retained.

### Staging migration ledger cross-check

A read-only `list_migrations` check against staging on 2026-12-15 shows that the following moderation work is already represented in staging history: initial moderation/operation-lock setup, expired-suspension recovery, lock recovery, atomic admin listing/report/support/verification/warning RPCs, audit-log integrity, seller-verification access hardening, service moderation audit RPC, profile/chat report privilege hardening, and admin direct-write hardening.

The two new follow-up migrations below are **not** in staging history and remain unapplied:
- `20261213120000_admin_audit_reconciliation_action.sql`
- `20261213130000_require_stale_moderation_lock_for_recovery.sql`

This ledger comparison is informational only; no migration or function deployment was performed. Before any rollout, compare exact migration SQL and live catalog definitions, because normalized migration history names do not prove that every branch file matches the applied SQL.

### CI on the consolidated branch

The first test run found a regression-test source reference pointing at the operation-lock migration instead of the expired-suspension recovery migration. The test was corrected to inspect `recoveryMigrationSource`. A fresh CI run is in progress; the current-main web build has passed, while CI and Android debug build are still running. Authenticated moderation flows still require a real staging two-account/admin runtime test.
