# GoMarket production release runbook

**Status:** Draft operational procedure. No production migration or deployment is authorized by this document.  
**Current release candidate:** PR #200, draft.  
**Staging project:** `xrkcbyohxnhbafqgrkfa`  
**Production project:** `rxfqmhcgdzcyqnaezxfp`

## 1. Release gates — all must pass before production changes

- [ ] Owner explicitly approves the exact PR head and production rollout window.
- [ ] PR #200 is reviewed and merged only after all code checks and required runtime QA pass.
- [ ] Two-account buyer/seller/admin QA passes on staging, including sender/receiver voice playback after reload.
- [ ] Physical Android/iOS device checks are recorded.
- [ ] Legal policy drafts are completed and approved by qualified Georgian counsel; operator identity, retention and provider disclosures are verified.
- [ ] Production backup/PITR status and restore procedure are confirmed.
- [ ] Rollback owner, incident contact, monitoring and support coverage are assigned.
- [ ] Production environment variables and Edge Function secrets are verified without exposing secret values.

**Never run the staging test plan against production. Never use real customer accounts for destructive QA.**

## 2. Mandatory schema and migration preflight

Production and staging have different migration histories. Do **not** blindly replay the entire repository migration folder and do not infer that a migration is missing solely because its version string differs.

Before applying each migration:
1. Compare its target tables, columns, indexes, constraints, policies, grants, triggers and function definitions with production.
2. Check the production migration ledger and identify equivalent migrations recorded under earlier version/name pairs.
3. Classify it as already present, equivalent under a different migration ID, required, or unsafe/needs redesign.
4. Take a fresh backup and record a before-state snapshot of the affected objects.
5. Apply only the approved migration set in dependency order.
6. Re-query effective grants and RLS policies; compare results with staging.
7. Run the smoke tests in section 5 before proceeding to the next group.

Known production/staging differences from the December 19, 2026 review:
- Staging has `public.conversations` and `public.messages` in `supabase_realtime`; production currently publishes `public.messages` but not `public.conversations`.
- Staging has the additional security/reconciliation tables `user_moderation_events`, `user_moderation_listing_snapshots` and `user_moderation_operation_locks`.
- Staging previously lacked `listing_promotions` and `saved_searches`; both have now been restored and their RLS policy definitions and authenticated table grants match production.
- Production still requires a reviewed rollout of the newer listing least-privilege/system-managed-field controls, shared-photo deletion guard, profile trust hardening, report rate limits, search improvements, Jobs employer attestation, admin evidence-read audit gate and associated moderation controls.

## 3. Database rollout groups

Apply only after the preflight in section 2 confirms the exact migration is not already represented in production.

### A. Core listing safety
- Listing system-managed fields and explicit seller-writable column grants.
- Listing core field constraints and five-photo limit.
- Server-side expiry/reactivation/renewal guard and suspended-account activation guard.
- Jobs employer-attestation database guard.

### B. Storage and seller trust
- Shared listing-photo reference guard and serialized deletion.
- Authenticated cleanup Edge Function using caller JWT and Storage RLS.
- Profile trust-flag/verification-column hardening.
- Seller-verification private bucket and owner/admin access controls.

### C. Search, saved searches and promotions
- Search filters/ranking before pagination.
- Saved-search table, own-row RLS, server-side ten-search limit and matching-listing notification trigger.
- Listing promotion table, public display-only column access, seller request policy and admin-only review policy.
- Confirm the saved-search notification trigger uses the existing `user_notifications` dedupe key/index.

### D. Reports and moderation
- Report-rate-limit ledger and reporter-bound triggers.
- Admin RPC membership checks, direct-write revocations and audit integrity.
- Audited chat-evidence read gate.
- Durable moderation operation locks/recovery and transition guards.
- Review Edge Function deployment only after matching database functions/policies are in place.

### E. Realtime and notifications
- Add `public.conversations` to `supabase_realtime` only after confirming the production inbox depends on conversation-created events.
- Verify `messages`, `conversations` and `user_notifications` publication and RLS behavior.
- Confirm publication changes do not expose private rows to unauthorized clients.

## 4. Edge Function rollout order

For each function, compare source, secrets, JWT verification setting and current deployed version before rollout.

1. Apply and verify the database objects/policies the function depends on.
2. Deploy the matching function version to production only after explicit approval.
3. Confirm JWT verification and caller identity checks.
4. Test allowed owner/admin path and denied unrelated-user path using disposable test accounts.
5. Check logs for errors and confirm no service-role key is exposed to the browser.
6. Record deployed function version and rollback instructions.

