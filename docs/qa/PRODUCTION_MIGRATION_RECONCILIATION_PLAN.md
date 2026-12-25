# GoMarket production migration reconciliation plan

**Prepared:** 2026-12-19  
**Status:** Planning only. No production migrations, schema changes, data changes, or deployment were performed.

## Why this is not a normal migration push

The connected projects have different migration ledgers: staging has 66 recorded migrations (latest `20261219163536`), production has 49 (latest `20261213102233`), and there are no common version IDs. Staging's first ledger entry is a baseline snapshot of an existing production schema. Production has its own earlier migration names and versions for many of the same features.

This means migration filenames alone do not establish whether a behavior is missing. Some older production migrations already provide equivalent behavior under different names. Compare the actual schema objects, grants, RLS expressions, trigger definitions, function bodies, storage policies, Realtime publication membership and cron jobs before deciding what to apply.

**Never** bulk-replay the staging ledger, blindly mark migrations as applied, or run an unrestricted `supabase db push` to resolve the mismatch.

## Observed production gaps and candidate source migrations

| Area | Observed production state | Candidate integration source | Dependency / validation |
|---|---|---|---|
| Listing system-managed fields | Authenticated users can still INSERT/UPDATE `id`, `created_at`, `updated_at`, and can INSERT `expires_at`; staging denies those privileges | `20261219010906_listing_system_managed_fields.sql` | Reconcile exact column grants and trigger/RPC behavior. Test seller create/edit/renew and attempts to forge IDs/timestamps/expiry. Preserve the guarded expiry renewal path. |
| Five listing photos and core validation | Staging uses the five-photo rule and newer core-field validation; production parity is not established | `20261219011941_enforce_five_listing_photos.sql`, `20261219013007_validate_listing_core_fields.sql`, `20261219013029_deduplicate_listing_core_checks.sql` | Compare trigger/function bodies and existing constraints first. Test 0, 1, 5 and 6 photos, invalid price/title/city/details, and legacy rows. |
| Jobs employer attestation | Production lacks the current employer-attestation trigger | `20261216100000_jobs_employer_attestation_guard.sql` | Ensure the current Jobs details shape is compatible; test missing company, missing attestation, >120-character company, non-Jobs listings and valid employer listings. |
| Search RPC | Production lacks `search_public_listings_v2` | `20261219011535_rank_public_listing_search_before_pagination.sql` plus current category filter migrations | Verify the full function signature, return columns, grants and query plan. Test filters/ranking before pagination, currency and salary sorting, duplicates and load-more against a representative dataset. |
| Sender-forged read receipts | Production lacks the INSERT guard requiring `read_at IS NULL` | `20261215172548_message_read_receipt_insert_guard.sql` | Verify the recipient-only UPDATE policy remains valid. Test sender cannot create a Seen message or update another participant's message. |
| Conversation Realtime | Production publishes `messages` but not `conversations` | `20261219011558_enable_conversation_realtime.sql` | Add only after confirming table/publication prerequisites. Verify inbox entry, unread count and latest preview refresh for both participants. |
| Message-level reports | Production lacks `user_reports.message_id`, the unique reporter/message index and strict message-report INSERT policy | `20261219151000_add_message_level_user_reports.sql` | Confirm FK delete behavior preserves reports after message deletion. Apply schema, index and RLS as one reviewed unit; test participant/sender/conversation binding and duplicate rejection. |
| Report rate limit | Production lacks `private.report_rate_limit_events` and `private.enforce_report_rate_limit` | `20261219011356_report_rate_limits.sql` | Check existing report triggers and private schema grants; test 10-per-hour boundary, concurrency, reporter identity and non-client EXECUTE. |
| Report rate-limit cleanup | Production lacks `gomarket-clean-report-rate-limit-events` cron job | `20261219033000_cleanup_report_rate_limit_events.sql` | Requires the report ledger first and pg_cron. Staging-only application is verified; production job must be added only with the report ledger and retention approval. |
| Admin moderation RPCs | Production currently has zero `admin_*` RPCs; staging has ten protected RPCs | Current admin foundation/moderation migrations, including `20261214195059_atomic_admin_moderation_decisions.sql`, `20261214195112_admin_moderation_write_privileges.sql`, `20261214195655_admin_moderation_privilege_followup.sql`, and `20261214203201_admin_moderation_transition_guards.sql` | Reconcile all ten function signatures/bodies, allowlist checks, empty search_path, EXECUTE grants, row locks, audit writes, and table privileges. Test authenticated non-admin denial before enabling the dashboard. |
| Audited chat evidence | Production lacks `admin_record_report_evidence_view` and the matching audited-evidence conversation policy | `20261219012443_gate_admin_chat_evidence_reads_by_audit.sql` plus the admin RPC foundation | Admin audit RPC must exist first. Verify the evidence read is denied until the audit event succeeds, including for direct API calls. |
| Listing-report reason constraint | Production does not accept the current `harassment` reason | Current listing-report reason constraint source must be identified during migration diff | Do not enable the frontend reason in production until the exact CHECK constraint and UI allowed values agree. |
| Contact and notification grants | Staging has newer least-privilege grant migrations; production parity must be compared by actual grants, not filenames | `20261219025803_restrict_contact_details_table_grants.sql`, `20261219030052_restrict_user_notifications_anon_grants.sql`, and related current grant migrations | Preserve owner and unblocked-participant access. Test anonymous denial, owner update and participant read. |

