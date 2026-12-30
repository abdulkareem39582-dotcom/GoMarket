# GoMarket Batumi MVP — release evidence ledger

**Snapshot timestamp:** 30 December 2026, updated after exact-head CI and read-only Vercel inspection  
**Repository:** `abdulkareem39582-dotcom/GoMarket`  
**Release PR:** [#267 — Draft: GoMarket Batumi MVP release candidate](https://github.com/abdulkareem39582-dotcom/GoMarket/pull/267)  
**Branch:** `fix/batumi-mvp-rc-20261228`  
**Evidence snapshot commit:** `b7f7327aabf1b90067542a5864b28771dd29b47e`  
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

## 4. Release blockers and evidence status

Statuses use: **discovered**, **investigated**, **implemented**, **tested**, **verified**. A source-level test is not hosted runtime verification.

| Priority | Area / finding | Status | Evidence / next action |
|---|---|---|---|
| P0 | Hosted buyer/seller/admin acceptance | Discovered; runbook prepared, not executed | Execute only in an approved isolated environment with disposable identities; staging writes require exact approval |
| P0 | Current-head preview and browser journeys | No exact-head deployment; CI browser suite passed | Vercel deployment lookup for exact head `b7f7327…` returned zero deployments. Latest release-branch preview is READY at older SHA `1b113c6…`; do not treat it as current-head evidence |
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

## 5. Vercel deployment and legal-route evidence\n\nRead-only inspection on 30 Dec 2026:\n- Vercel team `GoMarket` is on the Hobby plan.\n- Exact current PR head `b7f7327aabf1b90067542a5864b28771dd29b47e` has no Vercel deployment record.\n- Latest release-branch preview is READY at `1b113c6fda251ceeca5198edde37622b0746f706`, URL `https://go-market-loc898tkf-go-market2.vercel.app`; it is stale relative to the PR head. `/support` returns 200 there; `/privacy` and `/terms` return 404.\n- Production domain `https://go-market-one.vercel.app/` returns 200; `/privacy`, `/terms`, and `/support` each return 404.\n- Latest Vercel production deployment record is on `main` at `a2a9c8a16ffd1991b9754f6c74d13bcd57e1ae1c`.\n- `src/main.jsx` and `vercel.json` in the PR branch route `/support`; `src/SupportPage.jsx` supplies EN/KA/RU public support content. The privacy inventory explicitly says it is not a public policy and that placeholders/invented legal terms must not be published.\n- No deployment, promotion, domain/DNS change, or Vercel setting change was performed.\n\n## 6. Environment safety record

As of the latest documented read-only inspection (29 Dec 2026):
- No new production or staging migration was applied by this release-candidate work.
- No production deployment, Auth setting, Storage object, Edge Function, secret, project configuration or DNS cutover was performed.
- Existing hosted staging/production acceptance and hosted recovery remain incomplete.
- Keep PR #267 draft and unmerged.
- No paid hosting or isolated Supabase resource may be created without explicit approval.

## 7. Immediate execution order

1. Recheck exact-head PR CI and refresh this ledger after its terminal result.
2. Review the 207-file PR diff for scope, accidental files, duplicated migrations and source-vs-deployed assumptions.
3. Finish source-only P1 work that can be safely implemented and tested without hosted mutation.
4. Obtain explicit approval before any staging write test, hosted backup/export, isolated paid resource or deployment.
5. Keep production read-only until a reviewed production-derived forward-only plan and explicit approval exist.
6. Do not increase readiness above 62/100 until hosted acceptance, recovery, deployment parity and release-gate evidence are complete.

## 8. Acceptance rule

GoMarket is not launch-ready until all P0/P1 tasks have reproducible evidence, cross-account and admin negative tests pass, the production photo-reference gap is safely resolved through an approved/rehearsed change, legal routes work on the production domain, the three languages and mobile journeys are usable, recovery is rehearsed, hosting is commercially eligible, and the exact release SHA is verified. Passing CI alone is insufficient.