Functions requiring coordinated review include `cleanup-listing-photos` and `moderate-user`. Do not deploy a function from staging merely because its staging version is active.

## 5. Post-migration smoke tests

- [ ] Anonymous visitor can browse only public active, unexpired listings and currently active promotion badges.
- [ ] Seller can create/update/delete only their own listing and cannot write system-managed fields.
- [ ] Seller can attach no more than five allowed photos; deleting a shared photo reference does not remove the still-used object.
- [ ] Buyer can create/read/delete only their own favourites and saved searches.
- [ ] A matching new listing produces a deduplicated saved-search notification.
- [ ] Seller can request promotion only for their own active listing; only admins can approve/reject.
- [ ] Jobs without valid employer attestation are rejected by the database.
- [ ] Search filters, sort and pagination operate server-side and exclude expired/inactive listings.
- [ ] Reports are reporter-bound and rate-limited.
- [ ] Non-admin cannot invoke moderation actions or read admin audit/chat evidence.
- [ ] Conversation creation appears in the inbox via Realtime; unrelated users cannot read the conversation.
- [ ] Sender and receiver can both play the same voice note after refresh on separate accounts/devices.
- [ ] Production Auth, CAPTCHA, email confirmation and password recovery work after rollout.

## 6. Rollback and monitoring

- [ ] Keep the previous production deployment available for Vercel rollback.
- [ ] Record every database migration and function deployment in the release log.
- [ ] Prefer forward-fix migrations for schema changes; do not drop tables/columns or reverse data migrations without a reviewed recovery plan.
- [ ] If a security regression appears, disable the affected feature or revert the application deployment while preserving evidence and audit records.
- [ ] Monitor authentication errors, listing write failures, Storage denials, chat/Realtime delivery, report volume, Edge Function errors and Vercel runtime errors.
- [ ] Verify backups and restore readiness; a successful backup job is not a restore test.
- [ ] Keep a named person responsible for the report queue, user support, incident triage and rollback decision.

## 7. Known plan limitation

Supabase leaked-password protection is unavailable on the current Free plan and requires a Pro plan. Keep this explicitly documented in the release risk register; do not claim it is enabled.


## 2A. Live catalog comparison — December 19, 2026

A read-only comparison of PostgreSQL catalogs was performed against staging project `xrkcbyohxnhbafqgrkfa` and production project `rxfqmhcgdzcyqnaezxfp`. This is an object-level comparison, not a migration-ledger-only comparison. No database writes were performed.

### Confirmed production gaps versus staging

- **Listing constraints:** production still allows up to 10 photos; staging enforces 5. Production is also missing the staging title (3–80 characters), description (maximum 500), allowed-city and allowed-category constraints.
- **Listing lifecycle:** production does not have the staging `guard_listing_expiry_write` trigger, `renew_listing(uuid)` RPC or suspended-account activation trigger. The production `refresh_listing_expiry_on_reactivation()` function has a different definition from staging and only refreshes an expired/null expiry, while staging refreshes on every activation transition.
- **Jobs:** production is missing `require_jobs_employer_attestation()` and its listing trigger.
- **Search:** production is missing `search_public_listings_v2(..., p_detail_filters jsonb)`; the current application branch calls this RPC.
- **Report protection:** production is missing the private report-rate-limit function and the listing/user report insert triggers.
- **Photo ownership:** production is missing the staging listing-photo reference-change trigger.
- **Realtime:** production does not publish `public.conversations` to `supabase_realtime`.
- **Admin chat evidence:** production retains the older policies `Admins can investigate reported conversations` and `Admins can review reported chat evidence`; staging replaces these with audited-evidence policies that require a recent audit entry before reading conversation/message evidence.
- **Message insert policy:** staging requires `read_at IS NULL` on sender inserts; production's equivalent insert policy does not. Staging also rejects message-level reports that do not identify a message authored by the reported participant; production's corresponding report policy lacks that message-level condition.

### Migration planning rules from this comparison