## Behaviors already observed as aligned

These checks do not need to be recreated blindly:
- The `messages` table is in the Realtime publication in both environments.
- The unblocked-conversation visibility policy exists in both environments.
- `seller_follows` has matching owner-controlled INSERT/DELETE and own-follows SELECT policies; the public follower-count function returns only an aggregate count.
- `chat-audio` and `chat-photos` are private buckets with matching participant-aware read, own-folder upload and uploader-only delete policies.
- `user_contact_details` has matching owner-managed and unblocked-conversation participant read policies.
- Message, listing, chat-attachment, saved-search and seller-verification upload rate-limit functions exist in both projects and deny direct browser-role EXECUTE. The identified missing rate limit is specifically the user/listing report throttle.

## Required reconciliation order

1. **Back up production and verify restore capability.** Export schema-only snapshots and relevant catalog metadata for production and staging.
2. **Build the object-level diff.** Compare columns/types/defaults/constraints/indexes, function signatures and full definitions, trigger definitions, table/column grants, RLS expressions, Storage policies/bucket limits, Realtime publication membership, extensions and cron jobs.
3. **Resolve migration ledger divergence.** Produce a reviewed mapping from old production migration names to current staging behaviors. Never insert fake migration-history rows just to make the version lists look alike.
4. **Apply foundational privilege and data-integrity changes to a production-like clone.** Listing system-managed fields, listing validation, Jobs attestation and required RLS/grants must pass first.
5. **Apply chat/report dependencies.** Read-receipt guard, message-level report schema/policy, report throttle, conversation publication and audited evidence path. Add the report cleanup job only after the report ledger exists.
6. **Apply the admin RPC bundle.** Install functions and audit tables/grants before the audited-evidence policy and before enabling the dashboard paths.
7. **Apply/replace the public search RPC.** Verify the current frontend signature and realistic query performance before enabling the new search client path.
8. **Run two-account and admin/non-admin acceptance tests** on the clone, including direct REST/RPC calls that bypass the UI, storage downloads/deletes, Realtime and pagination.
9. **Review a rollback/restore plan and obtain explicit owner approval.** Only then prepare a narrowly scoped production change window.
10. **Post-change verify.** Re-run the read-only parity SQL, confirm scheduled jobs, run the production smoke tests and monitor errors. Keep the old production deployment and database restore point available.

## Release gates

- Production must not receive the current frontend paths that depend on missing columns, RPCs, policies, constraints or Realtime publications until the matching database behavior is live.
- The staging cleanup migration was applied and verified on staging only; production remains unchanged.
- The integration branch and PR #200 remain unmerged. A READY Vercel Preview is not a production deployment.
- Production deployment and production database changes require explicit owner approval.


## Live ledger refresh and dependency-aware rollout addendum

