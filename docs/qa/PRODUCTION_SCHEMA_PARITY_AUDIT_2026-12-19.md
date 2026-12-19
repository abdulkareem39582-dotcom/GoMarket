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


## Additional parity checks — Realtime, Storage, Edge Functions and Supabase advisors

### Realtime publication
Staging publishes 11 public tables to `supabase_realtime`, including `conversations`. Production publishes 10 and does not include `conversations`. Both include `messages`. The inbox's conversation-level realtime refresh therefore is not at parity in production.

### Storage buckets
The four bucket configurations currently match between environments:
- `chat-audio`: private, 10 MiB, accepted audio MIME types;
- `chat-photos`: private, 5 MiB, JPG/PNG/WebP;
- `listing-photos`: public, 5 MiB, JPG/PNG/WebP;
- `seller-verification`: private, 5 MiB, JPG/PNG/WebP/PDF.

Matching bucket metadata does not prove that every object policy or user-specific access path is equivalent; those policies still need a separate complete diff and two-account tests.

### Edge Functions
- Staging has `cleanup-listing-photos` version 3; production does not have this function listed. Listing-photo orphan cleanup therefore is not deployed to production.
- `moderate-user` is version 3 in staging and version 2 in production. Review and test the exact source diff before deployment.
- No Edge Function was deployed or changed during this audit.

### Supabase advisor warnings
The platform reports warning-level findings in both projects:
- `get_seller_follower_count(uuid)` is SECURITY DEFINER and executable by anon and authenticated. Review whether public access is intended and ensure it only exposes aggregate, non-sensitive counts.
- Staging reports 11 authenticated-executable SECURITY DEFINER admin RPCs; the functions are intended to enforce admin authorization internally, but that must be verified function-by-function. The advisor warning is not proof of an authorization bypass.
- Both environments report multiple permissive RLS policies and an auth-function RLS init-plan warning.
- Production reports leaked-password protection disabled. This is a known Supabase plan limitation for this project; record it as a residual risk unless the plan changes.

These findings add to the release blockers above; they do not authorize deploying functions, changing Auth settings, or editing production policies.


### Moderation Edge Function behavior gap
The version difference is functional, not just a version number:
- Staging v3 uses durable per-target operation locks, idempotency keys, audit events, Auth/database compensation, and a reconciliation state when the external Auth update or database transition has an uncertain result.
- Production v2 performs the Auth restriction and database upsert directly, without the v3 lock/idempotency/reconciliation flow. A database write failure after an Auth change can leave the two systems out of sync.
- The production function must not be replaced until the production schema/RPC dependencies are safely migrated and the function is tested against them.

### Advisor severity
The current Supabase advisor query returned **no critical issues** for either project. Warning-level findings remain and are listed above; “no critical issues” is not equivalent to a clean security review.


### Public seller-follower aggregate function — reviewed

The SECURITY DEFINER advisor warning for `public.get_seller_follower_count(uuid)` was inspected directly in both staging and production. Both definitions are identical, use an empty `search_path`, and return only `count(*)` for the supplied seller ID from `public.seller_follows`. They do not return follower identities or contact information. Execute is granted to anon and authenticated in both projects. This is a deliberate public aggregate-count capability, not evidence of a direct private-row disclosure; retain it only while the product intends follower counts to be public and keep the function limited to the aggregate result.


### Staging admin RPC authorization review

The ten `public.admin_*` functions present in staging were inspected individually through `pg_get_functiondef` and effective privilege checks. All ten are SECURITY DEFINER with an empty `search_path`; all explicitly require `auth.uid()` to exist in `public.admin_users`; anon cannot execute them, while authenticated users can invoke the functions and are checked inside each function. The functions perform row locking for state transitions and write audit records for moderation actions. This is a static authorization review, not a substitute for runtime attempts by a real non-admin and a staging admin. Production currently has none of these ten RPCs, so admin moderation workflows are not production-ready.


### Admin membership table — additional least-privilege finding

A direct grants/policies comparison found `public.admin_users` has RLS enabled in both environments and only a self-row SELECT policy in both; there are no authenticated INSERT/UPDATE/DELETE policies. Staging grants authenticated only SELECT, but production still has table-level INSERT, UPDATE and DELETE grants to authenticated. RLS currently blocks those writes because no matching write policies exist, so this is not evidence of a demonstrated privilege-escalation path; however, the broad grants are unnecessary and weaken defense in depth. Added migration `20261219013000_admin_users_read_only_browser_grants.sql` to revoke table- and column-level browser privileges and restore authenticated SELECT only. It is included in PR #200 but has not been applied to either environment.


### Moderation-hidden listing protection

