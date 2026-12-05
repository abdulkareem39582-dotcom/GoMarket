# Step 2 — Moderation schema and Edge Function design (review only)

Status: DESIGN ONLY. This file is not a migration and must not be pasted into SQL Editor yet. No Supabase project, Edge Function, production data, or deployment was changed while preparing it.

## 1. What the repository baseline currently says

Reviewed on `feat/seller-trust-moderation`:

- `listing_reports.reason` has a CHECK constraint allowing `scam`, `counterfeit`, `prohibited_item`, `misleading`, `duplicate`, `wrong_category`, and `other`. It does not yet allow `harassment`.
- `user_reports.reason` is free text with a 3–1000 character constraint; there is no enum/check list to extend. The current UI's reason keys can be stored directly, preferably with a separate optional detail field in a future migration if user-entered context is needed.
- Production baseline has `user_moderation` as a current-state table with `status` restricted to `suspended` / `permanently_banned`, `suspended_until`, `reason`, `updated_by`, and `updated_at`.
- Production listings use `status` values `active`, `sold`, and `hidden`. Seller-paused ads also use `hidden`, so restoration must never select all hidden rows.
- Existing `admin_audit_logs` is append-oriented and already has `account_suspended`, `account_banned`, and `account_restored` action values. However it is a general audit log, not a complete per-suspension listing snapshot.
- The current `moderate-user` Edge Function verifies the bearer JWT with `auth.getUser`, checks `admin_users`, uses the service-role key server-side, bans/unbans through Supabase Auth, upserts `user_moderation`, and currently deletes that row on restore. It updates Auth and Postgres in separate requests, so those operations are not one atomic transaction.

Important: this is based on checked-in schema/baseline files and the deployed Edge Function source previously inspected. Before applying any SQL, compare the live catalog and deployed function version against this baseline; do not assume the checked-in baseline is a perfect live-schema dump.

## 2. Target data model

Keep three concepts distinct:

1. `user_moderation`: one current-state row per user. Restore changes this row to `active`; it never deletes it.
2. `user_moderation_events`: append-only events (`suspend`, `restore`, `ban`, `unban`, and operational failure events). A restore points back to the exact suspension event.
3. `user_moderation_listing_snapshots`: the exact listings automatically hidden by one suspension event. Only rows that were `active` at suspension time are captured. Seller-hidden, sold, expired, or otherwise non-active rows are not captured.

The snapshot table records `previous_status` and `restored_at`. It is not a general listing-state backup; it is a narrow restoration allow-list.

### Proposed SQL migration (review draft only)

The following SQL is intentionally a design draft. It assumes the production baseline columns listed above; verify constraints, FK names, privileges, and RLS policies on the actual project before turning it into a numbered migration.

```sql
begin;

-- A. Listing report reason. Existing values remain valid.
alter table public.listing_reports
  drop constraint if exists listing_reports_reason_check;
alter table public.listing_reports
  add constraint listing_reports_reason_check
  check (reason = any (array[
    'scam','counterfeit','prohibited_item','misleading',
    'duplicate','wrong_category','harassment','other'
  ]::text[]));

-- B. User reports already accept free text (3..1000 chars), so no enum
-- constraint is required. Keep the reason key as a bounded text value.
-- Optional detail text can be added later only if product needs it:
-- alter table public.user_reports
--   add column if not exists details text not null default ''
--   check (char_length(details) <= 1000);

-- C. Queue indexes support the admin moderation queue.
create index if not exists listing_reports_status_created_idx
  on public.listing_reports (status, created_at desc);
create index if not exists user_reports_status_created_idx
  on public.user_reports (status, created_at desc);

-- D. Current state persists after restore.
alter table public.user_moderation
  drop constraint if exists user_moderation_status_check;
alter table public.user_moderation
  add constraint user_moderation_status_check
  check (status in ('active','suspended','permanently_banned'));

alter table public.user_moderation
  alter column reason drop not null;

-- Existing rows represent currently restricted users, so keep them as-is.
-- New/previously restored users can have an explicit active row.
-- Existing suspended_until CHECK must be replaced to support active rows.
alter table public.user_moderation
  drop constraint if exists user_moderation_expiry_check;
alter table public.user_moderation
  add constraint user_moderation_expiry_check
  check (
    (status = 'suspended' and suspended_until is not null)
    or (status in ('active','permanently_banned') and suspended_until is null)
  );

-- E. Append-only event stream. One row per admin action.
create table if not exists public.user_moderation_events (
  id uuid primary key default gen_random_uuid(),
  target_user_id uuid not null references auth.users(id) on delete restrict,
  admin_id uuid not null references auth.users(id) on delete restrict,
  action text not null check (action in (
    'suspend','restore','ban','unban',
    'suspend_failed','restore_failed'
  )),
  reason text,
  suspension_event_id uuid references public.user_moderation_events(id) on delete restrict,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  constraint moderation_restore_requires_suspension
    check (action not in ('restore','unban') or suspension_event_id is not null)
);
create index if not exists user_moderation_events_target_created_idx
  on public.user_moderation_events (target_user_id, created_at desc);
create index if not exists user_moderation_events_admin_created_idx
  on public.user_moderation_events (admin_id, created_at desc);

-- F. Exact allow-list of listing rows auto-hidden by a suspension.
create table if not exists public.user_moderation_listing_snapshots (
  suspension_event_id uuid not null
    references public.user_moderation_events(id) on delete restrict,
  listing_id uuid not null
    references public.listings(id) on delete restrict,
  seller_id uuid not null references auth.users(id) on delete restrict,
  previous_status text not null check (previous_status = 'active'),
  paused_at timestamptz not null default now(),
  restored_at timestamptz,
  primary key (suspension_event_id, listing_id)
);
create index if not exists moderation_listing_snapshots_listing_idx
  on public.user_moderation_listing_snapshots (listing_id);

-- G. Private tables: no direct browser access. Edge Function/RPC only.
alter table public.user_moderation_events enable row level security;
alter table public.user_moderation_listing_snapshots enable row level security;
revoke all on public.user_moderation_events from anon, authenticated;
revoke all on public.user_moderation_listing_snapshots from anon, authenticated;
grant select, insert, update on public.user_moderation_events to service_role;
grant select, insert, update on public.user_moderation_listing_snapshots to service_role;

-- user_moderation remains readable/writable only according to its existing
-- admin-only RLS policy and service-role access. Do not add seller SELECT.

commit;
```