**Refreshed:** 2026-12-26 by read-only Supabase catalog/tool checks.  
**Current live migration ledgers:** staging has **67** entries (latest `20261222021151`); production has **49** entries (latest `20261213102233`). The earlier 66-entry staging count above is superseded. The two live version sets still have no shared version IDs. This count refresh does not imply schema parity or that any migration is safe to replay.

### Dependency-aware rollout bundles (clone first; not a production execution order)

The following groups describe functional dependencies, not permission to replay filenames in timestamp order. Before each bundle, compare the exact live objects and data against its preconditions. Build a reconciled clone script from the diff, not from a blind migration replay.

1. **Backup and baseline (mandatory first):** verified production database export/restore, schema/catalog snapshots, Storage inventory/backup, and a disposable production-like clone. Stop if restore is not demonstrated.
2. **Identity, seller trust and moderation foundation:** profile trust-flag hardening and email/profile synchronization; seller trust/moderation event history and listing snapshots; moderation operation locks, expiry recovery and stale-lock reconciliation. Preserve existing users and moderation state. Install the schema and RPC/function dependencies before deploying `moderate-user` v3. Keep the function's JWT verification enabled.
3. **Listing integrity and seller privileges:** preflight existing rows first; reconcile core-field constraints and duplicate checks, five-photo limit, Jobs employer attestation, system-managed identity/timestamp/expiry fields, and least-privilege grants. The final listing-column grant reconciliation (`20261222110000_reconcile_listing_column_write_grants.sql`) must be evaluated after earlier listing grant changes because it removes legacy column grants and re-grants the current seller field allowlist. Verify renewal still works through the guarded server-calculated expiry path. Do not validate constraints until existing data passes.
4. **Photo-storage integrity:** reconcile the shared-photo reference guard in dependency order: initial reference guard, move helpers into the non-exposed `listing_photo_guard` schema, then include legacy raw-path references. Confirm the Storage bucket and policy state first. Deploy `cleanup-listing-photos` v3 only after the SQL guard and ownership rules are live; retain `verify_jwt=true`. A missing cleanup function should fail deletion safely, not be bypassed by a weaker client-side delete.
5. **Chat and report integrity:** apply the sender-forged `read_at` INSERT guard; add message-level report column/FK/index/policy; add report rate-limit ledger and trigger for both report tables; add conversation Realtime publication only after confirming the publication and table exist. Add report-rate-limit cleanup scheduling only after the ledger exists and retention/cron behavior is approved.
6. **Admin authorization and audit:** install the moderation/admin schema and protected RPC foundation before any admin UI path is enabled. Reconcile admin table grants and function EXECUTE grants; verify every privileged function checks `auth.uid()` and `admin_users`. Update the audit action CHECK constraint to include every action actually emitted by the installed RPCs **before** enabling those RPCs. The current source constraint migration enumerates 24 actions; the live staging and production constraints were both read and currently contain only the original 17, so the seven newer action values are absent in both. Install the audited chat-evidence RPC/policies only after the audit foundation and message/report schema exist. Test non-admin denial with direct RPC/REST calls.
7. **Search and category behavior:** reconcile the category filter/schema functions first, then the current `search_public_listings_v2` definition and grants. Confirm the frontend's argument and return shape exactly, and test ranking/filtering before pagination, currency, Jobs salary and category-specific filters against representative data.
8. **Secondary grants and performance:** reconcile contact-details, notification, blocks, favourites/reviews, FK indexes and RLS init-plan changes only after confirming the corresponding objects and intended client workflows. Do not treat a filename as proof that an object is absent or present.
9. **Clone acceptance and release candidate:** run two-account seller/buyer tests, admin/non-admin negative tests, shared-photo deletion tests, chat/voice after reload, listing create/edit/renew, Jobs validation, search pagination, rate-limit boundaries, Realtime, and backup restore. Then perform a fresh object-level parity check and obtain explicit owner approval before any production window.

### Optional service payments — explicitly excluded from core rollout

A read-only catalog check found `public.service_payment_orders` absent in both staging and production. The frontend service-payment integration is disabled by default behind `VITE_ENABLE_SERVICE_PAYMENT_ORDERS`. Keep it disabled. Do not treat the service-payment review RPC fix or the audit action value as evidence that payment orders are deployable; first design and test the order schema, payment provider/webhook verification, idempotency, refunds/disputes and audit flow.

