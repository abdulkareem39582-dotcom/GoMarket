# GoMarket Batumi MVP — A-to-Z Execution Checklist

**Plan date:** 30 December 2026  
**Release target:** Safe, usable Batumi web MVP  
**Current release PR:** #267 — draft, open, unmerged  
**PR head when this checklist was first written:** `f06f0d3898e3e804ca4ec0d70d729663e08c39fd`  
**Current evidence ledger:** [Batumi MVP release evidence ledger](./batumi-mvp-release-evidence-ledger-2026-12-30.md)  
**Live PR head:** always verify from GitHub PR #267; the ledger records a timestamped exact-SHA snapshot.  
**Current readiness:** 62/100 provisional; do not increase without new evidence.

This is the single ordered execution plan. Work top-to-bottom. A task is not complete because code exists: it must have the stated evidence. Do not duplicate a completed test unless code, schema, environment, or risk changed.

## Latest execution snapshot — 30 Dec 2026

- PR #267 head: `66f6b3185418ee8558770ae8ded5dbe12949b3ef` (documentation-only changes); PR remains draft/open/unmerged.
- Exact-head pull-request CI on this commit: build run [52652545944](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52652545944) passed; GoMarket CI [52652545989](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52652545989) passed; signed-JWT smoke [52652545929](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52652545929) passed; production-schema migration smoke [52652545954](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52652545954) passed. Android debug run [52652546044](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52652546044) was skipped by workflow configuration.
- CI green is repository/disposable-test evidence only. It does not establish production parity, live hosted user journeys, or a successful production restore.
- Production forward-port plan: [production forward-port sequence](./production-forward-port-sequence-2026-12-30.md). It records the migration divergence, production-only security gaps, exact Edge Function RPC dependencies, and the proposed rehearsal-first sequence.
- Clone/restore blocker: the connected GoMarket Supabase organization is on the Free plan and currently has only production and staging projects; no isolated clone target is available. No backup export, restore, project creation, plan upgrade, or hosted mutation has been performed. Do not label disposable schema CI as a production clone rehearsal. Revisit tasks 28 and 39 only after an isolated target and approved backup/restore route exist.
- Latest Vercel check was blocked by the Hobby build-rate limit; the current READY preview is not proven to match this full PR head. Task 8 remains open.

## Operating rules

- P0/P1 release blockers before P2/P3 polish.
- Keep PR #267 draft and unmerged until the release gate is explicitly reviewed.
- No production deployment, production/staging database/Auth/Storage mutation, migration, secret/config change, destructive cleanup, purchase, or DNS cutover without explicit approval for that exact action.
- Production inspection is read-only. Staging changes also require explicit approval for the exact action.
- Never treat a source assertion as a runtime test, a passing CI job as live-production verification, or a preview deployment as production.
- Use seller, buyer A, buyer B, and admin test identities. Keep synthetic test data clearly identifiable.
- Seller identity verification, voice messages, themes, native apps, paid promotions, and nonessential polish are out of the Batumi MVP critical path.
- Each task must finish with evidence: commit/file/CI run, reproducible test, or dated read-only production observation.

## Phase 0 — Lock the release scope and evidence

1. [x] **Freeze the Batumi MVP scope.** Include registration/login/recovery, profiles, create/edit/delete listings, photos, browse/search/filter, favourites, My Ads, text messaging, report/block, basic admin moderation, EN/KA/RU, responsive mobile, privacy/terms/support, SEO, backups and recovery.
2. [x] **Freeze exclusions.** Defer voice, themes, native Android/iOS, seller identity verification, promotions/payment flows, advanced analytics and cosmetic redesign.
3. [x] **Maintain one evidence ledger.** For every issue record priority, environment, owner, source location, status (discovered/investigated/implemented/tested/verified), evidence link, and next action.
4. [x] **Reconcile PR #267.** Verify exact branch head, changed files, open CI runs, required checks, merge base and draft/open/unmerged status before further code work.

Phase 0 was reconciled on 30 Dec 2026. Exact evidence snapshot and CI run identifiers are recorded in `batumi-mvp-release-evidence-ledger-2026-12-30.md`; the live PR head must still be rechecked after every commit.

## Phase 1 — Establish a reproducible release candidate

