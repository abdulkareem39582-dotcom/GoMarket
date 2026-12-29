# Production–staging migration reconciliation matrix — 29 Dec 2026

**Status:** Read-only comparison and planning artifact. Not an executable migration, not a rollout order, and not authorization to modify either hosted project.

## 1. Current migration ledgers

Fresh read-only Supabase migration-list results were retrieved on 29 Dec 2026.

| Metric | Production | Staging |
|---|---:|---:|
| Recorded migration rows | 57 | 73 |
| Unique version IDs | 57 | 73 |
| Version IDs shared between projects | `0` | `0` |
| Names shared between projects | 8 | 8 |
| Duplicate migration names in ledger | 0 | 2 |

The eight shared migration names are:
- `admin_users_acl_hardening`
- `admin_users_read_only_client_access`
- `fix_chat_report_rls_recursion`
- `fix_conversation_listing_rls_recursion`
- `listings_least_privilege`
- `rate_limit_chat_attachment_uploads`
- `rate_limit_seller_verification_uploads`
- `revoke_unused_conversation_write_grants`

All eight shared names have different version IDs between production and staging. Staging also records duplicate names for:
- `prevent_seller_reactivating_moderated_listings`
- `restrict_contact_details_table_grants`

**Interpretation:** the migration ledger is not a shared chronological history. Version renaming, blind `supabase db push`, replaying the staging tail, or copying staging migration history into production is unsafe. A matching name does not prove matching SQL, object definitions, or postconditions.

## 2. Fresh read-only schema spot checks

The following aggregate/catalog checks were run against production project `rxfqmhcgdzcyqnaezxfp` and staging project `xrkcbyohxnhbafqgrkfa`. No rows or settings were modified.

| Check | Production | Staging | Interpretation |
|---|---:|---:|---|
| Public `admin_%` RPC count | 0 | 10 | Production lacks the audited admin RPC API |
| UPDATE policies with “admin” in name | 7 | 2 | Five extra direct moderation policies remain in production |
| Conversation/message policies with report-evidence audit gate | 0 | 2 | Production chat-evidence reads lack the staging audit gate |
| Message INSERT policy containing `read_at IS NULL` guard | 0 | 1 | Production message sender policy is less restrictive |

The two staging UPDATE policies are expected to remain for separate domains:
- `Admins review listing promotions`
- `Admins can review listing risk flags`

Production has those same two plus five legacy direct moderation UPDATE policies:
- `Admins can update user reports`
- `Admins can update listing reports`
- `Admins can moderate listings`
- `Admins can review seller verification requests`
- `Admins respond to support tickets`

The production admin-policy count of seven therefore reconciles as **five legacy moderation policies to remove through the reviewed RPC migration, plus two separate promotion/risk policies**. The staging count of two matches those latter policies. This is a name-based catalog comparison; verify the exact table, expressions, grants, and behavior again in the clone and immediately before any separately approved rollout.

## 3. Migration domains — forward-port planning

This is a dependency grouping, not a claim that every staging migration is missing from production. Several production features already exist through different migration paths or version IDs.

| Domain | Production observation | Staging/source evidence | Safe next action |
|---|---|---|---|
| Core schema, listings, profiles, favourites | Production has its own baseline and 57-entry history | Staging starts from a production baseline and adds later product/security changes | Compare columns, constraints, indexes, triggers, RLS, grants and RPC signatures; do not replay feature migrations by name |
| Public listing search | Production ledger records `search_public_listings`; staging has preview restore and category/filter additions | Search function contracts evolved after initial production migration | Compare function definitions, argument/return signatures, ordering, filters, grants, and runtime plans; create production-specific delta only for verified gaps |
| Chat RLS recursion | Production records helpers at versions `20261228232658` and `20261228232711` | Staging records same names at `20261228225654` and `20261228230834` | Compare helper definitions, ownership, volatility, fixed search_path, schema USAGE/EXECUTE ACLs and policy call sites; do not reapply based on version |
| Chat write/read hardening | Production message INSERT lacks the `read_at IS NULL` policy guard; current staging has it | Staging has read-receipt insert guard and chat-report privilege hardening | Forward-port only after clone tests for sender identity, system fields, read receipts, attachments, block/report paths, and grants |
| Admin RPC and audited moderation writes | Production has 0 public admin RPCs, 5 legacy direct moderation UPDATE policies, and no chat evidence audit gate | Staging has 10 admin RPCs and audit-gated conversation/message reads | Use reviewed production-specific migration source; preserve separate promotion/risk policies; verify every RPC's SECURITY DEFINER, owner, fixed search_path, auth.uid/admin membership checks and role ACLs |
| Listing and profile least privilege | Production has its own listing least-privilege and profile trust-flag closure migrations | Staging has same-name listing migration and a separate current-main profile trust hardening migration | Compare column-level ACLs, RLS policies, trusted profile fields and seller ownership; never infer parity from migration names |
| Shared listing-photo lifecycle | Production ledger has no staging photo-guard migration names in the current list | Staging has shared-photo deletion guards, isolated helper functions, legacy path references, and later current-main guard | Treat as a separate production capability gap; require production-derived clone tests for shared references, legacy paths, lock ordering, Storage ownership and rollback |
| Seller verification / chat attachment rate limits | Both ledgers contain rate-limit migration names but at different versions | Staging has additional upload alignment and reviewed-document deletion rules | Compare trigger/function definitions, bucket policies, object path rules, rate-limit keys and cleanup; test allowed/denied cases |
| Moderation lifecycle and recovery | Production has legacy `user_moderation` but lacks event history, snapshots, operation locks and lifecycle/recovery RPC foundation | Staging has operation lock and lifecycle/recovery components, with known staging implementation gaps | Follow `docs/release/production-moderation-forward-port-matrix-2026-12-29.md`; rehearse corrected production-specific sequence on a production-derived clone only |
| Promotions, saved searches, follows, notifications, cron | Production migration ledger includes promotions, saved-search, follows and notification features; cron state differs by environment | Staging has explicit restore/alignment migrations and cron setup | Compare actual tables/functions/jobs/Realtime/publication/grants; avoid duplicate object creation and preserve environment-specific schedules |
| Storage buckets, policies and Edge Functions | Not represented fully by SQL migration ledger | Staging has bucket policy, Edge Function and cron history beyond shared migrations | Inventory bucket visibility/limits/MIME rules/object policies, function code/config/JWT setting, secrets names (not values), schedules and Realtime separately |