### Additional live verification on 2026-12-26

- The deployed `admin_audit_logs_action_check` definition was queried directly in both staging and production. Both allow the same original 17 actions and omit the seven newer moderation action values. The source migration `20261226010000_sync_admin_audit_action_constraint.sql` preserves the original set and adds the seven values; it remains unapplied.
- No database changes, migration-history edits, Edge Function deployments, Storage changes, merges or production deployments were performed during this refresh.
- The source plan and the migration files have been reviewed for dependency grouping only. No production-like clone or restore test has yet been run, so the sequence remains a review plan, not an approved execution script.


### Newly confirmed profile trust-flag privilege gap — 2026-12-26

A fresh read-only comparison of `information_schema`, `pg_policies` and `auth.users` triggers confirmed the profile hardening migration is a critical production prerequisite:

- **Production** still has an authenticated `INSERT` policy on `public.profiles`, table-level INSERT, and column-level INSERT grants including `identity_verified`, `phone_verified`, `email_verified`, `id`, and other profile fields. Its trust-field guard trigger is UPDATE-only, so it does not protect the INSERT path.
- **Staging** has no authenticated profile INSERT policy or table-level INSERT grant. It grants only public profile SELECT and authenticated updates to the editable profile fields.
- Both environments retain the `auth.users` `on_auth_user_created` trigger and its protected `handle_new_user()` function, so trusted Auth-trigger profile creation exists.
- **Production is missing** the `sync_profile_email_verification` trigger on `auth.users`; staging has it. Production's phone-sync trigger also synchronizes email state only when phone fields change, so email confirmation alone is not reliably synchronized.
- The source migration `20261215120000_profile_trust_flag_hardening_current_main.sql` removes table and legacy column INSERT grants, drops the browser INSERT policy, adds the email-confirmation sync trigger, and backfills current email/phone flags from Auth. Its source regression tests assert those protections.

This is a confirmed catalog/privilege mismatch, not a live exploit demonstration. The migration has **not** been applied to production. On a production-like clone, test that a normal authenticated user cannot insert a profile or forge any verification flag, while the Auth signup trigger still creates a profile and email confirmation updates `email_verified`. Recheck profile display/edit behavior and existing account rows before any approved rollout.


Profile migration data preflight (same read-only refresh, 2026-12-26):
- Staging currently has 0 Auth users and 0 profiles, so it cannot validate signup/profile synchronization with existing accounts.
- Production currently has 5 Auth users and 5 profiles, with 0 orphan profiles, 0 Auth users missing profiles, and 0 current email/phone verification-flag mismatches.
- The zero mismatch count is a point-in-time snapshot; it does not remove the need for the missing production email-confirmation trigger or the browser INSERT/trust-flag privilege fix. Repeat the counts immediately before a clone rehearsal and approved rollout.



### Follow-up source review — audit constraint and optional payment RPC (2026-12-26)

- **Admin audit action constraint:** the candidate migration `20261226010000_sync_admin_audit_action_constraint.sql` preserves the 17 existing action values and adds the seven action values emitted by the current moderation RPC set (24 total). The live staging and production constraints were both read-only checked and still contain only the original 17. This migration is a prerequisite **before** enabling/deploying RPC paths that emit the seven newer values; otherwise the audit INSERT can violate the CHECK constraint and roll back the enclosing moderation transaction. The migration remains unapplied to both projects.
- **Optional service-payment review RPC:** source review found the candidate fix `20261226033000_fix_service_payment_review_row_detection.sql` replaces a `FOUND` check after dynamic `EXECUTE` with `GET DIAGNOSTICS ... ROW_COUNT`. Dynamic `EXECUTE` does not set PL/pgSQL `FOUND`, so the prior row-existence test is incorrect. However, `public.service_payment_orders` is absent in both staging and production and the frontend feature flag is false by default. Keep service payments excluded from the core release; do not deploy or enable this RPC until the order schema, payment-provider verification, idempotency, refund/dispute handling, audit flow and end-to-end tests are designed and verified.
- These are source-level findings and dependency notes, not live RPC acceptance tests. No migration was applied, no payment feature was enabled, and production remained unchanged.