1. Do not mark a migration as safe to apply merely because its version is absent from the production ledger. Some older production versions are not in the current repository, and the two ledgers have divergent histories.
2. Do not apply the current listing/search/report/chat migrations as one batch. First inspect each migration's full dependency graph, production data compatibility, existing grants/RLS, and function signatures.
3. Reconcile the photo-count constraint only after a read-only audit confirms no production listing has more than five photos. Do not delete or truncate user photo data to force the constraint.
4. Review existing production listing values before adding title/description/city/category checks; any invalid row requires a data-owner-approved remediation plan, not silent rewriting.
5. Deploy the frontend that calls `search_public_listings_v2` only after that exact RPC exists and passes authenticated/anonymous access tests in production.
6. Keep admin evidence access closed until the audit-gated policies and their prerequisite report/audit relationships are verified together.
7. Verify the complete report-rate-limit function, private ledger, grants, trigger attachment and abuse behavior before enabling report creation on production.
8. The production release remains blocked pending a migration-by-migration compatibility map, backup/restore confirmation, and explicit owner authorization.

### Live catalog result summary

| Area | Staging | Production |
|---|---|---|
| Listing photo cap | 5 | 10 |
| Listing core validation | Present | Missing |
| System-managed expiry and renewal guard | Present | Missing / older function |
| Jobs employer attestation | Present | Missing |
| Server-side category search v2 | Present | Missing |
| Listing/user report rate limit | Present | Missing |
| Listing-photo shared-reference guard | Present | Missing |
| Conversation Realtime publication | Present | Missing |
| Audited admin chat evidence policies | Present | Older non-audited policies |
| Sender cannot set `read_at` | Enforced | Not enforced |
| Message-level report validation | Enforced | Not enforced |

This comparison is a snapshot; repeat it immediately before any approved production rollout.


## 2B. Staging-only public/private grant reconciliation — December 19, 2026

After the read-only catalog comparison above, a separate staging-only grant reconciliation was applied. Production remained read-only.

- `public.user_contact_details`: revoked all `anon` privileges; authenticated table privileges remain. RLS still limits reads to the owner and an unblocked conversation participant.
- `public.user_blocks`: revoked anonymous table and column privileges; authenticated owner-scoped access remains.
- `public.user_notifications`: revoked anonymous table and column privileges; authenticated owner/admin policies remain.
- `public.profiles`: restored anonymous SELECT because the existing RLS policy intentionally exposes public seller profile fields. Contact information remains in the separate private table.

Applied staging migration versions:
- `20261219025803_restrict_contact_details_table_grants`
- `20261219025949_restrict_user_blocks_anon_grants`
- `20261219030052_restrict_user_notifications_anon_grants`
- `20261219030203_restore_public_profile_select_for_anon`

Post-change effective privilege checks confirmed that anon has no SELECT/INSERT/UPDATE/DELETE access to the three private tables, while the public profiles SELECT grant and public RLS policy are present. The same checks confirmed production already had the private-table restrictions and was not changed.

These staging migrations are part of the current integration candidate. Repeat the privilege and RLS checks on the exact production schema before any approved rollout; do not copy staging grants wholesale.


## 2C. Expanded release blockers — December 19, 2026

The detailed current source of truth is `docs/qa/PRODUCTION_SCHEMA_PARITY_AUDIT.md`. It supersedes older partial parity snapshots above when findings overlap.

The expanded live audit additionally confirmed:
- Staging has 185 public columns; production has 157. The 28 missing production columns are the moderation event/snapshot/operation-lock model and `user_reports.message_id`. The only shared column-definition difference is `user_moderation.reason` (nullable in staging, NOT NULL in production).
- Production still allows authenticated INSERT on every `profiles` column under an own-row policy. This includes `email_verified` and `identity_verified`; staging has removed all browser INSERT privileges and creates profiles through the Auth trigger. Production also lacks the staging email-confirmation sync trigger. Do not allow user-supplied trust flags.
- Production still has broad authenticated table-level write grants and legacy direct admin write policies for audit logs, reports, listings, and seller verification. Staging uses ten SECURITY DEFINER admin RPCs with empty search_path, server-derived `auth.uid()`, and `admin_users` membership checks. A live staging non-admin test denied all ten RPCs with SQLSTATE 42501.
- Production's listing-photo Storage DELETE policy still permits deleting any photo in the caller's folder. Staging uses a listing-reference guard, advisory locking, and an unreferenced-only Storage policy. Reconcile this with `cleanup-listing-photos` as one coordinated change.
- Edge Functions differ: staging has `moderate-user` v3 and `cleanup-listing-photos` v3; production has `moderate-user` v2 and no cleanup function. Production moderation v2 lacks the durable lock/idempotency/reconciliation/compensation path.
- Production is missing message-level report schema/policy, read-receipt insert protection, conversation Realtime publication, report rate limiting, v2 search RPC, Jobs employer guard, and listing system-managed field restrictions.
- All ordinary public tables have RLS enabled in both projects. All four Storage buckets and their size/MIME settings match; chat and seller-verification policies match. Listing-photo deletion is the important Storage exception.
- Supabase advisor checks reported no critical-severity findings. Keep the four moderate npm findings in the dev-only Capacitor asset chain and the Pro-only leaked-password protection gap in the risk register.

