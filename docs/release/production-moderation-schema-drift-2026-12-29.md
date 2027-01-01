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


## Deployed Edge Function drift (read-only inspection)

The live Supabase Edge Function inventory and deployed source were inspected on 2026-12-29:

| Function | Production | Staging | RC source |
|---|---|---|---|
| `moderate-user` | Active v2 | Active v3 | Hardened source with explicit origin allowlist and recovery-lock tracking |
| `cleanup-listing-photos` | Not present | Active v4 | Hardened source with explicit origin allowlist and accurate ambiguous-outcome response |

Specific findings:

- Production `moderate-user` v2 still uses `Access-Control-Allow-Origin: *`. It updates Supabase Auth, upserts/deletes the legacy moderation row, and writes the audit log as separate operations. Audit-write errors are logged but do not fail the successful moderation response. It has no durable operation-lock or reconciliation flow.
- Staging `moderate-user` v3 has the durable lock/reconciliation workflow and explicit origin allowlist, but its deployed source does not include the RC follow-up that tracks a claimed recovery lock through unexpected exceptions and verifies that reconciliation-state persistence succeeded before clearing the in-memory lock flag. The RC source contains this additional fail-closed handling.
- Production has no deployed `cleanup-listing-photos` function in its function inventory. Staging has v4. Its deployed catch response still says no photos were intentionally deleted, which can be inaccurate if an interrupted Storage response follows partial deletion. The RC source changes this to an ambiguous-result message instructing the client to refresh before retrying.
- These are deployed-version/source observations, not runtime exploit tests. No Edge Function was invoked, deployed, or modified.

Release implication: do not rely on staging's deployed Edge Function versions as proof that the current RC source is live. A production rollout must be sequenced after the database foundation and grants/policies are rehearsed and approved. The cleanup function must be deployed only after its supporting listing-photo Storage reference guard is installed and runtime-verified. Never deploy the function alone against the current production schema and policies.


## Fresh migration-history cross-check — 2026-12-29

A fresh read-only `list_migrations` comparison and RC migration-tree inventory found:

- Production records **49** applied migration versions; its latest is `20261213102233` (`search_public_listings`).
- Staging records **71** applied migration versions; its latest is `20261226004456` (`fix_service_payment_review_row_detection`).
- The two environments have **zero shared migration version IDs**. Production's 49 and staging's 71 versions are disjoint. Staging begins with `baseline_current_production_schema` rather than sharing production's original migration sequence; therefore this is not a simple “apply the missing tail” situation.
- The current RC branch contains **25** SQL migration files. None of their version IDs is recorded as applied in either environment. Some migration *names* have already been applied under different versions (e.g. seller-verification upload rate limits, chat-attachment upload rate limits, and public default DDL privilege restrictions); other production names match RC files but staging uses a different name/version. Matching names do not prove identical SQL or resulting schema.
- Production history includes five names matching RC files: seller-verification document deletion restriction, seller-verification upload rate limit, chat-attachment upload rate limit, account saved-search alerts, and public listing search. Staging history includes three RC-name matches under different versions: the two upload rate limits and public default DDL privilege restrictions.

### Consequence

Do not mark an RC migration “already applied” from a similar name or a different environment's migration history. Migration eligibility must be determined by live schema/catalog preconditions and postconditions, not filenames alone. Prepare an explicit ordered compatibility ledger that classifies each RC migration as (a) already represented and verified, (b) partially represented / requires reconciliation, or (c) absent and safe to introduce after rehearsal. This review has not executed or replayed any migration.