5. [x] Verify the current branch builds from a clean checkout using the lockfile and documented Node version. Exact-head CI used `actions/checkout`, Node 24 (package range `>=24 <27`), `npm ci`, and `npm run build`; build passed on source head `3cec4d8e15f018ea2bfbfca2ff69d35949817701`.
6. [x] Run unit, integration, migration-smoke, signed-JWT/RLS and browser suites; record exact commit SHA and run URLs. Source head `3cec4d8e15f018ea2bfbfca2ff69d35949817701`: [GoMarket CI](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52648564852), [build](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52648564803), [signed-JWT](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52648564785), [production-schema migration smoke](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52648564830). Push CI [52648557534](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52648557534) and build [52648557636](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52648557636) passed. Playwright 12/12; Android debug skipped.
7. [x] Remove flaky or misleading tests without weakening the assertions. The password-recovery browser test was corrected to exercise the real Supabase recovery-link callback (access-token hash with `type=recovery`) instead of an invalid synthetic persisted-session fixture; assertions still require the recovery UI, authenticated password update request, and session bearer token. Exact source head `aa166611f6e847f36f3203ed5bba49c0c638523c`: GoMarket CI [53179131279](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/53179131279) passed with Playwright 15/15; standalone build [53179131186](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/53179131186) passed.
8. [x] Verify the current preview deployment corresponds to the exact PR head. On 31 Dec 2026, Vercel returned READY preview `https://go-market-ce01rut79-go-market2.vercel.app` for exact PR head `a1b48fa79b9435fe2fe1dbe62a1b1be7bcfec15b` (deployment `dpl_8E3iS3tzuQqt1XRcpyUjeDzjbBKJ`). Direct preview fetch: `/` 200, `/support` 200, `/category/vehicles` 200; `/privacy` and `/terms` remain 404. This closes the exact-head preview identity/build check only; it does not close legal routes, live account journeys, production deployment, or production parity. On 1 Jan 2027, the Vercel deployment for current application-source head `aa166611f6e847f36f3203ed5bba49c0c638523c` was separately confirmed READY at `https://go-market-hoz5t74fu-go-market2.vercel.app` (deployment `dpl_Da4h81MaJUp6jMGtvVN68MQ15f7t`). This verifies exact source SHA/build identity; no production deployment was performed.
9. [x] Produce a clean list of environment variables and external dependencies by name only. Inventory: [`environment-dependency-inventory-2027-01-01.md`](./environment-dependency-inventory-2027-01-01.md). It lists only names, purposes, environment targets and dependencies; no values were decrypted or written. `.env.example` now includes the public Turnstile site-key name and warns against placing its secret in the browser.
10. [x] Confirm staging and production project identities before any environment-specific inspection or test. Production `rxfqmhcgdzcyqnaezxfp` and staging `xrkcbyohxnhbafqgrkfa` are both `ACTIVE_HEALTHY` in `ap-northeast-1`; inspection was read-only.

## Phase 2 — P0 user journeys (must work end-to-end)

11. [ ] **Registration and login:** test new account, existing account, invalid credentials, duplicate email, confirmation flow and session persistence.
12. [ ] **Logout and account isolation:** verify sign-out clears private UI/state and another account cannot see the previous user's data.
13. [ ] **Password recovery:** test request, email link, expiry/invalid link, password update and successful re-login.
14. [ ] **Profile:** view/edit public profile, avatar upload, avatar replacement and failure handling; verify private fields are not exposed.
15. [ ] **Create listing:** test every MVP category, required fields, GEL/USD values, validation, draft/publish behavior and server-side ownership.
16. [ ] **Listing photos:** test upload, size/type/count limits, failed upload, replacement, deletion, legacy paths and ownership.
17. [ ] **Browse and search:** test city/category/condition/price/currency/sort filters, pagination, empty results, stale requests and network/RPC failures.
18. [ ] **Listing details:** test public access, seller information, photo display, view tracking and expired/hidden/deleted listing behavior.
19. [ ] **Favourites and My Ads:** test add/remove, refresh persistence, ownership, status changes, edit and delete.
20. [ ] **Text chat:** test buyer-to-seller conversation, correct participant identities, send/receive, unread/read state, attachment policy if retained in MVP, block and report.
21. [ ] **Admin moderation:** test report queue, listing hide/restore, user moderation, audit trail and authorization failures using real admin and non-admin identities.
22. [ ] **Support:** verify the public support page and its contact path; do not expose secrets or invite users to send passwords/documents through unsafe channels.

## Phase 3 — P0/P1 security and data integrity