Read-only catalog checks confirmed staging has `public.guard_moderation_hidden_listing_state()` and the `listings_guard_moderation_hidden_state` trigger; production has neither. The staging function rejects a seller attempting to remove the moderation-hidden marker or reactivate a listing hidden by moderation, while allowing the admin path. The integration branch now includes a forward migration with the same function and trigger for production parity. It has not been applied to production.


### Admin table grants — full comparison

A broader table-grant comparison found production also retains authenticated INSERT/UPDATE/DELETE grants on `admin_audit_logs`, authenticated UPDATE on `listing_risk_flags`, and authenticated INSERT/UPDATE/DELETE on `seller_verification_requests`. Staging exposes authenticated SELECT only on these five admin/moderation tables (`admin_users`, `admin_audit_logs`, `listing_risk_flags`, `support_tickets`, `seller_verification_requests`). The existing integration migration `20261214203000_admin_moderation_write_privileges.sql` revokes these browser write privileges and retains only the seller-facing verification submission columns; `20261214210000_admin_moderation_privilege_followup.sql` narrows support-ticket INSERT to the intended submission fields. Production remains unmodified. Although RLS policies further constrain access, production's broader grants are a defense-in-depth gap until the reviewed migration set is safely reconciled and applied.


### Admin RPC authorization spot-check
A read-only function-definition review covered all ten staging `admin_*` SECURITY DEFINER RPCs. Each derives the caller with `auth.uid()`, checks membership in `public.admin_users`, has an empty locked search_path, is not executable by `anon`, and is executable by `authenticated` so the RPC can perform its own admin authorization. The repository has `tests/admin-moderation-rpc-contract.test.js` to protect these contracts. The advisor warning is expected for authenticated-executable SECURITY DEFINER functions; it is not evidence of an authorization bypass in these ten functions. Keep function-by-function review and runtime non-admin denial tests as release requirements.

The separate `get_seller_follower_count(uuid)` function is SECURITY DEFINER, has an empty search_path, and is executable by anon/authenticated in both environments. Its body returns only `count(*)` from `seller_follows`; confirm public aggregate visibility is an intentional product decision. No change was made.


## Subsequent staging-only activity after the audit snapshot

The counts in the tables above describe the original read-only audit snapshot. Later on December 19, additional staging-only migrations were applied by the ongoing integration work; production was not changed.

Latest ledger inventory after those staging updates:
- Staging: 65 migration entries.
- Production: 49 migration entries.
- Current integration repository: 49 migration files.
- 26 repository migration version IDs are recorded in staging; 23 repository migration files are not recorded in staging.
- 39 staging migration version IDs are not represented by a file in the current repository.
- No production migration version ID matches a file version in the current repository.

Two logical migrations appear twice in the staging ledger: `prevent_seller_reactivating_moderated_listings` and `restrict_contact_details_table_grants`. They were reapplied through the migration tool after already being recorded; the SQL is idempotent and post-application catalog checks confirmed the intended state. Do not manually delete migration-ledger rows. Reconcile these logical duplicates in the forward-only migration map.

The staging-only follow-up work also includes admin membership table grant hardening, moderation-hidden listing protection, contact-table grants, Jobs salary range sorting, anonymous grant restrictions, foreign-key indexes, conversation RLS init-plan optimization, and reviewed seller-document deletion policy. The exact migration source must be matched to the staging ledger and catalog before any production plan is prepared.

The earlier statement that no schema or ledger was changed applies only to the audit snapshot itself. Subsequent staging changes do not alter the central conclusion: production remains untouched and is not release-equivalent to staging.


## Latest follow-up — 2026-12-19

The following counts supersede the earlier “49 repository migration files” statement above. A fresh comparison against the current integration branch and both live migration ledgers found:

| Inventory | Staging | Production | Integration repository |
|---|---:|---:|---:|
| Migration-ledger entries | 65 | 49 | — |
| Migration files | — | — | 50 |
| Applied versions represented by a repository file | 26 | 0 | — |
| Applied versions with no same-version repository file | 39 | 49 | — |
| Repository migration files not recorded in staging | 24 | — | — |

The production ledger still has no version IDs matching the current repository migration filenames. The staging ledger has 26 matching versions, 39 entries without a same-version file, and 24 repository migration files not recorded under their file version. This is migration-history drift, not proof that each corresponding schema change is absent. Do not run a blind migration push or manually delete ledger rows.

Two new staging migrations now have matching repository files and ledger versions:
- `20261219025956_index_uncovered_foreign_keys.sql` — adds the uncovered foreign-key indexes identified by the staging performance advisor.
- `20261219030108_optimize_conversation_rls_initplan.sql` — changes the unblocked-conversation SELECT policy to evaluate `(select auth.uid())` rather than calling `auth.uid()` per candidate row.