### Follow-up live data and listing-lifecycle preflight — 2026-12-26

Read-only aggregate checks were repeated against production before preparing the listing/profile integrity rollout:

- **Profiles/Auth:** 5 profile rows and 5 Auth users; zero profiles without a matching Auth user; zero email-verification flag mismatches; zero phone-verification flag mismatches. The trusted `on_auth_user_created` trigger exists. Production still has **no** `sync_profile_email_verification` trigger, while staging has one. The profile trust migration's backfill would update zero rows at this snapshot, but the missing trigger and browser INSERT/verification-field grants remain real security gaps. These counts are a point-in-time preflight, not proof of runtime signup/confirmation behavior.
- **Listings:** 5 production listings; zero invalid title lengths (3–80), descriptions over 500 characters, unsupported cities/categories, listings with more than five photos, or active listings already past expiry. This supports data compatibility with the listed core constraints at this snapshot only; repeat immediately before any clone rehearsal or approved rollout.
- **Expiry behavior difference:** both databases currently have the `listings_refresh_expiry` trigger. Production's `refresh_listing_expiry_on_reactivation()` only resets expiry when the existing expiry is NULL or already elapsed. Staging's function resets expiry to 30 days from now whenever a listing is newly activated, even when its prior expiry is still in the future. The candidate `20261219010906_listing_system_managed_fields.sql` therefore changes reactivation semantics as well as adding the missing caller-side expiry guard and `renew_listing(uuid)` RPC. Treat this as an intentional behavior change to validate on a production-like clone: seller pause/reactivation, already-expired listing reactivation, admin hide/restore, and renewal must all be tested. Preserve database-calculated expiry and never permit a browser-supplied arbitrary expiry.
- **Current production refresh function:** it is SECURITY INVOKER, but its current search path is `public`; the staging candidate uses `pg_catalog, public` and qualifies `now()` with `pg_catalog`. Reconcile the exact definition and trigger order in the clone rather than assuming the function name proves parity.

No profile or listing rows were changed. No production or staging migrations, grants, triggers, or functions were modified.


### Chat, report and Realtime live parity refresh — 2026-12-26

A read-only comparison of `pg_policies`, `information_schema.role_column_grants`, `information_schema.columns` and `pg_publication_tables` found additional production blockers:

- **Message insert hardening:** staging grants authenticated INSERT only on the message payload fields and its INSERT policy requires `read_at IS NULL`. Production still grants INSERT on `id`, `created_at` and `read_at` as well, and its sender policy does not enforce `read_at IS NULL`. This allows clients to submit forged message timestamps/IDs/read receipts subject to other constraints. Apply the existing read-receipt INSERT guard and reconcile column grants before release; test direct REST inserts with forged fields are rejected.
- **Message-level reports:** staging has `user_reports.message_id`, the FK/indexes, column grants and an INSERT policy that validates the reported message belongs to the conversation and was sent by the reported user. Production has no `message_id` column and its report INSERT policy lacks that message-level validation. The current UI submits `message_id`; therefore message-specific reporting is not production-ready until the schema, grants and policy are reconciled.
- **Report write surface:** production still grants authenticated users INSERT on system fields such as `id`, `created_at` and `status`, and UPDATE on all listed report columns. Staging narrows INSERT to reporter-supplied fields and does not expose direct UPDATE to authenticated users. Production also retains an admin direct-update policy; staging routes moderation through protected RPCs. Reconcile grants and remove direct browser mutation paths before enabling the updated report/admin UI.
- **Admin chat evidence:** production's conversation and message SELECT policies allow any `admin_users` member to read reported chat evidence without the audited-report/evidence-view condition present in staging. Staging requires an audit record tied to a report and recent evidence-view action. Reconcile these policies and test a normal admin cannot read conversation/message rows before recording the required evidence audit.
- **Conversation Realtime:** staging publishes both `public.conversations` and `public.messages` to `supabase_realtime`; production publishes only `public.messages`. Production inbox/conversation updates may therefore be stale or fail to arrive until the conversations publication is reconciled and verified.
- **Block-aware storage and contact controls:** both environments currently show participant-aware chat-audio/photo read policies, blocked-pair upload denial and blocked-pair contact-detail denial. This is catalog parity only; two-account runtime tests remain required.