### Optional backend features and runtime noise

The production Supabase log aggregate for the last 24 hours showed 18 POST 404s to the absent `record_user_activity` RPC and one GET 404 to the absent `service_payment_orders` table; no other API/Edge 4xx/5xx paths appeared in the aggregate. The current integration branch gates user activity, marketplace transaction analytics, and service payment orders behind explicit `VITE_ENABLE_*` flags that default to false. Do not enable them until their database migrations, RLS and end-to-end tests exist.

The privacy draft now states that first-party last-active tracking is disabled and distinguishes provider technical logs (which may contain request metadata) from GoMarket's own activity feature.

### Release decision

**Production remains unchanged and not ready for rollout.** Do not apply staging migrations or deploy the staging Edge Function versions directly. First reconcile the migration history against actual catalogs, create a reviewed production bundle, test on a production-like clone, verify backups/restore, and obtain explicit owner approval for the exact release commit.


## 2D. Production trust-profile and listing grant preflight — December 23, 2026

A fresh read-only catalog review was completed after the earlier parity notes. No production writes were made.

### Profile trust hardening dependency check

The current profile migration `20261215120000_profile_trust_flag_hardening_current_main.sql` was compared with live production and staging function definitions:

- Production `public.handle_new_user()` is already a `SECURITY DEFINER` trigger function owned by `postgres` with an empty search_path. It inserts only `id`, `display_name`, and the Auth-derived `email_verified` value. The profile migration reattaches this existing trusted function after removing the browser INSERT policy and all browser write grants.
- Production already has `public.sync_profile_phone_verification()` as a `SECURITY DEFINER` function with an empty search_path. Its current body syncs both phone and email verification. The migration revokes API-role direct EXECUTE and reattaches the phone trigger.
- Production does not currently have `public.sync_profile_email_verification()` or its trigger; the migration creates both. Staging has both sync triggers.
- Existing production profile snapshot: 5 profiles; zero email verification mismatches against `auth.users`, zero phone verification mismatches, zero profiles without a matching Auth user, zero blank display names, and zero identity-verified profiles. These aggregate checks indicate no current email/phone reconciliation discrepancy, but they do not replace pre- and post-migration row-level validation or new-account signup testing.
- Staging currently has zero profiles, so its existing state cannot provide meaningful coverage for existing-profile reconciliation or real signup trigger behavior. A disposable staging signup must be tested before production rollout.

**Migration dependency:** keep the Auth profile-creation trigger function owned by a trusted role and verify it remains `SECURITY DEFINER` with a pinned empty search_path. Do not grant browser EXECUTE on the sync functions; PostgreSQL trigger execution does not require browser callers to invoke them directly. Validate signup, email confirmation/unconfirmation and phone confirmation flows using disposable staging accounts.

### Listing system-field grant dependency check

The current grant reconciliation migration `20261222110000_reconcile_listing_column_write_grants.sql` revokes table-level and column-level INSERT/UPDATE grants, then restores seller INSERT columns and seller UPDATE columns. It is not a standalone system-field protection release: the UPDATE allowlist includes `status` and `expires_at`, and safe handling depends on the coordinated staging trigger/constraint set that enforces expiry refresh, suspended-account activation denial and moderation-hidden state protection. Apply only as part of the full listing lifecycle guard group after comparing all trigger definitions and testing status transitions. Do not apply this grant migration alone to production.

A fresh production catalog check confirms RLS is enabled on `public.listings`, with owner-scoped seller INSERT/UPDATE policies and a separate admin moderation UPDATE policy. RLS does not remove the need for least-privilege column grants and server-side field guards. Production still lacks several staging lifecycle triggers, including the expiry-write guard and suspended-account activation guard. The exact production trigger set and function definitions must be reconciled before the grant migration can be considered safe.

### Release gate additions