23. [ ] Run cross-account negative tests: Buyer A cannot read Buyer B's private messages, reports, notifications, saved data or private files.
24. [ ] Run seller ownership tests: Seller A cannot edit/delete Seller B's listings, photos, profile or other owned records.
25. [ ] Verify anon/authenticated/admin/service-role grants and RLS policies for every MVP table and RPC. Confirm SECURITY DEFINER functions have safe ownership and fixed search_path. **Production admin-audit baseline preflight prepared (source only):** added `scripts/preflight/production-admin-audit-boundary-preflight.sql` and `tests/production-admin-audit-preflight.test.js`. The read-only preflight checks RLS, retained audit SELECT, the known broad authenticated table/column write grants, direct admin INSERT policy and absence of the append-only trigger/function; it emits grant/policy/trigger inventories without reading audit-row contents. It has not been run against production or a clone; keep task open pending isolated rehearsal and narrow forward-only migration design. **Disposable CI verification:** the SQL preflight was executed successfully against the schema-only production baseline with a CI-only fixture reproducing the recorded legacy column grants. It checks grants/policies/triggers without reading audit rows. Exact-head smoke [52661146284](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52661146284) passed. Still not a production-derived clone. **New confirmed P1 interaction:** the append-only audit trigger blocks the existing `ON DELETE SET NULL` foreign keys for `admin_audit_logs.report_id` and `target_user_id`. Disposable PostgreSQL diagnostic [52662005956](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52662005956) confirmed both report deletion and target-user deletion fail with the immutable-audit trigger. This may obstruct report/account deletion and must be resolved in the narrow audit forward-port design; do not deploy the broad migration unchanged. **Candidate compatibility experiment:** a disposable transaction tested a trigger variant that permits only nested FK nullification (`pg_trigger_depth() > 1`) while requiring every other audit field to remain unchanged. Report deletion and target-user deletion succeeded with audit rows retained and FK fields nulled; direct audit UPDATE and DELETE remained denied. Exact-head production-schema smoke [52662638347](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52662638347) passed. This is a candidate pattern, not a migration; keep task open for security review and production-derived clone rehearsal. **Candidate hardened further:** the disposable variant is SECURITY DEFINER with an empty search_path and postgres ownership; it checks that the referenced report/user row is actually absent before allowing a nested nullification. A synthetic unrelated nested trigger attempting to null a still-live report reference is rejected. Direct audit UPDATE/DELETE remain rejected. Latest exact-head schema smoke [52663130753](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52663130753) and CI [52663130761](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52663130761) passed. Still an experiment, not a migration. **30 Dec adversarial correction:** review found the candidate's original OR acceptance could allow one missing FK parent to authorize clearing another live reference. The candidate now checks each changed reference independently; the corrected SECURITY DEFINER guard is also ported into the forward migration and a regression assertion checks the migration. Commits `29fecbc6d382f9ea042650ea460a8fc576536f90` and `c6919a2252988722dd3a016a9564fdcc64412894`. Exact-head GoMarket CI [52667298515](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52667298515) subsequently failed because the newly added JavaScript regex assertions were over-escaped; the SQL smoke job was still running at the time. Fixed the test regexes (`64e5b08`), and strengthened the disposable SQL experiment to simulate a missing report parent plus a still-live target user while a nested update attempts to clear both (`7e2f399`, assertions `f808b46`). The current head is `f808b467c4ae6f7328748e42c91bdefb906c8f03`; exact-head workflows are pending. Keep task open pending green CI, independent review and production-derived clone rehearsal.
26. [ ] Verify admin RPCs and Edge Functions reject unauthenticated, non-admin, self-moderation and malformed requests; confirm service-role credentials never reach the browser.
27. [ ] **Fix production listing-photo deletion guard (P1).** Production currently has an owner-folder DELETE policy without the reference-aware guard present in staging. Design a new production-derived forward-only migration; include both listing-photo and profile-avatar reference checks and concurrency serialization. **Preparation completed (source only):** added `scripts/preflight/production-listing-photo-guard-preflight.sql` and `tests/production-listing-photo-preflight.test.js`. The read-only preflight fails closed on schema/type drift, missing bucket/RLS/helpers, unexpected existing guard objects, or any authenticated/PUBLIC Storage DELETE policy beyond the known owner-folder policy; it emits aggregate-only reference/object counts and lists all DELETE policy expressions for manual review. It does not mutate data/schema/policies. It has not been run against production or a production-derived clone. Task remains open pending clone rehearsal and exact production migration. **Disposable CI verification:** the SQL preflight was executed successfully against the schema-only production baseline with a CI-only fixture reproducing the public bucket and owner-folder-only DELETE policy; the fixture creates no Storage objects. Exact-head smoke [52661146284](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52661146284) passed. This validates SQL compatibility against the modeled baseline only, not live production or a production-derived clone.
28. [ ] Rehearse photo integrity against an isolated production-schema copy: referenced photo, shared URL, current avatar, unreferenced object, cross-owner path, legacy path and concurrent attach/detach versus delete.
29. [ ] Verify profile-avatar lifecycle cleanup. Do not enable cleanup until the same reference-aware protection covers avatars and ambiguous deletes remain retryable.
30. [ ] Source guard and disposable lifecycle tests pass, but the task is NOT complete: live recheck confirms production is still unprotected. Staging has `guard_moderation_hidden_listing_state()` and `listings_guard_moderation_hidden_state`; production has neither and lacks `admin_moderate_listing(uuid,text)`. Complete only after production-derived forward migration rehearsal, explicit approval, and post-deployment negative tests.
31. [ ] Verify admin access to private chat evidence is report-scoped, justified, logged and denied by default. Do not leave broad silent access.
32. [ ] Verify moderation lock recovery and idempotency, including stale-worker fencing and indeterminate external Auth outcomes. Live Edge Function inventory: production `moderate-user` v2 still uses wildcard CORS and a legacy direct Auth/database/audit sequence without durable operation locks; staging `moderate-user` v4 has an origin allowlist and lock/recovery flow; branch source differs from staging. `cleanup-listing-photos` v5 exists only in staging. Never deploy without production-clone rehearsal, exact origin validation and adversarial runtime tests.
33. [ ] Verify rate limits and abuse controls for sign-up-sensitive operations, listing creation, reports, chat and file uploads. **Confirmed P1 production gap (30 Dec):** production has no `private.report_rate_limit_events`, no `private.enforce_report_rate_limit()` function or INSERT triggers on `user_reports` / `listing_reports`, and no `gomarket-clean-report-rate-limit-events` job. Staging has the shared 10-reports/hour per-user budget across both report types and a daily 03:17 UTC cleanup job. Source migrations `20261227150000_add_report_rate_limits.sql` and `20261228200100_schedule_report_rate_limit_cleanup.sql` plus disposable CI behavior tests exist and pass; they have not been applied to production. Require production-derived rehearsal and explicit approval before rollout. **Client UX fix (source only):** both listing and chat report forms now identify the shared hourly limit (`P0001` plus the exact database message) and display translated guidance in EN/KA/RU instead of a generic failure. Covered by `tests/report-rate-limit-client-error.test.js`; production rate-limit objects/job remain absent and this task stays open. **Production preflight added:** `scripts/preflight/production-report-rate-limit-preflight.sql` checks both report tables, UUID reporter columns, absence of partial rate-limit table/function/triggers/cleanup job, and required Auth/advisory-lock dependencies; it emits aggregate counts and rate-related cron inventory only. It ran successfully against the disposable production-schema baseline after a CI-only `cron.job` compatibility shim in smoke [52663709845](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52663709845). The shim validates the migration schedule contract, not a real pg_cron runtime. Production remains unchanged.
34. [x] Keep seller verification, promotions, paid-service payments, custom chat themes and new voice recording out of the Batumi MVP. Client feature flags hide these controls and skip their optional queries; existing voice-message playback remains available. A source migration now revokes PUBLIC/anon/authenticated table-level and column-level INSERT on seller-verification requests, drops the user request-INSERT policy, and drops the authenticated Storage upload policy. It preserves existing rows/objects, private read policies and admin-only review/delete controls. Migration and regression tests passed in disposable CI at source commit `d0feea9855c08a69a7bb07b5d893afaa96b291f8` (runs: [GoMarket CI](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52655646664), [production-schema smoke](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52655646544), [signed-JWT smoke](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52655646610), [build](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52655646582)). This is source/disposable-CI evidence only: migration has not been applied to staging or production; hosted disablement remains unverified.

