# Production / staging schema parity audit — 2026-12-19

## Scope and safety
Read-only catalog comparison of Supabase staging (`xrkcbyohxnhbafqgrkfa`) and production (`rxfqmhcgdzcyqnaezxfp`) on 2026-12-19. No data, schema, migration ledger, Edge Function, or production setting was changed. This is a catalog-level comparison, not a complete logical dump or migration plan. Do not apply staging migrations to production based only on this document.

## Executive result
**Production is not schema-equivalent to staging. Release is blocked pending a reviewed forward-only migration plan and data-preserving verification.**

| Catalog area | Staging | Production | Finding |
|---|---:|---:|---|
| Recorded migration versions | 53 | 49 | No version IDs overlap; histories are not directly comparable |
| Public table columns | 185 | 157 | 28 columns exist only in staging; no production-only columns |
| Shared column definitions | 1 difference | — | `user_moderation.reason` nullable in staging, NOT NULL in production |
| Public RLS policies | 67 | 71 | Different policy sets and policy predicates |
| Public functions | 38 | 14 | 24 functions exist only in staging; 1 production-only function |
| Public indexes | 89 | 75 | 17 staging-only, 3 production-only |
| Public constraints | 142 | 118 | 24 staging-only; no production-only constraints |
| Public tables with RLS enabled | 25 | 22 | RLS enabled on all listed public tables in both environments |

## Critical policy differences
1. **Message inserts:** staging requires `read_at IS NULL`; production does not. Production clients can therefore attempt to submit a message with a forged read receipt.
2. **Chat participant reports:** staging verifies that an optional `message_id` belongs to the same conversation and was sent by the reported user (not the reporter). Production only verifies the reporter and the conversation participants.
3. **Admin evidence access:** staging has audited evidence-read policies on `conversations` and `messages`; production has older policies without the audited guard. Treat production evidence access as not parity-verified.
4. Staging has five SELECT policies not found in production: audited admin evidence access on conversations/messages, own seller-verification request reads, and admin reads for moderation events and listing snapshots.
5. Production has nine policy entries not found in staging, including older admin moderation/update policies, profile self-insert, and support-ticket/report update policies. Review each before changing or dropping it; do not delete by name alone.

## Staging-only schema required by the integration work
The 28 staging-only columns are concentrated in:
- `user_moderation.current_event_id`;
- the `user_moderation_events` audit/event table;
- `user_moderation_listing_snapshots`;
- `user_moderation_operation_locks`;
- `user_reports.message_id`.

The staging-only constraints include moderation event/lock foreign keys and checks, the `user_reports.message_id` foreign key, and listing validation constraints for allowed categories/cities, title length, and the 500-character description limit.

The 17 staging-only indexes include moderation event/lock indexes and uniqueness constraints, listing report status ordering, and message-linked report indexes. Production-only indexes include listing status/creation ordering, message reply lookup, and notification listing lookup. Their purpose and query plans must be checked before any index is added or removed.

## Function differences
Staging has 24 public functions not present in production, including:
- audited moderation RPCs and operation-lock/reconciliation functions;
- `search_public_listings_v2`;
- `renew_listing`;
- `require_jobs_employer_attestation`;
- `guard_listing_expiry_write`;
- profile email-verification synchronization.

Production has one function not found in staging: `notify_listing_promotion_status()`.

One shared function, `refresh_listing_expiry_on_reactivation()`, has a different configured search_path (`pg_catalog, public` in staging versus `public` in production). Review this security-relevant difference before attempting to align it.

Earlier catalog inspection found the staging admin moderation RPCs are SECURITY DEFINER with an empty search_path and are executable by authenticated users only, not anon or service_role. Production does not currently have those RPCs.

## Migration-ledger interpretation
The 53 staging migration versions and 49 production versions have no matching version IDs. This does **not** prove every schema object is different; the catalog comparison above is the meaningful evidence. It does mean that blindly replaying the staging migration directory against production is unsafe and may fail, duplicate objects, or create unintended behavior.

## Safe release preparation — required sequence
1. Freeze the exact integration commit intended for release and export schema-only snapshots from both environments.
2. Review the complete SQL body of every staging migration against the production catalog and production data; map each intended change to the actual production baseline.
3. Build a forward-only production migration set. Do not edit the historical migration ledger to pretend the environments share a history.
4. Add preflight assertions for existing rows, nullability, duplicate values, foreign-key targets, report records, listing fields, and moderation state.
5. Test the candidate migration set on a fresh disposable clone of production, then on staging; run two-account buyer/seller/admin acceptance tests.
6. Verify RLS, grants, SECURITY DEFINER/search_path settings, triggers, indexes, Realtime publication, Storage policies, and Edge Function versions after migration.
7. Prepare backup, rollback/forward-repair steps, and monitoring. Apply to production only after explicit owner approval.

## Required production parity items before launch
- Message INSERT must reject client-supplied `read_at`.
- Message-level report INSERT must validate message/conversation/reported-sender linkage.
- Admin evidence reads must be audited and denied without the audit action.
- Install and test the reviewed moderation event/lock schema and RPCs, or explicitly disable unsupported admin workflows until safe.
- Install and test the Jobs employer-attestation guard.
- Install and test the system-managed listing field / expiry protections.
- Install and test listing search v2, report throttles, five-photo constraints, and conversation Realtime publication.
- Reconcile listing title/description/category/city validation and any legacy data before constraints are applied.

## Evidence limitation
This audit uses live catalog metadata through read-only SQL. It does not verify every row, every function body, runtime behavior, Edge Function deployment, Auth configuration, bucket object, or physical-device flow. Those require separate tests.