- [ ] Test a new staging signup after profile INSERT is revoked; verify Auth trigger creates the profile.
- [ ] Test email confirmation/unconfirmation and phone confirmation against the profile sync triggers.
- [ ] Verify ordinary users cannot set or alter verification flags or profile IDs through REST.
- [ ] Test seller listing create/update with system-managed columns omitted; test status and expiry transitions against the full staging trigger set.
- [ ] Test non-owner and non-admin denial, plus intended admin moderation operations.
- [ ] Repeat aggregate profile/Auth consistency and listing data compatibility checks immediately before any approved production rollout.



### Fresh production data compatibility snapshot — December 23, 2026

A read-only aggregate query against production returned 5 listings and no rows violating the currently proposed core checks: no listing has more than five photos; no title is null or outside 3–80 characters; no description exceeds 500 characters; no unsupported city or null/negative price was found; no active listing is expired or missing an expiry; and no Jobs listing lacks the current company/employer confirmation fields. This is a point-in-time preflight only. Repeat immediately before any approved migration; it does not authorize schema changes or data cleanup.

A separate profile/Auth consistency query returned 5 production profiles, with zero email/phone verification mismatches, zero profiles without an Auth user, zero blank display names and zero identity-verified profiles. Staging currently has zero profiles, so real signup/verification trigger testing is still required there before production rollout.

### CI status note — December 23, 2026 (historical snapshot)

This was the state before the validated dependency remediation recorded in the final section below. On the reverted dependency experiment commit `cb963f31845a399cad27242c0da3f19ab1bf149d`, the latest observed GitHub workflow results were: web build success, Android debug build success, GoMarket CI failed at `npm audit` after 497/497 regression tests passed, and iOS simulator build queued at the last poll. The audit reported 9 high and 2 moderate transitive native-tooling findings. The scoped override experiment was reverted because clean installation failed across workflows. No dependency remediation is currently verified. Documentation-only commits after that code commit do not imply new CI execution.


### Listing trigger parity — fresh catalog comparison, December 23, 2026

The live `public.listings` trigger inventory was queried again in production and staging. Production currently has six non-internal listing triggers: listing rate limit, expiry refresh on status change, updated_at, follower notification, saved-search notification, and risk scan. Staging has those plus the following guards that are not present in production:

- `guard_listing_photo_reference_changes` — rejects newly referenced photo paths that are no longer present in the listing-photos Storage bucket and serializes reference changes.
- `listings_block_suspended_activation` — prevents a suspended or permanently banned account from activating listings.
- `listings_guard_expiry_write` — converts authenticated client expiry writes into a server-calculated 30-day renewal.
- `listings_guard_moderation_hidden_state` — prevents sellers from removing a moderation-hidden marker or reactivating a moderation-hidden listing; admin and trusted server operations follow separate paths.
- `listings_require_jobs_employer_attestation` — requires a company name and employer authorization confirmation for Jobs listings.

Staging also has the photo-path validation and five-photo cap in the relevant trigger/constraint chain. Production currently has the 10-photo constraint and lacks the five guards above. This means the production listing grant reconciliation cannot be applied by itself: the allowlisted `status` and `expires_at` updates rely on the full guard chain. Production rollout must bundle and test the dependency chain in order, including Storage reference checks and admin moderation transitions.

The staging `guard_listing_photo_reference_changes` function is SECURITY DEFINER in a dedicated non-exposed schema with an empty search_path. Its helper reads Storage object metadata and takes per-path advisory transaction locks. Review helper EXECUTE privileges and lock ordering as part of the migration bundle; do not copy only the public trigger wrapper.

### Follow-state UI caller review

`src/SellerProfile.jsx` calls `get_seller_follower_count` to display the public aggregate and reads only the current viewer's own follow row. The profile view does not expose follower identities. This supports keeping the aggregate count public if product intent requires it, but the RPC should retain a pinned empty search_path and should be tested for only returning counts—not row data. Do not revoke public execution without replacing the UI's anonymous follower-count behavior or changing its copy/state handling.

## Dependency audit root-cause recheck — 2026-12-23

The latest PR-head CI run was inspected directly. The 497 Node regression tests pass; the CI job fails only at `npm audit --audit-level=high` with 11 findings (2 moderate, 9 high).

### Root causes confirmed from the committed lockfile and npm audit output

1. **Capacitor asset-generation toolchain**
   - `@capacitor/assets@4.0.0` declares `node-html-parser@5.4.2` exactly.
   - That version resolves `css-select@4.3.0`, `css-what@6.2.2` and `domutils@2.8.0`.
   - Audit reports CSS selector parsing/serialization issues in `css-what` and multiple high-severity resource-exhaustion/stack-overflow issues in `domutils`.
   - npm currently publishes `@capacitor/assets@4.0.0` as latest; its published manifest still declares the vulnerable parser chain. Upstream has not yet released a fixed 4.x manifest in the evidence checked on 2026-12-23.

