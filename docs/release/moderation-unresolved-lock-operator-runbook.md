# GoMarket unresolved moderation lock — operator runbook

**Status:** read-only operational guidance for the RC. This is not an authorization to mutate production or staging.

## Scope and hard safety rule

Use this runbook only in an environment where the moderation lifecycle tables, the read-only `moderate-user` lock-list action, and the matching Edge Function version have actually been deployed and verified.

The production catalog inspection recorded on 2026-12-29 found only the legacy `public.user_moderation` table; the operation-lock and event tables described below were staging/RC structures at that time. Do not assume these relations exist in production. Confirm the environment's migration ledger and schema first. If the lock-list endpoint or schema is absent, stop and escalate; do not improvise a replacement query or apply RC migrations.

**Never clear, delete, release, or take over an unresolved lock merely because it is old. Never issue a second Auth ban/unban write while the original Auth request may still be in flight.** The Edge Function intentionally no longer accepts `action: "reconcile"`. A client confirmation or elapsed timeout is not proof that a dispatched Auth request has stopped.

## 1. When the dashboard warns

1. Stop moderation actions against the affected account.
2. Do not click Suspend, Ban, or Restore again.
3. Do not generate a new operation ID. Preserve the displayed operation ID exactly.
4. Open **Users → Unresolved moderation operations** and refresh the read-only lock list once.
5. If lock status cannot be loaded, treat the state as unknown and do not proceed with moderation.
6. Record the environment (production/staging/preview), RC commit, target user ID, operation ID, action, lock state, original admin, recovery admin (if any), acquired/updated timestamps, and last error. Share these identifiers only with authorized GoMarket operators.

## 2. Read-only evidence collection

First confirm that the deployed schema contains the expected relations and columns. The following queries are templates for an environment where the RC schema has been independently verified. Replace the UUID placeholders with the exact values from the dashboard.

### Operation lock

```sql
select
  target_user_id,
  operation_id,
  admin_id,
  action,
  state,
  acquired_at,
  updated_at,
  last_error,
  reconciliation_admin_id
from public.user_moderation_operation_locks
where target_user_id = '<target-user-uuid>'::uuid
   or operation_id = '<operation-uuid>'::uuid;
```

### Current database moderation state

```sql
select
  user_id,
  status,
  suspended_until,
  reason,
  updated_by,
  updated_at,
  current_event_id
from public.user_moderation
where user_id = '<target-user-uuid>'::uuid;
```

### Events for the exact operation

```sql
select
  id,
  operation_id,
  target_user_id,
  admin_id,
  action,
  details,
  created_at
from public.user_moderation_events
where operation_id = '<operation-uuid>'::uuid
order by created_at;
```

These are SELECT-only evidence queries. Do not run them if the schema has not been verified, and do not substitute a similarly named table from another environment.

### Auth state

Use an approved, read-only administrative inspection path that exposes the target user's actual Supabase Auth ban expiry (for example, the verified Auth admin user record's `banned_until`). Record the observed value and inspection time. Do not use the marketplace UI as proof of Auth state, and do not expose service-role credentials in a browser, chat, ticket, or shell transcript.

## 3. Interpret the evidence conservatively

| Observed state | Safe interpretation | Operator action |
|---|---|---|
| `in_progress` lock | An operation owns the target lock. Its worker or external Auth request may still be active. | Preserve the lock; do not start another action. |
| `needs_reconciliation` lock | The operation outcome is uncertain or a prior step failed. | Preserve the lock; collect evidence and escalate. |
| `reconciling` lock | A recovery claim is recorded. This does not prove the external Auth request is finished. | Do not start another recovery or moderation action. |
| Matching event exists and matching lock remains | The database event committed, but lock cleanup/reconciliation is still pending. | Report “database event committed; operation unresolved,” not full success. |
| No matching event but lock remains | Auth may have changed before the database transition, or the outcome may otherwise be indeterminate. | Do not infer failure and do not repeat the Auth write. |
| Auth state and database state disagree | Cross-system state has not converged. A late Auth request may still be possible. | Preserve the lock and escalate. |
| Lock-list query fails or returns malformed data | The operator cannot establish whether another operation is active. | Treat status as unknown and fail closed. |

A lock age, a successful read-after-write check, or a caller's statement that the old request is no longer active is not sufficient proof that an already-dispatched Auth request cannot complete later.

## 4. Escalation and resolution gate

Escalate with the exact operation ID and collected read-only evidence to the GoMarket backend owner. If the external Auth request's completion/cancellation cannot be independently established, escalate through the appropriate Supabase support channel. Keep the account locked while the external outcome remains indeterminate.

A lock may be released only through a separately reviewed, authorized resolution procedure after all of the following are evidenced:

- The original Auth request is known to have completed or been cancelled; there is no plausible late write still pending.
- The current Auth ban state has been independently read and recorded.
- The database moderation row and event history have been inspected for the exact target and operation.
- The intended final account state is approved and the cross-system state is reconciled without a competing in-flight request.
- The resolution is recorded in the immutable moderation audit history, and the exact lock lifecycle is completed through the reviewed server-side procedure.

If the first condition cannot be established, **do not release the lock and do not perform another Auth write**. Preserve the lock and continue provider-assisted escalation. This is an intentional availability trade-off to avoid conflicting late writes.

## 5. Prohibited shortcuts

- No SQL `DELETE` or `UPDATE` against `user_moderation_operation_locks`.
- No direct calls to internal acquire/release/mark/finish RPCs from the browser or SQL Editor.
- No retry with a new operation ID.
- No timeout-only stale takeover (including 180s or 450s).
- No second Auth ban/unban request based solely on a lock's age, a client-supplied confirmation, or one read-after-write observation.
- No claim of full moderation success while the exact operation lock remains.
- No production or staging migration/deployment as part of incident handling without separate explicit approval.

## Evidence status

- **Source/design verified:** RC lock states, lock metadata, event/state relations, and the prohibition on automatic Auth reconciliation are documented in the production moderation reconciliation design.
- **Read-only only:** this runbook contains SELECT queries and operational guidance; it performs no database, Auth, Storage, or deployment action.
- **Not established:** a general Supabase Auth cancellation/completion bound for a request already dispatched by a terminated Edge Function.
- **Not a production deployment claim:** production schema availability must be rechecked at the time of any incident.
