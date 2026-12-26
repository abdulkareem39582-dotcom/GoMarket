# GoMarket production migration dependency review

**Reviewed:** 2026-12-26  
**Branch:** `integration/a11y-profile-message-security` (PR #200)  
**Scope:** Read-only comparison of migration ledgers and source migrations; release sequencing guidance.  
**Status:** Planning only. No database migration, data mutation, Edge Function deployment, production setting change, PR merge, or production deployment was performed.

## 1. Current migration-ledger evidence

A fresh `list_migrations` read returned:

| Environment | Recorded migrations | Latest recorded version |
|---|---:|---|
| Staging (`xrkcbyohxnhbafqgrkfa`) | 68 | `20261225233828` |
| Production (`rxfqmhcgdzcyqnaezxfp`) | 49 | `20261213102233` |

The two ledgers have no shared version IDs. Staging starts from a baseline snapshot of a production schema; production has older migration names and versions for many equivalent features. **Do not bulk replay the staging migration folder, fabricate migration-history rows, or run an unrestricted `supabase db push`.** Classify each behavior against live catalogs first.

## 2. Dependency-ordered production reconciliation

This is a planning order, not authorization to apply changes. A production-like clone, backup and restore test, explicit pre/postconditions, and owner approval are required before production rollout.

### Gate 0 — Recovery and baseline
1. Confirm production backup/PITR coverage and perform a restore test to a separate environment.
2. Export schema/catalog snapshots for both projects.
3. Record production row counts and compatibility checks for affected tables.
4. Map existing production objects to staging behavior, including functions, triggers, policies, column grants, Storage policies, publication membership, extensions and cron jobs.

### Gate 1 — Auth/profile trust boundary
1. Verify the trusted Auth profile-creation trigger and function owner/search_path.
2. Add email-verification synchronization and verify phone/email sync behavior.
3. Remove browser profile INSERT/write paths that allow clients to set trust flags.
4. Verify new signup, confirmation changes and direct REST attempts with disposable staging accounts.

Do not revoke browser INSERT before confirming the trusted Auth trigger creates profiles correctly.

### Gate 2 — Listing lifecycle and write permissions
1. Reconcile listing/photo reference guard helper schema, helper function permissions, trigger and advisory-lock behavior.
2. Reconcile suspended-account activation and moderation-hidden-state guards.
3. Reconcile expiry refresh, expiry-write guard and owner-only renewal RPC.
4. Reconcile Jobs employer-attestation trigger.
5. Audit existing rows, then validate the five-photo and core title/description/city/category constraints. Never delete or rewrite existing customer data to make constraints pass.
6. Apply system-managed field restrictions and the exact seller column allowlist.
7. Apply the final least-privilege cleanup of table and column grants.
8. Verify create/edit/renew/status transitions, admin moderation, non-owner denial, and attempts to forge IDs/timestamps/expiry.

**Important coupling:** the seller column allowlist includes `status` and `expires_at`. It is unsafe to apply the grant migration by itself; its safety depends on the complete expiry, suspended-account, moderation-hidden and Jobs guard chain. The later column-grant reconciliation must be coordinated with the earlier system-managed-fields and least-privilege migrations.

### Gate 3 — Listing-photo storage deletion
1. Install and verify the database-side shared-reference guard, legacy-path reference check and transaction lock.
2. Reconcile Storage DELETE policies so referenced objects cannot be deleted.
3. Deploy the matching `cleanup-listing-photos` Edge Function only after database and Storage dependencies exist.
4. Test owner deletion, non-owner denial, failed-upload cleanup, legacy path references and concurrent attach/delete behavior using two disposable accounts.

Production currently has no `cleanup-listing-photos` function; staging has active v3. Do not deploy the staging function as a standalone fix.

### Gate 4 — Reports and chat privacy
1. Install the server-side report-rate-limit ledger/function and attach triggers only after confirming both report tables and reporter columns.
2. Add message-level report schema, FK, indexes and participant/message-bound INSERT policy.
3. Install the sender read-receipt guard; verify sender cannot set `read_at` and only the recipient can mark a message read.
4. Add `conversations` to Realtime only after verifying publication and RLS behavior.
5. Install the audited chat-evidence RPC and audit policy together. The evidence policy must not be opened before the RPC/audit relationship is functional.
6. Verify block visibility, attachment blocking, message report ownership, duplicate rejection, rate limits, unread inbox refresh and audited evidence denial for non-admins.

### Gate 5 — Admin moderation and durable recovery
1. Reconcile audit table structure, append-only protections, report references and existing audit action values.
2. Expand `admin_audit_logs_action_check` to include every action emitted by the current moderation RPCs **before enabling those RPCs**.
3. Install admin RPCs with server-derived `auth.uid()`, explicit `admin_users` membership checks, pinned empty search paths, minimal EXECUTE grants, row locks and atomic audit writes.
4. Revoke legacy direct browser writes and broad admin table grants only after all intended UI operations have working RPC replacements.
5. Install moderation operation-lock, event-history, snapshot, recovery and transition-guard dependencies.
6. Deploy `moderate-user` v3 only after the matching database objects and policies are verified.
7. Test every admin RPC as an administrator and as an authenticated non-admin; test failure recovery, retries, stale locks and audit append-only behavior.

**New source finding and rollout update:** the live production action CHECK constraint still lists only the original 17 values. The PR migration `20261225233828_sync_admin_audit_action_constraint.sql` expands this to 24 values, including the seven newer moderation/payment-review action names. It has now been applied to **staging only** and read-only postflight confirmed all 24 values; Supabase recorded it as `20261225233828 sync_admin_audit_action_constraint` (different from the repository filename). Staging has zero audit rows. Production remains on the original 17-value constraint and has six existing rows across `listing_hidden`, `listing_restored`, and `support_ticket_reopened`. The migration preserves all 17 original values and adds the seven new ones. Production still requires its own clone-tested, approved reconciliation before enabling any RPC that emits the new values.

### Gate 6 — Search and optional integrations
1. Reconcile the exact `search_public_listings_v2` signature, return columns, grants, category/detail filters and query plan.
2. Deploy the frontend path that calls v2 only after the RPC exists and anonymous/authenticated tests pass.
3. Keep activity tracking, marketplace transactions and service-payment features disabled until their schemas, RLS, providers and end-to-end acceptance tests exist.

**Optional payment note:** `service_payment_orders` is currently absent in both staging and production. The PR migration `20261226033000_fix_service_payment_review_row_detection.sql` repairs row-count detection inside the admin payment-review RPC, but that function depends on the missing table. Treat it as a deferred optional-feature migration; do not enable or roll it out as a core marketplace dependency.

## 3. Source-level migration hazards to verify in the clone

- Constraints added with immediate validation can fail if even one legacy row is incompatible. Repeat the data audit immediately before applying; stop for owner-approved remediation if invalid rows exist.
- Listing permission migrations are order-sensitive because table-level REVOKE does not remove column-level grants. Re-query effective table and column privileges after the complete group.
- SECURITY DEFINER admin and storage helper functions require explicit authorization checks, pinned search paths, minimal EXECUTE grants and advisor review.
- The audited-evidence policy depends on a matching audit row and a working evidence-view RPC. Verify both conversation and message reads, including direct API requests.
- Realtime publication membership does not replace RLS; test participant isolation after adding `conversations`.
- Edge Functions and database migrations are coordinated releases. Verify JWT validation, caller ownership, secrets and exact deployed source hashes.

## 4. Required acceptance evidence before production

- Restored production backup on a separate environment.
- Schema/object parity report with each migration classified as already present, equivalent under a different ID, required, or unsafe.
- Successful disposable-account signup/profile tests.
- Buyer/seller two-account listing, favourite, photo deletion, chat, voice-after-reload and block/report tests.
- Admin and non-admin negative tests for every moderation RPC and audited chat evidence.
- Realtime inbox/unread tests, search pagination/filter tests, Jobs attestation tests and rate-limit boundary/concurrency tests.
- Physical mobile/tablet/desktop smoke tests and legal/privacy publication approval.
- Named rollback owner, incident contact, monitoring and support coverage.

## 5. Current disposition

- PR #200 remains a draft integration candidate; this review does not authorize merge.
- This documentation review made no database changes. A separate staging-only application of the audit-action constraint is now verified; production remains unchanged.
- Production migration rollout remains blocked pending backup/restore evidence, clone acceptance tests, exact object mapping and explicit owner approval.
- The next safe work is to continue source/catalog review and prepare a clone-tested, narrowly scoped reconciliation bundle—not to apply migrations to production.


### Ledger-count correction — live query refresh

The staging migration count in Section 1 was refreshed again after the staging-only audit-constraint rollout: **68** entries (latest `20261225233828`); production remains **49** (latest `20261213102233`). A direct SQL count and the Supabase migration-list response agree. The version sets still have zero shared IDs. The source migration is named `20261225233828_sync_admin_audit_action_constraint.sql`, while the staging ledger records `20261225233828`; do not manually rewrite migration history or infer equivalence from the name alone.


## Static DML/destructive-operation scan

A read-only scan of the PR migration patch found no added `DROP TABLE`, `DROP COLUMN`, or executable `TRUNCATE TABLE` statements. The occurrences of `TRUNCATE` in the patch are privilege revocations, not table truncations. This is a source scan, not proof that every migration is safe.

Data-changing behavior that still requires clone rehearsal and pre/postcondition checks:
- The profile hardening migration backfills `email_verified` and `phone_verified` from `auth.users`.
- Report-rate-limit enforcement removes that caller's events older than 24 hours; the scheduled cleanup job removes events older than two days.
- The saved-search limit trigger removes the oldest saved search when a user attempts to exceed the ten-search limit.
- Moderation RPCs hide eligible active listings on suspension/ban and restore only the exact snapshotted listings that still meet ownership/status/expiry checks.
- Moderation recovery functions delete only operation-lock rows matching the specified target, operation and state.
- Audit history and moderation event history are intended to be append-only; preserve all existing production audit rows and never truncate or rebuild those tables.

The production preflight currently finds six existing audit rows (two each for `listing_hidden`, `listing_restored`, and `support_ticket_reopened`); staging has zero. Repeat the row/action inventory immediately before the clone rehearsal and production window.


## Live listing grants and lifecycle-trigger comparison

Fresh read-only catalog queries on 2026-12-26 confirmed:

- **Staging:** authenticated has table-level SELECT/DELETE, but no table-level INSERT/UPDATE. Column-level INSERT is limited to seller fields (`user_id`, title/price/currency/city/category/condition/description/photo_urls/details); column-level UPDATE is limited to seller-editable fields plus `status` and guarded `expires_at`. No browser INSERT/UPDATE grant exists for `id`, `created_at`, or `updated_at`; no INSERT grant exists for `expires_at`.
- **Production:** authenticated still has table-level INSERT and UPDATE plus column-level writes to system-managed `id`, `created_at`, `updated_at`, `expires_at`, and `user_id`. This permits client-supplied system values unless other database guards reject them; the current production catalog does not have the staging guard chain.
- **Staging trigger set** includes the photo-reference guard, suspended-account activation guard, moderation-hidden-state guard, expiry-write guard, and Jobs employer-attestation guard. **Production** currently has only the older listing rate-limit, expiry-refresh, updated-at, follower/saved-search notification and risk-scan triggers among those reviewed.
- **Expiry semantics differ:** staging resets expiry to 30 days from now whenever a listing is newly activated (including reactivation even if the previous expiry is still in the future). Production only resets on activation if the previous expiry is NULL or already elapsed. Staging also has `guard_listing_expiry_write()` and owner-only `renew_listing(uuid)`; production has neither.
- The seller column allowlist deliberately retains `status` and `expires_at` updates. Therefore it must be released with the full suspended-account, moderation-hidden-state, Jobs, expiry-write and renewal guard chain—not as an isolated grant change.

This confirms a critical coupled rollout: database-controlled listing lifecycle and least-privilege grants must be treated as one tested unit. Clone acceptance must include seller pause/reactivation, expired reactivation, owner renewal, admin moderation hide/restore, non-owner denial, and attempts to forge IDs/timestamps/expiry. No production grants, triggers or functions were changed.


## 7. Follow-up live comparison — user report write privileges (2026-12-26)

Read-only catalog queries against staging and production confirmed a concrete report-table privilege gap:

| Check | Staging | Production |
|---|---|---|
| `user_reports.message_id` | Present (nullable UUID) | Absent |
| Table-level authenticated INSERT | None | Present |
| Table-level authenticated UPDATE | None | Present |
| Table-level authenticated DELETE | None | Present |
| Column-level authenticated INSERT | `reporter_id`, `reported_user_id`, `conversation_id`, `reason`, `message_id` | Includes system fields `id`, `created_at`, `status`, plus report fields |
| Column-level authenticated UPDATE | None | Broad legacy grants across report columns |
| Message-aware INSERT policy | Validates message belongs to the conversation and was sent by the reported participant | Current policy validates conversation participants but does not bind `message_id` to the message/conversation/sender |

The integration migration pair is therefore dependency ordered:

1. `20261219151000_add_message_level_user_reports.sql`: add nullable `message_id`, FK with `ON DELETE SET NULL`, supporting indexes, and the strict participant/message-bound INSERT policy.
2. `20261226060000_restrict_user_report_write_privileges.sql`: revoke table-level and legacy column-level browser INSERT/UPDATE/DELETE grants, then grant INSERT only on the five reporter-supplied fields.

The second migration references `message_id` and must not be applied before the first migration or an independently verified equivalent schema/policy change. Applying the grant migration alone would narrow writes but would not supply the missing message binding on production. Applying only the message-level migration would leave production's broad table-level INSERT/UPDATE/DELETE privileges in place.

Frontend source review confirms both chat-report insert paths provide the allowed fields: conversation reports provide reporter, reported user, conversation and reason; message reports provide those fields plus message ID. Admin report state changes use the protected admin RPC path, not direct browser UPDATE.

**Preflight required before production rollout:** inspect existing report rows and constraints; verify FK target and delete behavior; verify the exact `user_reports` RLS policies; run disposable reporter/non-reporter/admin tests; verify duplicate message-report rejection and non-owner denial; then query table and column privileges after each migration. No data mutation or migration was performed during this review.


## 8. Follow-up live comparison — listing report write privileges (2026-12-26)

A second read-only catalog comparison found the same class of issue on `public.listing_reports`:

- Staging has no authenticated table-level INSERT/UPDATE/DELETE grant. It grants INSERT only on `listing_id`, `reporter_id`, `reason`, and `details`; SELECT remains available under reporter/admin RLS.
- Production has table-level authenticated INSERT, UPDATE, DELETE, plus column-level INSERT grants on `id`, `created_at`, and `status`, and broad UPDATE grants.
- Both environments have the same table columns and the same reporter INSERT predicate: reporter must be the signed-in user, the listing must exist and be active, and the reporter cannot report their own listing.
- Production still has an admin-only direct UPDATE RLS policy; staging uses the protected `admin_update_listing_report` RPC path instead. The current AdminDashboard calls that RPC for status changes.

**Integrity risk:** because the INSERT policy does not constrain the supplied `status`, production's legacy INSERT grant lets an authenticated reporter supply a non-default moderation status. It also lets the client forge report IDs and creation timestamps. RLS still limits report rows, but does not repair these writable system fields.

**Recommended reconciliation:** add a dedicated migration (created through the Supabase CLI migration workflow) that revokes authenticated table-level and column-level INSERT/UPDATE/DELETE privileges, removes legacy column-level grants, then grants INSERT only on `listing_id`, `reporter_id`, `reason`, and `details`. Keep SELECT privileges and reporter/admin SELECT RLS. Remove the direct admin UPDATE policy only after verifying the protected admin RPC is installed and tested in that environment. No migration was created or applied during this review.

**Acceptance tests:** authenticated reporter can submit a report for another user's active listing; cannot report own/inactive/nonexistent listings; cannot set `id`, `created_at`, or `status`; cannot update/delete any report; non-admin cannot read other reporters' reports; admin RPC can change status and writes the expected audit event. Verify table and column grants after rollout.


## 9. Follow-up effective privilege audit — DDL and audit-log access (2026-12-26)

A read-only inventory of authenticated table-level write/DDL privileges, RLS state and effective privileges found additional gaps:

### Staging: excess DDL privileges on user-owned tables

`has_table_privilege('authenticated', ...)` returned **true** for `TRUNCATE`, `REFERENCES` and `TRIGGER` on both `public.user_blocks` and `public.user_notifications` in staging. The same checks returned false for both tables in production.

RLS is enabled on both tables, but PostgreSQL `TRUNCATE` is not row-filtered by RLS. The application has no client-side need to create triggers, foreign keys or truncate either table. This is an excess privilege in staging and means staging is not yet a clean least-privilege baseline. Revoke these three privileges from `PUBLIC`, `anon` and `authenticated` on both tables, then re-run `has_table_privilege` checks. Preserve intended row-level INSERT/UPDATE/DELETE behavior: in particular, notification owners need their existing read-status update path, and users need their own block insert/delete path.

### Production: direct admin audit-log insertion

Production currently grants authenticated table-level INSERT/UPDATE/DELETE on `admin_audit_logs`. Its RLS policies include an admin-only INSERT policy that accepts a row when `admin_id = auth.uid()` and the caller is in `admin_users`. Staging instead grants authenticated SELECT only and has no browser INSERT policy. Production UPDATE/DELETE grants currently have no matching RLS policies, but should still be revoked.

**Integrity risk:** a production admin can create audit rows directly, outside the protected moderation RPC path. That can create unverified/fabricated audit entries and weaken the reliability of audited evidence. Production should revoke browser INSERT/UPDATE/DELETE and all residual column write grants only after the protected audit-writing RPCs and their dependent moderation functions are deployed and verified. Keep the admin-only SELECT policy.

### Production: unnecessary admin membership write grants

Production also grants authenticated table-level INSERT/UPDATE/DELETE on `admin_users`, while the only inspected policy is SELECT of the caller's own admin row. RLS currently blocks direct writes, but the grants are unnecessary. Revoke all browser table and column writes and retain only authenticated SELECT under the own-row policy, matching staging.

### Other broad grants requiring ordered reconciliation

The same inventory found production-only table-level writes on `conversations`, `profiles`, `seller_verification_requests`, and `user_moderation`. Their RLS policies currently limit or deny many of those operations, so table grants alone do not establish a row-level exploit. Nevertheless, production must be reconciled to the staging least-privilege model only after checking each frontend operation and server-side RPC replacement. In particular, profile INSERT remains a trust-boundary issue; seller verification review must move to protected admin RPCs; conversation metadata should remain immutable to browser clients; and user moderation state must be server-managed.

No privileges, policies, data or functions were changed during this audit. All findings are catalog/effective-privilege observations, not destructive runtime tests.


## 10. Default privileges and public-schema RLS coverage (2026-12-26)

Read-only catalog checks found the same PostgreSQL default ACLs in staging and production: newly created tables in `public` inherit broad table privileges for `anon`, `authenticated` and `service_role` from the current owner/default-privilege configuration. These include ordinary DML and DDL-related table privileges. This explains why table-specific migrations that revoke only anonymous access can leave authenticated `TRUNCATE`, `TRIGGER` and `REFERENCES` privileges behind.

A separate catalog check found **no public ordinary/partitioned table with browser SELECT or INSERT privileges and RLS disabled** in either staging or production at the time of review. This is a useful current-state check, not a guarantee for future migrations.

**Migration rule:** every new table in an exposed schema must explicitly enable RLS and define its intended policies, then reduce table/column grants to the minimum required. The project-wide default ACLs should be reviewed separately in a production-like clone; do not globally revoke or rewrite them during this release without mapping all current Data API dependencies. The immediate remediation remains table-specific revocation of unnecessary DDL privileges on `user_blocks` and `user_notifications`.


## 11. SECURITY DEFINER public execution audit (2026-12-26)

A read-only inventory of every `SECURITY DEFINER` function in the exposed `public` schema found one function executable by `anon` in both staging and production: `public.get_seller_follower_count(uuid)`. All other inspected SECURITY DEFINER functions deny anonymous execution; admin RPCs are executable by authenticated users only and use an empty/fixed search path.

The public function body is:

```sql
select count(*)::bigint
from public.seller_follows
where seller_id = p_seller_id;
```

It is `STABLE`, sets an empty search path, schema-qualifies `public.seller_follows`, and returns only an aggregate count. The underlying `seller_follows` table has RLS enabled, denies anonymous SELECT, and permits authenticated SELECT only for the caller's own follows. Its INSERT/DELETE policies bind follower identity to `auth.uid()` and prohibit self-following. This makes the public aggregate count an intentional narrow disclosure rather than general access to follower identities; confirm product/privacy acceptance because it reveals the follower count for any supplied seller UUID.

No additional public-executable SECURITY DEFINER function or unsafe search-path issue was identified in this inventory. This is a catalog/source review, not proof against every possible side channel. No database change was made.


## 12. Supabase advisor classification — live staging and production (2026-12-26)

Fresh Supabase `get_issues` checks were run against both projects. Staging returned **zero critical findings**. The warning-level SECURITY DEFINER checks were reviewed against the live staging function catalog:

- The eleven admin RPCs exposed to `authenticated` derive the actor from `auth.uid()`, check membership in `public.admin_users`, and pin an empty search path.
- The internal moderation orchestration/recovery functions in this inventory are not executable by either `anon` or `authenticated`; their use is through the trusted server-side moderation path.
- The only function executable by `anon` is `get_seller_follower_count(uuid)`. It returns only an aggregate count, uses an empty search path, and reads the RLS-protected `seller_follows` table. This is an intentional public aggregate disclosure pending product/privacy acceptance, not a grant to read follower identities.

The SECURITY DEFINER advisor warning is therefore **not by itself evidence of an authorization bypass**. Keep the catalog/source checks and negative non-admin RPC tests as release requirements; do not blindly revoke EXECUTE from the admin RPCs or break the seller follower-count feature merely to silence the generic advisor.

The staging performance advisor also reports multiple permissive SELECT policies on `conversations`, `listing_promotions`, `listings`, `messages`, and `seller_verification_requests`. This is a performance/maintainability warning, not a demonstrated access-control defect. Policy consolidation requires a semantic equivalence review and before/after EXPLAIN plus participant/admin RLS tests; defer unless measured performance or policy behavior justifies it.

Production's current security advisor additionally reports **Leaked Password Protection Disabled**. Staging did not report this finding in the corresponding live check. This production Auth setting remains a launch hardening item; enabling it requires a supported Supabase plan/configuration and an approved Auth-setting change. No Auth settings were changed.

The production security advisor returned three warning categories: the same intentional public follower-count function, the generic authenticated SECURITY DEFINER category (one function), and leaked-password protection. The staging all-severity critical query returned zero issues. These advisor snapshots are point-in-time checks and do not replace end-to-end authorization tests.

No database, Auth, policy, function, Storage, or production configuration was changed during this review.


## 13. Recheck of staging authenticated DDL privileges (2026-12-26)

A fresh read-only privilege check reconfirmed effective privileges for `authenticated` on `public.user_blocks` and `public.user_notifications`:

| Table | SELECT | INSERT | UPDATE | DELETE | TRUNCATE | REFERENCES | TRIGGER |
|---|---:|---:|---:|---:|---:|---:|---:|
| `user_blocks` | yes | yes | yes | yes | **yes** | **yes** | **yes** |
| `user_notifications` | yes | yes | yes | yes | **yes** | **yes** | **yes** |

The corresponding `anon` role has none of those table-level privileges. The authenticated TRUNCATE privilege is the material concern because TRUNCATE is not constrained by row-level security; the REFERENCES and TRIGGER privileges are also unnecessary browser-role capabilities and should be removed. Preserve the intended row-level SELECT/INSERT/UPDATE/DELETE access while retaining existing RLS policies.

**Recommended staging-only migration (not applied):** revoke `TRUNCATE, REFERENCES, TRIGGER` on these two tables from `PUBLIC`, `anon`, and `authenticated`; then verify `has_table_privilege` returns false for each role/privilege and confirm the expected row-level CRUD still works through existing RLS. Review default privileges separately so future tables do not inherit excess browser-role grants.

The available connected Supabase migration tools can apply DDL but do not provide the required local `supabase migration new` CLI step. Per the Supabase workflow, no hand-invented migration filename was created and no direct DDL was applied. This item remains open until a correctly generated, reviewed migration is available and approved for staging.


## 14. RLS policy preservation preflight for the DDL-grant fix (2026-12-26)

A fresh read-only pg_policies inspection confirmed the intended row-level behavior that the privilege correction must preserve:

- user_blocks: authenticated SELECT is limited to rows where the caller is blocker or blocked (plus admin visibility); INSERT requires blocker_id = auth.uid(); UPDATE requires the same ownership predicate in both USING and WITH CHECK; DELETE is limited to rows where the caller is blocker.
- user_notifications: authenticated SELECT and UPDATE are limited to rows where user_id = auth.uid(); INSERT is restricted to admin membership. No browser DELETE policy was found.

This supports a narrow privilege correction rather than revoking all authenticated table access. Keep SELECT/INSERT/UPDATE/DELETE grants as currently required by the client and let RLS continue to decide which rows can be touched. Remove only TRUNCATE, REFERENCES, and TRIGGER from browser-facing roles, then run role-specific privilege assertions and positive/negative two-account RLS tests. In particular, verify a normal user cannot truncate either table even though they can still perform permitted own-row operations.

No policies or grants were changed by this inspection. The corrective migration remains blocked on the supported migration-generation workflow; staging remains unchanged.


## 15. ACL-source and PostgreSQL MAINTAIN privilege discovery (2026-12-26)

A follow-up ACL expansion (aclexplode on each table ACL) showed the excess rights are explicit grants from postgres directly to authenticated, not inherited from PUBLIC. The ACL contains the full table privilege set, including the PostgreSQL MAINTAIN privilege, for both user_blocks and user_notifications. A separate has_table_privilege check confirmed MAINTAIN=true for authenticated and false for anon on both tables.

Update the proposed narrow remediation to revoke MAINTAIN as well as TRUNCATE, REFERENCES, and TRIGGER from PUBLIC, anon, and authenticated. Preserve SELECT, INSERT, UPDATE, and DELETE for authenticated, subject to the existing RLS policies. This closes the maintenance-operation capability as well as the RLS-bypassing truncate capability. The ACL check found no explicit PUBLIC or anon grant; the revoke should still cover them defensively and prevent inherited access.

Regression verification must assert all four excess privileges are false for authenticated and anon on both tables, and confirm the ordinary CRUD privileges and RLS behavior remain intact. Review default privileges and any future table grants separately. No database change was made.


## 16. Recheck of public-schema default table ACLs (2026-12-26)

A fresh read-only expansion of `pg_default_acl` for newly created ordinary tables in `public` confirmed broad default grants from both object owners observed in staging (`postgres` and `supabase_admin`). The defaults grant `anon`, `authenticated`, and `service_role` table-level SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER, and PostgreSQL 17 MAINTAIN. The grants are not grantable onward.

This confirms that the current project-wide default ACLs are materially broader than a least-privilege browser baseline. Table-specific revokes remain necessary for existing tables, but they do not correct the defaults for future tables. Do not globally rewrite defaults during this release without mapping every exposed-schema Data API dependency and checking owner-specific ACL behavior. Prepare a separate, owner-scoped default-privilege migration for a production-like clone: preserve the intended service-role and owner capabilities, grant only the minimum required browser access per newly created table, and require each new exposed table to enable RLS and declare explicit policies. Verify behavior by creating disposable test tables under each relevant owner in the clone, checking effective grants for anon/authenticated/service_role, then dropping only those disposable tables.

This is a read-only catalog finding; no default privileges or existing table grants were changed. The immediate `user_blocks`/`user_notifications` remediation remains a separate narrow change and should revoke MAINTAIN, TRUNCATE, REFERENCES, and TRIGGER while preserving required row-level CRUD. Because default ACLs apply to future objects, the narrow table correction alone will not prevent recurrence on newly created tables.


## 17. Latest staging ACL/RLS and CI recheck (2026-12-26)

Fresh read-only staging queries using `has_table_privilege` reconfirmed that `authenticated` retains all four unwanted privileges—`MAINTAIN`, `TRUNCATE`, `REFERENCES`, and `TRIGGER`—on both `public.user_blocks` and `public.user_notifications`. The earlier `information_schema.role_table_grants` query omitted `MAINTAIN`; the effective privilege function confirms it is granted. `anon` has none of the eight checked table privileges on either table. Preserve authenticated SELECT/INSERT/UPDATE/DELETE while revoking only these four elevated privileges. The broader public-schema default ACL finding remains separately documented in section 16.

The current policies were inspected directly:
- `user_blocks`: authenticated users can select rows where they are blocker or blocked (admins also see relevant rows), insert only rows with their own `blocker_id`, and update/delete only rows whose `blocker_id` is their own. The UPDATE check preserves ownership of `blocker_id`.
- `user_notifications`: users can select/update only rows whose `user_id` is their own; only admins can insert; there is no browser DELETE policy.

No table grants, RLS policies, or data were changed. The ACL regression SQL probe is read-only and is intended to be run before and after a properly generated migration.

Latest workflow evidence for commit `25bbed0dae9ef39c9d1131dc000071529a7046ff`:
- GoMarket build: passed.
- GoMarket CI: passed, including automated regression tests, production bundle build, 10 Playwright browser smoke tests, and `npm audit --audit-level=high` reporting zero vulnerabilities.
- Android debug build: failed at the staging backend configuration gate because `VITE_SUPABASE_PUBLISHABLE_KEY` was empty; APK and Gradle steps were skipped. The preceding `npm test` step passed.
- iOS simulator workflow: queued; no build result or artifact.

These CI/browser checks do not constitute live two-account acceptance, production database validation, or physical-device verification. The staging ACL remediation and Android secret remain P0 blockers. No production resources were modified, no PR was merged, and no production deployment was made.


## 18. Fresh production-vs-staging Storage and Edge Function comparison (2026-12-26)

Read-only catalog and function-source inspection reconfirmed a critical production parity gap:

- Bucket configuration matches between production and staging for `listing-photos`, `chat-photos`, `chat-audio`, and `seller-verification`: listing photos are public with a 5 MiB limit and JPG/PNG/WebP MIME allowlist; chat photos and audio and seller-verification documents are private. Chat photos are limited to 5 MiB; chat audio to 10 MiB; verification documents to 5 MiB and JPG/PNG/WebP/PDF.
- Both environments have participant-scoped SELECT and upload policies for chat audio/photos, with block checks. Both have private owner/admin seller-verification access and reviewer/admin-gated document deletion.
- **Production listing-photo DELETE remains owner-folder-only** (`storage.foldername(name)[1] = auth.uid()`). It does not call the staging reference guard. Staging instead uses `listing_photo_guard.can_delete_unreferenced_listing_photo(bucket_id, name)`. This is a production data-integrity risk: an owner can delete an object still referenced by another listing. Do not change production policy ad hoc; promote the reviewed guard migration only after dependency and rollback review.
- Production has only `moderate-user` v2; staging has `moderate-user` v3 plus `cleanup-listing-photos` v3. The staging moderation source includes durable per-target operation IDs/locks, lock release and reconciliation handling, and recovery listing. The production v2 source does not contain these safeguards. Production also lacks the listing-photo cleanup function entirely.
- The staging cleanup function verifies the caller JWT, constrains paths to the caller's own folder, optionally verifies listing ownership, performs Storage removal with the caller JWT so Storage RLS applies, and reports actual deleted versus retained paths. This is source inspection only; the function has not been deployed to production or runtime-tested in this comparison.

This confirms production is materially behind staging in listing-photo deletion safety, cleanup workflow, and moderation concurrency/recovery. These are release blockers, not cosmetic parity tasks. No bucket configuration, Storage policy, Edge Function, database object, or production data was changed.


## 19. Listings least-privilege parity recheck (2026-12-26)

Fresh read-only effective privilege and policy checks clarified the listings ACL difference:

- Production has table-level INSERT and UPDATE for `authenticated`, plus DELETE/SELECT; staging has table-level SELECT/DELETE only. Staging's migration `20261222110000_reconcile_listing_column_write_grants.sql` restores seller INSERT/UPDATE only on an explicit allowlist of seller-editable columns. This is intentional least privilege, not a missing table-level grant. The corresponding migration and static regression test exist in the integration branch.
- Both environments retain the owner-scoped INSERT and UPDATE RLS policies, but staging removed the broad `Admins can moderate listings` UPDATE policy present in production. Admin changes should use the audited moderation RPC path rather than unrestricted direct table updates.
- Staging has a five-photo maximum using `COALESCE(cardinality(photo_urls), 0) <= 5`; production still permits up to ten. Staging also has tighter title/description checks and city/category allowlists. These are expected staged validation changes and require data-compatibility review before production rollout.
- Effective table privilege checks confirm production `anon` has `MAINTAIN` on listings (but not INSERT/UPDATE/DELETE/TRUNCATE/REFERENCES/TRIGGER). Staging has no `MAINTAIN` for anon or authenticated. Treat the production MAINTAIN grant as unnecessary exposure to remove in a future owner-reviewed least-privilege migration; it is not equivalent to browser row-write access.
- The query attempt to inspect column-level privileges included nonexistent guessed columns and was rejected by PostgreSQL; no result from that failed query is used as evidence. Column-level grants must be enumerated from `information_schema.columns` before any further privilege conclusions.

No grants, policies, constraints, records, or production objects were modified.


## 20. SECURITY DEFINER callable-surface audit (2026-12-26)

Read-only catalog comparison of SECURITY DEFINER routines in `public` and `storage` found one browser-callable SECURITY DEFINER function in both environments:

- `public.get_seller_follower_count(uuid)` is executable by `anon` and `authenticated` in production and staging. Its body returns only `count(*)` from `public.seller_follows`; it does not return follower identities. The function pins `search_path` to the empty path and fully qualifies the table. Its migration explicitly revokes PUBLIC and grants EXECUTE to anon/authenticated. This is an intentional aggregate public-read endpoint, not an identified privilege escalation.
- All other enumerated SECURITY DEFINER routines in the checked schemas were not executable by anon or authenticated in production; staging's admin RPCs were executable by authenticated only, with internal moderation helpers not browser-callable.
- This was a privilege-surface and function-definition review, not a complete proof of every RPC's authorization logic. Admin RPC body authorization and negative tests remain required before production rollout.

No function privileges, definitions, policies, or data were changed.


## 21. Supabase security-advisor and admin-RPC review (2026-12-26)

Fresh Supabase security advisors were run against both projects. Relevant findings and source checks:

- Staging's 11 authenticated-callable SECURITY DEFINER routines consist of ten admin RPCs plus `get_seller_follower_count(uuid)`. Catalog checks confirmed every admin RPC is owned by `postgres`, pins `search_path` to the empty path, is not executable by `anon`, and its decompiled definition contains both `auth.uid()` and `admin_users`. **Correction to the original audit wording:** the ten function bodies were not individually reviewed line-by-line, and no authenticated non-admin invocation tests were run. The catalog substring check is screening evidence only; it does not prove the exact guard's control flow, fail-closed behavior, or input validation. Treat full body review and non-admin/admin negative/positive tests as outstanding. The authenticated execute grant means callers can invoke the RPC entry points, so the internal guard must be proven before release.
- `get_seller_follower_count(uuid)` is intentionally callable by anon/authenticated and returns only an aggregate count. It uses an empty search path and fully qualified table reference. The advisor warning is expected for this public aggregate endpoint, but its SECURITY DEFINER design remains a conscious exception to revisit if the product can use a SECURITY INVOKER view/function instead.
- The five staging RLS-enabled/no-policy findings are private rate-limit/upload-event tables plus `public.user_moderation_operation_locks`. No-policy RLS is intentional for internal tables only if browser roles have no table privileges; this condition must be rechecked as part of final ACL audit. The same pattern exists for three private event tables in production.
- Production advisor reports leaked-password protection disabled (Supabase Pro feature), while staging did not report it in this advisor response. This remains a production auth-hardening gap; do not infer staging Auth settings from this difference alone.
- Performance advisor warnings include multiple permissive SELECT policies on conversations, listings, messages, seller-verification requests, and promotions. Production additionally reports multiple permissive listing UPDATE policies, consistent with the known broad admin listing UPDATE policy. Treat these as policy-review items; permissive policies combine with OR semantics, so verify every branch's row predicate before altering them.
- Staging currently has zero Auth users and zero `admin_users` rows. Therefore, although the admin RPC definitions have static membership guards, authenticated non-admin negative tests and real admin acceptance tests cannot yet run. Provision disposable staging identities/admin through the approved process before enabling those tests.

No database, Auth, policy, function, or project setting was modified during this review.


### 21.1 Follow-up: RLS/no-policy table ACL confirmation

A follow-up catalog query checked all five staging advisor findings directly. The four private event tables (`private.chat_attachment_upload_events`, `private.rate_limit_events`, `private.report_rate_limit_events`, `private.seller_verification_upload_events`) and `public.user_moderation_operation_locks` have no table grants to either `anon` or `authenticated`. Their RLS-enabled/no-policy state is therefore intentionally deny-all for browser roles, not a browser-accessible table exposure. Recheck this after any future grant or schema migration.


## 22. User-block and notification ACL comparison (2026-12-26)

A fresh production/staging comparison of effective table grants and `information_schema.role_table_grants` confirms:

- Production `authenticated` has SELECT/INSERT/UPDATE/DELETE on `public.user_blocks` and `public.user_notifications`, but no REFERENCES, TRIGGER, TRUNCATE, or MAINTAIN table grants.
- Staging `authenticated` has those normal CRUD grants **plus** REFERENCES, TRIGGER, TRUNCATE, and effective MAINTAIN on both tables. Staging `anon` has no table grants.
- Existing migrations `20261219025949_restrict_user_blocks_anon_grants.sql` and `20261219030052_restrict_user_notifications_anon_grants.sql` revoke only anonymous privileges. They do not remove the excessive authenticated grants. The current read-only probe checks the four excessive privileges but is an observation query, not a post-migration assertion test.
- RLS policies remain ownership-scoped, but TRUNCATE is not row-filtered by RLS. This is a staging P0 hardening defect. Do not test it by executing TRUNCATE. The production comparison does not show the same four grants.
- Corrective intent for a generated staging migration: revoke REFERENCES, TRIGGER, TRUNCATE, MAINTAIN from authenticated on both tables; preserve required SELECT/INSERT/UPDATE/DELETE behavior and verify column grants and policies remain unchanged. Re-run effective privilege checks and all existing owner/non-owner tests after applying.
- Migration generation is currently blocked: the Supabase CLI is absent in the working environment and `npx supabase@latest --version` did not complete before timeout. Do not bypass the repository's required `supabase migration new` workflow with an improvised migration filename or direct DDL.

No SQL, grants, policies, or data were modified in either environment.


### 21.2 Audit correction

This correction narrows the assurance claim in section 21: catalog pattern matching established the presence of `auth.uid()` and `admin_users` tokens, not the correctness of each function's authorization control flow. Full per-function body review and runtime authorization tests remain mandatory. No database changes were made.


## 24. Fresh production-versus-staging security parity — 2026-12-26

**Status: CONFIRMED PRODUCTION RELEASE BLOCKERS. Read-only comparison only; production unchanged.**

Live migration histories: staging has 71 migrations; production has 49. The following staging hardening migrations are present in staging history and absent from production history:
- 20261213103908 guard_shared_listing_photo_deletion
- 20261213104128 include_legacy_photo_path_references
- 20261215172548 message_read_receipt_insert_guard
- 20261219010906 listing_system_managed_fields
- 20261219011356 report_rate_limits
- 20261219012443 gate_admin_chat_evidence_reads_by_audit
- 20261219025745 prevent_seller_reactivating_moderated_listings
- 20261226003913 restrict_public_default_ddl_privileges

### P0 privacy and integrity gaps

1. **Admin access to private chat evidence is not audited in production.** Production RLS policies "Admins can investigate reported conversations" and "Admins can review reported chat evidence" allow an admin to SELECT conversations/messages based only on admin membership. Staging requires a recent report-evidence audit row by that same admin before the conversation/message rows are visible.

2. **Moderation-hidden listings can be reactivated by their owner in production.** Production has the owner UPDATE policy and lacks staging's moderation-hidden-state guard trigger. Staging has the listings_guard_moderation_hidden_state trigger and a least-privilege write surface. Production also lacks staging's guarded expiry-write trigger, allowing owner writes to system-managed expiry fields that staging rejects.

3. **Listing-photo deletion is not reference-safe in production.** Production's Storage DELETE policy checks the owner folder but does not invoke the staging reference guard. Staging has listing_photo_guard reference protection and cleanup-listing-photos; production lacks the cleanup Edge Function. An owner can delete an object still referenced by a listing. No Storage object was deleted during this audit.

4. **Message read receipts can be forged at INSERT in production.** Production grants authenticated INSERT on messages.read_at, and its insert RLS check does not require read_at IS NULL. Staging excludes read_at from the browser INSERT allowlist and enforces null on insert.

5. **User reports have an integrity gap in production.** Production grants authenticated table-level INSERT and broad column INSERT, including id, created_at, and status. Its reporter RLS check binds reporter_id to auth.uid() and checks conversation participants, but does not constrain those system fields or validate that an optional message_id was sent by the reported user. Staging narrows INSERT to reporter_id, reported_user_id, conversation_id, reason, and message_id and validates the reported message sender. Production table-level UPDATE/DELETE grants are also broader than necessary; RLS currently limits update to admins and has no browser delete policy, so the confirmed reporter-side risk is the INSERT field scope.

6. **Report abuse protection differs.** Staging has an enforce_report_rate_limit trigger on user_reports; production does not.

7. **Default privileges for future public tables remain broader in production.** Production postgres/public default ACL still grants anon and authenticated REFERENCES, TRIGGER, TRUNCATE, and MAINTAIN on future tables. Staging now revokes these for tables created by postgres while preserving CRUD. The staging supabase_admin default ACL remains outside the connected postgres role's authority and is separately noted in the default-ACL remediation record.

### Additional latent profile risk

Production still has an authenticated own-profile INSERT policy and broad INSERT column grants, including trust flags. The profile trust-field trigger runs on UPDATE, not INSERT. This is a latent path if an authenticated user ever lacks their trigger-created profile; all five current production Auth users had profiles at the last live count, and there is no profile DELETE policy. Treat as a hardening gap, not a demonstrated current-account exploit.

### Edge Function parity

Production moderate-user is v2; staging is v3 with durable operation locks/reconciliation. Production lacks cleanup-listing-photos. Staging source inspection is not production runtime verification.

### Release decision

These are not fixed by a READY Vercel preview. Production migrations, Storage policies/functions, Edge Functions, and Auth settings have not been changed. Applying the staging hardening to production requires a separate explicit approval and a production-specific migration-history/dependency/rollback review. Until then, these remain P0/P1 launch blockers.


## 25. Migration-ledger reconciliation blocker — 2026-12-26

A fresh comparison of the current PR-head repository tree with both live migration ledgers found:
- Repository contains 60 SQL migration files.
- Staging ledger contains 71 applied versions.
- Production ledger contains 49 applied versions.
- 23 staging ledger entries have no exact filename/version match in the repository. Several appear to be semantically equivalent to repository migrations under different names or timestamps (for example, staging 20261222021151 reconcile_listing_column_write_grants versus repository 20261222110000_reconcile_listing_column_write_grants.sql), but equivalence must be verified by SQL diff, not inferred from similar names.
- 14 repository migration filenames have no exact name match in staging. Some may already be represented by differently named applied migrations; others are genuinely pending. The 20261226060000 restrict_user_report_write_privileges migration is not recorded as applied, although the current staging user_reports ACLs are already narrow due to earlier migrations.

**Safety decision:** do not run supabase db push or replay the whole repository migration directory against either environment. First build a version/name/content mapping, identify semantic duplicates, confirm dependencies and reconcile only the missing history through an approved, reversible process. The three migrations applied during this execution cycle have exact matching local filenames and live history versions: 20261226003419, 20261226003913, and 20261226004456.

This ledger drift is a release/rollback blocker, not permission to rewrite migration history. No migration history rows were repaired or deleted during this audit.
