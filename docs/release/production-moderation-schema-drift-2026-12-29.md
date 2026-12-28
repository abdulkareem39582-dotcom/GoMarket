# Production moderation schema drift — 2026-12-29

## Scope and evidence

Read-only comparison of the GoMarket production Supabase project (`rxfqmhcgdzcyqnaezxfp`) and staging project (`xrkcbyohxnhbafqgrkfa`) on 2026-12-29. The review queried migration history, table/column metadata, constraints, and relation presence only. It did not read user content or modify either project.

The release-candidate branch at review time was `fix/batumi-mvp-rc-20261228`; PR #267 remains draft and unmerged.

## Confirmed differences

| Area | Production | Staging |
|---|---|---|
| `public.user_moderation.current_event_id` | Missing | Present, FK to moderation events |
| `public.user_moderation_events` | Missing | Present |
| `public.user_moderation_listing_snapshots` | Missing | Present |
| `public.user_moderation_operation_locks` | Missing | Present |
| `user_moderation.status` constraint | Only `suspended`, `permanently_banned` | Also allows `active` |
| `user_moderation.reason` | NOT NULL | Nullable |
| `user_moderation_expiry_check` | Legacy constraint: suspended requires a timestamp; permanently banned requires NULL | Updated constraint also supports active with NULL |
| `admin_audit_logs_action_check` | Legacy action set | Includes newer moderation, risk, seller-verification, and payment-review actions |

Both projects contain `support_tickets`, `listing_risk_flags`, `seller_verification_requests`, and `admin_audit_logs` with matching column inventories in the inspected metadata.

Neither project currently has `public.service_payment_orders`. The RC's `admin_record_service_payment_review_note` uses dynamic SQL, so the missing relation does not block function creation, but invoking that optional payment-review path would fail until the table/feature is provisioned. Paid services remain outside the Batumi MVP launch scope.

The applied migration histories also diverge: production's latest listed migration is `20261213102233` (`search_public_listings`), while staging's latest listed migration is `20261226004456` (`fix_service_payment_review_row_detection`). These histories are evidence of drift, not proof that every schema object is represented by migration history.

## Release implications

1. Do not apply the consolidated RC moderation migration to production as-is or replay the historical staging migrations unchanged.
2. Production currently has a legacy `user_moderation` table and no event/snapshot/operation-lock foundation. The RC lifecycle/recovery RPCs and triggers depend on that foundation.
3. Prepare a forward-only production reconciliation that preserves the existing table and rows, introduces the missing event/snapshot/lock structures, and migrates constraints and nullable semantics deliberately.
4. Rehearse the complete ordered migration set against an isolated production-derived PostgreSQL clone before any live application. Verify function ownership/search_path/EXECUTE grants, RLS, trigger behavior, lock ordering, stale-lock recovery, and admin audit atomicity.
5. Keep chat-evidence privacy and browser write-grant hardening as separate explicit release gates; this document does not mark them resolved.
6. Do not treat source tests or CI as database runtime verification. No migration was applied and no PostgreSQL/Storage runtime rehearsal was performed during this review.

## Safety and status

- Production and staging: read-only inspection only.
- No DDL/DML, migration application, Auth/Storage changes, deployment, or paid environment creation.
- This is a compatibility finding and release blocker record, not an approval to apply migrations.