2. **Capacitor CLI / iOS plist toolchain**
   - `@capacitor/cli@9.2.0` declares `plist@^3.1.0`, and its `native-run` / `xcode` dependency paths also resolve vulnerable plist 3.x packages.
   - `@trapezedev/project` and `simple-plist` add further paths to the same vulnerable parser.
   - Audit reports high severity uncontrolled recursion in plist binary property-list parsing; patched upstream release is plist 5.0.1.
   - The current official Capacitor CLI 9.2.0 manifest still declares plist 3.x. Therefore changing only the lockfile or upgrading within the same CLI release cannot fix this dependency range.

### Remediation decision

- Do **not** run `npm audit fix --force`; npm proposes incompatible downgrades of Capacitor packages.
- Do **not** reapply the previous scoped overrides experiment unchanged; it failed clean dependency installation on CI.
- Do not lower the audit threshold, suppress advisories, remove the audit job, or mark the findings as accepted.
- Keep Capacitor core, Android, iOS and CLI aligned at v9.2.0 until a compatible upstream fix or a fully tested alternative is available.
- Evaluate two isolated remediation tracks:
  1. Replace or isolate the asset-generation CLI so its parser dependencies are not part of the normal application install, while preserving reproducible native icon/splash generation and verifying generated resources.
  2. Test a narrow, compatibility-proven plist remediation against all Capacitor commands used by the project (`cap sync`, `cap add`, Android build preparation, iOS project preparation) on a disposable branch. A green `npm ci`, full `npm audit`, web build, Android build and iOS build are required before accepting it.
- The audit findings are in development/build tooling rather than the shipped browser dependency graph, but they remain a CI/security release gate until resolved. Do not represent the production app as vulnerable at runtime solely from this development-tool dependency report.

**Historical status at the time of this recheck.** This was superseded by the validated dependency remediation recorded in the final section below.

## Native asset generator replacement assessment — 2026-12-23

Inspected the actual project configuration and current upstream documentation before changing dependencies.

### Current GoMarket usage

- `assets/logo.svg` is the sole source asset.
- `package.json` invokes `@capacitor/assets generate` through `cap:assets`, with explicit GoMarket light/dark icon and splash colors.
- Both Android and iOS CI workflows run `npm ci`, add the Capacitor platform, run `npm run cap:assets`, then build the native project.
- The generated resources are therefore part of the mobile build path, not an unused optional developer dependency.
- The current Capacitor documentation continues to recommend `@capacitor/assets` and documents its input formats, source asset sizes and generation behavior. The upstream repository still publishes 4.0.0 with the exact `node-html-parser@5.4.2` dependency chain present in this lockfile.

### Replacement decision: defer custom generator

A custom replacement based on image-resizing alone is not a safe drop-in. It would need to reproduce Android density/adaptive icon resources, iOS app icon catalogs and launch-screen configuration, dark-mode variants, PWA manifest handling, and the current color/containment behavior. The repository currently does not commit native platform projects or generated outputs, so the only evidence of correct output is the mobile CI generation-and-build pipeline.

A separate isolated package would isolate the vulnerable dependency from the web app's root dependency graph but would **not remediate** the vulnerable package; it would still be installed and executed in mobile CI. Do not describe that as a security fix.

### Safe next action

- Keep the official generator and Capacitor 9 versions unchanged until a tested replacement or upstream fix exists.
- In a disposable branch, prototype a replacement only if it can generate the same Android/iOS/PWA outputs and pass both mobile workflows plus visual inspection of generated resources.
- Require Android adaptive icon and splash checks, iOS asset catalog and LaunchScreen checks, PWA manifest checks, and a before/after image comparison before switching.
- Keep the current audit as a release gate; do not suppress it or claim the toolchain is clean.

**Result:** no package, lockfile, native asset, or workflow change made. The investigated replacement is deferred because the current evidence does not support a safe drop-in replacement.

## Capacitor CLI plist override compatibility review — 2026-12-23

### Upstream source findings

