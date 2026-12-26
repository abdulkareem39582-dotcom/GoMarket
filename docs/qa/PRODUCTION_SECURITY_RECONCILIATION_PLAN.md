# Production security reconciliation plan

**Prepared:** 2026-12-23  
**Production:** `rxfqmhcgdzcyqnaezxfp`  
**Staging:** `xrkcbyohxnhbafqgrkfa`  
**Status:** planning only. No production changes authorized or performed.

## Decision

Production is not ready for promotion. Production and staging migration ledgers have zero common version IDs. The staging migration directory is not a safe production replay list. Do not run `supabase db push`, replay staging migrations, or apply an individual candidate migration to production.

A production-specific bundle must be generated from live catalog differences, tested on an isolated restored clone, and approved explicitly before any rollout.

## Confirmed production blockers

1. **Profile trust fields:** production retains browser profile INSERT policy/grants, including column-level INSERT privileges for `email_verified`, `phone_verified`, and `identity_verified`. Staging denies browser INSERT and creates profiles via trusted Auth triggers. Table-level REVOKE alone does not clear column-level grants.
2. **Listing grants:** production has overbroad INSERT/UPDATE table and column grants, including system-managed fields. Grant reconciliation depends on lifecycle guards and cannot be applied alone.
3. **Chat evidence:** production admin conversation/message SELECT policies require only admin membership. Staging requires a matching `report_evidence_viewed` audit row by the same admin within ten minutes.
4. **Direct listing moderation:** production has permissive `Admins can moderate listings` UPDATE policy; staging does not. The reviewed `20261214203000_admin_moderation_write_privileges.sql` does not drop this listings policy. A future bundle must explicitly remove it after the protected `admin_moderate_listing(uuid,text)` RPC is validated.
5. **Moderation/audit:** production lacks the staging admin RPC set and moderation lock/event tables; it still allows direct admin audit insertion and direct report status updates. RPCs, grants, append-only audit trigger, lock/recovery schema and Edge Function versions must be reconciled as one dependency group.
6. **Listing photo deletion:** production frontend still scans listings client-side and directly removes Storage objects. That scan cannot authoritatively see all hidden/non-public references. The all-listings photo-reference guard, Storage policies and cleanup Edge Function must precede frontend promotion.
7. **Other missing controls:** production lacks verified staging controls for five-photo maximum, Jobs employer attestation, message read-receipt insert guard, conversation Realtime, report rate limits and search v2.
8. **Recovery:** no verified database export, separate Storage-object backup, or restore test exists. Private chat audio is stored separately from database backups.

## Dependency-aware rollout gates

### Gate 0 — recoverability and baseline
- Export the database and separately copy all Storage objects, including private `chat-audio` and `chat-photos` and public `listing-photos`.
- Encrypt private user content before external transfer; store keys separately.
- Restore both into an isolated project. Verify schema/data, object counts, file integrity and access policies.
- Capture fresh production snapshots of migration ledger, tables/columns/constraints/indexes, RLS policies, table/column grants, functions/owners/ACLs, triggers, publications, Storage policies/buckets, Edge Function versions, Auth settings and data invariants. Never expose secret values.
- Preserve all six existing production admin audit records.

**Stop:** no verified restore means no production migration.

### Gate 1 — create production-specific bundle
- Compare live object definitions, not filenames or migration ledger versions.
- Check for equivalent objects under legacy names before creating anything.
- Explicitly drop/replace production `Admins can moderate listings`; do not assume an existing candidate migration does this.
- Reconcile evidence-read policies, admin RPCs, append-only audit trigger, report grants, admin_users grants, profile triggers/grants, listing lifecycle/grants, photo-reference guard, five-photo constraint, Jobs attestation, read receipts, rate limits, Realtime and search v2.
- Review each SECURITY DEFINER owner, fixed search_path, EXECUTE ACL, auth.uid()/admin_users check, dynamic SQL, row locks and audit effects.
- Preserve trusted service-role paths; never expose service-role keys to browsers.
- Never reset migration history or recreate tables to force parity.

### Gate 2 — validate on a restored clone
1. Install prerequisite schemas, tables, indexes, constraints and helper functions.
2. Install trusted Auth profile creation and email/phone verification sync; remove browser profile INSERT and restore only intended column grants.
3. Install listing expiry/system-field/suspension guards before least-privilege listing grants.
4. Install report/audit dependencies and append-only audit protection; revoke direct browser moderation writes.
5. Install admin RPCs and moderation lock/recovery tables/functions; verify ACLs.
6. Replace broad chat evidence policies with audited policies; verify evidence RPC/audit prerequisites.
7. Remove direct admin listing UPDATE only after protected moderation RPC passes.
8. Install photo-reference guard and Storage policies before deploying cleanup Edge Function.
9. Add Jobs, photo-count, report-rate, read-receipt, Realtime and search controls only after their dependencies are present.
10. Deploy matching Edge Function versions after schema compatibility checks.

