# GoMarket pre-release QA plan

**Status:** Prepared; not yet executed.  
**Environment:** Staging only. Confirm the deployed preview is connected to Supabase project `xrkcbyohxnhbafqgrkfa` before creating any test data. Never run this checklist against production.  
**Purpose:** Complete the two-account buyer/seller/admin and physical-device checks that CI cannot perform.

## 1. Test setup and safety

- [ ] Open only a READY Vercel preview whose Git commit SHA exactly matches the PR #200 head being tested; verify its environment points to GoMarket-Staging (`xrkcbyohxnhbafqgrkfa`), not production (`rxfqmhcgdzcyqnaezxfp`). If the latest preview is missing, stale or build-rate-limited, stop and wait for a matching preview instead of testing an older deployment.
- [ ] Use three disposable accounts with separate email inboxes: Seller A, Buyer B, and Admin C. Do not use real customer accounts.
- [ ] Grant Admin C staging-only admin access through the approved staging admin process; never grant admin access in production for testing.
- [ ] Record browser/device, OS version, preview URL, test account role (not passwords), timestamp, and result for each test.
- [ ] Prepare disposable JPG, PNG and WebP images; one unsupported file; one image over 5 MiB; and a short spoken test phrase with no personal information.
- [ ] Create a unique test prefix in listing titles, e.g. `QA-2026-12-19-`, so all test records can be found and cleaned up.
- [ ] Stop immediately if the app points to production, a test exposes another user's private data, or an unexpected destructive action occurs.

## 2. Authentication and account security

- [ ] Seller A and Buyer B can sign up, receive email confirmation, sign in, sign out and reset passwords.
- [ ] CAPTCHA is required and valid tokens are accepted; missing/expired tokens fail closed and can be retried.
- [ ] A signed-out visitor cannot create a listing, favourite, message, report or promotion request.
- [ ] A user's private contact details are not visible on a public seller profile or public listing unless deliberately included in the listing itself.
- [ ] Account switching clears the previous account's private inbox, saved searches, favourites, seller tools and contact details.
- [ ] After signup, profile creation is performed by the Auth trigger; direct browser INSERT of a profile row is denied.
- [ ] Attempt to INSERT or UPDATE `email_verified`, `phone_verified` and `identity_verified` as the signed-in user; every attempt must be denied. Only Auth synchronization or admin review may change these trust flags.
- [ ] Change the Auth email-confirmation state in staging and confirm `profiles.email_verified` follows the Auth source of truth.

## 3. Listings, photos and search

- [ ] Seller A creates a normal listing with one valid photo; it appears in public search and opens its full details.
- [ ] Seller A edits title, description, price and city; changes persist after reload.
- [ ] Seller A can upload up to five JPG/PNG/WebP images, each no larger than 5 MiB.
- [ ] A sixth photo, unsupported MIME type, spoofed extension and oversized image are rejected with a clear message.
- [ ] Seller A removes one photo and saves; the removed photo is no longer referenced by that listing.
- [ ] Buyer B cannot edit/delete Seller A's listing or remove Seller A's photo objects.
- [ ] A photo still referenced by another listing is not deleted when removed from the first listing.
- [ ] Repeat with the remaining reference in a hidden/sold listing; hidden and non-public listings must also prevent deletion.
- [ ] Attempt to delete a referenced object directly through Storage (not only through the UI); the Storage RLS guard must deny it.
- [ ] Attempt to attach a missing/deleted photo path to a listing; the listing reference-change trigger must reject the write.
- [ ] Remove the final reference and confirm the cleanup Edge Function deletes only that now-unreferenced object; check its retained/deleted path response and retry safely after a temporary function/CORS failure.
- [ ] Seller A can mark a listing sold, pause it, reactivate it and renew it; public search excludes sold, hidden and expired listings.
- [ ] Search checks keyword relevance, category, city, condition, currency, price range, sort order and load-more pagination.
- [ ] Real Estate checks: rent/sale, property type, rental period, area, bedrooms, bathrooms, furnishing and district.
- [ ] Jobs checks: company name, employer attestation, employment type, work mode, experience, schedule and salary range/period.
- [ ] A Jobs listing without the required company name and employer attestation is rejected.
- [ ] A company name longer than 120 characters is rejected in the form and by server-side validation.

## 4. Favourites, saved searches and seller tools