- The exact `@capacitor/cli@9.2.0` manifest declares `plist: ^3.1.0` and `@types/plist: ^3.0.5`. Its CLI source imports the package as a default import (`import plist from 'plist'`) and calls `plist.parse(...)`.
- `plist@5.2.2` is published as an ES module package (`"type": "module"`) with conditional exports and no CommonJS entry point in its manifest. Its documented API is named exports (for example `parse`, `build`), not the CLI's historical default-import contract.
- Therefore an npm override to `plist@5.2.2` is not merely outside the CLI's declared semver range; it may break the CLI's runtime module loading or the expected `plist.parse` API shape. No compatibility test is available to establish otherwise.
- Do not use `plist@5.0.1` as the security target: a separate advisory affects `plist@5.0.1`, `5.1.0`, and `5.1.1`; the fixed release is `5.1.2` or later. Current upstream npm metadata lists `5.2.2`.

### Decision

**Historical decision before runtime compatibility testing.** The later isolated Node 24 CI canary demonstrated that the `plist@5.2.2` override loads with the current Capacitor CLI and completes the project commands tested there. See the superseding remediation record at the end of this file.

If a disposable experiment is later approved, it must verify:
- clean `npm ci` from the committed lockfile;
- `npx cap --version`, `cap sync android`, and `cap sync ios`;
- Cordova iOS Info.plist parsing and plugin configuration paths;
- Android debug build and iOS Simulator build;
- full `npm audit` with no suppressed advisories.

**Historical result before the isolated canary.** The later CI canary superseded this conclusion; see the verified remediation record at the end of this file.

## css-what and domutils remediation compatibility review — 2026-12-23

### Verified locked dependency path

The current lockfile confirms this exact development-only chain:

`@capacitor/assets@4.0.0`
→ `node-html-parser@5.4.2`
→ `css-select@4.3.0`
→ `css-what@6.2.2` and `domutils@2.8.0`.

The relevant manifest constraints are:
- `@capacitor/assets@4.0.0` pins `node-html-parser@5.4.2` exactly.
- `node-html-parser@5.4.2` declares `css-select: ^4.2.1`.
- `css-select@4.3.0` declares `css-what: ^6.0.1` and `domutils: ^2.8.0`.

### Advisory and compatibility findings

- css-what advisories GHSA-2xp8-p559-r942, GHSA-9j36-46c5-8qff and GHSA-4x64-245j-54h4 affect the installed 6.2.2 release. The published patched release is 8.1.0. The security fix includes iterative parsing/stringification and safe handling of structural CSS delimiters.
- domutils advisories GHSA-67qx-9g9r-35qr and GHSA-42h4-gpjh-8xhf, plus GHSA-pvqx-4ghw-x6gp, affect installed 2.8.0. The published patched release is 4.1.0 or later (current 4.1.2).
- Both remediations cross the old dependency ranges. css-what 8.1.0 is a major version beyond css-select 4's declared range. domutils 4.1.x is a major version beyond css-select 4's declared `^2.8.0` range.
- The current upstream `@capacitor/assets@4.0.0` manifest still pins `node-html-parser@5.4.2`; there is no confirmed upstream release in this review that updates this parser chain.

### Decision

Do not apply a root override or modify the lockfile. The previous scoped override experiment already caused clean dependency installation failures in CI; repeating it without a new compatibility basis is not justified.

A viable remediation needs one of:
1. An upstream `@capacitor/assets` release that updates its parser/selector chain and passes native generation tests.
2. A maintained fork or narrowly scoped patch to the asset generator and its parser dependencies, with source/API compatibility tests.
3. A replacement generator that reproduces and validates Android, iOS and PWA outputs (see the preceding asset-generator assessment).

Any experiment must occur on a disposable branch and prove clean `npm ci`, full `npm audit`, application tests, web build, Android debug build, iOS Simulator build, and visual inspection of generated assets. Do not lower audit thresholds, suppress advisories, or run `npm audit fix --force`.

**Result:** root cause and compatible remediation boundary documented. No dependency, lockfile, source, workflow, production, or deployment changes made. The 11-finding dependency audit remains an open release gate until a compatible fix is demonstrated.


## Latest exact-head CI status — 2026-12-23 (supersedes older CI snapshots above)

The following evidence was rechecked against PR #200 head `663bf54576951f5936c7dbab74bda626dcf88e6b`. Earlier sections in this runbook are historical snapshots and must not be treated as the latest workflow result.