### Critical note on immutability

The event table should be append-only for application roles. The SQL above revokes browser roles but service_role can technically update/delete. Before production rollout, add a trigger that rejects UPDATE/DELETE for `authenticated`, `anon`, and `service_role`, while allowing a tightly scoped database owner migration path. Alternatively, use a dedicated RPC that only INSERTs events and grant service_role EXECUTE on that RPC, not table mutation. The latter is preferred. Do not rely on RLS alone to make service_role append-only.

## 3. Atomic database RPC contract

Supabase Auth ban/unban calls cannot participate in a Postgres transaction. The safe boundary is:

- A SECURITY DEFINER Postgres function performs the database state transition in one transaction.
- Only `service_role` can execute it; revoke EXECUTE from PUBLIC, anon, and authenticated.
- The Edge Function independently verifies the request JWT and `admin_users` membership before calling it. It passes the verified admin UUID; the RPC also checks that UUID still exists in `admin_users`.
- The RPC locks the target `user_moderation` row (or creates it under a per-user advisory lock), rejects invalid/repeated transitions, inserts an event, and updates the current-state row.
- On suspend, it selects only the target seller's `active` listings `FOR UPDATE`, inserts one snapshot per selected listing, then changes those exact listings to `hidden` in the same transaction.
- On restore, it reads only snapshots for the matching `suspension_event_id` where `restored_at is null`; it restores a listing only if it is still `hidden` and still owned by the target user. It then marks those snapshots restored. It never updates all hidden listings for that seller.
- If a seller/admin has legitimately changed a listing after suspension, the restore must not overwrite that change. The strict default is to restore only if status remains `hidden`; record skipped listing IDs/count in the restore event details for manual review.
- The RPC returns `{ ok, moderation, event_id, suspension_event_id, paused_listing_ids, restored_listing_ids, skipped_listing_ids }`.

A further safeguard is needed for listings created or reactivated while the account is suspended: add a server-side trigger (or enforceable RLS policy) that rejects transitions to `active` whenever `user_moderation.status` is `suspended` or `permanently_banned`. Verify existing permissive UPDATE policies before choosing RLS; a trigger is the clearest database-wide guard. Service-role operations must explicitly opt into bypass only for the moderation RPC.

## 4. Edge Function diff plan (`supabase/functions/moderate-user/index.ts`)

Do not deploy the current function yet. Proposed code changes:

### Keep
- CORS and POST/OPTIONS method handling.
- Bearer-token parsing and `adminClient.auth.getUser(token)`.
- Server-side lookup in `admin_users` using the verified caller UUID.
- `SUPABASE_SERVICE_ROLE_KEY` only in the Edge Function environment. Never expose it via `VITE_*`, React, logs, or response bodies.
- Target UUID validation, self-moderation prevention, and protection against moderating another admin.

### Replace current suspend/restore write sequence

Current pattern:
1. Auth ban/unban call.
2. Independent `user_moderation` upsert/delete.
3. Independent audit-log insert.