## Phase 4 — Reliability, recovery and operational readiness

35. [x] **Listing error recovery:** preserve the implemented error-vs-empty state and retry behavior; retain EN/KA/RU translations. The code change was tested at commit `f8c0db4b5fe6783d9ef1d658f6f201ceee4ff00`; exact-head `npm test` and Playwright 12/12 passed on `9007977830cfe82f09860580acc497a9acf60b35`; re-run only if relevant code changes.
36. [ ] Test pagination under intermittent network errors, duplicate requests, stale responses, empty pages and changing filters. Source review found and fixed a cursor edge case: the next offset now advances by raw database rows consumed, not client-visible rows after expiry/status filtering, preventing overlapping pages when a listing expires during a request. Regression coverage verifies cursor reset on filter changes, synchronous duplicate-request lock, stale-response invalidation, error retry and empty-page guidance. Exact source head `1026d10b6f8d312b5795cca221a9574353b01d06`: GoMarket CI [52657254582](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52657254582) passed (625 regression tests; Playwright 12/12), build [52657254382](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52657254382) passed, production-schema smoke [52657254395](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52657254395) passed, signed-JWT [52657254513](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52657254513) passed; Android debug [52657254403](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52657254403) was skipped. Keep task open for mocked-network behavioral tests and real-device slow/intermittent-network acceptance.
37. [ ] Verify scheduled jobs, listing expiry, notifications and cleanup jobs are active, correctly scoped and observable. **Read-only 30 Dec audit:** pg_cron 1.6.4 is present in both environments. Listing-expiry reminders run daily at 09:00 UTC and succeeded 7/7 times in the last 7 days in both; they only create deduplicated notifications for active listings expiring within 3 days. Public search excludes listings whose `expires_at` has passed; production had 5 active listings and 0 past-expiry active rows. Generic rate-limit cleanup runs daily at 03:17 UTC and succeeded 7/7 times in both, but production's job cleans only `private.rate_limit_events`; staging additionally has the report-rate-limit cleanup job (7/7 success), which production lacks. Production alone has an hourly promotion-expiry job (168 successes, 0 failures in 7 days); it is out-of-MVP and currently has no active promotion rows, but can update promotion status and create notifications if active rows exist. No cron jobs were changed.
38. [ ] Document backup scope for database, Storage objects, Auth/configuration and required secrets. Confirm backup encryption and access controls. Existing runbook/scripts document database/Auth rows, separate Storage binaries, excluded platform settings/secrets, encrypted 7z archives, SHA-256 checksums and sensitive-data handling. Added regression coverage that the local `backups/` output directory stays Git-ignored and both scripts continue writing there. Exact PR head `6e5756ca6d55de9683d77460bff189a064cc3111`: GoMarket CI [52657903744](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52657903744) passed 626 tests and Playwright 12/12; build [52657903733](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52657903733), signed-JWT [52657903757](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52657903757) and production-schema smoke [52657903725](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52657903725) passed; Android debug [52657903747](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52657903747) was skipped. Keep open: OS-level archive ACL/disk encryption, off-site retention, RPO/RTO, hosted export and isolated production-derived restore are not verified.
39. [ ] Perform a restore rehearsal in an isolated environment; verify database rows and corresponding Storage objects can be recovered together.
40. [ ] Prepare incident runbooks for database outage, Storage deletion mistake, compromised account/admin, moderation failure and rollback. Added `docs/ops/INCIDENT_RESPONSE_RUNBOOK.md` covering all five scenarios, evidence handling, severity, explicit approval boundaries, isolated recovery, deployment rollback and unresolved operational ownership/RPO/RTO. Added `tests/incident-response-runbook.test.js` to guard scenario coverage and safety rules. Keep open until owners/escalation, monitoring, RPO/RTO and tabletop exercise are operationally established.