- [ ] Buyer B favourites and unfavourites a listing; the state persists after reload and sign-in on another device.
- [ ] Seller A cannot read or delete Buyer B's favourites or saved searches.
- [ ] Buyer B creates, applies, edits and deletes a saved search; it syncs to another device after sign-in.
- [ ] A new matching listing creates one matching notification; duplicate retries do not create duplicate notifications.
- [ ] Seller A's My Ads shows only Seller A's listings, views, conversations, messages and follower counts.
- [ ] Seller A can follow/unfollow another seller; follower counts update without exposing private follower details.
- [ ] Seller A requests a free featured promotion; Buyer B sees only an active promotion badge, never admin notes or pending requests.
- [ ] Admin C can approve/reject a promotion; only the intended active period is shown.

## 5. Buyer–seller messaging and voice (critical)

Use Seller A and Buyer B in two separate signed-in sessions, ideally on two physical devices.

- [ ] Buyer B starts a conversation from Seller A's listing; both accounts see the same conversation.
- [ ] Send text in both directions; messages persist after refresh and reconnect.
- [ ] Inbox updates with the new conversation, latest message and unread badge without a manual refresh.
- [ ] Typing indicator and online presence appear and clear correctly.
- [ ] Read receipts change from Sent to Seen only after the recipient opens/reads the message.
- [ ] Sender-supplied `read_at` values are rejected; a sender cannot mark their own message as Seen.
- [ ] Typing presence stops on composer blur, after text/photo/voice send, and when leaving a conversation.
- [ ] Send a valid JPG/PNG/WebP attachment; both participants can view it after refresh.
- [ ] Unsupported, spoofed and oversized attachments are rejected.
- [ ] Record a voice note, stop, and listen to the local preview before sending.
- [ ] Send the voice note; sender can play it immediately, after refresh, and after signing out/in.
- [ ] Receiver can play the same voice note after delivery, after refresh, and after signing out/in.
- [ ] Repeat voice playback with the app open on two different devices/browsers; test pause, resume, seek and retry after a temporary network interruption.
- [ ] Confirm the microphone indicator stops and microphone permission is not retained after recording ends.
- [ ] Confirm the voice object is private: a signed-out visitor and unrelated account cannot download it.
- [ ] Change the global chat theme, set a per-conversation theme, reload and switch accounts; verify preferences stay with the correct account.
- [ ] Verify all nine themes have readable incoming/outgoing text, timestamps and read states; CI checks WCAG AA contrast, but also inspect the physical display.
- [ ] Block the other participant; new messages and attachment reads are denied, contact details are hidden, and unblock restores the expected behavior.

**Voice acceptance criterion:** Do not mark the historical voice playback bug fixed unless both sender and receiver can play the same sent voice note after a full reload on separate accounts. A successful local preview alone is not sufficient.

## 6. Reports, seller verification and admin moderation

- [ ] Buyer B reports Seller A's listing with a valid reason; the reporter identity is bound to Buyer B.
- [ ] Verify allowed user/listing report reasons, including harassment, and reject invalid reason values or oversized details.
- [ ] Buyer B reports one exact message from Seller A; the report stores the correct `message_id`, conversation and reported sender, and duplicate reports are rejected.
- [ ] Attempting to spoof another reporter, report an unrelated conversation message or read another user's report is denied.
- [ ] Repeated report submissions hit the server-side rate limit and return a safe user-facing error.
- [ ] Seller A submits a dummy verification document; it is private and inaccessible to Buyer B and signed-out users.
- [ ] Admin C can review the request, approve/reject it and produce an audit record; Seller A sees the resulting status.
- [ ] Admin C can review a listing/user report and hide/restore a test listing.
- [ ] Admin C must perform the audited evidence-view action before reading reported conversation content.
- [ ] Admin C can find the exact reported message even when it is older than the latest 200 messages; the evidence panel highlights the reported message and records the evidence-view audit before reading it.
- [ ] Admin C can page through payments, user reports, listing reports, listings, blocks, users, risk flags, verification requests, support tickets and audit logs without duplicates or missing rows.
- [ ] Before calling the evidence-view audit RPC, an admin cannot read private reported conversation/message content through direct table queries.
- [ ] After the audit RPC succeeds for one exact report, the admin can read only that report's conversation evidence during the ten-minute audit window; unrelated conversations and expired audit windows remain denied.
- [ ] A non-admin cannot call any admin moderation/evidence RPC or read audit/evidence tables.
- [ ] Direct browser INSERT/UPDATE/DELETE of moderation reports and audit logs is denied; changes must use the protected RPCs and leave an append-only audit record.
- [ ] Run two simultaneous moderation actions against one target; the durable per-target lock allows only one operation to proceed.
- [ ] Retry the same operation ID; the action is idempotent and does not extend a suspension or create a second event.
- [ ] Simulate an uncertain Auth/database failure; the lock remains in `needs_reconciliation` until the original request is confirmed stopped and a separate admin completes recovery.
- [ ] A non-admin cannot load the admin dashboard or invoke moderation RPCs/Edge Functions.
- [ ] Admin C suspends a disposable test account in staging; the suspended account cannot activate listings or continue restricted actions.
- [ ] Admin audit records identify the actor, target, action and timestamp; unauthorized users cannot alter or delete them.