Final order must come from an explicit dependency graph generated from the production diff.

### Gate 3 — negative and acceptance tests
- Non-admin cannot read evidence, invoke admin actions, mutate reports/audit logs, set trust flags, moderate listings or read another user's private chat files.
- Admin cannot read evidence before audit; after audit, access is limited to the report-linked conversation/messages and permitted window. Unrelated/expired evidence stays denied.
- Admin moderation works through protected RPC and writes audit; direct table UPDATE is denied.
- Seller can create/edit allowed own listing fields but cannot forge IDs, ownership, timestamps, trust flags, expiry or photo references.
- Buyer can start conversations only for active listings owned by the selected seller; blocked/non-participants cannot read/send.
- Referenced photo deletion is denied even when reference is in a hidden/non-public listing.
- Test rate limits, read receipts, Realtime, search pagination, rollback and two separate normal accounts. Use a separately provisioned disposable clone/staging admin. Never SQL-insert Auth/profile users.

### Gate 4 — explicit production approval
Only after Gates 0–3 pass, present exact migration/function hashes, affected objects, data effects, rollback/forward-fix plan and test evidence. Obtain explicit approval for that exact change set. Apply in a controlled window, monitor, and recheck security invariants. Do not merge/deploy the whole PR as a shortcut.

## Candidate source map — not a replay list
- Profile trust hardening: `20261215120000_profile_trust_flag_hardening_current_main.sql`
- Listing system-managed fields: `20261219010906_listing_system_managed_fields.sql`
- Listing least privilege: `20261219153000_listings_least_privilege.sql`
- Listing column grant reconciliation: `20261222110000_reconcile_listing_column_write_grants.sql`
- Atomic moderation: `20261214200000_atomic_admin_moderation_decisions.sql`
- Moderation grants/transition guards: `20261214203000_admin_moderation_write_privileges.sql`, `20261214213000_admin_moderation_transition_guards.sql`
- Admin membership grants: `20261219013000_admin_users_read_only_browser_grants.sql`
- Audited evidence reads: `20261219012443_gate_admin_chat_evidence_reads_by_audit.sql`
- Five-photo cap: `20261219011941_enforce_five_listing_photos.sql`
- Jobs attestation: `20261216100000_jobs_employer_attestation_guard.sql`
- Read receipt guard: `20261215172548_message_read_receipt_insert_guard.sql`
- Report limits: `20261219011356_report_rate_limits.sql`
- Conversation Realtime: `20261219011558_enable_conversation_realtime.sql`
- Search pagination: `20261219011535_rank_public_listing_search_before_pagination.sql`
- Photo guard: `20261213103908_guard_shared_listing_photo_deletion.sql` plus related guard migrations and `supabase/functions/cleanup-listing-photos/index.ts`
- Durable moderation: moderation lock/recovery migrations and `supabase/functions/moderate-user/index.ts`

Every candidate must be reconciled with the live production catalog and data before inclusion.

## Current state
- Planning only; no migration bundle generated or applied.
- No production or staging schema/data/Storage/Auth/Edge Function changes.
- No PR merge or production deployment.
- Backups and restore test: **not verified**.
- Two-account runtime acceptance: **pending**.
- Production reconciliation: **blocked pending verified backup/restore, clone validation and explicit approval**.


## Follow-up catalog verification — 2026-12-23

A fresh read-only catalog query compared the live `listings` policies and browser grants in production and staging, and inspected the moderation RPC definitions.

- Production has **no** `public.admin_moderate_listing(uuid,text)` function.
- Staging has `public.admin_moderate_listing(p_listing_id uuid, p_status text)`, owned by `postgres`, SECURITY DEFINER, with `search_path = ''`, and EXECUTE granted to `authenticated`. Its body derives the caller from `auth.uid()`, checks `public.admin_users`, validates supported status transitions, locks the listing row, updates moderation state, and inserts an audit record.
- Production still has `Admins can moderate listings` permissive UPDATE policy. Staging does not.
- Production also has table-level authenticated UPDATE plus broad column-level INSERT/UPDATE grants. Staging has no table-level authenticated UPDATE/INSERT; it retains narrower column-level seller grants. The listing grant migration must therefore be sequenced with all relevant lifecycle/system-field guards.
- The atomic moderation migration `20261214200000_atomic_admin_moderation_decisions.sql` contains the protected listing RPC and its authenticated EXECUTE grant. It is a candidate prerequisite, not a production-ready standalone command; all referenced tables, audit protections, function ACLs and trigger dependencies must be checked on the restored clone.

**Updated sequencing requirement:** in a restored clone, install and validate the protected listing moderation RPC and its audit dependencies first; prove an authenticated non-admin cannot execute a successful moderation action and an authorized admin can. Then remove the direct admin listing UPDATE policy and prove direct table UPDATE is denied while the RPC still works. Only after those tests should listing table/column grants be narrowed in coordination with the listing lifecycle guards.

No production or staging changes were made by this inspection.
