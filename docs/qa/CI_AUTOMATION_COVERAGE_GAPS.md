# CI automation coverage gaps

**Review date:** 2026-12-23  
**Branch reviewed:** `integration/a11y-profile-message-security`  
**Scope:** GitHub Actions workflow, Playwright browser suite, and representative Node regression tests.  
**Status:** Audit completed; runtime marketplace acceptance remains pending.

## Executive finding

The repository has substantial automated regression coverage, but its current browser-level coverage is limited to the public homepage. The current CI workflow runs:

1. `npm ci --no-audit --no-fund`
2. `npm test` (Node's built-in test runner)
3. `npm run build`
4. Playwright Chromium installation and local Vite preview
5. `tests/browser/homepage.spec.js`
6. `npm audit --audit-level=high`

The browser suite contains ten homepage tests. It covers page rendering, responsive overflow, guest navigation, mobile filter drawer behavior, tablet/desktop header, skip-link keyboard access, search landmark names, welcome dialog focus handling, heading/title, category images, and EN/KA/RU header layout.

**Not covered by the current Playwright suite:** real sign-up/sign-in, email confirmation, password recovery, authenticated listing creation/edit/delete, photo upload/deletion, actual search/filter result correctness, favourites, My Ads, buyer/seller messaging, voice playback, read receipts, blocking, reporting, seller verification, or admin moderation.

The workflow supplies placeholder Supabase URL/key values and the homepage tests explicitly dismiss the welcome dialog as a guest. The current browser job therefore does not establish authenticated backend integration or two-account authorization behavior.

## What the existing Node tests do cover

The `tests/` directory contains many useful tests, including:

- Auth CAPTCHA request wiring and fail-closed source contracts (`auth-captcha-contract.test.js`).
- Search RPC SQL shape, parameterization, filters and pagination contracts (`listing-search-rpc.test.js`).
- Favourites query/pagination/account-switch source contracts (`favorite-listings-view.test.js`).
- My Ads utility behavior, expiry boundaries, seller pause state and photo-cleanup helper behavior (`my-ads.test.js`).
- Voice-message upload/hydration source contracts (`chat-voice-sender-receiver.test.js`).
- Read-receipt source and migration contracts (`chat-read-receipts.test.js`).
- Admin RPC, privilege and evidence-audit source/migration contracts (`admin-moderation-rpc-contract.test.js`).
- Numerous additional listing, RLS, moderation, mobile layout, accessibility and chat tests.

These tests are valuable regression protection. However, many read source files or migration SQL and assert that expected code fragments exist. Others exercise pure helpers with mocked Supabase responses. They do not execute the full browser-to-Supabase flow, prove that deployed database policies behave as expected, or prove that two real users can exchange content securely.

Do not describe source-contract tests as runtime integration tests.

## Prioritized missing automation

| Priority | Missing end-to-end coverage | Why it matters | Safe test environment |
|---|---|---|---|
| P0 | Seller A and Buyer B signup/login/session isolation | Establishes real identity and account separation | Dedicated staging |
| P0 | Seller creates listing; Buyer sees it; Buyer cannot edit/delete it | Core marketplace and ownership boundary | Dedicated staging |
| P0 | Photo upload, five-photo limit, invalid/oversized file rejection, shared-reference deletion guard | Prevents data loss and unsafe uploads | Dedicated staging + disposable objects |
| P0 | Buyer starts conversation; text delivery both ways; unrelated user denied | Core marketplace communication and privacy | Two staging accounts |
| P0 | Sender and receiver voice playback after reload on separate sessions | Historical high-impact chat defect | Two staging accounts/devices |
| P0 | RLS negative tests for profiles, listings, favourites, messages and private Storage | Proves isolation beyond UI hiding | Staging with separate user JWTs |
| P1 | Search filters, sorting, pagination and empty-page totals against seeded listings | Proves search behavior with actual database data | Dedicated staging fixtures |
| P1 | Favourite/unfavourite and My Ads account isolation after reload | Core buyer/seller workflows | Two staging accounts |
| P1 | Read receipts, unread counts, realtime inbox and typing lifecycle | Messaging reliability | Two staging accounts |
| P1 | Block/report flow, message-level report target and rate-limit denial | User safety and abuse prevention | Two staging accounts |
| P1 | Admin-only report review, evidence audit, moderation and append-only audit record | Protects administrative capabilities | Staging-only disposable admin |
| P2 | Georgian/Russian end-to-end form and listing flows | Locale correctness beyond header layout | Staging |
| P2 | Real Android/iOS camera, microphone, permissions, resume and reconnect | Native device behavior | Physical devices |

## Recommended implementation sequence

### Stage 1 — Establish a safe test harness

- Use only GoMarket-Staging (`xrkcbyohxnhbafqgrkfa`).
- Verify every test deployment's commit SHA and its Supabase project before running.
- Create disposable Seller A and Buyer B using normal Auth signup in separate inboxes. Never create Auth/profile rows directly with SQL.
- Keep service-role keys out of browser tests and CI logs. Use user-scoped sessions for buyer/seller assertions.
- Use unique QA fixture prefixes and deterministic cleanup.
- Do not point automated destructive tests at production.

### Stage 2 — Browser marketplace smoke

Add a separate Playwright spec that uses two staging accounts and verifies:
1. Login/session identity.
2. Seller creates a listing with a test image.
3. Buyer finds the listing through search and opens details.
4. Buyer favourites it; the saved state survives reload.
5. Buyer starts a conversation and sends text.
6. Seller receives and replies.
7. Buyer cannot edit Seller's listing or read a third account's private conversation.
8. Seller deletes the test listing through the UI and the test confirms safe photo cleanup.

### Stage 3 — Chat and voice acceptance

Use two independent browser contexts and, for final acceptance, two physical devices:
- send text, photo and voice in both directions;
- confirm realtime inbox/unread/read-receipt behavior;
- reload both sessions and play the same sent voice note from sender and receiver;
- verify signed-out and unrelated users cannot download private chat objects;
- verify block state prevents prohibited access.

A local voice preview is not a successful sender/receiver delivery test.

### Stage 4 — Admin and moderation

Only after a staging-only admin is provisioned through the approved process:
- test admin UI and direct RPC denial for non-admin;
- test report evidence audit before private conversation reads;
- test moderation transition, lock/idempotency/recovery and audit record;
- verify users cannot directly mutate admin audit/report state.

### Stage 5 — Keep CI gates honest

- Continue running the Node regression suite, web build and homepage smoke.
- Add the staging E2E job only after staging credentials, disposable account lifecycle and cleanup are implemented safely.
- Use GitHub Actions secrets for test-only credentials; never expose service-role credentials to Playwright/browser code.
- Preserve the full dependency audit as a hard-failing release gate.
- Report separate results for unit/source-contract tests, browser E2E, staging integration, Android build, iOS build and manual device acceptance.
- Never infer manual acceptance from a passing workflow.

## Current release gate status

- Homepage browser smoke: existing coverage; historical pass records are tied to their exact older commits and must not be attributed to a newer head without a new run.
- Node regression/source-contract tests: broad existing coverage; latest successful result must be checked against the exact candidate SHA.
- Staging two-account E2E: **not implemented / not executed**.
- Admin E2E: **blocked** until staging-only admin provisioning.
- Sender/receiver voice playback on separate devices: **manual acceptance pending**.
- Production database and Storage backup/restore: **blocked**; no verified backups have been created.
- Production schema parity and migration reconciliation: **release blocker**.
- Dependency audit: historical wording superseded by the exact-head verification below; report the result from the latest run rather than carrying forward an older blocker.

**Decision:** Do not promote or merge the integration branch to production on the strength of homepage smoke tests or source-contract tests alone. Continue with staging two-account acceptance and the separate backup/schema/dependency release gates.


## Fresh exact-head verification — 2026-12-26 (updated)

The following status is tied to the candidate integration commit `7c1a94adcd6139b8721011124ceae55c288323e3`; do not attribute it to later commits unless rerun:

- GitHub CI workflow: **passed**.
- Node regression suite: **515 passed, 0 failed**.
- Playwright homepage smoke: **10 passed**.
- Web build: **passed**.
- Dependency audit: **0 vulnerabilities** reported.
- Android debug workflow: **failed at the intentional staging-configuration gate** because `GOMARKET_STAGING_SUPABASE_PUBLISHABLE_KEY` is empty/unconfigured. The Node tests passed before the gate; no APK artifact was produced.
- iOS Simulator workflow: **queued** at the latest recheck; no build result or artifact is claimed. The job has not started, so its queue cause is not established.
- PR #200 remains open and draft; no merge or production deployment was performed.

These automated results do not close the automation gaps above. Authenticated two-account marketplace E2E, deployed RLS behavior, chat/voice acceptance and physical-device tests remain unimplemented or unexecuted. The migration/schema reconciliation and verified backup/restore gates also remain open.

**Release decision:** Do not promote or merge the integration branch to production on the strength of these automated checks alone. Production remains read-only pending explicit authorization and completion of the release gates.