## 7. Physical-device and responsive checks

Run the key flows on a real Android phone/tablet and a real iPhone/iPad if available.

- [ ] Test narrow phone width (320–390 px), tablet portrait/landscape and desktop.
- [ ] No horizontal overflow, clipped controls, hidden submit buttons or overlapping dialogs.
- [ ] Mobile filter drawer opens/closes, traps focus, locks background scroll and restores focus.
- [ ] Keyboard opens and does not cover message composer or listing form controls.
- [ ] Camera/photo picker and gallery selection work; selected images preview correctly.
- [ ] Microphone permission, recording, playback and interruption/recovery work on device.
- [ ] Back navigation, safe areas, status bar, app resume and network reconnect behave correctly.
- [ ] Check keyboard-only navigation, visible focus, labels and a screen reader on the supported devices.
- [ ] Verify EN/KA/RU labels do not clip or overflow; have a fluent Georgian and Russian reviewer check natural wording.

## 8. Cleanup and evidence

- [ ] Delete only the uniquely prefixed test listings and test-only conversations/accounts using the supported application/admin workflows.
- [ ] Confirm associated unreferenced test photos and audio objects are cleaned up; do not delete shared or unreferenced-by-proof objects manually.
- [ ] Remove test verification documents and close test reports/promotions.
- [ ] Keep a short evidence log with pass/fail, device, timestamp and redacted screenshots/video. Never capture passwords, access tokens, private contact details or real identity documents.
- [ ] Re-run the CI workflows after any code changes; record each latest-head result separately for web build, regression/Playwright CI, Android and iOS.
- [ ] Confirm listing cards prioritize the first three visible images and defer later images; test on a slow mobile connection.
- [ ] Record all failures as actionable issues and keep PR #200 draft until critical security, voice and mobile checks pass.

## Exit criteria

Release QA is complete only when all critical authentication, listing ownership/photo deletion, two-party chat/voice, message-level reporting, blocking/contact privacy and admin authorization checks pass on staging; physical-device checks are recorded; legal drafts are approved; and the production migration/rollback plan has been reviewed. The separate `docs/qa/PRODUCTION_SCHEMA_PARITY_AUDIT.md` is a mandatory release gate: reconcile the divergent migration histories and prove production catalog parity before any production rollout. Do not treat a staging pass, successful CI, or a READY preview as permission to change production. Passing CI alone is not sufficient.


## Latest preview deployment evidence — 2026-12-19

