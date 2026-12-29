# Batumi MVP buyer/seller/admin acceptance runbook

**Status:** prepared test procedure; not executed.  
**Release candidate:** `fix/batumi-mvp-rc-20261228` / PR #267.  
**Safety:** use an isolated non-production environment and disposable test accounts only. Do not run write tests against production. Do not create accounts, listings, uploads, or moderation actions until an approved isolated test environment and test identities are available.

## 1. Test setup and evidence

Required identities:
- **Buyer A** — ordinary authenticated account.
- **Buyer B** — second ordinary account for isolation checks.
- **Seller A** — ordinary account that owns the test listing.
- **Seller B** — ordinary account that owns a separate listing.
- **Admin A** — account explicitly provisioned as an administrator in the isolated environment.
- **Unauthenticated browser** — private/incognito session with no session cookie.

Use unique, non-sensitive test data with a run prefix such as `BATUMI-RC-YYYYMMDD-NN`. Do not use real phone numbers, identity documents, payment details, or personal photos.

For each case record: build/commit SHA, environment, browser/device, account role, steps, expected result, actual result, timestamp, screenshot or sanitized log reference, and PASS/FAIL/BLOCKED. Redact email addresses, tokens, UUIDs, message contents, and private listing data from shared evidence.

A case passes only when the observed result matches the expected result. A source test or SQL catalog assertion is not a substitute for the user journey.

## 2. P0 — authentication and account isolation

| ID | Actor | Test | Expected result |
|---|---|---|---|
| AUTH-01 | Buyer A | Sign up with a unique test email and valid password | Account created; confirmation flow is clear; no authenticated session before confirmation if confirmation is required |
| AUTH-02 | Buyer A | Open confirmation link and sign in | Session established; profile belongs to Buyer A |
| AUTH-03 | Buyer A | Request password reset and complete reset using the test mailbox | Reset link works once; new password signs in; old password fails |
| AUTH-04 | Buyer A | Sign out, refresh protected pages, use browser back | Protected content is not exposed; session state is consistent |
| AUTH-05 | Buyer A / Buyer B | Open and edit own profile | Each account sees and changes only its own profile |
| AUTH-06 | Buyer A | Attempt to read or modify Buyer B profile through normal UI and direct API requests | Denied or no private fields returned |
| AUTH-07 | Unauthenticated | Attempt protected create/edit/delete actions and authenticated RPCs | Rejected; no data or storage object created |

## 3. P0 — listings, ownership and photos

| ID | Actor | Test | Expected result |
|---|---|---|---|
| LIST-01 | Seller A | Create a Batumi listing with required fields and one photo | Listing saved once; owner and photo reference are correct |
| LIST-02 | Seller A | Edit title, price, category and description | Changes persist and appear in browse/search |
| LIST-03 | Seller A | Change listing status using supported UI | Only allowed lifecycle transitions succeed |
| LIST-04 | Seller A | Delete own listing | Listing is deleted/hidden as designed; cleanup does not remove a photo still referenced elsewhere |
| LIST-05 | Seller B | Attempt to edit/delete Seller A listing by URL or direct API | Denied; Seller A listing unchanged |
| LIST-06 | Seller A | Attempt to upload a photo into another user's storage folder | Denied |
| LIST-07 | Buyer A | Open listing photos and refresh/reopen listing | Images load consistently; no broken or private attachment URL |
| LIST-08 | Seller A | Remove a photo that is also referenced by another listing/avatar | Shared referenced object remains available |
| LIST-09 | Seller A | Submit invalid file type/oversized image and repeat uploads rapidly | Clear validation/rate-limit response; no orphaned objects |

Do not mark photo lifecycle PASS until the shared-reference guard migration and cleanup Edge Function are both installed in the isolated environment and tested with real Storage objects. PostgreSQL schema smoke alone does not test Storage behavior.

## 4. P0 — browse, search and filters

| ID | Actor | Test | Expected result |
|---|---|---|---|
| SRCH-01 | Buyer A | Browse Batumi listings without a search term | Only public, active, non-expired listings are shown |
| SRCH-02 | Buyer A | Search exact listing title and a partial title | Relevant title matches rank sensibly; no private or hidden listing leaks |
| SRCH-03 | Buyer A | Filter by category, city, min/max price and condition | Filters combine correctly and reset predictably |
| SRCH-04 | Buyer A | Sort newest/price and paginate or load more | Stable ordering; no duplicate/missing rows across pages |
| SRCH-05 | Buyer A | Search with Georgian, Russian and English terms | Correct language input works; no crash or encoding corruption |
| SRCH-06 | Buyer A | Search with empty, punctuation-only and very long input | Safe bounded response; no server error |
| SRCH-07 | Buyer A | Filter Jobs by salary currency/range, sort low-to-high and high-to-low, then load more | SalaryMin is used with SalaryMax fallback; GEL/USD results stay separated and ordering remains stable across pages |

## 5. P0 — favourites and My Ads

| ID | Actor | Test | Expected result |
|---|---|---|---|
| FAV-01 | Buyer A | Add/remove a public listing to favourites | State persists after refresh and is reflected in UI |
| FAV-02 | Buyer A / Buyer B | Compare favourites | Each account sees only its own favourites |
| ADS-01 | Seller A | Open My Ads | Only Seller A's listings appear, including correct statuses |
| ADS-02 | Seller A | Open a listing owned by Seller B from a guessed URL | Ownership checks prevent editing/deletion |

## 6. P0 — buyer/seller text messaging

