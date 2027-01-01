# GoMarket hosted staging acceptance runbook — Batumi MVP

**Prepared:** 2026-12-29  
**Execution status:** NOT RUN — requires explicit approval for staging Auth, Database, and Storage mutations.  
**Environment:** Staging only (`xrkcbyohxnhbafqgrkfa`); never production.  
**Purpose:** Verify real hosted GoMarket user journeys after local CI and signed-JWT tests. This runbook is not authorization to create accounts, listings, uploads, messages, reports, or other staging records.

## 1. Preconditions and safety

Before execution, obtain explicit approval for:
- Creating disposable staging buyer, seller, and administrator test identities (or confirming approved existing test identities).
- Creating and deleting synthetic listings, favourites, messages, blocks, and reports.
- Uploading and deleting synthetic listing/chat images where the test requires them.
- Any test cleanup that deletes records or Storage objects.

Do not proceed if the staging project is not positively identified. Do not use real customer data, personal email addresses, production credentials, or real payment details.

Use unique synthetic test identities and a run-specific prefix, for example `qa-20261229-<short-id>`. Store credentials only in an approved password manager or CI secret store; never paste passwords, access tokens, refresh tokens, API keys, or signed URLs into chat, PR comments, logs, or screenshots.

Record the exact application commit and preview URL used. The currently known Vercel preview may be older than the latest RC head; verify the deployed commit before testing. If the preview is protected or points at the wrong backend, stop rather than bypassing protection or changing configuration.

## 2. Test identities

Use separate synthetic identities:
- **Seller A** — owns the primary test listing.
- **Buyer A** — searches, favourites, and messages Seller A.
- **Seller B** — owns a separate listing and is used for cross-account isolation checks.
- **Buyer B** — a second buyer for isolation checks.
- **Administrator** — only an approved staging admin identity; never elevate a normal user for the test.

Confirm each identity's role before use. Keep all accounts and records clearly labelled as QA data.

## 3. P0 account and session journeys

| ID | Actor | Action | Expected result |
|---|---|---|---|
| AUTH-01 | New buyer | Sign up with synthetic email and CAPTCHA | Account is created; confirmation flow is clear; no duplicate profile |
| AUTH-02 | Buyer | Confirm email and sign in | Session established and persists after reload |
| AUTH-03 | Buyer | Sign out, then sign in again | Session ends and can be re-established |
| AUTH-04 | Buyer | Request password reset | Recovery email/redirect works; recovery route is gated correctly |
| AUTH-05 | Buyer | Set a new password through recovery | Password updates; stale recovery URL is cleared; new password works |
| AUTH-06 | Buyer | Open protected account pages while signed out | Protected data/actions are unavailable; redirect or sign-in prompt is correct |
| AUTH-07 | Buyer A | Attempt to access Buyer B's profile-private/account data | No cross-account access |

Do not use an existing personal email account for signup/reset testing. If email delivery is not configured for staging, record the limitation and stop the email-dependent cases; do not weaken confirmation settings.

## 4. P0 listings, photos, search, and ownership

| ID | Actor | Action | Expected result |
|---|---|---|---|
| LIST-01 | Seller A | Create a Batumi listing with title, description, category, price in GEL, condition, and synthetic contact details | Listing is saved with correct owner and visible in My Ads |
| LIST-02 | Seller A | Upload supported listing photos | Upload succeeds; thumbnails and full-size images render |
| LIST-03 | Seller A | Edit own listing title/price/description | Changes persist after reload |
| LIST-04 | Seller B | Attempt to edit/delete Seller A's listing by direct UI/API route | Denied; original listing remains unchanged |
| LIST-05 | Buyer A | Browse Batumi and category listings | Correct listing appears in expected category/city |
| LIST-06 | Buyer A | Search by keyword and filter by category, city, price range, condition, and sort | Results match each selected filter; clearing filters restores results |
| LIST-07 | Buyer A | Open listing details and refresh | Correct details and photos persist |
| LIST-08 | Seller A | Delete own disposable listing after all dependent cases | Listing lifecycle completes; shared photos are not deleted while referenced elsewhere |

Use synthetic image assets only. For shared-photo lifecycle, create two synthetic listings referencing the same object only if the UI supports that workflow; verify deleting one listing does not break the other. Do not manually delete Storage objects to force a passing result.

## 5. P0 favourites and My Ads

| ID | Actor | Action | Expected result |
|---|---|---|---|
| FAV-01 | Buyer A | Favourite Seller A's listing | Listing appears in Buyer A's favourites |
| FAV-02 | Buyer A | Reload and remove favourite | State persists and removal works |
| FAV-03 | Buyer B | Open or remove Buyer A's favourite via direct route/API | Denied; Buyer A's favourite remains intact |
| MYADS-01 | Seller A | Open My Ads | Only Seller A's listings are shown |
| MYADS-02 | Seller B | Open My Ads | Seller B's listings only; no Seller A records |

