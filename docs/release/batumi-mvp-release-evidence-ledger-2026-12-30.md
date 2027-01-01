# GoMarket Batumi MVP — release evidence ledger

**Snapshot timestamp:** 30 December 2026, updated after exact-head CI and read-only Vercel inspection  
**Repository:** `abdulkareem39582-dotcom/GoMarket`  
**Release PR:** [#267 — Draft: GoMarket Batumi MVP release candidate](https://github.com/abdulkareem39582-dotcom/GoMarket/pull/267)  
**Branch:** `fix/batumi-mvp-rc-20261228`  
**Latest source-tested commit:** `8cbf87e45b9499af42d575a97d5977ad6a820083`  
**Current PR source head at this update:** `8cbf87e45b9499af42d575a97d5977ad6a820083` (latest source change removes a superseded weak definition of the report-evidence audit RPC while preserving the final conversation-checked definition before its ACL statements; client feature gates remain; exact-head PR and push checks passed; Android debug skipped)  
**Base:** `main` at `26c7af6bca85c301d2fcd0dcbd85a460a1836af8`; its tree is identical to the original base tree at `a2a9c8a16ffd1991b9754f6c74d13bcd57e1ae1c` after a documentation-only correction  
**Readiness:** 62/100 provisional; not a launch approval.

This ledger is the concise, current evidence index. Historical PR-body notes and older checklist headers may contain superseded SHAs; use the live PR metadata and this ledger's exact snapshot when interpreting evidence. Reconcile this ledger after each material code or environment change.

## 1. Frozen Batumi MVP scope

### Included
- Registration, login, logout, password recovery and session isolation.
- Public profiles and safe avatar lifecycle.
- Create, view, edit, hide and delete listings; listing photos.
- Batumi browse/search/filter/sort/pagination and listing details.
- Favourites and My Ads.
- Buyer/seller text messaging.
- Report, block and basic audited admin moderation.
- EN / ქართული / Русский.
- Responsive mobile/tablet/desktop web UI and accessibility.
- Privacy, terms, support, SEO, operational monitoring, backups and recovery.

### Explicitly deferred
Voice messages, advanced themes, native Android/iOS apps, seller identity verification, promotions/payments, advanced analytics, broad cosmetic redesign and multi-city rollout. Expand beyond Batumi only after Batumi operations are stable.

## 2. Exact repository / PR state

| Check | Observed state | Evidence |
|---|---|---|
| PR state | Open, draft, unmerged | Live GitHub PR metadata fetched 2026-12-30 |
| Head branch | `fix/batumi-mvp-rc-20261228` | Live PR metadata |
| Exact head at snapshot | `8cbf87e45b9499af42d575a97d5977ad6a820083` before this documentation update | Live PR metadata |
| Base | `main`, SHA `26c7af6bca85c301d2fcd0dcbd85a460a1836af8`; its tree matches original base tree | Live PR metadata and Git tree comparison |
| PR diff | 215 changed files at latest pre-update inspection | Live GitHub changed-file list |
| A-to-Z checklist | 62 ordered tasks across scope, RC, journeys, security, recovery, UX, legal/SEO, hosting and release | `docs/release/batumi-mvp-a-to-z-execution-checklist-2026-12-30.md` |

The large PR commit count and 215-file diff are a reviewability risk. Do not infer that every commit is independently reviewed or every changed file is release-essential. A deliberate diff-scope review remains required before merge.

## 3. CI evidence for exact head `8cbf87e45b9499af42d575a97d5977ad6a820083`

### Pull-request event
| Workflow | Run | State |
|---|---:|---|
| GoMarket CI | [52644293904](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52644293904) | Success — automated regression tests, production build, dependency audit, Playwright browser smoke; 12 browser tests passed |
| GoMarket build | [52644293919](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52644293919) | Success |
| Supabase signed-JWT authorization smoke | [52644293890](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52644293890) | Success |
| Production schema migration smoke | [52644293889](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52644293889) | Success — disposable PostgreSQL baseline, migration/postflight assertions, moderation lifecycle, admin-hidden seller denial, photo-reference concurrency, privilege/RLS/search/rate-limit checks, and backup/restore smoke |
| Android debug build | [52644293990](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52644293990) | Skipped by workflow configuration; not a pass |

### Push event
| Workflow | Run | State |
|---|---:|---|
| GoMarket CI | [52644285357](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52644285357) | Success — Playwright browser smoke passed |
| GoMarket build | [52644285437](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52644285437) | Success |
| Production schema migration smoke | [52644285653](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52644285653) | Success |

### Test additions and failed-attempt history
- Added seller-negative coverage for an administrator-hidden listing: seller cannot reactivate it or remove its moderation marker; the administrator RPC can restore it. This passed in the disposable schema suite.
- Added concurrent attach/delete, delete/attach, and detach/delete listing-photo reference races. All three passed in the exact-head schema-smoke run.
- Earlier run [52644031456](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52644031456) failed because the test harness expected a bare boolean while psql emitted a formatted table. The harness output mode was corrected; the exact-head runs above passed.
- CI results validate source against disposable test infrastructure only. They do not establish live hosted schema parity, a production migration, or real-user acceptance.

### Latest source-tested head `8cbf87e45b9499af42d575a97d5977ad6a820083`

All exact-head PR checks passed: GoMarket CI [52650334657](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52650334657), build [52650334666](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52650334666), signed-JWT [52650334693](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52650334693), and production-schema migration smoke [52650334903](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52650334903). Push GoMarket CI [52650328720](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52650328720), build [52650328698](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52650328698), signed-JWT [52650328660](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52650328660), and production-schema smoke [52650328791](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52650328791) also passed. Android [52650334747](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52650334747) was skipped by workflow configuration. Automated regression tests and Playwright browser smoke passed; the browser suite passed 12/12. The disposable schema suite applied the audited report-evidence RPC before its ACL statements, verified the RPC rejects reports without a conversation before audit insertion, exercised signed JWT authorization, moderation lifecycle, listing-photo concurrency, and backup/restore. This remains disposable CI evidence, not a production deployment or hosted parity proof.

All exact-head PR checks passed: GoMarket CI [52648564852](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52648564852), build [52648564803](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52648564803), signed-JWT [52648564785](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52648564785), and production-schema smoke [52648564830](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52648564830). Android [52648564770](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52648564770) was skipped. Push GoMarket CI [52648557534](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52648557534) and build [52648557636](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52648557636) both passed. Playwright passed 12/12, including seller-verification, promotions/payment, chat-theme and voice-recording scope-gate regressions. The exact source head has no hosted preview because Vercel's free daily deployment API allowance was exhausted.

## 4. Release blockers and evidence status

Statuses use: **discovered**, **investigated**, **implemented**, **tested**, **verified**. A source-level test is not hosted runtime verification.

| Priority | Area / finding | Status | Evidence / next action |
|---|---|---|---|
| P0 | Hosted buyer/seller/admin acceptance | Discovered; runbook prepared, not executed | Execute only in an approved isolated environment with disposable identities; staging writes require exact approval |
| P0 | Current-head preview and browser journeys | Latest READY preview now includes byte-identical launch-critical UI source, but exact full-repository head and hosted journeys remain open | Latest READY preview is `https://go-market-jf3vl6kdw-go-market2.vercel.app`, built at commit `118f45db20e04360e9bbed574f85d5e81a936e2f`. It is not the exact PR head, but the six UI files checked (`src/main.jsx`, `src/App.jsx`, `src/Messages.jsx`, `src/lib/feature-flags.js`, `src/SupportPage.jsx`, `src/AdminDashboard.jsx`) are byte-identical to current source head `8cbf87e45b9499af42d575a97d5977ad6a820083`. Raw route checks: `/` 200, `/support` 200 (SPA shell; React renders SupportPage after hydration), `/category/vehicles` 200, `/privacy` 404 and `/terms` 404. Exact-head Playwright CI passed 12/12. The preview still is not exact full-repository-head validation; keep task open. A manual Vercel deployment API request was refused by the daily free allowance, but Git integration subsequently produced this READY preview. |
| P0 | Hosted backup export and clean isolated restore | Disposable PostgreSQL backup/restore CI smoke passed; hosted recovery open | Run actual hosted export and restore only with explicit approval and an approved isolated target |
| P0 | Production-derived isolated recovery | Discovered; not performed | Obtain approved isolated target/resource and rehearse; no production data copied to shared staging |
| P1 | Production listing-photo reference-aware deletion guard | Source migration implemented; current live catalog confirms production guard function/trigger absent; staging has listing guard | Staging's older listing reference guard is present, but neither environment has the profile-avatar reference trigger. The consolidated source migration covers both; production deployment requires history reconciliation, rehearsal and explicit approval |
| P1 | Profile-avatar reference protection and cleanup | Investigated; open | Avatar reference trigger absent at last live inspection; do not enable cleanup before safe shared-reference serialization |
| P1 | Seller reactivation of admin-hidden listing | Source guard and seller-negative/admin-restore behavior pass disposable CI; production absence confirmed by read-only catalog query | Staging has `guard_moderation_hidden_listing_state()`, `listings_guard_moderation_hidden_state` and `admin_moderate_listing(uuid,text)`; production has none. Production still has owner UPDATE and direct admin UPDATE policies. Requires migration-history reconciliation, production-derived rehearsal and explicit approval before deployment |
| P1 | Admin access to private chat evidence | Source implementation exists; production broad access confirmed by read-only catalog query | Production `messages` SELECT policy allows every admin; `admin_record_report_evidence_view(uuid)` absent. Staging has report-scoped 10-minute audit predicate and the RPC. Requires production-derived rehearsal and explicit approval |
| P1 | Moderation stale-worker recovery / idempotency | Source has lock/recovery implementation; production deployed Edge Function is still legacy v2; staging is v4; full runtime proof open | Read-only Edge Function inventory: production `moderate-user` v2 (`8efbbac5…`) has wildcard `Access-Control-Allow-Origin: *`, verifies JWT/admin membership, but updates Auth then `user_moderation`/audit directly without durable operation-lock RPCs. Staging `moderate-user` v4 (`2e2c6cf4…`) uses an APP_ORIGIN/APP_ORIGINS allowlist and durable lock/recovery RPCs; branch source differs from staging. Never assume staging v4 or branch source is deployed to production. Production-clone adversarial rehearsal and approved rollout remain mandatory |
| P1 | Production report abuse rate limiting | Confirmed absent in production; implemented in branch source and disposable CI | Production lacks `private.report_rate_limit_events`, `private.enforce_report_rate_limit()`, both report INSERT triggers, and `gomarket-clean-report-rate-limit-events`. Staging has the shared 10/hour per-user limiter across `listing_reports` and `user_reports`, plus daily cleanup. Staging ledger versions: `20261219011356` and `20261219163536`; branch candidates: `20261227150000` and `20261228200100`. Disposable production-schema smoke and behavioral assertions pass at source head `d0feea9855c08a69a7bb07b5d893afaa96b291f8`. | P1: production report endpoints lack the shared abuse cap; rehearse the source candidate on an approved production-derived clone and obtain explicit approval before applying any hosted migration |
| P1 | Production/staging schema and migration reconciliation | Current read-only ledger recheck: 57 production vs 73 staging entries; zero shared version IDs | Production latest `20261228233728`; staging latest `20261228230834`. Staging contains duplicate migration names `prevent_seller_reactivating_moderated_listings` at versions `20261219025745` and `20261219030014`; do not replay staging or infer parity from names. No blind replay/db push |
| P1 | Deployed Edge Function parity / CORS | Current read-only inventory confirms production `moderate-user` v2 only; staging `moderate-user` v4 plus `cleanup-listing-photos` v5 | Production function `8efbbac5…` uses wildcard CORS; staging moderation `2e2c6cf4…` and cleanup `e75d7f6b…` use an explicit origin allowlist. Cleanup function is not deployed to production. Branch `supabase/functions/moderate-user/index.ts` differs from staging v4. Verify OPTIONS and POST from approved/unapproved origins, environment variables, JWT and deployed source parity before any deployment |
| P1 | Production legal routes | Verified blocker | Production homepage `/` returns 200; `/privacy`, `/terms`, `/support` return 404. Branch preview at SHA `1b113c6…` returns `/support` 200 but `/privacy` and `/terms` 404. Branch has a public SupportPage route; no Privacy/Terms pages. Do not publish invented placeholders; legal data inventory requires operator facts and Georgian counsel review |
| P1 | Cross-account RLS and Storage isolation | CI/disposable signed-JWT coverage exists; hosted acceptance open | Execute full Buyer A/Buyer B/Seller A/Seller B/Admin matrix in isolated environment |
| P2 | Listing pagination under changing filters/network conditions | Cursor edge fixed in source; regression/CI passed; full behavioral acceptance open | Next offset now uses raw database rows consumed, not client-visible rows. Existing tests cover duplicate locks, stale responses, retry/error state, empty-page guidance and filter reset; new test covers raw cursor. Exact source head `1026d10b6f8d312b5795cca221a9574353b01d06`: GoMarket CI 625 tests + Playwright 12/12 passed. Mocked intermittent-network behavior and real-device acceptance remain open |
| P2 | Mobile, accessibility and EN/KA/RU runtime sweep | Partially source/browser tested; complete sweep open | Test 360px, tablet, desktop and all launch-critical journeys in all three languages |
| Deferred | Seller verification, voice, themes, native apps, promotions/payments | Explicitly out of MVP | Do not reintroduce into launch critical path |

## 5. Vercel deployment and legal-route evidence

Read-only inspection on 30 Dec 2026:
- Vercel team `GoMarket` is on the Hobby plan.
- Latest READY release-branch preview: [https://go-market-jf3vl6kdw-go-market2.vercel.app](https://go-market-jf3vl6kdw-go-market2.vercel.app), deployment ID `dpl_E4BT6DkVENACEEYu8zG5Mg3f1VrT`, built from commit `118f45db20e04360e9bbed574f85d5e81a936e2f`.
- The preview is not the exact current PR head, but six critical frontend files were fetched from both the preview commit and current source head `8cbf87e45b9499af42d575a97d5977ad6a820083`; all six were byte-identical: `src/main.jsx`, `src/App.jsx`, `src/Messages.jsx`, `src/lib/feature-flags.js`, `src/SupportPage.jsx`, and `src/AdminDashboard.jsx`. The later source changes are SQL migration/test changes, not frontend changes.
- Raw HTTP route checks on this preview: `/` 200; `/support` 200 (SPA shell; `src/main.jsx` renders `SupportPage` after hydration); `/category/vehicles` 200; `/privacy` 404; `/terms` 404. Exact-head Playwright CI passed 12/12, including the support-page language test. This does not replace an interactive test on the hosted preview.
- Production domain `https://go-market-one.vercel.app/` returns 200; `/privacy`, `/terms`, and `/support` each return 404.
- Production `/robots.txt`, `/sitemap.xml`, `/category/vehicles`, and five sampled sitemap listing URLs return 200; sampled listing HTML includes canonical URLs and listing-specific titles/descriptions.
- Latest Vercel production deployment record remains on `main` at `a2a9c8a16ffd1991b9754f6c74d13bcd57e1ae1c`.
- `src/main.jsx` and `src/SupportPage.jsx` provide the public support route and EN/KA/RU content. The privacy inventory explicitly says it is not a public policy and that placeholders/invented legal terms must not be published.
- A manual Vercel deployment API request was refused by the daily free allowance, but Git integration subsequently produced the READY preview above. No billing, plan, project setting, production deployment, promotion, domain/DNS change or production configuration change was performed.

## 6. Live Supabase drift evidence (read-only, 30 Dec 2026)

Both production `rxfqmhcgdzcyqnaezxfp` and staging `xrkcbyohxnhbafqgrkfa` were queried read-only again on 30 Dec 2026. The live migration ledgers contain **57 production entries and 73 staging entries, with zero shared version IDs**. Production latest version is `20261228233728`; staging latest is `20261228230834`. Staging contains two different versions named `prevent_seller_reactivating_moderated_listings` (`20261219025745` and `20261219030014`). This is material drift, not a replay plan. Do not push or replay staging migrations to production.

| Area | Production observation | Staging/source comparison | Release consequence |
|---|---|---|---|
| Admin chat evidence | Re-read of `pg_policies`: production `messages` SELECT policy allows any admin by `admin_users` membership alone. `admin_record_report_evidence_view(uuid)` is absent | Staging migration `20261219012443_gate_admin_chat_evidence_reads_by_audit` and RPC are present; policy requires matching `report_evidence_viewed` audit row by the same admin within 10 minutes | P1: private chat evidence remains broadly readable by admins in production |
| Admin audit writes | Admin INSERT policy permits authenticated admins to create rows directly; authenticated table ACL also has UPDATE/DELETE privileges but no RLS policies for those actions; production has no audit immutability trigger | Staging migration `20261213212500_admin_audit_log_integrity` revokes direct client writes and adds `admin_audit_logs_immutable` | P1: admins can fabricate audit entries in production; do not trust these rows as complete proof of an RPC-mediated action |
| Listing moderation | Re-read of `pg_policies` and `pg_proc`: production owner UPDATE and admin UPDATE policies remain; `guard_moderation_hidden_listing_state()`, `listings_guard_moderation_hidden_state`, and `admin_moderate_listing(uuid,text)` are all absent | Staging has all three; migration names `prevent_seller_reactivating_moderated_listings` appear at both `20261219025745` and `20261219030014` | P1: production seller reactivation protection is absent and direct admin updates are not routed through the audited RPC |
| Message read receipt | Production message INSERT policy does not require `read_at IS NULL`; no insert guard trigger found | Staging migration `20261215172548_message_read_receipt_insert_guard` exists | P1/P2: sender can attempt to set read state on insert unless another deployed constraint prevents it |
| Listing-photo references | Re-read confirms production lacks `listing_photo_guard` deletion function and listing guard trigger; owner-folder DELETE policy remains insufficient | Staging has listing-photo reference guard function/trigger; neither environment has `profiles_guard_avatar_photo_reference_changes` | P1: production object deletion can remove a still-referenced photo; avatar-reference serialization is not complete |
| Seller verification | UI and browser intake are disabled in RC source. Migration `20261230010000_disable_seller_verification_browser_intake.sql` revokes PUBLIC/anon/authenticated table-level and column-level INSERT, drops the user request-INSERT policy, and drops the authenticated Storage upload policy. Existing SELECT and admin-only review/delete paths remain. | Live production/staging read-only catalog showed authenticated INSERT grants and a user Storage upload policy. Disposable schema smoke verified the migration and postflight privilege/policy assertions; node regression test and full GoMarket CI passed at `d0feea9855c08a69a7bb07b5d893afaa96b291f8`. | Source and disposable CI only. Do not claim hosted disablement: migration is not applied to staging or production. No rows, objects, bucket, Auth or hosted policy were changed |
| Scheduled jobs and expiry | Production and staging both have pg_cron 1.6.4. Listing-expiry reminders active daily at 09:00 UTC (7 successes, 0 failures in 7 days); generic rate-limit cleanup active daily at 03:17 UTC (7 successes, 0 failures). Production public search excludes expired `expires_at` rows; 5 active listings, 0 past-expiry active rows at check. | Staging additionally has report-rate-limit cleanup at 03:17 UTC (7 successes, 0 failures). Production alone has hourly promotion-expiry processing (168 successes, 0 failures), currently no active promotions; it updates promotion status and creates deduped notifications. | P1: production report-rate-limit cleanup is absent with the limiter itself; production-only promotion job is out-of-MVP and remains active pending an approved decision. No cron jobs changed |
| Other deferred client features | Promotions, paid-service payments, custom chat themes and new voice recording are disabled by feature flags; existing voice playback remains available | Client UI and optional queries are gated off; underlying schemas and RLS/Storage policies remain untouched; direct API use may still be possible where policies permit | Treat these as deferred, not fully backend-disabled; no hosted changes were made |
| Auth password protection | Supabase linter reports leaked-password protection disabled | Not a migration-ledger issue; Auth setting requires explicit approval to change | Security recommendation; no Auth setting was changed |
| SECURITY DEFINER warnings | Linter flags `get_seller_follower_count` (public count) and `user_has_listing_conversation` (buyer-only RLS helper); both have empty search_path | The latter is used by the buyer listing-visibility RLS policy; follower count returns only a count | Review/allowlist as intentional rather than blindly revoking; no function ACL changed |
| Performance warnings | Linter reports six multiple-permissive-policy cases across conversations, listings, messages, promotions and seller verification | Some are intentionally separate visibility paths | Track for performance review; not evidence of an authorization bypass by itself |

The exact live policy definitions, grants, row counts and Storage policies were read-only SQL queries. Both environments had zero seller-verification request rows and zero objects in the seller-verification bucket. No policy, grant, trigger, function, migration, data, Auth setting or Storage object was changed.


- Repository correction: a documentation-only checklist file was briefly created on `main` at `280c4e81...` by an update call missing its branch selector, then removed in corrective commit `26c7af6...`. The post-revert `main` tree hash matches the original base tree exactly; Vercel has no deployment record for either commit. The intended checklist update is on the PR branch. No application code or production deployment resulted.


### 6.2 Read-only Edge Function inventory

| Project | Function | Version | JWT verification | CORS / behavior observed |
|---|---|---:|---|---|
| Production | `moderate-user` | 2 | Required | Wildcard `Access-Control-Allow-Origin: *`; manually verifies bearer token and admin membership; directly updates Auth, `user_moderation` and audit rows; no durable lock/recovery RPC flow |
| Staging | `moderate-user` | 4 | Required | APP_ORIGIN/APP_ORIGINS origin allowlist; uses durable moderation lock, recovery and service RPC flow |
| Staging | `cleanup-listing-photos` | 5 | Required | Origin allowlist; validates user JWT/listing ownership and uses caller JWT for Storage DELETE RLS; absent from production |

Deployed SHA-256 prefixes: production `moderate-user` `8efbbac5…`; staging `moderate-user` `2e2c6cf4…`; staging cleanup `e75d7f6b…`. Current branch moderation source is not byte-identical to staging v4. No Edge Function was deployed or changed. CORS wildcard alone is not authentication bypass, but it broadens browser-origin access to any holder of a valid bearer token and is not the reviewed RC allowlist.
### 6.1 Exact read-only catalog recheck

| Catalog object | Production | Staging |
|---|---|---|
| `guard_moderation_hidden_listing_state()` | Absent | Present |
| `listings_guard_moderation_hidden_state` | Absent | Present |
| `admin_moderate_listing(uuid,text)` | Absent | Present |
| `admin_record_report_evidence_view(uuid)` | Absent | Present |
| `guard_listing_expiry_write()` | Absent | Present |
| `profiles_guard_avatar_photo_reference_changes` | Absent | Absent |

The read-only checks queried `to_regprocedure`, `pg_trigger`, and `pg_policies` directly in both projects. Production still has a broad admin message-read policy, direct admin listing UPDATE policy, and owner listing UPDATE policy. Staging has report-scoped admin message access and listing moderation guard/RPC. The source PR contains these controls, but a source migration or successful disposable CI does not deploy them to production. No hosted schema or policy was changed.
## 7. Environment safety record

As of the latest documented read-only inspection (29 Dec 2026):
- No new production or staging migration was applied by this release-candidate work.
- No production deployment, Auth setting, Storage object, Edge Function, secret, project configuration or DNS cutover was performed.
- Existing hosted staging/production acceptance and hosted recovery remain incomplete.
- Keep PR #267 draft and unmerged.
- No paid hosting or isolated Supabase resource may be created without explicit approval.

## 8. Immediate execution order

1. Run interactive buyer/seller/admin acceptance on the latest READY preview using safe disposable accounts; current HTTP checks and local CI browser tests are not a substitute.
2. Review the 209-file PR diff for scope, accidental files, duplicated migrations and source-vs-deployed assumptions.
3. Resolve commercial hosting eligibility: Vercel Hobby is not a commercial launch plan; compare a paid Vercel plan, Cloudflare Pages, and the previously proposed Amplify frontend pilot without migrating the Supabase backend.
4. Obtain accurate privacy/terms facts and qualified Georgian legal review; publish no placeholder policy.
5. Obtain explicit approval before any staging write test, hosted backup/export, isolated paid resource or deployment.
6. Keep production read-only until a reviewed production-derived forward-only plan and explicit approval exist.
7. Do not increase readiness above 62/100 until hosted acceptance, recovery, legal routes, and release-gate evidence are complete.

## 9. Acceptance rule

GoMarket is not launch-ready until all P0/P1 tasks have reproducible evidence, cross-account and admin negative tests pass, the production photo-reference gap is safely resolved through an approved/rehearsed change, legal routes work on the production domain, the three languages and mobile journeys are usable, recovery is rehearsed, hosting is commercially eligible, and the exact release SHA is verified. Passing CI alone is insufficient.


### Backend seller-verification intake shutdown — 30 Dec 2026

A read-only production/staging catalog recheck confirmed that authenticated users had effective table-level and column-level INSERT privileges on `seller_verification_requests`, plus the permissive authenticated Storage INSERT policy `Users upload own seller verification documents`. The production request INSERT RLS policy was also present. The feature flag alone was therefore not a backend boundary.

Added `supabase/migrations/20261230010000_disable_seller_verification_browser_intake.sql`. It revokes INSERT from PUBLIC, anon and authenticated at both table and every existing column grant; drops `Users can submit own verification requests`; and drops `Users upload own seller verification documents`. It deliberately preserves SELECT access, the private bucket, existing request/object data, and admin-only review/delete controls. Trusted service_role access is not revoked.

Added `tests/seller-verification-browser-intake-disabled.test.js` and expanded `scripts/ci/production-privilege-assertions.sql` to assert no authenticated table/column INSERT remains, SELECT is preserved, no request INSERT policy remains, and no generic/unscoped Storage INSERT policy can admit seller-verification uploads. The migration is included in the disposable production-schema smoke sequence. An initial CI run exposed a stale assertion that still expected the old request INSERT allowlist; the assertion was corrected to enforce the MVP-off policy.

At exact source commit `d0feea9855c08a69a7bb07b5d893afaa96b291f8`, PR checks passed: [GoMarket CI](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52655646664), [production-schema migration smoke](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52655646544), [signed-JWT authorization smoke](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52655646610), and [build](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52655646582). Android debug [was skipped](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52655646602) by workflow configuration. The production-schema smoke applied the migration to a disposable schema-only database and passed its final privilege, admin-policy, listing-photo and backup/restore checks. This is not a production-derived clone or hosted runtime test.

No migration was applied to production or staging. No Auth, Storage, data, secrets, project settings, deployment, DNS or billing changes were made. Hosted disablement remains open pending the approved environment-specific rollout and runtime verification.


### Scheduled-job and report-rate-limit audit — 30 Dec 2026

Read-only inspection confirmed pg_cron 1.6.4 in both production and staging. The daily `gomarket-listing-expiry-reminders` job is active at 09:00 UTC in both environments; each recorded 7 successful runs and 0 failures over the last 7 days. Its function only inserts deduplicated `listing_expiring` notifications for active listings with an expiry within 3 days. Production's `search_public_listings` excludes rows where `expires_at` has passed; the production listing snapshot had 5 active rows and 0 active rows past expiry. No separate scheduled status-transition job was found.

The generic `gomarket-clean-rate-limit-events` job is active at 03:17 UTC in both environments and recorded 7 successes / 0 failures. Production's command deletes from `private.rate_limit_events`; it does not clean report-rate-limit events. Staging additionally has `gomarket-clean-report-rate-limit-events` at 03:17 UTC (7 successes / 0 failures), while production has no such job.

The report abuse-control gap is confirmed: production has no `private.report_rate_limit_events`, no `private.enforce_report_rate_limit()`, and no `enforce_report_rate_limit` triggers on `user_reports` or `listing_reports`. Staging has the shared 10-per-hour per-user budget across both report types. Its migration ledger records `20261219011356 report_rate_limits` and `20261219163536 cleanup_report_rate_limit_events`; production has neither version. Branch candidate migrations `20261227150000_add_report_rate_limits.sql` and `20261228200100_schedule_report_rate_limit_cleanup.sql` are included in the disposable production-schema smoke and behavioral tests, but are not deployed to production. This is a P1 production abuse-control gap.

Production alone has active `gomarket-promotion-expiry-reminders` at the top of every hour; it recorded 168 successes and 0 failures over the last 7 days. Its function expires active promotion rows and inserts deduplicated promotion notifications for rows in the final 24 hours. At inspection there were 0 active promotion rows, 1 expired row, and 2 pending rows; existing promotion-notification counts were 1 each for active, expired and expiring. The job is out of the Batumi MVP scope but remains active. Do not disable it or alter production rows without explicit approval.

No cron jobs, triggers, tables, rows, functions, Auth settings or hosted project settings were changed during this audit.


### Backup archive Git-exclusion guard — 30 Dec 2026

The database and Storage backup scripts write encrypted archives under the repository-local `backups/` directory. The current `.gitignore` excludes that directory. Added a regression test to `tests/backup-storage-script-contract.test.js` which reads the actual ignore file, requires the directory exclusion, rejects an explicit unignore rule, and confirms both backup scripts retain the expected output path. This is a defense against accidental source-control inclusion; it does not provide OS-level filesystem ACLs, disk encryption, off-site protection, or restore capability.

Exact PR head `6e5756ca6d55de9683d77460bff189a064cc3111`: GoMarket CI [52657903744](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52657903744) passed 626 automated tests and Playwright 12/12; build [52657903733](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52657903733), signed-JWT [52657903757](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52657903757), and production-schema migration smoke [52657903725](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52657903725) passed. Android debug [52657903747](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52657903747) was skipped by workflow configuration. No hosted export or restore was performed.


### Report-rate-limit client feedback — 30 Dec 2026

Read-only source review found that the database trigger correctly rejects the 11th report in the shared per-user hourly budget, but both the listing-report and chat user-report forms displayed only a generic failure. Added `src/lib/report-submit-error.js` to distinguish the expected PostgreSQL `P0001` error by its exact rate-limit message and return a translated user-facing explanation. Both report flows now use the shared helper. Added Georgian and Russian translations; English falls back to the source string. Added `tests/report-rate-limit-client-error.test.js` for the helper's positive case, unrelated `P0001` fallback, missing/other errors, both UI integrations and KA/RU translations.

This is a source/client UX correction only. The production rate-limit table, triggers, function and cleanup cron job were still absent at the last read-only production preflight. No hosted migration or cron operation was performed. At the time of that initial check, head `eb36d31a142c1cbb2dd819f8ac451fb8c8579cc1` had no associated GitHub Actions run returned. The subsequent documentation-updated exact PR head `4105f31802e546da7b8189d17e5570544e1e4aee` then completed CI successfully: GoMarket CI [52658998372](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52658998372) passed 636/636 tests, dependency audit, production build and Playwright 12/12; build [52658998376](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52658998376), signed-JWT smoke [52658998361](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52658998361) and production-schema migration smoke [52658998350](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52658998350) passed. Android debug [52658998358](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52658998358) was skipped by workflow configuration. The Vercel status still fails with `build-rate-limit`. No hosted migration or deployment occurred.


### Production listing-photo guard preflight — 30 Dec 2026

Added `scripts/preflight/production-listing-photo-guard-preflight.sql` as a read-only gate before rehearsing `supabase/migrations/20261227130000_guard_shared_listing_photo_references.sql` against a production-derived isolated clone. It checks exact column types for listings/profiles/Storage, required auth and Storage helper functions, the public listing-photos bucket, Storage RLS, expected legacy policy inventory, and absence of existing target guard schema/triggers. It fails closed if the authenticated/PUBLIC Storage DELETE policy set differs from the one known owner-folder policy. It reports only aggregate object/listing/avatar counts and lists every DELETE/ALL policy expression for human review; it returns no user IDs, object names, or URLs. Added `tests/production-listing-photo-preflight.test.js` to guard compatibility assumptions, fail-closed policy inventory, aggregate-only output and read-only behavior.

Source-only review and test scaffolding are complete. The preflight has **not** been run against production or a production-derived clone. The migration itself has not been applied to staging or production. Production-derived backup/restore and clone rehearsal remain prerequisites; no hosted mutation was performed.


### Production admin-audit boundary preflight — 30 Dec 2026

Added `scripts/preflight/production-admin-audit-boundary-preflight.sql` and `tests/production-admin-audit-preflight.test.js`. The SQL is read-only: it checks that `admin_audit_logs` exists with RLS enabled, authenticated SELECT remains available, the previously observed authenticated table-level INSERT/UPDATE/DELETE grants and column-level INSERT/UPDATE grants remain present, the direct `Admins can create moderation audit logs` INSERT policy remains, and the append-only trigger/function are not already installed. It outputs table/column grant counts, all audit-table policies, and trigger definitions, but never selects audit records.

This is a baseline/preflight artifact, not a remediation migration. It has not been run against production or a production-derived clone. The current broad migration `20261227160000_admin_audit_rpc_and_write_hardening.sql` combines audit hardening with multiple other controls; production forward-port design must isolate the exact audit boundary, preserve audited RPC INSERTs and authenticated SELECT, revoke table and residual column grants, remove direct INSERT policy, and add the append-only trigger. No hosted changes were performed.


### Production security preflights — disposable CI verification, 30 Dec 2026

Both read-only production preflight scripts are now executed by the production-schema smoke workflow before forward migrations:

- `scripts/preflight/production-admin-audit-boundary-preflight.sql` runs after a CI-only fixture adds representative legacy column-level INSERT/UPDATE grants to the schema-only baseline. It successfully verifies the recorded table-level grants, column-level grants, direct admin INSERT policy, RLS, authenticated SELECT and absence of the append-only trigger/function.
- `scripts/preflight/production-listing-photo-guard-preflight.sql` runs after a CI-only fixture creates a minimal `storage.buckets` table/row and the known owner-folder-only DELETE policy on `storage.objects`. The fixture creates no Storage objects. The preflight successfully verifies relation/column types, bucket/RLS/helpers, expected legacy policy inventory and absence of existing guard objects, then emits aggregate counts and all DELETE policy expressions.

The fixtures are strictly for disposable CI; they do not create or access hosted resources. The preflight SQL scripts themselves are read-only. The photo-guard migration and its concurrent attach/delete assertions continue to run in disposable PostgreSQL CI.

Exact code/test/workflow head before this evidence-ledger-only update: `6a5dcdd3c07ed9dea0813afaed6997d0edf8e6e1`.
- GoMarket CI [52661146325](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52661146325): 648/648 tests, dependency audit, production build and Playwright 12/12 passed.
- Standalone build [52661146282](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52661146282) passed.
- Production-schema migration smoke [52661146284](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52661146284) passed, including both preflights, existing forward migration checks, photo-reference concurrency, and disposable PostgreSQL backup/restore.
- The corresponding signed-JWT smoke had passed on the prior exact head `0e8450f51f9934572d8e09413f79d14e7db5a802` [52660260911](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52660260911); it was not rerun for this preflight fixture/test-only delta.

**Limit:** neither preflight has been executed against live production or a production-derived clone. The CI schema baseline plus fixtures is compatibility evidence only. No hosted database, Auth, Storage, migration, Edge Function, secret, DNS, billing or deployment change was made.


### Admin audit append-only / foreign-key deletion conflict — 30 Dec 2026

Source inspection of `supabase/production-schema-baseline.sql` found:
- `admin_audit_logs_report_id_fkey`: `report_id` references `public.user_reports(id) ON DELETE SET NULL`.
- `admin_audit_logs_target_user_id_fkey`: `target_user_id` references `auth.users(id) ON DELETE SET NULL`.
- The consolidated admin hardening migration adds `admin_audit_logs_immutable BEFORE UPDATE OR DELETE`, whose trigger function rejects every UPDATE/DELETE.

Added disposable diagnostic `scripts/ci/admin-audit-append-only-fk-behavior.sql`. It creates fixed synthetic Auth users, a user report and an audit row, then attempts to delete the referenced report and target user. Both referential actions are rejected by the append-only trigger. It verifies the parent and audit rows remain unchanged, then removes only the synthetic fixtures inside the disposable transaction; it explicitly cleans report-rate-limit events created by the report insert before deleting synthetic users.

The diagnostic passed in disposable production-schema smoke [52662005956](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52662005956). The overall workflow passed after fixture cleanup was corrected. GoMarket CI on that tested source head [52662005861](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52662005861) passed 652/652 tests and Playwright 12/12; standalone build [52662005882](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52662005882) passed.

**Interpretation:** this confirms the current append-only trigger conflicts with the schema's `ON DELETE SET NULL` relationships and can prevent report deletion and target-account deletion. It is not yet established whether these deletions are intended to be allowed under GoMarket's retention/privacy policy. Keep the production audit forward-port blocked until the product/legal deletion semantics are decided and the chosen design is tested. Do not blindly change to `ON DELETE RESTRICT` or weaken append-only behavior.


### Candidate FK-compatible append-only audit trigger — disposable experiment, 30 Dec 2026

After confirming the conflict, added `scripts/ci/admin-audit-fk-compatible-trigger-experiment.sql` as a disposable-only experiment. Inside a transaction it temporarily replaces the trigger function with a candidate that permits only nested FK referential-action updates (`pg_trigger_depth() > 1)) when:
- `report_id` and/or `target_user_id` are changed only from a non-null reference to NULL;
- every other audit column remains unchanged; and
- at least one of those FK fields actually changed.

The experiment verifies that direct audit UPDATE and DELETE still raise the append-only error, while deleting a referenced report and target user succeeds, leaves the audit row intact, and nulls only the corresponding reference. The entire experiment rolls back, including the temporary function replacement and synthetic data.

Exact source/test/workflow head `e15c07a626191c46653066892fafb90574cbbbc1` passed:
- Production-schema smoke [52662638347](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52662638347), including both preflights, known-conflict diagnostic, FK-compatible candidate experiment, listing-photo concurrency and disposable backup/restore.
- GoMarket CI [52662638342](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52662638342): 657/657 tests, dependency audit, production build and Playwright 12/12.
- Standalone build [52662638383](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52662638383).

**Status:** promising candidate, not a production migration. The trigger-depth assumption and all indirect/nested update paths still need security review and a production-derived clone rehearsal. No hosted changes were made.


### Hardened FK-compatible audit trigger experiment — 30 Dec 2026

The first `pg_trigger_depth()` candidate was strengthened before considering any migration:
- Trigger function is SECURITY DEFINER, owned by `postgres`, with empty `search_path`.
- It permits only nested FK nullification of `report_id` and/or `target_user_id`, with every other audit field unchanged.
- It verifies the referenced `public.user_reports` or `auth.users` row is actually absent before allowing the nullification.
- Direct audit UPDATE and DELETE remain denied.
- A synthetic unrelated nested trigger that tries to null a still-live report reference is rejected.
- The report and target-user FK deletions succeed, leaving the immutable audit row with only the deleted references nulled.
- The whole experiment runs inside a transaction and rolls back the function replacement and all synthetic rows.

Exact source/test/workflow head `07dcdc01d35206489ed6a2e1f89720e270ea1d09` passed:
- Production-schema smoke [52663130753](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52663130753), including preflights, known-conflict diagnostic, hardened FK-compatible experiment, listing-photo concurrency and disposable backup/restore.
- GoMarket CI [52663130761](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52663130761): 657/657 tests, dependency audit, production build and Playwright 12/12.
- Signed-JWT authorization smoke [52663130771](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52663130771): passed.
- Standalone build [52663130846](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52663130846): passed.
- Android debug [52663130779](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52663130779): skipped by workflow configuration.

This remains a disposable experiment, not a migration. A production-derived clone rehearsal and independent security review of trigger-depth and privilege assumptions remain mandatory.


### Production report-rate-limit preflight — disposable CI verification, 30 Dec 2026

Added `scripts/preflight/production-report-rate-limit-preflight.sql` and `tests/production-report-rate-limit-preflight.test.js`. The read-only preflight:
- Requires both `public.listing_reports` and `public.user_reports`, plus the `cron.job` catalog.
- Verifies both `reporter_id` columns are UUID.
- Fails closed if the report-rate-limit event table, enforcement function, either report trigger, or named cleanup job already exists (partial rollout detection).
- Checks `auth.uid()`, `hashtextextended` and `pg_advisory_xact_lock` dependencies.
- Emits aggregate report counts and rate-related cron job names/schedules/commands only; no reporter IDs or report content.

The production-schema smoke prepares `scripts/ci/pg-cron-compatibility-shim.sql` before running the preflight. This shim is a minimal disposable API contract, not a real pg_cron runtime test. The preflight and existing migration/schedule assertions passed in disposable CI; no hosted cron job or migration was changed.

Exact source/test/workflow head `9a642bc082f255d582d9be0640033fafed265516` passed:
- Production-schema smoke [52663709845](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52663709845), including report preflight, rate-limit migration behavior and cron schedule contract, admin/photo preflights, FK trigger experiment, photo concurrency and disposable backup/restore.
- GoMarket CI [52663709797](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52663709797): 663/663 tests, dependency audit, production build and Playwright 12/12.
- Signed-JWT authorization smoke [52663709793](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52663709793): passed.
- Standalone build [52663709955](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52663709955): passed.
- Android debug [52663709824](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52663709824): skipped by workflow configuration.

**Limit:** this validates the SQL against the schema-only baseline and CI cron shim, not against live production, a production-derived clone, or a real pg_cron scheduler. Production's report limiter remains unapplied.

## Audit FK guard follow-up — 30 December 2026

- Adversarial review identified that the disposable candidate originally used an OR condition across the two ON DELETE SET NULL references. That could allow one missing parent to authorize clearing another still-live reference in a combined nested update.
- Corrected the candidate to validate every changed reference independently and require at least one verified FK nullification.
- Ported the corrected SECURITY DEFINER guard into supabase/migrations/20261227160000_admin_audit_rpc_and_write_hardening.sql.
- Added a regression assertion that the forward migration contains the independent checks.
- Commits: be37ac895dfa3e209ab04b42ff056b675e1d584c, 819f49b539a7a127d5210ac9df18f16df8a30d96, 29fecbc6d382f9ea042650ea460a8fc576536f90, c6919a2252988722dd3a016a9564fdcc64412894.
- Validation: source and test files fetched back from the PR branch; GitHub combined status queried for c6919a2252988722dd3a016a9564fdcc64412894. Only Vercel build-rate-limit failure is currently exposed; no GitHub Actions runs were returned for this head. CI is pending/unverified, not passed.
- This source change has not been applied to any hosted database. Independent review and production-derived clone rehearsal remain mandatory.

## Audit guard regression failure and correction — 30 December 2026

- Exact-head GoMarket CI run [52667298515](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52667298515) failed in the new audit-guard test because the JavaScript regular-expression assertions were over-escaped. The production build step was skipped as a consequence of the earlier test failure. This was a test-contract defect, not evidence that the SQL migration itself failed at runtime.
- Corrected regex escaping in `tests/admin-audit-fk-compatible-trigger-experiment.test.js` (commit `64e5b08b85076115a051ec0c0a538cd0301817a0`).
- Strengthened the disposable SQL experiment to simulate a stale/missing report parent while the target user remains live, then attempt to null both references in one nested update. The trigger must reject that mixed-parent attack. The experiment restores the valid reference before separately rehearsing legitimate FK deletion (commit `7e2f399af75e672187a6010322d29676037c1140`). Added regression assertions (commit `f808b467c4ae6f7328748e42c91bdefb906c8f03`).
- The current PR head after these changes is `f808b467c4ae6f7328748e42c91bdefb906c8f03`. A workflow/status query immediately after the commit returned no runs yet; validation is pending. The failed prior run is retained as evidence and must not be represented as passing.
- No hosted database, Auth, Storage, Edge Function, secret, configuration, or deployment was changed.


## Exact-head CI completion — 30 December 2026

- PR #267 remained open, draft and unmerged at source head `5e985f8f93ef027152b5bfca51ccb1e42788809e`.
- GoMarket CI [52667488169](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52667488169) completed successfully. The job passed regression tests, PowerShell backup-script syntax validation, dependency vulnerability audit, production bundle build, Playwright runner and Chromium installation, local production preview startup, and browser smoke tests.
- Exact-head standalone build [52667488218](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52667488218), signed-JWT authorization smoke [52667488213](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52667488213), and disposable production-schema smoke [52667488112](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52667488112) completed successfully. Android debug [52667488150](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52667488150) was skipped by workflow configuration.
- This supersedes the earlier pending-CI notes for head `5e985f8f93ef027152b5bfca51ccb1e42788809e`. The audit FK guard still requires independent security review and production-derived clone rehearsal. Disposable schema smoke does not establish live production safety.
- No production or staging database, Auth, Storage, Edge Function, secrets, configuration, deployment, DNS, or billing resources were changed.


## Read-only production/staging security recheck — 31 December 2026

Live Supabase security advisors and policy catalogs were queried again at approximately 00:48 Georgia time. No hosted resource was modified.

### Admin chat evidence boundary

- Production still has the "Admins can investigate reported conversations" and "Admins can review reported chat evidence" SELECT policies that grant every authenticated admin access based on admin_users membership alone.
- Production still has the direct "Admins can create moderation audit logs" INSERT policy. This means production audit rows cannot currently be treated as proof that an approved RPC mediated the action.
- Staging has the intended narrower conversation/message policies: same-admin report_evidence_viewed audit row linked through user_reports.conversation_id, with a 10-minute window.
- Current PR source migration supabase/migrations/20261227160000_admin_audit_rpc_and_write_hardening.sql contains both restricted chat policies, removes the direct audit INSERT policy, revokes browser table privileges including MAINTAIN, and cleans residual column-level INSERT/UPDATE grants. Tests assert these contracts. This is source/disposable-CI evidence only; production remains unchanged.
- Exact current PR head at recheck: 933536e05b27a5d5749ae2eafceaa0132c245766. GoMarket CI [52836677534](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52836677534), production-schema smoke [52836677682](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52836677682), signed-JWT smoke [52836677489](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52836677489), and standalone build [52836677480](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52836677480) all passed. Android debug [52836677523](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52836677523) was skipped by workflow configuration.

### Security advisor interpretation

- Production advisor reports three private tables with RLS enabled and no policies: private.chat_attachment_upload_events, private.rate_limit_events, and private.seller_verification_upload_events. These are INFO findings; private-schema access/privileges still need to be checked before treating them as defects.
- Production flags get_seller_follower_count(uuid) as executable by anon/authenticated. Read-only function-definition inspection shows it returns only an aggregate count for a supplied seller ID, is owned by postgres, SECURITY DEFINER, and pins empty search_path. Public aggregate access appears intentional; confirm product privacy expectations before changing its ACL.
- Production flags user_has_listing_conversation(uuid) as executable by authenticated. Its body returns only whether auth.uid() is the buyer in a conversation for the supplied listing; it is postgres-owned SECURITY DEFINER with empty search_path. This appears to be a narrowly scoped RLS helper, not an unrestricted conversation read.
- Production leaked-password protection remains disabled and is a separate Auth configuration hardening item. No Auth configuration change was made.
- Staging has the same aggregate follower-count warning and 12 authenticated SECURITY DEFINER admin RPC warnings; those admin RPCs are expected authenticated entry points with internal admin-membership checks. Advisor warnings alone do not establish exploitability.

### Release consequence

The private-chat evidence gap remains a P0/P1 release blocker until the audited policy and audit-write boundary are reconciled and rehearsed against a verified production-derived clone, then separately approved for production rollout. Do not apply the migration directly to production or infer production safety from disposable CI. Readiness remains 62/100 provisional.


## Exact-head CI and seller-verification MVP gate recheck — 31 December 2026

PR #267 was rechecked at source head `225bf871fa9778042a4885ed537f0b72da2a12b7`; it remains open, draft and unmerged.

- GoMarket CI [52837119164](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52837119164): passed. Completed regression tests, backup PowerShell syntax validation, dependency vulnerability audit, production build and Playwright browser smoke tests.
- Production-schema migration smoke [52837119147](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52837119147): passed. Completed disposable production-baseline preflights, selected forward-only migration tests, moderation lifecycle/recovery, advisory-lock concurrency, RLS/privilege assertions, audit-FK experiment, photo-reference concurrency, report-rate-limit tests and disposable backup/restore rehearsal.
- Standalone build [52837119163](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52837119163): passed.
- Signed-JWT authorization smoke [52837119176](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52837119176): passed.
- Android debug [52837119134](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52837119134): skipped by workflow configuration; not a pass.

### Seller identity verification disabled for Batumi MVP — source status

The branch already contains `supabase/migrations/20261230010000_disable_seller_verification_browser_intake.sql`. It revokes table-level and enumerated column-level INSERT privileges on `public.seller_verification_requests`, drops the seller submission RLS policy, and drops the seller upload INSERT policy on `storage.objects`. It does not delete existing requests or objects. The client feature flag is false and seller/admin UI paths are gated. Regression tests include `tests/seller-verification-browser-intake-disabled.test.js` and `tests/seller-identity-verification-disabled.test.js`.

**Evidence status:** implemented in source and covered by the passing exact-head CI/schema-smoke runs above. **Not verified in hosted production or staging:** no migration was applied and no live direct-API/Storage denial test was run. Do not describe seller verification as backend-disabled in production until a read-only live catalog check or an approved isolated rehearsal confirms the actual deployed grants and policies. No hosted environment was changed.

The exact-head checks are repository/disposable-environment evidence only. Production admin chat-evidence and audit-write gaps, migration divergence, production-derived backup/restore, legal/operator facts, and exact-head preview remain release blockers. Readiness remains 62/100 provisional.


## Exact-PR-head Vercel preview and route probe — 31 December 2026

- Vercel returned deployment `dpl_8E3iS3tzuQqt1XRcpyUjeDzjbBKJ` as **READY**, preview target, branch `fix/batumi-mvp-rc-20261228`, commit `a1b48fa79b9435fe2fe1dbe62a1b1be7bcfec15b` (the exact current PR #267 head at probe time).
- Preview URL: https://go-market-ce01rut79-go-market2.vercel.app
- Direct response checks: `/` 200; `/support` 200; `/category/vehicles` 200; `/privacy` 404; `/terms` 404.
- The category route returned a server-rendered empty-category state, not a live listings acceptance test. Root and support returned the SPA shell; these HTTP checks do not prove interactive browser flows or Supabase connectivity.
- The root HTML still advertises canonical/Open Graph URLs under `https://go-market-one.vercel.app/`; category HTML also uses that canonical host. This may be intentional for canonical production identity, but it must be checked against the intended final domain before launch.
- **Release status:** exact-head READY preview identity is now verified and checklist task 8 is closed for this snapshot. Legal route availability remains open; no legal content was invented. This is a preview deployment only, not production deployment.
- The follow-up checklist/evidence commits are documentation-only and have not yet been validated by a new Actions run. The application code head that was built and route-probed above is the exact commit shown by Vercel.
- No production deployment, DNS change, hosted database/Auth/Storage mutation, secrets/config change, purchase, or billing change was made.


## Corrected audit FK guard and exact-head CI closure — 31 December 2026

PR #267 was rechecked at exact source head `cd8c0d3da5e9b766de1ff90c7b4d2f68d56fc44d`. It remains draft, open and unmerged.

### Security correction

- Review found that the migration's final consolidated section redefined `private.reject_admin_audit_mutation()` with an unconditional reject implementation, overriding the earlier FK-compatible guard. The last definition is authoritative in PostgreSQL; without correction, the two `ON DELETE SET NULL` foreign keys would still be blocked by the append-only trigger.
- Restored the narrowly scoped SECURITY DEFINER FK-nullification exception in the final function definition. It permits only nested referential-action updates where each changed reference's parent is actually absent and all non-FK audit fields remain unchanged. Direct UPDATE/DELETE remains rejected.
- Strengthened `tests/admin-audit-fk-compatible-trigger-experiment.test.js` to inspect the final function definition, not only the first definition.
- Updated `scripts/ci/admin-audit-append-only-fk-behavior.sql` and `tests/admin-audit-append-only-fk-behavior.test.js`: disposable tests now require report and target-user deletion to succeed while the immutable audit row remains and the corresponding FK becomes NULL. This replaces the obsolete diagnostic expectation that these FK-driven deletes must fail.
- Commits in this correction chain include `6a648d711a8f18e491d63a193717735453d2b73b`, `b54fc240230e17f323b71704a8c15807391f058f`, `ff8ca42c2285d1715a2a1b92b53272fa82b285e4`, `7c26511eb4bc03742ef434f938cb5aba2307b912`, and `cd8c0d3da5e9b766de1ff90c7b4d2f68d56fc44d`.

### Exact-head CI evidence

- GoMarket CI [52838459486](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52838459486): passed regression tests, PowerShell backup-script syntax validation, dependency vulnerability audit, production build and Playwright browser smoke.
- Signed-JWT authorization smoke [52838459451](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52838459451): passed, including disposable local Supabase Auth/PostgREST authorization exercise.
- Production-schema migration smoke [52838459584](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52838459584): passed. Included append-only FK diagnostic and experiment, adversarial mixed-parent guard checks, anonymous/non-admin denial checks, audited admin-write assertions, message/report integrity, photo-reference concurrency, report-rate-limit behavior, cleanup schedule contract and disposable PostgreSQL backup/restore rehearsal.
- Standalone build [52838459480](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52838459480): passed.
- Android debug [52838459793](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52838459793): skipped by workflow configuration; not a pass.
- Exact-head Vercel preview deployment `dpl_3KoaFeqBmw1oydv1H4ZtTN8uk9ya` returned **READY**, commit `cd8c0d3da5e9b766de1ff90c7b4d2f68d56fc44d`, URL https://go-market-e9pdgtp25-go-market2.vercel.app.

### Limits and release consequence

- These are source, CI, disposable-database and preview evidence. They do not prove production safety or a production-derived clone rehearsal.
- Production's broad admin chat-evidence SELECT policies and direct admin audit INSERT policy remain previously observed live blockers until a fresh read-only catalog check confirms otherwise. Do not apply the migration directly to production.
- The production-derived clone remains unavailable under the current project/plan constraints; do not describe disposable CI as a substitute.
- No production/staging database, Auth, Storage, Edge Function, secret, configuration, DNS, billing or production deployment was changed. PR #267 remains draft/open/unmerged.
- Readiness remains 62/100 provisional; the corrected CI closes the source/disposable validation item only, not the live release gates.


## Fresh live admin chat-evidence and audit-write boundary recheck — 31 December 2026

A new read-only SQL catalog inspection was performed against the live production and staging Supabase projects after the exact-head CI closure above. No SQL mutation was run.

### Production (still release-blocking)

- `public.conversations` still has `Admins can investigate reported conversations` SELECT policy whose predicate checks only membership in `public.admin_users`; it is not tied to a report-evidence audit event.
- `public.messages` still has `Admins can review reported chat evidence` SELECT policy with the same broad admin-membership-only predicate.
- `public.admin_audit_logs` still has `Admins can create moderation audit logs` INSERT policy.
- `authenticated` still has table-level INSERT, UPDATE and DELETE privileges on `public.admin_audit_logs`, plus residual column-level INSERT and UPDATE grants on all seven audit columns (`id`, `admin_id`, `report_id`, `target_user_id`, `action`, `notes`, `created_at`). This confirms that direct browser-role audit writes are not merely a stale policy-name artifact.
- No `admin_audit_logs_immutable` trigger was found in production. No `admin_record_report_evidence_view` routine or routine EXECUTE grant was found in production.
- Consequently, production audit rows cannot currently establish that a report-evidence view was recorded through the intended audited RPC. Admin chat evidence remains broadly readable to all admins under the current production policies.

### Staging (reference implementation)

- Staging has narrower `conversations` and `messages` SELECT policies requiring the same admin's recent `report_evidence_viewed` audit row joined to the corresponding `user_reports.conversation_id`, with a 10-minute window.
- Staging has no direct admin INSERT policy on `admin_audit_logs`; authenticated table privilege inspection returned SELECT only.
- Staging has `admin_audit_logs_immutable` BEFORE UPDATE/DELETE trigger.
- Staging has `public.admin_record_report_evidence_view`, SECURITY DEFINER, with EXECUTE granted to authenticated and postgres. Its inspected definition checks `auth.uid()` against `admin_users`, locks the requested report row, and writes a `report_evidence_viewed` audit event before returning the report ID/action.
- Staging is a reference for intended behavior, not proof that its exact migration history or data can be blindly replayed to production. Production and staging migration ledgers have previously been found divergent.

### Required next gate

Keep checklist tasks 25 and 31 open. Before any production rollout, independently review the complete forward migration and dependencies, verify FK-trigger behavior and all grants/policies on a verified production-derived clone, test non-admin/admin negative cases and report-scoped access, and prepare a forward-only rollout/rollback strategy. The production-derived clone remains unavailable under current project/plan constraints. Do not apply changes to production or staging without explicit approval.

No hosted database, Auth, Storage, Edge Function, secret, configuration, deployment, DNS or billing resource was changed.


## Fresh production/staging release-control catalog recheck — 31 December 2026

Read-only catalog inspection of production and staging reconfirmed several rollout gaps. No hosted changes were made.

### Seller-verification browser intake remains enabled in production

- Production still has the `Users can submit own verification requests` INSERT policy on `public.seller_verification_requests`.
- Production still has the `Users upload own seller verification documents` INSERT policy on `storage.objects`.
- Production also retains owner SELECT and admin review/read/delete policies. The source migration `20261230010000_disable_seller_verification_browser_intake.sql` has not been applied to production.
- Staging also still has seller request/upload INSERT policies at this read-only check. The source migration is therefore not deployed there either.
- This confirms seller verification is excluded in the RC source/UI, but hosted backend intake is still enabled in both environments. Keep the hosted rollout status open; do not claim backend disablement. Existing records/objects must remain preserved.

### Listing-photo reference guard remains absent in production

- Staging has enabled `listings.guard_listing_photo_reference_changes` trigger.
- Production has no corresponding listing photo reference trigger and no listing-photo-specific Storage DELETE guard trigger in the inspected catalog; only the generic `storage.objects.protect_objects_delete` trigger was present.
- Production remains exposed to the previously identified owner-folder-only deletion policy gap. Do not add avatar cleanup or infer source guard deployment.

### Report-rate limiting remains absent in production

- Staging has `private.report_rate_limit_events`, `private.enforce_report_rate_limit()`, and enabled INSERT triggers on both `public.user_reports` and `public.listing_reports`.
- Production has neither the private event table/function nor the two report INSERT triggers. Its listing-creation rate-limit trigger is present, which is separate and does not close report abuse.
- Production report rate limiting remains a P1 gap; source/disposable CI does not mean deployed.

### Release consequence

The latest live read-only checks confirm at least four distinct production/hosted blockers: broad admin chat evidence and audit writes; seller-verification browser intake still enabled; missing listing-photo reference guard; and missing shared report-rate limiter. Keep these open until each has an independently reviewed, production-safe forward-port and approved rollout. No migrations or policies were applied.


## Seller-verification browser-intake preflight and exact-head CI closure — 31 December 2026

PR #267 exact head: `9f56182a9a39eb7e88e3af41437bb954e0e7aa61` (draft/open/unmerged).

### Added read-only preflight and disposable fixture

- Added `scripts/preflight/production-seller-verification-intake-preflight.sql`. It fails closed unless the legacy authenticated INSERT privilege and both expected request/Storage INSERT policies exist; it reports policy expressions and aggregate column-grant inventory only, without reading request rows, user IDs or document paths.
- Added `scripts/ci/production-seller-verification-preflight-fixture.sql`, a disposable CI-only fixture that creates the known legacy Storage upload policy without creating Storage objects or document data.
- Added `tests/production-seller-verification-preflight.test.js` to check read-only behavior, both intake paths, migration preservation and workflow ordering.
- Wired the fixture and preflight into `.github/workflows/production-migration-smoke.yml` before forward migrations.
- Initial CI surfaced two test/workflow wiring defects: the test selected a path-filter string rather than the actual step, and a duplicate preflight step ran before the fixture. Both were corrected. The final exact-head workflow contains exactly one seller preflight execution, ordered after the fixture and before migration application.

### Exact-head PR CI

- GoMarket CI [52839595733](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52839595733): passed, including 671 automated regression tests, dependency audit, production bundle build and Playwright browser smoke.
- Production-schema migration smoke [52839595857](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52839595857): passed. The new seller-verification preflight passed against the disposable production baseline fixture before migration execution; the rest of the migration, security, concurrency and backup/restore assertions passed.
- Signed JWT authorization smoke [52839596177](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52839596177): passed.
- Standalone build [52839595744](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52839595744): passed.
- Android debug [52839595914](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52839595914): skipped by workflow configuration; not a pass.
- Exact-head Vercel preview deployment `dpl_B517DnyPjHBxDy2LevJLA9K9KcnQ` is READY: https://go-market-mtliy946z-go-market2.vercel.app.

### Scope limits

- Passing preflight proves the disposable baseline fixture matches the expected legacy intake contract and that the source migration removes both browser initiation paths in the CI rehearsal. It does not prove hosted migration deployment.
- Fresh production read-only catalog inspection still shows the seller request INSERT policy, Storage upload INSERT policy, and authenticated table/column INSERT grants. Seller-verification browser intake remains enabled in production until an approved rollout is completed and separately verified.
- No hosted database, Auth, Storage, Edge Function, secret, configuration, DNS, billing or production deployment was changed. PR remains draft/open/unmerged.
- Readiness remains 62/100 provisional. This closes a source/disposable preflight validation gap only, not the live production release gate.


## Exact-head CI, Supabase advisor and preview route recheck — 31 December 2026

### Exact code identity and CI

- PR #267 branch `fix/batumi-mvp-rc-20261228` was independently confirmed at exact head `ed64a940951ae21dec715898e5e84ba70476433f`. PR metadata: open, draft, unmerged.
- GoMarket CI run [52841944098](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52841944098): success; build/audit, regression tests, dependency audit, production bundle build and Playwright browser smoke steps all succeeded.
- Production-schema migration smoke [52841944033](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52841944033): success.
- Signed-JWT authorization smoke [52841944051](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52841944051): success. Raw job log confirms:
  - Admin-issued JWT reaches all 10 admin RPCs and completes a real report mutation with exactly one audit event.
  - Authenticated non-admin JWT denied on all 10; anonymous denied on all 10; service_role denied on all 10 browser-facing admin RPCs; forged admin JWT rejected.
  - Buyer/seller message and conversation reads are isolated; cross-conversation send, forged buyer identity and client-controlled message fields denied.
  - Recipient read receipts work and sender cannot mark own messages read.
  - Seller listing update/delete ownership, profile ownership and verification-flag protection, favourites owner isolation, report authorship/evidence and reporter-only report visibility passed.
  - CLI dump/restore rehearsal restored synthetic Auth password hash, identity, session, refresh token, verified TOTP factor and Storage metadata into a clean local stack. GoTrue password sign-in, refresh-token exchange, TOTP challenge/verify and PostgREST authorization succeeded after restore.
  - Synthetic encrypted Storage archive passed archive integrity, per-object SHA-256 and byte-for-byte restore through target Storage API.
- Standalone build [52841944077](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52841944077): success. Android debug [52841944228](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52841944228): skipped by workflow configuration.
- These are isolated CI/rehearsal results. They do not establish real production backup generation, off-site replication, retention, provider backup coverage, or production-derived recovery.

### Listing-photo concurrency

- The disposable PostgreSQL shared-photo guard contract assertion and attach/delete, delete/attach, and detach/delete concurrency scenarios passed at this exact head.
- The non-blocking advisory-lock guard makes a competing delete attempt fail fast and retryable rather than waiting in a potentially deadlocking advisory-lock cycle.
- Residual: no adversarial authenticated multi-object Storage API DELETE test with opposing request/object ordering has been run. Keep the direct API concurrency risk open.

### Exact-head preview and public routes

- Vercel deployment `dpl_FWKwfkg9cs7hNr15sqFyaC1FmdhJ` is READY for this exact head: https://go-market-j3uodp8v9-go-market2.vercel.app.
- Direct route probes: `/` 200; `/support` 200; `/category/vehicles` 200; `/privacy` 404; `/terms` 404.
- Source review of `src/main.jsx` confirms the only dedicated public route is `/support`; all other paths render the main app. Privacy and Terms are not implemented as public pages. Do not create placeholder legal policy text: the privacy data inventory lists unresolved operator, processing, transfer, retention and user-rights decisions requiring operator confirmation and qualified Georgian legal review.
- Deployment build log reported a 977.96 kB JavaScript bundle (255.95 kB gzip), above Vercel's 500 kB warning threshold. Track for a focused performance pass after P0 release blockers.

### Fresh read-only Supabase status

- Production `rxfqmhcgdzcyqnaezxfp` and staging `xrkcbyohxnhbafqgrkfa` both report ACTIVE_HEALTHY. Security, performance and health checks completed. A critical-severity query returned zero findings for each project.
- Warning-level findings remain. Production Auth leaked-password protection is disabled. `public.get_seller_follower_count(uuid)` is SECURITY DEFINER and executable by anon/authenticated; inspected body returns only an aggregate count and has an empty search_path. Product/security owner must explicitly decide whether public counts are intended. Multiple-permissive-policy notices are performance findings, not standalone proof of bypass.
- Admin SECURITY DEFINER RPC bodies inspected in staging enforce `auth.uid()` membership in `public.admin_users`; signed-JWT negative tests provide separate disposable runtime evidence.
- Supabase organization remains Free tier. No plan change or hosted mutation was performed.

### Release interpretation

- Keep readiness at 62/100 provisional.
- Keep legal routes, real hosted user journeys, production-specific forward migrations and post-change negative tests, direct multi-object Storage API concurrency, real off-site backup/retention/restore, commercial hosting eligibility and final production release gate open.
- No production or staging database, Auth, Storage, Edge Function, secrets/configuration, DNS, billing, or production deployment was changed.


## Production public-route verification — 31 December 2026

Read-only Vercel production deployment history and HTTP probes:

- Project production deployment: `dpl_Gi89BQMsrLNZvdCjHeo4wRKY32LG`, branch `main`, commit `a2a9c8a16ffd1991b9754f6c74d13bcd57e1ae1c`, state READY. It is separate from PR #267's preview branch.
- `https://go-market-one.vercel.app/` returned HTTP 200.
- `/support` returned HTTP 404.
- `/privacy` returned HTTP 404.
- `/terms` returned HTTP 404.
- The current RC preview's support route works, but the production domain is still serving the older main deployment. This is a production release gap, not merely an SEO metadata issue.
- No production deployment, alias, domain, DNS or project setting was changed. Do not deploy PR #267 until the outstanding security, legal, backup, hosting and final acceptance gates are explicitly cleared.


## Recovery browser-test correction and environment inventory — 1 January 2027

PR #267 remains OPEN / DRAFT / UNMERGED. Application-source head `aa166611f6e847f36f3203ed5bba49c0c638523c` was checked independently.

### Task 7 — remove flaky/misleading test behavior

- The recovery test originally injected a synthetic persisted Supabase session. That fixture did not reliably trigger the app's recovery mode and caused a false test failure.
- Replaced the fixture with a recovery-link callback URL containing an access-token hash and `type=recovery`, matching the actual Supabase browser recovery callback. The test still requires the recovery password form, successful authenticated password-update request, and exact bearer session token; no assertion was weakened.
- Exact source-head GoMarket CI [53179131279](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/53179131279) passed; Playwright browser suite **15/15** passed.
- Exact source-head standalone build [53179131186](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/53179131186) passed.
- This verifies the mocked browser callback and client update request only. Real Supabase email delivery, token expiry/invalid-link behavior and successful live re-login remain open under Task 13.

### Task 9 — environment and dependency inventory

- Added `docs/release/environment-dependency-inventory-2027-01-01.md` at commit `cf88ce67b8e8fe1c610756702aa2d435e4f1527a`.
- Inventory identifies the three browser build variable names, the additional Production-only Vercel variable names requiring ownership review, and the runtime/CI dependencies. It records no variable values or credentials.
- Updated `.env.example` at commit `240d58a95450a9d276f419a724cf5b6042861a84` to include `VITE_TURNSTILE_SITE_KEY` and a warning that the secret remains in Supabase Auth configuration.
- Vercel environment listing was read without decryption. No environment variable was added, removed, decrypted or changed in Vercel.
- Extra production-only Postgres/Supabase/Next-style variable names are not used by the inspected Vite browser entry points; do not remove them until any integration/platform dependency is confirmed.

### Current preview

- Exact application-source head `aa166611f6e847f36f3203ed5bba49c0c638523c` has READY preview `https://go-market-hoz5t74fu-go-market2.vercel.app` (deployment `dpl_Da4h81MaJUp6jMGtvVN68MQ15f7t`).
- The later commits in this section are release documentation and environment-template documentation only; they do not change application source.
- No production/staging database, Auth, Storage, Edge Function, secrets/configuration, DNS, billing, or production deployment was changed. PR #267 remains draft/open/unmerged.


## Registration, login, logout and account-state isolation — 1 January 2027

PR #267 application source head: `523a565e2352eac1ec7c3de086e79fd11ad0f5d0` (account-state cleanup); latest browser-test head: `d9a2df46a3bdbd10765d54221497ecf15a94029c`. PR remains draft/open/unmerged.

### Task 11 — registration and login client flows

- Added browser coverage for successful signup without an immediate session, email-confirmation pending state, CAPTCHA-protected resend with a fresh token, duplicate-email API error handling, valid existing-account login, invalid credentials and session persistence after reload.
- Exact-head GoMarket CI [53180561103](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/53180561103) passed; Playwright **18/18**.
- Exact-head standalone build [53180561109](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/53180561109) passed.
- These browser tests mock Supabase Auth and Turnstile. They verify UI behavior, request payloads and session persistence mechanics, not real account creation, email delivery or Cloudflare token validation. Hosted acceptance remains required later.

### Task 12 — logout and account-scoped UI cleanup

- Source review found that account changes closed privileged/chat panels and cleared My Ads/notifications, but did not synchronously clear all account-scoped state before the next identity was set. Added cleanup for favorites, saved searches, seller-trust cache, selected listing/report/profile, photo viewer, selected photos/edit photos, listing category details and listing form draft, plus other account-scoped panels/data.
- Added `tests/account-switch-state-cleanup.test.js` to require the cleanup to remain inside the identity-change guard and before `authUserIdRef.current` is updated.
- Extended the browser login test to verify sign-out removes the persisted Supabase auth session, hides the signed-in controls and returns the guest login control.
- Exact-head CI [53180561103](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/53180561103) passed with Playwright **18/18**; standalone build [53180561109](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/53180561109) passed.
- Prior disposable signed-JWT authorization smoke [52841944051](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52841944051) verified owner isolation for favorites, conversations and messages.
- This is browser/mock plus disposable backend evidence. A hosted buyer-A/buyer-B end-to-end acceptance pass remains outstanding.

### Task 13 — password recovery remains open

- Current browser test covers the recovery-link hash callback, recovery-mode UI and authenticated password-update request.
- Still open: reset-request payload and redirect test, expired/invalid-link behavior, successful re-login after the password update, and real hosted email/link delivery. Do not infer these from the mocked recovery callback.

### Exact preview and release state

- Vercel preview for exact application/test head `d9a2df46a3bdbd10765d54221497ecf15a94029c` is READY: `https://go-market-6bsk05l6z-go-market2.vercel.app`, deployment `dpl_4446pHfEwQ87kuSW2TTE1XtmfkFy`.
- PR #267 remains OPEN / DRAFT / UNMERGED. No production deployment, hosted database/Auth/Storage mutation, migration, secret/config change, DNS change, purchase or billing change was made.


## Password recovery end-to-end client journey — 1 January 2027

Latest application/test head at verification: `bc8560697c02c5320091460e8046e203a521a1d3`.

- Added a password-reset request browser test. It verifies the reset endpoint receives the email and CAPTCHA token and that the redirect URI is `/?flow=recovery`.
- Added a fail-closed expired-link UX path. Supabase Auth redirects carrying `error_code=otp_expired` or `invalid_token` now show localized guidance, reopen the login panel and remove error/token parameters from the visible URL. Added a browser test for the `otp_expired` response.
- Extended the recovery-link browser test through password update, sign-out, and a successful new login using the updated password.
- Exact-head GoMarket CI [53181446843](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/53181446843) passed with Playwright **21/21**.
- Exact-head standalone build [53181446923](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/53181446923) passed.
- Vercel exact-head preview READY: `https://go-market-rgjsr45ww-go-market2.vercel.app`, deployment `dpl_4vj4AqbvjtP7zGq2TFtJhCan6YHq`.
- Supabase Auth and Turnstile are mocked in these browser tests. Real reset email delivery, hosted recovery token verification/expiry and actual Cloudflare CAPTCHA validation remain unverified and are reserved for final hosted acceptance (Task 57). No real email was sent.
- PR #267 remains OPEN / DRAFT / UNMERGED; no production deployment or hosted DB/Auth/Storage mutation was made.


## Seller profile and avatar browser verification — 1 January 2027

Exact application/test head: `ee7c0a81f2332939bf0e7e72d96a4687636eab49`.

- Added `tests/browser/seller-profile.spec.js` covering signed-in seller profile loading and editing, public-field query selection, private-field non-disclosure, owner-folder avatar upload, avatar replacement, storage-upload failure and profile-update failure.
- The test seeds private sentinel values in the mocked profile response and asserts none are rendered. It also checks the explicit profile select list excludes email, phone, phone_number, password, private notes and identity-document fields.
- Upload test checks the path is under the authenticated owner's folder and uses a unique `profile-avatar-` object name. Replacement writes a different avatar URL.
- Storage upload failure returns a visible error and does not update the profile row. Profile PATCH failure also returns a visible error and leaves the prior profile avatar URL intact.
- Exact-head GoMarket CI [53182124474](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/53182124474) passed with Playwright **22/22**; standalone build [53182124519](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/53182124519) passed.
- Vercel exact-head preview READY: `https://go-market-cvza2uwsl-go-market2.vercel.app`, deployment `dpl_4NnvYhBLGS2vF8BgeRRoa92dSJq3`.
- Limitation: Supabase Auth, PostgREST and Storage are mocked in this browser test; live profile RLS and avatar Storage policy acceptance remain for Task 57.
- Known cleanup item: if an avatar upload succeeds but the subsequent profile PATCH fails, the unreferenced uploaded object can remain. The client deliberately does not delete it on an ambiguous update failure. Do not add deletion until the reference-aware avatar/photo guard and production forward-port plan in Task 27 are verified.
- PR #267 remains OPEN / DRAFT / UNMERGED. No production deployment, hosted DB/Auth/Storage mutation or secret/config change was made.


## Listing creation, local drafts and category coverage — 1 January 2027

Exact application/test head: `0891ae066ca3718eb034301c2626a3c806f8f600`.

- Added account-scoped local draft helper `src/lib/listing-drafts.js`, with unit tests for user isolation, serialization, malformed/unsupported data, storage errors and clearing only the selected user's draft.
- Added EN/KA/RU labels and guidance for saving, restoring and discarding a draft. The UI explicitly tells the seller that drafts are stored on this device and photos are not persisted.
- Opening the new-listing form restores only the current authenticated user's local draft. Publishing clears that draft and sends a normal listing insert; the client does not set `status` or `expires_at`, leaving active status and expiry to server/database defaults.
- Added `tests/browser/listing-create.spec.js`. It covers draft save/restore/publish and all eight current MVP categories: Vehicles, Real Estate, Electronics, Home & Garden, Fashion, Sports, Jobs and Services. It checks category-specific required fields, GEL/USD pricing, job salary currency/minimum, city selection and authenticated `user_id` in each insert request.
- Exact-head GoMarket CI [53184312730](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/53184312730) passed with Playwright **23/23**; standalone build [53184312683](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/53184312683) passed.
- Vercel exact-head preview READY: `https://go-market-fik8dlm1j-go-market2.vercel.app`, deployment `dpl_DWPnRjuqvZVoB5gkKQRvAbwRb4uc`.
- The draft is deliberately browser/device-local, not a server-side draft row; it is not synchronized across devices and does not store photos. No database migration or hosted configuration change was made.
- This verifies browser form/payload behavior with mocked Supabase. Hosted listing insert/RLS remains for Task 57. Prior disposable signed-JWT listing ownership checks remain separate evidence for database authorization.
- PR #267 remains OPEN / DRAFT / UNMERGED. No production deployment or hosted DB/Auth/Storage mutation was made.


## Listing photo lifecycle verification — 1 January 2027

Exact application/test head: `e57f3dedc80be69381227cdc962c2c39f68ea3fd`.

- Added browser coverage in `tests/browser/listing-photos.spec.js` for invalid file type, over-5-MB image rejection, incremental photo selection, five-photo cap, reorder, remove, reselect after removal and upload order matching the listing's `photo_urls`.
- Added a multi-upload failure test: the first upload succeeds, the second fails, no listing row is inserted, and cleanup deletes only the successfully uploaded unreferenced owner object.
- Added `tests/browser/listing-photos-edit.spec.js` to exercise My Ads edit flow with existing photos, remove/reorder retained images, add a replacement, update the listing with the authenticated owner filter, then remove the old unreferenced object only after the listing update succeeds.
- Selected-photo preview nodes now expose a non-visual `data-photo-name` attribute so reorder behavior can be asserted without relying on ephemeral blob URLs.
- Existing unit coverage in `tests/my-ads.test.js` checks legacy public URLs and nested detail paths, owner-folder extraction, shared-reference retention, deduplication, and fail-closed behavior when reference scans or Storage deletion fail.
- Earlier isolated local Supabase Storage API smoke [53178617011](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/53178617011) passed. It validates partial multi-delete, retry safety, owner-folder enforcement and protection of referenced objects using the shared-photo guard migration in a disposable local stack.
- Integrated exact-head GoMarket CI [53186326648](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/53186326648) passed with Playwright **26/26**; standalone build [53186326628](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/53186326628) passed.
- Vercel exact-head preview READY: `https://go-market-j83olmyul-go-market2.vercel.app`, deployment `dpl_D9n5DgVwb9Y7NLmiwFCsL84AJs2R`.
- Production still lacks the reference-aware photo deletion guard identified earlier. No production migration or Storage mutation was performed. Forward-port and read-only preflight remain Task 27/57; the local smoke does not substitute for production evidence.
- PR #267 remains OPEN / DRAFT / UNMERGED.