## Phase 5 — Mobile, accessibility and languages

41. [ ] Test at 360px, 390px, tablet and desktop widths on real Android browser; verify no horizontal overflow, covered controls or unusable dialogs.
42. [ ] Test keyboard-only navigation, focus visibility, dialog focus trap/restore, Escape handling, labels, error announcements and screen-reader landmarks.
43. [ ] Verify EN/KA/RU across auth, listing forms, search, chat, moderation, support, privacy and terms; check long Georgian/Russian strings and fallback behavior.
44. [ ] Verify readable typography, contrast, tap targets and image alternatives for the broad intended age range.

## Phase 6 — Legal, SEO and public trust

45. [ ] Verify production routes for `/privacy`, `/terms` and `/support`; a previous production audit observed 404s for privacy/terms/support. Confirm the latest state rather than assuming branch code is live.
46. [ ] Review privacy disclosures against actual data flows, including chat, uploaded images, moderation logs, account deletion, analytics and retention.
47. [ ] Verify robots.txt, sitemap.xml, canonical URLs, metadata, social previews, category/city pages and noindex behavior for private/account/admin pages.
48. [ ] Verify contact/support ownership, response expectations, report process, prohibited listings and safety guidance.

## Phase 7 — Hosting decision (parallel evaluation; no cutover yet)

49. [x] Record the current Vercel plan and confirm commercial-use eligibility. Vercel team is on Hobby; its terms restrict use to personal/non-commercial use, so it is not a commercial launch plan for GoMarket. No upgrade or hosting change was made.
50. [ ] Compare the real monthly cost and deployment reliability of Vercel Pro, AWS Amplify Hosting and Cloudflare Pages using GoMarket's actual build time, traffic assumptions, custom-domain needs and preview workflow.
51. [ ] If AWS Amplify is shortlisted, create a separate non-production hosting pilot only after explicit approval. Deploy the existing Vite SPA; keep Supabase as the backend; do not migrate Auth, database or Storage as part of a hosting test.
52. [ ] Validate Amplify build settings, SPA fallback/rewrite rules, environment variables, PR previews, custom domain/TLS, Supabase Auth redirect allowlists, Turnstile hostnames, CORS and browser tests.
53. [ ] Compare the pilot with the current Vercel/Cloudflare setup for deployment time, preview reliability, rollback, logs, region/latency, pricing and operational complexity.
54. [ ] Choose one production host only after the comparison. Do not maintain multiple production sources of truth.
55. [ ] Perform any DNS/domain cutover only with explicit approval, a tested rollback plan and verified current production deployment.