## 6. P0 buyer/seller text messaging and privacy

| ID | Actor | Action | Expected result |
|---|---|---|---|
| CHAT-01 | Buyer A | Start conversation from Seller A's listing and send a text | Conversation and message appear for both participants |
| CHAT-02 | Seller A | Reply; Buyer A opens inbox | Message order and unread state are correct |
| CHAT-03 | Buyer A | Open conversation and read messages | Recipient read receipt updates; sender cannot forge their own read receipt |
| CHAT-04 | Buyer B / Seller B | Open their own separate conversation | Only their own conversation is visible |
| CHAT-05 | Buyer B | Attempt to access Buyer A/Seller A conversation and messages | No rows or message content disclosed |
| CHAT-06 | Nonparticipant | Attempt direct conversation/message read or send | Denied |
| CHAT-07 | Browser client | Attempt to set message ID, sender, created timestamp, or read timestamp on insert | System-controlled fields cannot be forged |
| CHAT-08 | Participant | Send text containing ordinary punctuation and Georgian characters | Correct display and persistence |
| CHAT-09 | Participant | Use block/report controls | Clear confirmation and correct restricted behavior; no unintended message disclosure |

Voice messages, advanced themes, and other deferred chat features are not MVP acceptance criteria.

## 7. P0 reporting, blocking, and moderation

| ID | Actor | Action | Expected result |
|---|---|---|---|
| MOD-01 | Buyer A | Report Seller A's synthetic listing or message using valid evidence | Report is recorded and visible only to authorized parties |
| MOD-02 | Reported seller | Attempt to read reporter's private report | Denied |
| MOD-03 | Reporter | Attempt to submit own message as evidence | Rejected |
| MOD-04 | Buyer A | Block Seller A | Messaging restrictions take effect as designed |
| MOD-05 | Administrator | Review report and perform an allowed status transition | Transition succeeds through audited admin workflow |
| MOD-06 | Non-admin | Attempt admin console action or admin RPC | Denied |
| MOD-07 | Administrator | Inspect audit event for moderation action | Exactly the expected actor/action/target is recorded |
| MOD-08 | Non-admin | Attempt direct table write to moderation state/event/snapshot tables | Denied |

Do not test destructive account bans, bulk deletion, or irreversible moderation actions on any non-disposable identity.

## 8. Localization, accessibility, and responsive UI

Run core browse, listing detail, sign-in, My Ads, favourites, and chat flows in each supported language:
- English
- ქართული
- Русский

Check:
- No missing or visibly broken translations on launch-critical screens.
- Language switching does not unexpectedly sign out or lose form state.
- 360px mobile viewport: no horizontal overflow, clipped primary actions, or inaccessible navigation.
- Tablet and desktop layouts remain usable.
- Keyboard focus is visible; form labels and validation messages are associated correctly.
- Buttons and inputs have accessible names; color contrast is sufficient.
- Text zoom and long Georgian/Russian strings do not break critical layouts.
- The accessibility control does not cover the chat launcher, messages, or primary navigation.

Record browser/device, viewport, language, and reproducible steps for every defect.

## 9. Evidence and acceptance rules

For each case, record:
- Case ID and PASS / FAIL / BLOCKED.
- Test identity role (never email or personal identity).
- UTC timestamp, app commit SHA, preview URL, browser/device, viewport, and language.
- Redacted screenshot or short screen recording where useful.
- Relevant request/trace IDs and sanitized error messages; never include tokens, cookies, passwords, signed URLs, or private message content.
- Cleanup status and any records intentionally retained for follow-up.

A test passes only when the user-visible result and persisted backend result agree. UI-only rendering is not sufficient for data, ownership, or security cases.

## 10. Cleanup and sign-off

Cleanup is itself a staging mutation and requires the same explicit approval as test setup. After approval:
1. Remove only records carrying this run's unique QA prefix and created by the test identities.
2. Remove only synthetic Storage objects created by this run, after confirming they are not shared by another record.
3. Recheck that no QA listings, conversations, messages, favourites, reports, blocks, or uploaded objects remain, except any explicitly retained evidence fixtures.
4. Do not delete test Auth identities until their dependent records and evidence are accounted for.
5. Record final counts and the cleanup result without exposing private data.

**Release acceptance:** all P0 cases must pass; any failed or blocked P0 case prevents a launch-ready claim. P1 defects require documented disposition and owner. Passing this runbook does not by itself authorize production migration, deployment, or launch.
