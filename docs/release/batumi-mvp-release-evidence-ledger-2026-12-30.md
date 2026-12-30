# GoMarket Batumi MVP — release evidence ledger

**Snapshot timestamp:** 30 December 2026, updated after exact-head CI and read-only Vercel inspection  
**Repository:** `abdulkareem39582-dotcom/GoMarket`  
**Release PR:** [#267 — Draft: GoMarket Batumi MVP release candidate](https://github.com/abdulkareem39582-dotcom/GoMarket/pull/267)  
**Branch:** `fix/batumi-mvp-rc-20261228`  
**Latest source-tested commit:** `b7f7327aabf1b90067542a5864b28771dd29b47e`  
**Current PR head at this update:** `f69bcba56c7ed33bb1a6aee70a236fda6aa588e7` (documentation-only follow-up; all PR and push checks passed; Android debug skipped)  
**Base:** `main` at `a2a9c8a16ffd1991b9754f6c74d13bcd57e1ae1c`  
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
| Exact head at snapshot | `b7f7327aabf1b90067542a5864b28771dd29b47e` | Live PR metadata |
| Base | `main`, SHA `a2a9c8a16ffd1991b9754f6c74d13bcd57e1ae1c` | Live PR metadata |
| PR diff | 209 changed files; 1,074 commits ahead; 0 behind | GitHub compare + changed-file list |
| A-to-Z checklist | 62 ordered tasks across scope, RC, journeys, security, recovery, UX, legal/SEO, hosting and release | `docs/release/batumi-mvp-a-to-z-execution-checklist-2026-12-30.md` |

The large PR commit count and 207-file diff are a reviewability risk. Do not infer that every commit is independently reviewed or every changed file is release-essential. A deliberate diff-scope review remains required before merge.

## 3. CI evidence for exact head `b7f7327aabf1b90067542a5864b28771dd29b47e`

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

### Ledger-only follow-up head `f69bcba56c7ed33bb1a6aee70a236fda6aa588e7`

This commit only updates release documentation; application source is unchanged from the fully tested `b7f7327...` parent. Exact-head PR checks passed: GoMarket CI [52645216662](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52645216662), build [52645216698](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52645216698), signed-JWT [52645216594](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52645216594), and production-schema smoke [52645216532](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52645216532). Android [52645216576](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52645216576) was skipped. Push GoMarket CI [52645208978](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52645208978) and build [52645209001](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52645209001) both passed. The exact f69bc head has no Vercel deployment record; latest READY preview is its docs-only parent `6e1486a...`, with identical application source.

## 4. Release blockers and evidence status

Statuses use: **discovered**, **investigated**, **implemented**, **tested**, **verified**. A source-level test is not hosted runtime verification.

| Priority | Area / finding | Status | Evidence / next action |
|---|---|---|---|
| P0 | Hosted buyer/seller/admin acceptance | Discovered; runbook prepared, not executed | Execute only in an approved isolated environment with disposable identities; staging writes require exact approval |
| P0 | Current-head preview and browser journeys | Latest READY preview is at source-identical parent; exact current head has no deployment record; interactive preview acceptance open | Preview SHA `6e1486a…` contains the same application source as current docs-only head `f69bcba…`. `/`, `/support`, `/category/vehicles` return 200; `/privacy` and `/terms` return 404. CI Playwright 12/12 ran against a local production preview, not the hosted Vercel preview; still perform interactive acceptance on the deployed preview |
| P0 | Hosted backup export and clean isolated restore | Disposable PostgreSQL backup/restore CI smoke passed; hosted recovery open | Run actual hosted export and restore only with explicit approval and an approved isolated target |
| P0 | Production-derived isolated recovery | Discovered; not performed | Obtain approved isolated target/resource and rehearse; no production data copied to shared staging |
| P1 | Production listing-photo reference-aware deletion guard | Source migration implemented; disposable CI assertions and three concurrency races passed; not deployed | Production owner-folder DELETE policy lacked the reference-aware guard at last live inspection; still requires production-derived forward-only migration, profile-avatar reference validation, and approved rehearsal |
| P1 | Profile-avatar reference protection and cleanup | Investigated; open | Avatar reference trigger absent at last live inspection; do not enable cleanup before safe shared-reference serialization |
| P1 | Seller reactivation of admin-hidden listing | Source guard implemented; seller-negative and admin-restore behavior passed disposable CI; hosted status unverified | Production policy/trigger still requires live read-only confirmation and approved forward-only deployment plan |
| P1 | Admin access to private chat evidence | Investigated; deployment drift | Production broad access remains; report-scoped, audited access must be designed/rehearsed before deployment |
| P1 | Moderation stale-worker recovery / idempotency | Source changes implemented and CI-tested on earlier commits; full runtime proof open | Fencing and indeterminate Auth outcomes need adversarial rehearsal; never issue competing Auth writes based only on lock age |
| P1 | Production/staging schema and migration reconciliation | Investigated; open | Last read-only ledger comparison: 57 production vs 73 staging entries, zero shared version IDs; no blind replay/db push |
| P1 | Deployed Edge Function parity / CORS | Investigated; runtime unverified | Last inventory: production moderate-user v2 only; staging moderate-user v3 and cleanup-listing-photos v4; CORS OPTIONS/POST checks still needed |
| P1 | Production legal routes | Verified blocker | Production homepage `/` returns 200; `/privacy`, `/terms`, `/support` return 404. Branch preview at SHA `1b113c6…` returns `/support` 200 but `/privacy` and `/terms` 404. Branch has a public SupportPage route; no Privacy/Terms pages. Do not publish invented placeholders; legal data inventory requires operator facts and Georgian counsel review |
| P1 | Cross-account RLS and Storage isolation | CI/disposable signed-JWT coverage exists; hosted acceptance open | Execute full Buyer A/Buyer B/Seller A/Seller B/Admin matrix in isolated environment |
| P2 | Mobile, accessibility and EN/KA/RU runtime sweep | Partially source/browser tested; complete sweep open | Test 360px, tablet, desktop and all launch-critical journeys in all three languages |
| Deferred | Seller verification, voice, themes, native apps, promotions/payments | Explicitly out of MVP | Do not reintroduce into launch critical path |

## 5. Vercel deployment and legal-route evidence

Read-only inspection on 30 Dec 2026:
- Vercel team `GoMarket` is on the Hobby plan.
- Latest READY release-branch preview is `https://go-market-1199d2iy7-go-market2.vercel.app`, built from `6e1486a8...`. The current `f69bcba...` commit only changes release documentation, so application source is identical. There is no deployment record for exact SHA `f69bcba...` at snapshot time.
- On the READY preview, `/`, `/support`, and `/category/vehicles` return 200; `/privacy` and `/terms` return 404. The public support route is reachable; legal routes remain absent.
- Production domain `https://go-market-one.vercel.app/` returns 200; `/privacy`, `/terms`, and `/support` each return 404.
- Production `/robots.txt`, `/sitemap.xml`, `/category/vehicles`, and five sampled sitemap listing URLs return 200; sampled listing HTML includes canonical URLs and listing-specific titles/descriptions.
- Latest Vercel production deployment record is on `main` at `a2a9c8a16ffd1991b9754f6c74d13bcd57e1ae1c`.
- `src/main.jsx` and `vercel.json` in the PR branch route `/support`; `src/SupportPage.jsx` supplies EN/KA/RU public support content. The privacy inventory explicitly says it is not a public policy and that placeholders/invented legal terms must not be published.
- No deployment, promotion, domain/DNS change, or Vercel setting change was performed.

## 6. Live Supabase drift evidence (read-only, 30 Dec 2026)

Both production `rxfqmhcgdzcyqnaezxfp` and staging `xrkcbyohxnhbafqgrkfa` are `ACTIVE_HEALTHY`, PostgreSQL 17.12.0.002, region `ap-northeast-1` (Tokyo). The live migration ledgers contain **57 production entries and 73 staging entries, with zero shared version IDs**. This is drift, not a replay plan. Do not push or replay staging migrations to production.

| Area | Production observation | Staging/source comparison | Release consequence |
|---|---|---|---|
| Admin chat evidence | `conversations` and `messages` SELECT policies allow any authenticated admin by `admin_users` membership alone; no report-scoped predicate | Staging migration `20261219012443_gate_admin_chat_evidence_reads_by_audit` introduces audit-gated access | P1: private chat evidence remains broadly readable by admins in production |
| Admin audit writes | Admin INSERT policy permits authenticated admins to create rows directly; authenticated table ACL also has UPDATE/DELETE privileges but no RLS policies for those actions; production has no audit immutability trigger | Staging migration `20261213212500_admin_audit_log_integrity` revokes direct client writes and adds `admin_audit_logs_immutable` | P1: admins can fabricate audit entries in production; do not trust these rows as complete proof of an RPC-mediated action |
| Listing moderation | Authenticated role has UPDATE privileges on listings/status/details; an admin UPDATE policy exists; `admin_moderate_listing(uuid,text)` is absent; no admin-hidden listing guard trigger | Staging has `admin_moderate_listing` and `listings_guard_moderation_hidden_state`; migration `20261219025745_prevent_seller_reactivating_moderated_listings` is recorded | P1: direct admin updates are not routed through the audited RPC, and seller reactivation protection is absent in production |
| Message read receipt | Production message INSERT policy does not require `read_at IS NULL`; no insert guard trigger found | Staging migration `20261215172548_message_read_receipt_insert_guard` exists | P1/P2: sender can attempt to set read state on insert unless another deployed constraint prevents it |
| Listing-photo references | Production has no reference-aware listing-photo guard function/trigger; owner-folder DELETE policy remains insufficient | Staging has `guard_listing_photo_reference_changes`; staging's current older guard differs from the consolidated branch migration | P1: production object deletion can remove a still-referenced photo; avatar-reference serialization is not complete |
| Seller verification | Production grants authenticated SELECT and has a broad admin read policy; feature remains out of MVP | Staging has additional review/document access hardening; production storage audit is separately documented | Keep feature disabled/out of MVP until access audit, retention and cleanup are resolved |
| Auth password protection | Supabase linter reports leaked-password protection disabled | Not a migration-ledger issue; Auth setting requires explicit approval to change | Security recommendation; no Auth setting was changed |
| SECURITY DEFINER warnings | Linter flags `get_seller_follower_count` (public count) and `user_has_listing_conversation` (buyer-only RLS helper); both have empty search_path | The latter is used by the buyer listing-visibility RLS policy; follower count returns only a count | Review/allowlist as intentional rather than blindly revoking; no function ACL changed |
| Performance warnings | Linter reports six multiple-permissive-policy cases across conversations, listings, messages, promotions and seller verification | Some are intentionally separate visibility paths | Track for performance review; not evidence of an authorization bypass by itself |

The exact live policy definitions and privilege checks were read-only SQL queries. No policy, grant, trigger, function, migration, data, Auth setting or Storage object was changed.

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
