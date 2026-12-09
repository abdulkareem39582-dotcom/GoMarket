# Step 2 — Seller trust moderation implementation

**Status:** Implemented on PR #16; staging deployment completed, awaiting authenticated runtime validation and review.  
**Branch:** `feat/seller-trust-moderation`  
**Production changes:** None.  
**Staging:** Migration applied; `moderate-user` deployed with `verify_jwt=true` and is ACTIVE.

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
`verify_jwt=true`. Supabase reports it as `ACTIVE` (version 1), and
`get_edge_function` confirms the deployed source matches the PR branch
content.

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

### `supabase/migrations/20261210000000_seller_trust_moderation.sql`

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

**Staging only:** This migration has been applied successfully to the staging
project and its catalog, constraints, trigger, grants, RLS, and indexes were
checked after application. Do not apply it to production until code review and
authenticated runtime validation are complete.

### `supabase/functions/moderate-user/index.ts`

Version-controlled replacement for the currently deployed v2 function.

It:
- Verifies the bearer JWT with Supabase Auth.
- Checks the caller against `admin_users`.
- Prevents self-moderation and moderation of another admin.
- Validates target IDs, operation IDs, reasons, and allowed suspension periods.
- Keeps the service-role key server-side.
- Uses the restricted database RPC for moderation state changes.
- Preserves the current moderation row on restore.
- Calls Auth and Postgres in a staged sequence, restoring the prior Auth ban
  state if the database transition fails.
- Records failed operations for later reconciliation.
- Returns paused, restored, and skipped listing counts.
- Retains the existing `action: "list"` interface used by the admin dashboard.

The Edge Function has been deployed to staging only after the migration was
applied. Supabase reports it ACTIVE (version 1); authenticated request flows
remain untested.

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

Only listings that were active when a suspension/ban is applied are captured.
The database transition then hides only those listing IDs.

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
Edge Function therefore:

1. Verifies the admin and target.
2. Captures the target's previous Auth ban expiry.
3. Applies the requested Auth ban/unban.
4. Calls the transactional database RPC.
5. If the database transition fails, attempts to restore the previous Auth
   ban state and records an operation-failure event.
6. Returns an explicit manual-reconciliation warning if compensation or
   failure recording cannot be completed.

The RPCs live in the exposed `public` schema so the Edge Function can invoke
them through Supabase PostgREST. They independently check the supplied admin
ID against `admin_users`. Only `service_role` receives EXECUTE; browser roles
cannot call them. Their table writes run under the SECURITY DEFINER owner.

## 5. Remaining review and validation items before production

1. Complete code review of the SQL migration and Edge Function against the exact branch.
2. Invoke the staging function with an authenticated admin and test target account.
3. Verify PostgREST RPC invocation with the service role in the deployed Edge Function.
4. Test the Auth compensation path, including a previously banned account.
5. Test repeated operation IDs and mismatched operation reuse.
6. Test active, seller-hidden, sold, expired, and modified listing snapshots.
7. Test concurrent listing creation against a suspension operation.
8. Verify the audit log and append-only event stream.
9. Confirm the deployed Edge Function environment contains `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`.

## 6. Code-review finding — Auth/database concurrency (blocking)

A concurrency gap remains in the current Edge Function orchestration. It calls
Supabase Auth before entering the database RPC, while the per-target advisory
lock exists only inside the database transaction. Two different operations
for the same target can therefore update Auth in one order and acquire the
database lock in another order.

For example, a suspension and a restoration can interleave such that the
database ends in the suspended state while the later Auth call has removed
the ban (or the reverse). The existing Auth compensation path does not
serialize the external Auth calls with the database state transition.

**Do not promote this implementation to production yet.** A follow-up change
must coordinate moderation operations per target across the Auth and database
steps, with durable operation ownership/lease or an equivalent serialized
workflow. It must also handle abandoned/in-progress operations and retries
without allowing a stale request to overwrite a newer moderation decision.
Add regression coverage for concurrent suspend/restore and suspend/ban
requests, plus compensation failures. The database-only advisory lock is not
sufficient for this cross-system sequence.

## 7. Explicit safety boundary

The production preflight was SELECT-only and did not modify data. The
migration and Edge Function are deployed to staging only; authenticated
runtime flows remain untested. No production migration, function deployment,
or data write has been performed. PR #16 remains draft and unmerged. PR #12,
PR #15, and `main` were not modified by this work.