## Phase 8 — Release gate and launch

56. [ ] Complete the final P0/P1 checklist with reproducible evidence and zero unresolved critical/high-risk defects.
57. [ ] Run the complete seller, buyer A, buyer B and admin acceptance matrix on the selected release candidate.
58. [ ] Confirm production schema/configuration matches the reviewed release plan; list every required migration and its rollback/forward-fix strategy. Obtain explicit approval before applying any hosted change.
59. [ ] Confirm production deployment SHA, domain, HTTPS, auth redirects, Turnstile, Storage policies, legal routes, sitemap and monitoring after an explicitly approved deployment.
60. [ ] Run post-deployment smoke tests and monitor errors, failed uploads, search latency, chat delivery, auth failures and support reports.
61. [ ] Publish the Batumi launch only after the release gate is signed off. Keep a rollback decision-maker and incident contact available.
62. [ ] After a stable Batumi launch, plan Tbilisi next, then Kutaisi, Rustavi, Zugdidi, Gori, Poti, Telavi and other cities; do not broaden geography before Batumi operations are stable.

## Current known status at 30 Dec 2026 (use the evidence ledger and live PR metadata for the latest exact snapshot)

| Area | Status | Evidence / caution |
|---|---|---|
| PR #267 | Draft/open/unmerged | Latest source head `8cbf87e45b9499af42d575a97d5977ad6a820083`; exact-head PR/push CI, build, signed-JWT and production-schema smoke passed; latest READY preview remains stale at `9007977...` because Vercel's free daily deployment allowance was exhausted |
| Public listing error/retry UX | Implemented; tested on code commit | Browser suite 12/12 and build passed at `f8c0db4b5bfe6783d9ef1d658f6f201ceee4ff00`; later commits were documentation-only |
| Support page | Implemented in branch | Production route still requires live verification |
| Auth dialog accessibility | Browser-tested | Earlier browser suite; retest only if relevant code changes |
| Admin moderation lock queue | Source implemented | Does not replace live adversarial acceptance tests |
| Production photo-reference guard | **Open P1 blocker** | Production lacks reference-aware Storage DELETE guard |
| Profile avatar reference trigger | **Open P1 integrity gap** | Absent in both live staging and production at last read-only inspection |
| Moderation recovery | **Open P1 review** | Stale-worker fencing and indeterminate Auth outcomes remain concerns |
| Seller identity verification | UI and browser intake disabled in RC source; hosted rollout open | New forward-only migration revokes table/column INSERT and removes user request-INSERT + Storage upload policies; disposable CI passes. Existing records/objects, read policies and admin-only review/delete remain intact. No hosted migration applied |
| Admin-hidden listing guard | Source guard and disposable lifecycle tests pass; production catalog confirms function/trigger/RPC absent | Staging has guard function, trigger and admin RPC; production has none. Production still allows owner UPDATE and direct admin UPDATE policy |
| Other deferred features | Promotions, paid-service payment screens, chat-theme customization and new voice recording disabled in source | Client-side UI/query gates only; underlying schemas/policies untouched; existing voice playback retained |
| Legal routes | Production blocker | Production `/privacy`, `/terms`, `/support` return 404; preview `/support` returns 200; `/privacy` and `/terms` remain absent |
| Live end-to-end launch acceptance | Not yet proven | Source/CI evidence is not production acceptance |
| Hosting/commercial eligibility | Decision required | Vercel team is Hobby; compare paid Vercel Pro, Cloudflare Pages and AWS Amplify before commercial launch |

## Definition of done

GoMarket Batumi MVP is ready only when: all P0/P1 tasks are complete; cross-account and admin negative tests pass; the production photo-reference deletion gap is fixed through an approved, rehearsed change; legal routes work in production; all three languages and mobile journeys are usable; backups have been restored successfully in rehearsal; hosting is commercially eligible and cost-bounded; and the exact production release SHA passes post-deployment smoke tests.

**Do not use a percentage as a substitute for this gate.**


## Exact-head CI closure — 30 December 2026

- At source head `5e985f8f93ef027152b5bfca51ccb1e42788809e`, GoMarket CI [52667488169](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52667488169) completed successfully. Regression tests, dependency audit, production build, Chromium installation, local production preview and Playwright browser smoke tests all passed.
- Exact-head standalone build [52667488218](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52667488218), signed-JWT authorization smoke [52667488213](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52667488213), and disposable production-schema smoke [52667488112](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52667488112) passed.
- Android debug [52667488150](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52667488150) was skipped by workflow configuration.
- This closes the pending CI validation for the audit-trigger regression correction on that exact head. Task 25 remains open for independent security review and production-derived clone rehearsal. Task 8 remains open because no exact-full-repository-head hosted preview has been proven. Disposable schema CI is not a live production or production-derived clone test.
- No hosted resources were changed.