The query was read-only. No policies, grants, columns, publication membership, data or migration history were changed. The findings above are confirmed live catalog differences, not proof that a particular exploit has been executed.


### Staging admin audit action constraint — applied and verified 2026-12-26

This addendum supersedes the earlier snapshot above that described both environments as having only the original 17 action values.

- Staging preflight confirmed the existing CHECK constraint contained the original 17 values and `admin_audit_logs` had zero rows.
- Applied the reviewed source migration `20261226010000_sync_admin_audit_action_constraint.sql` to **staging only**.
- Postflight confirmed staging now allows all 24 action values, including the seven newer moderation actions. No audit rows were inserted, updated or deleted.
- Production was queried read-only after the staging change: it still has the original 17-action constraint and its six existing audit rows. No production migration or write was performed.
- Supabase recorded the staging application as `20261225233828 sync_admin_audit_action_constraint`, while the repository source file is timestamped `20261226010000`. This is a ledger-ID mismatch. Do not edit migration history manually or assume the repository filename is already recorded; future reconciliation must identify the applied staging change by its live constraint definition and document the equivalent version.
- The staging security advisor reports no critical-severity finding. It reports informational no-policy lints for private rate-limit/operation-lock tables that intentionally deny browser access, and a SECURITY DEFINER warning for `get_seller_follower_count(uuid)`. Source inspection confirmed that function returns only `count(*)`, has an empty search_path and exposes no follower identities; its public aggregate behavior is intentional. The authenticated SECURITY DEFINER moderation RPC warnings remain expected only because those RPCs enforce server-derived `auth.uid()` plus `admin_users` membership; they still require non-admin runtime denial tests.
- This does not prove the moderation RPCs work end-to-end, and it does not authorize production rollout. Production's audit constraint remains a required production-specific migration step before enabling RPCs that emit the seven new actions.


### Candidate follow-up for production user-report grants — 2026-12-26

The live table-grant query additionally confirmed production has table-level `INSERT`, `UPDATE` and `DELETE` on `public.user_reports` for `authenticated`; staging has only table-level `SELECT`. Production also retains column-level INSERT grants for `id`, `created_at` and `status`, plus broad column-level UPDATE grants. The source migration `20261214203000_admin_moderation_write_privileges.sql` revokes UPDATE and DELETE but does not explicitly revoke the table-level INSERT or all legacy INSERT column grants.

A candidate follow-up migration, `20261226060000_restrict_user_report_write_privileges.sql`, has now been added to PR #200. It revokes browser INSERT/UPDATE/DELETE table privileges and legacy INSERT/UPDATE column grants, then restores only INSERT on `reporter_id`, `reported_user_id`, `conversation_id`, `reason` and `message_id`. It preserves existing SELECT access under RLS. A source-contract regression test was added. Both files remain unapplied; test results must be checked on the exact new commit before treating the source change as validated.


### Superseding live update — staging audit constraint rollout and migration ledger (2026-12-26)

A separate staging-only rollout has now applied the reviewed audit action constraint migration. Fresh read-only postflight confirms:
- Staging `admin_audit_logs_action_check` now allows all 24 action values. Staging has 0 audit rows.
- Supabase recorded the applied migration as `20261225233828 sync_admin_audit_action_constraint`, while the repository source filename is `20261226010000_sync_admin_audit_action_constraint.sql`. This is a migration-ID mismatch; do not edit migration history manually or assume filename parity.
- Production remains unchanged: its constraint still allows only the original 17 actions, and it retains 6 audit rows (two each for `listing_hidden`, `listing_restored`, and `support_ticket_reopened`). Production still needs its own clone-tested, approved reconciliation before enabling the newer RPC action paths.
- The staging migration ledger now has **68** entries (latest `20261225233828`); production remains at **49** (latest `20261213102233`). There are still zero shared version IDs.

This supersedes the earlier 2026-12-26 note in this document that both environments had 17 allowed values and that the migration was unapplied to both. No production migration, write, or deployment was performed.
