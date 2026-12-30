# GoMarket Batumi MVP — release evidence ledger

**Snapshot timestamp:** 30 December 2026 (UTC date; GitHub PR metadata last updated 00:08:18Z)  
**Repository:** `abdulkareem39582-dotcom/GoMarket`  
**Release PR:** [#267 — Draft: GoMarket Batumi MVP release candidate](https://github.com/abdulkareem39582-dotcom/GoMarket/pull/267)  
**Branch:** `fix/batumi-mvp-rc-20261228`  
**Evidence snapshot commit:** `64f05075996222c271102a3bed2957d2b9f2af4f`  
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
| Exact head at snapshot | `64f05075996222c271102a3bed2957d2b9f2af4f` | Live PR metadata |
| Base | `main`, SHA `a2a9c8a16ffd1991b9754f6c74d13bcd57e1ae1c` | Live PR metadata |
| PR diff | 207 changed files; 1,074 commits ahead; 0 behind | GitHub compare + changed-file list |
| A-to-Z checklist | 62 ordered tasks across scope, RC, journeys, security, recovery, UX, legal/SEO, hosting and release | `docs/release/batumi-mvp-a-to-z-execution-checklist-2026-12-30.md` |

The large PR commit count and 207-file diff are a reviewability risk. Do not infer that every commit is independently reviewed or every changed file is release-essential. A deliberate diff-scope review remains required before merge.

## 3. CI evidence for snapshot head

### Pull-request event, exact SHA `64f05075996222c271102a3bed2957d2b9f2af4f`
| Workflow | Run | State at snapshot |
|---|---:|---|
| GoMarket CI | [52642971973](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52642971973) | In progress |
| GoMarket build | [52642971554](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52642971554) | Success |
| Production schema migration smoke | [52642971532](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52642971532) | Success |
| Supabase signed-JWT authorization smoke | [52642971546](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52642971546) | Success |
| Android debug build | [52642971538](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52642971538) | Skipped by workflow configuration; not a pass |

### Push event, exact SHA `64f05075996222c271102a3bed2957d2b9f2af4f`
| Workflow | Run | State |
|---|---:|---|
| GoMarket CI | [52642967326](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52642967326) | Success |
| GoMarket build | [52642967284](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52642967284) | Success |

The PR GoMarket CI was still running when this ledger was written. Recheck it and record the terminal result. Any ledger commit changes the head and requires fresh exact-head checks; these runs do not verify a later commit.

## 4. Release blockers and evidence status

Statuses use: **discovered**, **investigated**, **implemented**, **tested**, **verified**. A source-level test is not hosted runtime verification.

| Priority | Area / finding | Status | Evidence / next action |
|---|---|---|---|
| P0 | Hosted buyer/seller/admin acceptance | Discovered; runbook prepared, not executed | Execute only in an approved isolated environment with disposable identities; staging writes require exact approval |
| P0 | Current-head preview and browser journeys | Discovered; unverified | Earlier preview is stale; verify exact current SHA without assuming Vercel availability |
| P0 | Hosted backup export and clean isolated restore | Investigated; local disposable restore tested | Run actual hosted export and restore only with explicit approval and an approved isolated target |
| P0 | Production-derived isolated recovery | Discovered; not performed | Obtain approved isolated target/resource and rehearse; no production data copied to shared staging |
| P1 | Production listing-photo reference-aware deletion guard | Investigated; source/design documented; not deployed | Production owner-folder DELETE policy lacks the reference-aware guard; build production-derived forward-only migration and rehearse listing + avatar concurrency |
| P1 | Profile-avatar reference protection and cleanup | Investigated; open | Avatar reference trigger absent at last live inspection; do not enable cleanup before safe shared-reference serialization |
| P1 | Seller reactivation of admin-hidden listing | Investigated; open | Confirm production policy/trigger blocks seller status reactivation; implement and rehearse forward-only fix |
| P1 | Admin access to private chat evidence | Investigated; deployment drift | Production broad access remains; report-scoped, audited access must be designed/rehearsed before deployment |
| P1 | Moderation stale-worker recovery / idempotency | Source changes implemented and CI-tested on earlier commits; full runtime proof open | Fencing and indeterminate Auth outcomes need adversarial rehearsal; never issue competing Auth writes based only on lock age |
| P1 | Production/staging schema and migration reconciliation | Investigated; open | Last read-only ledger comparison: 57 production vs 73 staging entries, zero shared version IDs; no blind replay/db push |
| P1 | Deployed Edge Function parity / CORS | Investigated; runtime unverified | Last inventory: production moderate-user v2 only; staging moderate-user v3 and cleanup-listing-photos v4; CORS OPTIONS/POST checks still needed |
| P1 | Production legal routes | Discovered; recheck required | Earlier production audit found /privacy, /terms and /support returning 404; branch support page implementation does not prove production availability |
| P1 | Cross-account RLS and Storage isolation | CI/disposable signed-JWT coverage exists; hosted acceptance open | Execute full Buyer A/Buyer B/Seller A/Seller B/Admin matrix in isolated environment |
| P2 | Mobile, accessibility and EN/KA/RU runtime sweep | Partially source/browser tested; complete sweep open | Test 360px, tablet, desktop and all launch-critical journeys in all three languages |
| Deferred | Seller verification, voice, themes, native apps, promotions/payments | Explicitly out of MVP | Do not reintroduce into launch critical path |

## 5. Environment safety record

As of the latest documented read-only inspection (29 Dec 2026):
- No new production or staging migration was applied by this release-candidate work.
- No production deployment, Auth setting, Storage object, Edge Function, secret, project configuration or DNS cutover was performed.
- Existing hosted staging/production acceptance and hosted recovery remain incomplete.
- Keep PR #267 draft and unmerged.
- No paid hosting or isolated Supabase resource may be created without explicit approval.

## 6. Immediate execution order

1. Recheck exact-head PR CI and refresh this ledger after its terminal result.
2. Review the 207-file PR diff for scope, accidental files, duplicated migrations and source-vs-deployed assumptions.
3. Finish source-only P1 work that can be safely implemented and tested without hosted mutation.
4. Obtain explicit approval before any staging write test, hosted backup/export, isolated paid resource or deployment.
5. Keep production read-only until a reviewed production-derived forward-only plan and explicit approval exist.
6. Do not increase readiness above 62/100 until hosted acceptance, recovery, deployment parity and release-gate evidence are complete.

## 7. Acceptance rule

GoMarket is not launch-ready until all P0/P1 tasks have reproducible evidence, cross-account and admin negative tests pass, the production photo-reference gap is safely resolved through an approved/rehearsed change, legal routes work on the production domain, the three languages and mobile journeys are usable, recovery is rehearsed, hosting is commercially eligible, and the exact release SHA is verified. Passing CI alone is insufficient.