## Exact-head CI and deferred verification gate — 31 December 2026

- Rechecked PR #267 at code head `225bf871fa9778042a4885ed537f0b72da2a12b7`: GoMarket CI, standalone build, signed-JWT smoke and disposable production-schema smoke all passed; Android debug was skipped. Full run IDs and step evidence are recorded in the release evidence ledger.
- Seller verification is already excluded from Batumi MVP UI and browser intake is disabled in source by `20261230010000_disable_seller_verification_browser_intake.sql`. The migration revokes table/column INSERT and removes the seller request and Storage upload INSERT policies; existing requests and objects are preserved. Regression tests are present and the exact-head CI/schema-smoke runs passed.
- **Do not mark hosted backend closure complete:** this migration has not been applied to production or staging, and live direct-API/Storage denial has not been tested. Keep seller verification excluded; no hosted mutation is authorized by this source evidence.
- PR remains draft/open/unmerged. No production/staging resources were changed. Readiness remains 62/100 provisional.


## Corrected audit FK guard and exact-head CI closure — 31 December 2026

- Rechecked PR #267 at exact head `cd8c0d3da5e9b766de1ff90c7b4d2f68d56fc44d`; PR remains draft/open/unmerged.
- Fixed the final migration definition of `private.reject_admin_audit_mutation()` so the narrowly scoped FK-driven nullification exception is not overwritten by a later unconditional trigger definition.
- Updated disposable SQL diagnostic and regression tests to prove report and target-user deletion preserve the append-only audit row while nulling only the corresponding foreign key. Regression tests also inspect the final authoritative function definition.
- Exact-head GoMarket CI [52838459486](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52838459486), signed-JWT smoke [52838459451](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52838459451), production-schema smoke [52838459584](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52838459584), and standalone build [52838459480](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52838459480) all passed. Android debug [52838459793](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52838459793) was skipped.
- Exact-head preview deployment `dpl_3KoaFeqBmw1oydv1H4ZtTN8uk9ya` is READY at https://go-market-e9pdgtp25-go-market2.vercel.app.
- This closes source/disposable CI validation for the corrected audit FK guard. Keep the production chat-evidence/audit-write boundary open pending fresh live read-only confirmation, independent security review and a verified production-derived rehearsal. Task 25 is not closed by CI alone.
- No hosted resources were changed. Readiness remains 62/100 provisional.


## Fresh live admin chat-evidence and audit-write boundary recheck — 31 December 2026

- Read-only SQL catalog queries reconfirmed production still has broad admin-membership-only SELECT policies on `conversations` and `messages`, a direct admin INSERT policy on `admin_audit_logs`, and authenticated table-level INSERT/UPDATE/DELETE plus residual column-level INSERT/UPDATE grants on all seven audit columns.
- Production currently has no `admin_audit_logs_immutable` trigger and no `admin_record_report_evidence_view` routine.
- Staging has the report-scoped 10-minute audit-backed chat-evidence SELECT policies, authenticated SELECT-only audit table privilege, append-only BEFORE UPDATE/DELETE trigger, and SECURITY DEFINER `admin_record_report_evidence_view` RPC with authenticated EXECUTE.
- These live read-only findings confirm the production gap remains real. Keep tasks 25 and 31 open. Do not treat source/CI or staging as production rollout evidence; production-derived rehearsal and explicit approval remain required.
- No hosted resource was modified.


## Fresh production/staging release-control catalog recheck — 31 December 2026

- Production still permits seller-verification browser intake: live catalog shows seller request INSERT and seller Storage upload INSERT policies. The RC source migration `20261230010000_disable_seller_verification_browser_intake.sql` is not deployed to production or staging. Keep hosted disablement open; preserve existing rows and objects.
- Production still lacks the listing-photo reference guard found in staging: no listing-photo reference trigger on listings and no listing-photo-specific Storage DELETE guard in the inspected catalog. The generic Storage delete trigger is not equivalent.
- Production still lacks `private.report_rate_limit_events`, `private.enforce_report_rate_limit()`, and report INSERT triggers on both report tables. Staging has these controls enabled.
- These are fresh read-only catalog findings. Keep the production rollout tasks open; do not apply migrations or policies without explicit approval.


## Seller-verification browser-intake preflight and exact-head CI closure — 31 December 2026