Proposed staged flow:
1. Validate action, reason, allowed duration, target user and admin membership.
2. Call a service-role-only RPC to create a pending event/current-state transition and snapshot/pause listings transactionally. Return a stable event/suspension ID and the exact affected listing IDs.
3. Call `auth.admin.updateUserById` with the required ban duration (`24h`, `168h`, `720h`, or existing permanent-ban duration). For restore, use `ban_duration: 'none'`.
4. If the Auth call succeeds, call a second narrow RPC to finalize the transition. For restore, this appends a restore event and marks only the captured snapshots restored; it changes current state to `active` rather than deleting it.
5. If the Auth call fails, call a compensating RPC that rolls back only the pending transition and only the listings captured by its event. Keep a failure event for diagnostics. If compensation also fails, return HTTP 502 with a stable operation ID and an explicit “manual reconciliation required” message; never claim success.
6. Make requests idempotent with an operation/event ID. Repeated suspend on an already suspended account should return a conflict/current state, not create duplicate snapshots. Repeated restore must not re-publish listings again.
7. Return a structured response: `{ ok, status, event_id, suspension_event_id, suspended_until, listings_paused, listings_restored, listings_skipped }`.

Do not make the RPC trust an arbitrary `admin_id` sent from the browser. Only the Edge Function may call it (service-role execute grant), and the Edge Function must derive admin ID from the verified JWT. The RPC must independently verify that ID is still in `admin_users`.

### Current limitation to fix in the Edge Function

The current restore implementation unbans the Auth user and then deletes the `user_moderation` row. That delete must be removed entirely. The new restore RPC sets the row to `active` and appends an event. Also, Auth and Postgres are not atomic together; the staged/pending + compensation flow above makes partial failures visible and recoverable.

## 5. RLS / grants plan

- `admin_users`: preserve current role-table policy; never accept an admin boolean from the client or user_metadata.
- `user_moderation`: keep SELECT restricted to admins; no seller-side direct read. Edge Function uses service role only after caller verification.
- `user_moderation_events`: no anon/authenticated SELECT/INSERT/UPDATE/DELETE. Admin queue obtains history via an admin-verified Edge Function action or a tightly scoped admin RPC.
- `user_moderation_listing_snapshots`: no anon/authenticated access; Edge Function/RPC only.
- `listing_reports` / `user_reports`: reporters may submit their own reports; admin reads/updates only through existing admin policies or verified admin dashboard checks. Add indexes on `(status, created_at desc)`.
- Listings: preserve public visibility of `active` only. Moderation pause sets only active rows to `hidden`; trigger blocks a suspended user from creating/reactivating an active listing. Existing seller-hidden and sold rows are not touched.
- Audit: retain `admin_audit_logs` for existing UI compatibility, but write a corresponding audit row for each successful moderation action. The normalized `user_moderation_events` stream is the authoritative history for the suspension lifecycle.

## 6. Frontend contract changes on PR #16

- Keep client calling `supabase.functions.invoke('moderate-user', ...)`; do not call tables or privileged RPCs directly.
- `action: 'list'` should return current moderation rows plus recent history summaries and listing pause counts, with the Edge Function verifying admin status.
- Suspend response should include `event_id`, `suspended_until`, and `listings_paused`.
- Restore response should include `event_id`, `listings_restored`, and `listings_skipped`.
- UI should show a warning if listings were skipped because their state changed after suspension. Admin must review rather than force-publish them.
- Current frontend should not optimistically mark a user active until the Edge Function returns `ok: true`.
- Keep the pure helper's state vocabulary aligned with `active`, `suspended`, and `permanently_banned`; do not use it as an authorization source.

## 7. Pre-migration verification checklist

Before converting this draft to a migration, inspect the live project read-only and verify:

1. Exact constraints, RLS policies, grants, and indexes on `listing_reports`, `user_reports`, `user_moderation`, `listings`, `admin_users`, and `admin_audit_logs`.
2. Whether any existing rows have statuses or report reasons outside the checked-in baseline.
3. Existing triggers/policies that update listing status or block suspended users.
4. The deployed `moderate-user` function source/version and its current environment variable names.
5. Whether the Auth ban endpoint behavior and suspension expiry are compatible with the planned reconciliation strategy.
6. Backup/rollback plan and a staging test covering seller-paused, sold, expired, and active listings.

No migration, SQL, RPC, Edge Function deployment, or production write is authorized by this design document.


## 8. Read-only live catalog preflight (added after approval)

A SELECT-only catalog inspection has been committed separately at
`supabase/verify-moderation-live-catalog.readonly.sql`. It inspects:

- live columns, defaults, nullability, and constraints for profiles, listings,
  listing_reports, user_reports, admin_users, user_moderation, and admin_audit_logs;
- RLS enabled/forced flags and every policy's role, command, USING, and WITH CHECK;
- non-internal triggers and their complete trigger-function definitions;
- table grants, indexes, and moderation-related function definitions/ACLs;
- aggregate current status and report-reason values.

This query has **not** been executed against any Supabase project. The executable
migration and replacement Edge Function must not be finalized against the
checked-in schema baseline alone: the live catalog output is a required input.
This is intentional because the baseline is not proof of the current live
catalog, and the current deployed function is version 2. The migration must be
reviewed against the actual policy/trigger/grant output before it is called
executable. No migration, RPC, Edge Function deployment, or production write
is authorized by this PR preparation step.