- PR #200 remains **open, draft and unmerged**.
- GoMarket build workflow run `51192823155`: **success**.
- Android debug workflow run `51192822912`: **success**. The workflow completed dependency installation, 497 regression tests, web build, Capacitor asset generation, Android sync, Gradle debug assembly and artifact upload.
- GoMarket CI workflow run `51192823275`: **failure at the dependency audit step**. Regression tests, production build and Playwright homepage smoke all completed successfully before the audit step. The audit reports **11 vulnerabilities (2 moderate, 9 high)**.
- Playwright homepage smoke: **10 passed**. This is homepage-focused browser coverage, not authenticated marketplace integration testing.
- iOS Simulator workflow run `51192822964`: **queued**, not passed. Do not infer a runner failure or success until the job actually starts and completes.

### Current release interpretation

The earlier historical note describing four moderate development-only advisories is superseded for this exact candidate by the current full audit result of 11 findings. Keep the 11-finding audit as a hard release gate. Do not downgrade Capacitor packages, suppress advisories, alter audit thresholds, or add unverified overrides to make CI green.

The Android artifact is a **debug build** produced by CI using placeholder backend credentials. It is not a production-configured app or a Play Store release candidate.

No production database, Storage, Auth, Edge Function, Vercel production deployment, or PR merge was performed as part of this verification.

## Dependency audit remediation — verified 2026-12-23

**Status: VERIFIED IN CI.** This section supersedes the earlier dependency-audit blocker and the pre-canary compatibility concerns above.

The following npm overrides are now committed on the integration branch in `package.json` and `package-lock.json`:

- `@capacitor/assets` → `node-html-parser@9.0.22`
- `plist` → `5.2.2`
- The resulting graph resolves `css-select@7.0.0`, `css-what@8.1.0`, and `domutils@4.1.2`.
- A lockfile inspection confirmed there are no older copies of `node-html-parser@5.x`, `plist` before `5.0.1`, `domutils` through `4.0.2`, or `css-what` through `8.0.0`.

**Dependency-fix commit:** `fc0e81d77038a4d57ba420fe60324599375ae427`

**Full CI verification on the subsequent PR head:** run `51196434032` completed successfully:
- `npm ci` passed.
- Node regression suite: 497 passed, 0 failed.
- Production web build passed.
- Playwright homepage smoke suite: 10 passed.
- `npm audit --audit-level=high`: 0 vulnerabilities.
- The separate dependency compatibility canary also passed clean install, tests, web build, Capacitor asset generation, `npx cap --version`, and a full zero-vulnerability audit before the lockfile was committed.

**Native verification on the committed lockfile:**
- Android workflow run `51196434119`: clean install, regression tests, web build, `cap add android`, asset generation, and `cap sync android` passed; Gradle debug assembly was still running at the last check.
- iOS workflow run `51196434212`: queued at the last check. Do not mark the iOS native build complete until `xcodebuild` succeeds.

This is development-tool dependency remediation; it does not by itself prove every production runtime or mobile-device scenario. The main CI audit remains a hard-failing release gate. No production deployment, database migration, or production setting change was made as part of this remediation.


### Staging admin audit action constraint — applied and verified 2026-12-26

This addendum supersedes the earlier snapshot above that described both environments as having only the original 17 action values.

- Staging preflight confirmed the existing CHECK constraint contained the original 17 values and `admin_audit_logs` had zero rows.
- Applied the reviewed source migration `20261226010000_sync_admin_audit_action_constraint.sql` to **staging only**.
- Postflight confirmed staging now allows all 24 action values, including the seven newer moderation actions. No audit rows were inserted, updated or deleted.
- Production was queried read-only after the staging change: it still has the original 17-action constraint and its six existing audit rows. No production migration or write was performed.
- Supabase recorded the staging application as `20261225233828 sync_admin_audit_action_constraint`, while the repository source file is timestamped `20261226010000`. This is a ledger-ID mismatch. Do not edit migration history manually or assume the repository filename is already recorded; future reconciliation must identify the applied staging change by its live constraint definition and document the equivalent version.
- The staging security advisor reports no critical-severity finding. It reports informational no-policy lints for private rate-limit/operation-lock tables that intentionally deny browser access, and a SECURITY DEFINER warning for `get_seller_follower_count(uuid)`. Source inspection confirmed that function returns only `count(*)`, has an empty search_path and exposes no follower identities; its public aggregate behavior is intentional. The authenticated SECURITY DEFINER moderation RPC warnings remain expected only because those RPCs enforce server-derived `auth.uid()` plus `admin_users` membership; they still require non-admin runtime denial tests.
- This does not prove the moderation RPCs work end-to-end, and it does not authorize production rollout. Production's audit constraint remains a required production-specific migration step before enabling RPCs that emit the seven new actions.
