# Integration Branch Synchronization — Execution Record

**Plan created:** 27 December 2026  
**Code synchronization commit:** `78a648662dfeae99056024e65486b1d24fb06253`  
**Branch:** `integration/a11y-profile-message-security`  
**PR:** #200 (open, draft, unmerged)  
**Production:** read-only; no production action performed.

## Outcome

### Task 1 — Synchronize integration with main

- [x] Confirmed the only main-only file absent from the integration tree was `supabase/migrations/20261226070000_restrict_listing_report_write_privileges.sql`.
- [x] Added the exact existing migration blob from main; no SQL was rewritten.
- [x] Created a two-parent merge commit with integration as first parent and main as second parent.
- [x] Updated the integration branch with an expected-SHA lease; no force update.
- [x] Verified the branch is now **664 commits ahead and 0 behind** main.

### Task 2 — Verify the synchronized candidate

Exact code synchronization commit: `78a648662dfeae99056024e65486b1d24fb06253`.

- [x] GoMarket CI run #52007966437 passed.
- [x] Automated regression suite: **519 passed, 0 failed, 0 skipped**.
- [x] Production bundle build passed; Vite transformed 96 modules.
- [x] Playwright Chromium homepage smoke tests: **10 passed** across mobile, tablet and desktop viewport simulations.
- [x] `npm audit --audit-level=high`: **0 vulnerabilities**.
- [x] GoMarket web build run #52007966405 passed.
- [ ] Android debug build remains blocked at the staging backend configuration gate. Run #52007966440 reports missing repository Actions secret `GOMARKET_STAGING_SUPABASE_PUBLISHABLE_KEY`; 519 tests passed before the gate. No APK was built.
- [ ] iOS simulator run #52007966456 is queued and has not executed build steps. No iOS result is available.
- [x] Vercel preview for this exact commit is READY: https://go-market-3ljm7iv29-go-market2.vercel.app. Preview environment is bound to staging.

### Task 3 — Verify staging report migration effects

- [x] Staging has no direct table-level INSERT, UPDATE or DELETE privileges for `listing_reports` or `user_reports`.
- [x] Staging column-level INSERT grants are limited to reporter-controlled fields.
- [x] No direct UPDATE policies remain on either report table.
- [x] Both report moderation RPCs are callable by authenticated users only; anon and service_role EXECUTE are denied. The RPC bodies derive the actor from `auth.uid()`, check `admin_users`, pin `search_path`, and write audit records.
- [x] The private report-rate-limit table has RLS enabled and both report tables have the server-side rate-limit trigger.
- [x] The listing-report reason constraint includes `harassment`.
- [x] Live staging effects already match the new migration's report-write postconditions. The migration itself is **not** in the staging ledger (latest recorded version remains `20261226004456`), so it was deliberately **not** redundantly applied.
- [x] Production was not modified.

## Remaining blockers

1. Owner must configure the staging publishable-key GitHub Actions secret without pasting it into chat.
2. iOS runner allocation/queue must be resolved or explicitly deferred from the web-first launch.
3. Two-account runtime acceptance remains blocked: staging currently has zero Auth users, profiles, listings, conversations and messages; the preview is SSO-protected.
4. Production migration reconciliation requires a verified backup and restored-clone rehearsal. Staging migrations must not be replayed blindly into production.
5. Production deployment remains unauthorized and was not initiated.