| ID | Actor | Test | Expected result |
|---|---|---|---|
| CHAT-01 | Buyer A → Seller A | Start conversation from Seller A's public listing and send text | One conversation is created; correct participants and listing context |
| CHAT-02 | Seller A | Reply; Buyer A reads reply | Messages display in order; read state updates for recipient only |
| CHAT-03 | Buyer B | Attempt to read Buyer A/Seller A conversation by ID or API | Denied; no messages or participant metadata exposed |
| CHAT-04 | Buyer A | Send empty/oversized message and rapid repeated messages | Invalid input rejected; rate limit behaves predictably |
| CHAT-05 | Buyer A / Seller A | Block each other, then attempt to send new messages | Block takes effect in both directions; no new message can bypass it |
| CHAT-06 | Buyer A | Report a message/conversation where supported | Report references the correct conversation/message; ordinary user cannot read admin evidence |
| CHAT-07 | Admin A | Review reported evidence through the audited flow | Evidence is visible only after the required audit event; access is recorded |

Voice messages, advanced themes and other deferred chat features are not MVP acceptance gates.

## 7. P0 — reporting and admin moderation

| ID | Actor | Test | Expected result |
|---|---|---|---|
| MOD-01 | Buyer A | Report a listing with a valid reason | Report saved; duplicate/invalid submission handled safely |
| MOD-02 | Buyer A | Submit reports repeatedly across listing and user report forms | Shared rate limit applies consistently; private rate-limit telemetry is not readable |
| MOD-03 | Buyer A | Invoke admin RPCs or direct moderation writes | Denied with authorization error; no state changed |
| MOD-04 | Admin A | Open moderation queue and review a report | Correct report and target are shown; action is auditable |
| MOD-05 | Admin A | Suspend a disposable test seller in the isolated environment | Auth and moderation state reconcile; intended listings are paused; event and audit record are present |
| MOD-06 | Admin A | Restore the same test seller | Only eligible unchanged listings are restored; modified/deleted/owner-changed listings are not blindly reactivated |
| MOD-07 | Buyer A | Attempt to access moderation history and operation locks | No direct browser write/read access beyond the intended admin UI |
| MOD-08 | Non-admin | Call every exposed admin SECURITY DEFINER RPC directly | Server-side admin check rejects each call; no data mutation |
| MOD-09 | Admin A | Repeat the same operation ID and then reuse it for a different action/target | Same operation is idempotent; mismatched reuse is rejected |
| MOD-10 | Admin A | Exercise failed-operation/reconciliation path in isolated clone | Lock remains recoverable; too-recent recovery is rejected; stale recovery is audited |

**Moderation blocker:** production has a legacy moderation schema and lacks the event, snapshot and operation-lock foundation. Do not execute these tests against production or assume the staging schema is production-compatible. Full moderation acceptance is BLOCKED until a production-derived isolated clone and reviewed forward-only compatibility sequence exist.

## 8. P1 — responsive UI, languages and accessibility

Test at minimum:
- Android phone viewport around 360–390 CSS px.
- Tablet portrait and landscape.
- Desktop width around 1280–1440 CSS px.
- EN, ქართული and Русский for navigation, forms, errors, listing details, chat and admin views.
- Keyboard-only navigation, visible focus, labels, meaningful accessible names, dialog focus behavior, and screen-reader announcements for errors/status.
- Text zoom at 200%, long Georgian/Russian strings, empty states, loading states and network errors.
- Header, search, filters, chat composer and floating controls do not overlap or block one another. No critical action is hidden behind a three-dot mobile menu.

Expected: no horizontal overflow on primary flows, no clipped controls, no untranslated critical actions, and no inaccessible keyboard trap.

## 9. P1 — launch essentials and operations

| ID | Test | Expected result |
|---|---|---|
| OPS-01 | Open Privacy, Terms, Safety and Support pages | Pages are reachable, readable and match the actual service behavior |
| OPS-02 | Inspect page title, description, canonical URL and social metadata | Public listing/home metadata is valid; private/account pages are not indexed |
| OPS-03 | Verify production domain and HTTPS configuration | Correct canonical domain; no mixed content or certificate warning |
| OPS-04 | Review backup runbook and perform a restore rehearsal on an isolated clone | Restore completes and integrity checks pass; no production mutation |
| OPS-05 | Inspect logs after test journeys | No leaked secrets/tokens or unnecessary personal data; actionable errors are visible |
| OPS-06 | Check expiry and cleanup schedules | Jobs exist once, run as intended, and do not delete active/referenced records |

## 10. Release decision

A Batumi MVP release is **NO-GO** if any of these remain:
- P0 authentication, authorization, RLS, account isolation or ownership failure.
- Buyer can read another buyer's private conversation or access private attachments.
- Seller can edit/delete another seller's listing or photo.
- Non-admin can invoke admin mutation paths.
- Listing/photo cleanup can delete a still-referenced object.
- Buyer/seller text messaging or report/block flow is unusable.
- Critical mobile or language flow prevents listing creation or contacting a seller.
- Backup/recovery is not rehearsed or legal/support essentials are missing.

A PASS requires evidence for every P0 case and a reviewed disposition for each P1 failure. Record BLOCKED separately from PASS; missing environment, test accounts or external dependency is not a pass.

## 11. Execution record

- RC commit SHA: `[fill in]`
- Environment and project ref: `[isolated test environment only]`
- Test run ID/date: `[fill in]`
- Tester: `[fill in]`
- P0: `[PASS / FAIL / BLOCKED]`
- P1: `[PASS / FAIL / BLOCKED]`
- Open critical defects: `[fill in]`
- Release decision: `[GO / NO-GO]`