- Added a read-only preflight for the production seller-verification request INSERT privilege and both legacy browser INSERT policies (request table and Storage objects).
- Added a disposable CI-only Storage policy fixture and regression tests; wired fixture then preflight before selected forward migrations.
- CI initially caught a wrong workflow-step lookup and a duplicate preflight step placed before the fixture. Both were corrected. The final exact-head workflow ordering is verified in source: fixture → one preflight → migration application.
- Exact PR head `9f56182a9a39eb7e88e3af41437bb954e0e7aa61`: GoMarket CI [52839595733](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52839595733), schema smoke [52839595857](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52839595857), signed JWT [52839596177](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52839596177), and standalone build [52839595744](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52839595744) all passed. Android [52839595914](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52839595914) was skipped.
- Exact-head preview `dpl_B517DnyPjHBxDy2LevJLA9K9KcnQ` is READY: https://go-market-mtliy946z-go-market2.vercel.app.
- Keep hosted seller-verification disablement open: fresh production catalog inspection still shows request INSERT and Storage upload INSERT policies and authenticated INSERT grants. CI is disposable evidence only.
- No hosted resource was changed. PR #267 remains draft/open/unmerged; readiness remains 62/100 provisional.


## Exact-head CI, live advisor and preview recheck — 31 December 2026

- Exact PR #267 head: `ed64a940951ae21dec715898e5e84ba70476433f`; branch ref independently confirmed to point to this SHA. PR remains OPEN / DRAFT / UNMERGED.
- GoMarket CI [52841944098](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52841944098), production-schema migration smoke [52841944033](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52841944033), signed-JWT authorization smoke [52841944051](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52841944051), and standalone build [52841944077](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52841944077) all passed. Android debug [52841944228](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52841944228) was skipped by workflow configuration.
- Signed-JWT job logs explicitly show non-admin, anonymous, service-role and forged administrator JWT denial across all 10 browser-facing admin RPCs; authorized admin positive mutation plus exactly one audit write; buyer/seller chat isolation; cross-conversation send and forged identity denial; recipient read receipts; listing/profile ownership, favourites and report privacy checks.
- The same isolated CI workflow verified synthetic Auth password hash, identity, session, refresh-token and TOTP MFA restoration into a clean local Supabase stack; GoTrue sign-in/refresh/MFA and PostgREST authorization passed after restore. A synthetic encrypted Storage archive passed integrity, per-object SHA-256 and byte-for-byte Storage API restore. This is backup-script/restore-mechanics evidence only; it is not a production backup or production-derived restore.
- Disposable PostgreSQL shared listing-photo guard contract and three attach/delete, delete/attach and detach/delete race scenarios passed. Direct authenticated multi-object Storage API adversarial concurrency remains untested; do not close the full risk.
- Exact-head Vercel preview deployment `dpl_FWKwfkg9cs7hNr15sqFyaC1FmdhJ` is READY at https://go-market-j3uodp8v9-go-market2.vercel.app. Preview route probes: `/` 200; `/support` 200; `/category/vehicles` 200; `/privacy` 404; `/terms` 404. `src/main.jsx` explicitly routes only `/support` to the public support component; privacy/terms are not implemented routes.
- Vercel build output reported a 977.96 kB JavaScript bundle (255.95 kB gzip), above the 500 kB warning threshold. Record for a later performance pass; it is not a reason to defer P0 security/legal blockers.
- Read-only Supabase checks: both production and staging ACTIVE_HEALTHY; critical-severity advisor query returned zero findings for both. Warning-level items remain, including leaked-password protection disabled in production, publicly executable count-only seller-follower SECURITY DEFINER RPC, and multiple-permissive-policy performance notices. No advisor finding was silently marked resolved.
- Supabase organization plan is Free. No project creation, plan change, migration, Auth/Storage/config mutation, backup export, DNS change or deployment was performed.
- PR #267 remains draft/open/unmerged. Readiness remains 62/100 provisional. Tasks 8, 11–33, 38–48 and final launch gates remain open where their individual live/operational/legal evidence is not met. Do not infer that green disposable CI closes live user journeys, production parity, operational backup retention/off-site storage, or legal approval.


## Production public-route check — 31 December 2026

- Read-only Vercel inspection identifies the currently assigned production deployment as `dpl_Gi89BQMsrLNZvdCjHeo4wRKY32LG`, built from `main` SHA `a2a9c8a16ffd1991b9754f6c74d13bcd57e1ae1c`. This is not PR #267.
- Direct requests to the production domain `https://go-market-one.vercel.app`: `/` returned 200; `/support`, `/privacy` and `/terms` each returned 404.
- The RC preview's `/support` route returns 200, but the production deployment has not received that RC code. Do not describe support as live in production.
- No production deployment or alias was changed. Support, Privacy and Terms remain launch blockers until the correct approved release is deployed after all gates.