## 4. Recommended reconciliation sequence

1. **Freeze inputs:** capture current production and staging schema/catalog snapshots, migration ledgers, extensions, role grants, RLS policies, triggers, functions, publications, buckets, Storage policies, Edge Function versions/config metadata, and cron job definitions. Keep secrets and customer data out of the report.
2. **Obtain a production-derived backup:** use an approved backup/export process. Do not download or extract customer data without explicit approval. Protect Auth exports and Storage metadata as sensitive data; Storage object binaries require a separate recovery path.
3. **Restore to an isolated clone:** do not use staging as a production clone. Verify schema, data, Auth, Storage metadata and object binaries according to the approved recovery design.
4. **Generate object-level diff:** compare columns/types/defaults, constraints, indexes, RLS enabled/forced state, policies, grants at table/column/function/schema levels, function source/owner/security/search_path, triggers, views, publications, extensions and scheduled jobs. Classify each delta as expected environment drift, safe parity change, production-only feature, or unresolved conflict.
5. **Author production-specific forward-only migrations:** new unique version identifiers; no replay of staging tail; no renaming ledger entries; preserve live rows and existing production object semantics. Separate independent domains into reviewable migration units.
6. **Apply to clone and verify:** run schema postflight, signed-JWT negative/positive tests, concurrency and lifecycle tests, storage object tests, and buyer/seller/admin acceptance. Test rollback/forward-recovery strategy and record exact hashes.
7. **Review and approve rollout:** only after all clone tests pass, produce an explicit migration order, preflight assertions, backup/restore point, lock/maintenance plan, postflight checks, abort criteria, and rollback/recovery procedure. Production application remains a separate approval-gated operation.

## 5. Immediate candidate work packages

| Priority | Work package | Status |
|---|---|---|
| P0 | Audited admin RPC + removal of five legacy direct moderation UPDATE policies + chat evidence read gate | Source and disposable PostgreSQL smoke verified; production remains unmodified |
| P0 | Message INSERT `read_at IS NULL` guard and system-managed message fields | Production drift confirmed; clone rehearsal required |
| P0 | Conversation/chat-report RLS helper parity | Same helper names exist in both ledgers under different versions; definition/ACL parity still required |
| P1 | Shared listing-photo deletion guard and legacy-path compatibility | Staging-specific history; production capability and data-reference audit required |
| P1 | Moderation lifecycle event/snapshot/operation-lock foundation | Missing from production; separate corrected forward-port rehearsal required |
| P1 | Seller verification and chat attachment upload constraints | Same migration names do not establish equivalent policy/function behavior |
| P1 | Search/filter function parity | Compare contracts and indexes before any migration |
| P2 | Cron, Realtime, notification and Storage configuration parity | Environment-specific inventory and acceptance required |

## 6. Explicit non-actions and limitations

- These are read-only catalog and migration-ledger observations as of 29 Dec 2026.
- No production or staging migration was applied; no database, Auth, Storage, Edge Function, secret, configuration, or deployment was changed.
- Migration ledger names do not establish exact SQL equivalence.
- This matrix does not include a full object-by-object schema diff or production-derived backup restore.
- No production customer rows, email addresses, credentials, or secret values are included.
- Do not run `supabase db push`, replay staging migrations, alter migration version history, or deploy from this matrix.
- Production rollout requires separate explicit approval.

## 7. Readiness gate

Migration reconciliation remains **in progress**. The next safe engineering step is to generate and review a complete object-level schema/policy/grant/function/trigger diff against an approved production-derived clone. Until that exists, migration ordering and production rollout must remain blocked.