- **Exact tested source commit:** `c1314dc86370c82940032eb5031fdd2a525d4104` (current PR #200 head at the time of deployment).
- **Vercel deployment:** `dpl_5PawgS9hFR8GB5h62J7PrYCtc7Ae`
- **Preview URL:** https://go-market-5yc3kd4hq-go-market2.vercel.app
- **Build result:** READY; Vite production build completed successfully (95 modules transformed; 408 ms Vite build; 5 seconds total Vercel build).
- **Environment configuration:** Preview-target `VITE_SUPABASE_URL` points to the GoMarket staging project `xrkcbyohxnhbafqgrkfa`; preview publishable key and Turnstile site key are configured for preview/development. Production-target variables separately point to the production project. No production deployment was created.
- **HTTP smoke checks:** homepage 200; JS bundle 200; manifest 200; maskable SVG 200; marketplace hero SVG 200; robots.txt 200; sitemap.xml 200.
- **Manifest:** includes both standard and maskable SVG icons; `display=standalone`; theme color `#0B2540`.
- **SEO/safety:** preview HTML retains canonical URLs to the production origin, and Vercel returns `X-Robots-Tag: noindex` for the preview. The preview is not the production website.
- **Build warnings:** Vercel reports a non-fatal warning that `engines.node >=24.0.0` can auto-upgrade to a future major Node version; npm also reports an injected `cache-dir` config key as unknown. These did not fail the build.

**Still not verified by this HTTP smoke test:** authenticated sign-in, real listing data, browser-rendered layout, image interaction, mobile keyboard behavior, and two-account sender/receiver voice playback. Complete the manual steps below before considering release QA passed.


## Current branch verification — Node engine and automated QA

The package engine range is now `>=24 <27` in both `package.json` and `package-lock.json`. This supports the Node 24 CI runner and the project's Node 26 Vercel build while avoiding an open-ended future-major engine range.

At commit `68f71223ab411bbe3c397464d6fe1fa7b694f9f5`:
- GitHub GoMarket CI: success — **490 regression tests passed, 0 failed**; build and Playwright smoke checks passed.
- Playwright browser smoke: **10 passed** — app renders, responsive widths, mobile nav/filter shortcut, tablet/desktop header, skip-link keyboard behavior, distinct search landmarks, welcome-dialog focus/Escape, accessible title/heading, category illustrations, and EN/KA/RU mobile header controls.
- GoMarket build: success.
- Android debug build: success.
- iOS simulator build: success.
- Vercel preview for the exact commit: READY at https://go-market-mmiboc9kw-go-market2.vercel.app; homepage, manifest, maskable icon and hero image returned HTTP 200; preview is noindex.

**Remaining dependency-audit finding:** CI's `npm audit --audit-level=high` completes without failing, but reports four moderate findings in the development-only Capacitor asset-generation dependency chain: `@capacitor/assets@4.0.0 → node-html-parser@5.4.2 → css-select@4.3.0 → css-what@6.2.2`. The npm audit output says no automatic compatible fix is available for the current tree. This is not a production runtime dependency path, but it remains a release hygiene item. Do not apply a cross-major override without regenerating the lockfile and testing Capacitor icon/splash generation. Track upstream compatibility and retest before closing this item.

The Node engine change removed Vercel's non-fatal open-ended Node major auto-upgrade warning. Vercel still emits a non-fatal npm `cache-dir` configuration warning supplied by the build environment; it is not present in the repository's `.npmrc` (there is no repository `.npmrc` file).


## Optional backend integrations are intentionally disabled

As of the current integration build, the following optional data features are disabled by default because their database tables/functions are not present in either Supabase environment:
- `VITE_ENABLE_USER_ACTIVITY_TRACKING=false` — prevents calls to missing `record_user_activity` / `user_activity`.
- `VITE_ENABLE_MARKETPLACE_TRANSACTIONS=false` — prevents queries to the absent `marketplace_transactions` table.
- `VITE_ENABLE_SERVICE_PAYMENT_ORDERS=false` — prevents queries to the absent `service_payment_orders` table.

The flags are centralized in `src/lib/feature-flags.js`, default to false when unset, and are documented in `.env.example`. Do not enable them until the matching versioned database migration, RLS policies, UI workflow and acceptance tests are deployed in that environment.

## Feature-flag regression verification

At code commit `633f457b3536c6f16975b1277aa4ba8502a93066`:
- Node regression suite: **492 passed, 0 failed**.
- Playwright homepage smoke suite: **10 passed**.
- GoMarket web build: success.
- Android debug build: success.
- iOS simulator workflow was queued when this record was written; do not mark it passed until its run completes.
- npm audit continues to report four moderate findings in the development-only Capacitor asset chain, as recorded above.


## Voice-message storage integrity snapshot — 2026-12-19

A read-only aggregate query against production message metadata (no audio content or file paths were opened) found:
- 8 messages with an `audio_url`;
- all 8 values are storage paths, not remote/signed URLs;
- all 8 paths match the sender ID as folder segment 1 and conversation ID as folder segment 2;
- all 8 referenced objects exist in the private `chat-audio` bucket;
- 7 objects have WAV MIME metadata and 1 has WebM MIME metadata;
- object sizes range from 2,158 to 1,618,604 bytes, within the 10 MiB bucket limit.

No chat-audio Storage API request appeared in the production Edge/API log aggregate for the last-24-hour window. This means the metadata and object references are intact, but it does **not** prove either participant can download or hear the audio. Do not inspect or download users' private recordings as part of this audit. The sender/receiver playback test after reload on two separate accounts/devices remains mandatory.


### Voice Storage RLS participant check

The production catalog/data-only check also confirmed:
- all 8 voice objects have Storage `owner_id` matching the sender folder;
- all 8 message senders are participants in their conversation;
- 7 of the 8 conversations are currently unblocked; 1 has a block between its participants.

The `Chat participants can view chat audio` Storage SELECT policy allows either buyer or seller to download only while neither side has blocked the other. Therefore both participants should be able to read the 7 unblocked conversations; audio in the blocked conversation is intentionally inaccessible to both sides. The manual playback test must use an unblocked conversation and separately confirm the expected denial after a block.


## Latest integration verification — 2026-12-19 19:20 Georgia time

Exact candidate commit: `9db534a800203696f264c93dcbcef9cd64f5c20d` (PR #200; branch `integration/a11y-profile-message-security`).

- GitHub GoMarket build: **success**.
- GitHub GoMarket CI: **success** — **492 regression tests passed, 0 failed**; Playwright homepage browser suite **10 passed, 0 failed**.
- Android debug build: **success**.
- iOS simulator build: **success**.
- Vercel preview for this exact SHA: **READY** — https://go-market-9amm75ieg-go-market2.vercel.app
- Preview deployment ID: `dpl_9ahh7x8vjZBS3LJJSwpwbToLr3ap`; branch and SHA were confirmed from Vercel deployment metadata.
- The CI dependency audit still reports **4 moderate** issues in the development-only Capacitor asset-generation dependency chain; `npm audit --audit-level=high` passes. Keep this as an open dependency-hygiene item; do not use a major-version override without testing asset generation.

This is automated build and homepage smoke evidence only. It does not complete the manual two-account chat/voice, real listing data, admin, or physical-device checks. The exact-SHA preview is ready for those manual acceptance tests. Production remains unchanged.


### Capacitor asset-generator advisory follow-up

The current npm registry and upstream `ionic-team/capacitor-assets` manifest were checked on 2026-12-19. The published `@capacitor/assets` release is still 4.0.0 and its manifest pins `node-html-parser@5.4.2`, the dependency at the start of the current moderate advisory chain. There is no safe package-only bump to record at this checkpoint. Keep the issue open until upstream changes the dependency or a tested replacement is adopted. Do not add an npm override that only silences the audit; it must be shown compatible with the asset generator and native icon/splash output.

## Fresh staging readiness baseline — 2026-12-23

Read-only preflight against GoMarket-Staging (`xrkcbyohxnhbafqgrkfa`):

- Project status: active/healthy.
- Auth users: 0; profiles: 0; listings: 0; conversations: 0; messages: 0; seller follows: 0.
- Existing public schema: 67 RLS policies and 23 non-internal public triggers.
- Storage buckets: `listing-photos` (public), `chat-photos` (private), `chat-audio` (private), and `seller-verification` (private).
- Staging Edge Functions: `moderate-user` v3 and `cleanup-listing-photos` v3, both ACTIVE with JWT verification enabled.
- Verified Auth triggers: trusted profile creation, email-verification synchronization and phone-verification synchronization.
- Verified listing triggers: photo-reference validation, suspended-account activation guard, expiry-write guard, moderation-hidden-state guard, expiry refresh, Jobs employer-attestation enforcement, listing rate limit, saved-search matching and risk scan.
- Verified Storage policies include owner-folder upload, participant-scoped private chat reads, block-aware chat access, private seller-verification reads, and guarded deletion of unreferenced listing photos.
- Staging `admin_users` count: 0. No Admin C account is currently authorized.

### Test execution prerequisites

1. Create Seller A and Buyer B through the staging preview's normal signup flow using two separate inboxes. Do not insert rows into `auth.users` or `profiles` with SQL.
2. Confirm both Auth users receive their profile rows from the Auth trigger and email verification syncs to the profile.
3. Admin tests are **BLOCKED** until an operator provisions a disposable staging-only admin through the approved admin bootstrap procedure. Do not grant production admin rights or use SQL to bypass the approved process.
4. Verify the preview URL's deployment commit and staging Supabase project before signing up. Stop if either cannot be confirmed.
5. Record actual test outcomes only after completing the browser/device action and its negative/ownership test. This baseline is catalog evidence, not proof of runtime behavior.

**Baseline result:** staging schema and required Edge Functions are present for the planned tests; the environment is clean. Runtime acceptance has not started because there are no test users and no staging admin.


## Staging Auth dashboard preflight — 2026-12-23

The Auth configuration is not exposed by the connected Supabase project-management API, so it must be checked in the Supabase Dashboard before creating test accounts. This is an operator check, not a code or database migration.

For GoMarket-Staging (`xrkcbyohxnhbafqgrkfa`), inspect **Authentication → URL Configuration, Providers, SMTP, Rate Limits and CAPTCHA**:

- [ ] Confirm the project URL belongs to the staging project and the Site URL is the intended staging callback origin.
- [ ] Add only the exact staging preview URL pattern needed for email confirmation and password recovery redirects (for example, the Vercel preview hostname pattern for this project). Do not use a broad all-host wildcard. Keep production redirect URLs configured separately in the production project.
- [ ] Confirm Email provider is enabled and email confirmation is enabled for the staging test.
- [ ] Confirm confirmation and password-reset emails can actually be delivered to the two disposable inboxes; check SMTP/provider status and rate limits without exposing credentials.
- [ ] Confirm Supabase CAPTCHA is enabled for staging and its server-side Turnstile secret belongs to the same Cloudflare Turnstile site key configured as the preview's `VITE_TURNSTILE_SITE_KEY`.
- [ ] Confirm the staging email and CAPTCHA rate limits allow two controlled test signups without weakening protections.
- [ ] Do not paste SMTP credentials, CAPTCHA secrets, publishable keys, passwords or verification codes into chat or repository documentation.

### Source-level auth review

At PR #200 head `6ea2468587ea7c527b3f29633225caadf3282def`, `src/Auth.jsx` was reviewed read-only:

- Signup calls Supabase `signUp` with the display name, email redirect to the current origin and the Turnstile token.
- Password sign-in and password-reset requests also pass the Turnstile token; the form stays disabled until a token is received.
- Signup without an immediate session displays an email-confirmation instruction.
- Password recovery redirects to `/?flow=recovery`; the app listens for `PASSWORD_RECOVERY` and opens the new-password form.
- The frontend reads only `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`; no service-role key is referenced by the inspected Supabase client module.

This is a source/configuration review only. It does not prove the staging Auth dashboard settings, email delivery, Turnstile server-side verification, signup, sign-in or password recovery work at runtime. Complete the dashboard checks above and the two-account tests before marking authentication verified.


## Listing-photo cleanup CORS acceptance — added 2026-12-26

The cleanup Edge Function intentionally uses an exact-origin allowlist. Vercel preview hostnames can change between deployments, so a previous preview being allowlisted does not prove that the current preview can call the function.

A read-only inspection of the deployed staging v3 function confirms that it reads `APP_ORIGIN` and comma-separated `APP_ORIGINS` and compares the request origin against exact strings. The connected function metadata/source response does not reveal the configured environment-variable values, so the current preview's allowlist membership remains unverified until the preflight above is run. A read-only source comparison also found that deployed staging v3 is not byte-for-byte identical to the branch source: the branch adds two legacy Vercel origins to the exact allowlist, while the deployed function relies on `APP_ORIGIN` plus `APP_ORIGINS`. This is a CORS-source drift, not proof of a broken request; verify the actual configured origin and preflight before acceptance. Do not deploy the branch function merely to make the source match without checking its environment and release dependencies.

For the exact READY preview whose deployment SHA matches the PR head under test:

- [ ] Record the exact preview origin (scheme + hostname, no path).
- [ ] Confirm the staging `cleanup-listing-photos` function's `APP_ORIGINS` includes that exact origin, or that `APP_ORIGIN` is deliberately set to it for this staging test. Do not use a broad `*.vercel.app` or `Access-Control-Allow-Origin: *` workaround.
- [ ] Send an OPTIONS preflight from that preview and confirm the response contains `Access-Control-Allow-Origin` equal to the exact requesting origin and `Vary: Origin`.
- [ ] From Seller A, invoke a harmless cleanup request only against a disposable, unreferenced test photo; confirm the authenticated request succeeds and the response accurately distinguishes deleted and retained paths.
- [ ] From Buyer B, attempt cleanup against Seller A's listing and confirm the function denies ownership. Also verify a referenced object remains protected by Storage RLS.
- [ ] Confirm a request from an unrelated origin receives no CORS grant. CORS is a browser access control, not a substitute for JWT, ownership checks or Storage RLS.

Do not update staging function configuration or deploy a function as part of this checklist without recording the approved operator change. A CORS preflight alone is not proof that deletion authorization or shared-reference protection works.