After these staging-only changes, the staging performance advisor no longer reports unindexed foreign keys or an auth-function RLS init-plan warning. Remaining staging performance findings are 5 multiple-permissive-policy warnings and 30 unused-index informational findings. Production still reports 5 unindexed foreign-key findings, 6 multiple-permissive-policy warnings, and 17 unused-index informational findings. No production indexes or policies were changed.

The latest security-advisor review reports no critical findings. Remaining warnings include the intentionally public aggregate `get_seller_follower_count(uuid)`, authenticated-executable admin SECURITY DEFINER RPCs that must continue to enforce the admin allowlist internally, private internal tables with RLS enabled and no client policies, and production leaked-password protection disabled on the current Supabase plan. Runtime non-admin denial and account-isolation tests remain required.

The two staging index/policy migrations were applied only to staging. Production remains unchanged. The exact integration branch and all migration filenames must be reconciled again immediately before a release candidate is frozen.


### Public profile read scope

The public `profiles` SELECT policy is `USING (true)` in both environments and anon has SELECT in both. The current profile table contains only `id`, `display_name`, `avatar_url`, `created_at`, `bio`, `location`, and verification-status booleans; it has no phone number, WhatsApp number, or email-address columns. This supports public seller profile display without exposing the private contact fields used in chat. Recheck this column inventory before adding any future profile/contact fields, because the public row policy is broad.


### Table and column privilege parity — critical production hardening gap
A read-only `information_schema.table_privileges` and `column_privileges` comparison found:
- Table-level grants: staging 124 entries, production 162; **38 production-only table grants**.
- Column-level grants: staging 655 entries, production 792; **147 production-only column grants**, including 83 extra entries granted to `authenticated`.

Production still has broad authenticated table-level INSERT/UPDATE/DELETE grants on sensitive tables, including:
- `admin_users`: INSERT, UPDATE, DELETE;
- `admin_audit_logs`: INSERT, UPDATE, DELETE;
- `conversations`: INSERT, UPDATE, DELETE;
- `seller_verification_requests`: INSERT, UPDATE, DELETE;
- `profiles`: INSERT and DELETE;
- `listings`: INSERT and UPDATE;
- `messages`: INSERT;
- `user_reports` and `listing_reports`: INSERT, UPDATE, DELETE.

Production also retains extra column-level grants that staging no longer has, including:
- `admin_users.user_id/role/created_at` INSERT/UPDATE;
- all `admin_audit_logs` business columns INSERT/UPDATE;
- `profiles.email_verified/phone_verified/identity_verified` INSERT;
- `listings.id/user_id/status/expires_at/created_at/updated_at` writes;
- `messages.read_at` INSERT;
- seller verification review fields (`status`, `reviewed_at`, `reviewed_by`, `admin_note`) INSERT/UPDATE;
- conversation participant/identity fields UPDATE and identity fields INSERT.

RLS policies still apply, so the catalog grant difference alone does not prove every listed operation is exploitable by every authenticated user. However, staging's least-privilege column grants and protected RPC design are not present in production. This is a **high-priority release blocker**: reconcile RLS and grants together, then test with ordinary authenticated and admin accounts. Do not blindly copy grants or revoke privileges in production without verifying every UI/Edge Function write path.

The staging-only column grants on `user_reports.message_id` are expected because staging has the new message-linked report field; production does not yet have that column.


### Chat storage block-policy parity recheck
A fresh read-only comparison of `storage.objects` policies for `chat-audio` and `chat-photos` found the six relevant SELECT/INSERT/DELETE policies are equivalent in staging and production:
- uploads are restricted to the signed-in user's first folder and require the uploader to be a conversation participant;
- uploads are denied when either participant has blocked the other;
- reads require the requester to be a participant and the conversation to be unblocked;
- deletion is limited to the caller's own storage folder.

The integration branch also contains `20261219031000_block_chat_attachment_uploads_after_either_side_blocks.sql` and `tests/chat-storage-block-guard.test.js`. Because the live policy definitions already match in both environments, do not blindly reapply this migration based on its file presence; reconcile the migration ledger and test upload denial after a block using two accounts.


### Forward-only grant remediation prepared in the integration branch
Two non-destructive migration scripts and regression tests have now been added to the release candidate:
- `20261219152000_revoke_unused_conversation_write_grants.sql` + `tests/conversation-write-privileges.test.js`: revoke browser-role UPDATE/DELETE on conversations and remove legacy column-level UPDATE grants while preserving service_role.
- `20261219153000_listings_least_privilege.sql` + `tests/listings-least-privilege.test.js`: revoke anonymous listing mutations and unnecessary table-maintenance privileges, preserve required authenticated seller CRUD, and remove legacy anonymous column writes plus authenticated REFERENCES grants.

These are code-only changes. They have **not** been applied to staging or production. Review them with the full grant/RLS catalog and test every seller/admin/browser write path before applying. Their timestamp order is after the current integration migration set.
