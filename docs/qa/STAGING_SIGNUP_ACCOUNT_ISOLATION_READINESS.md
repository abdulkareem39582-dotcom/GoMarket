# Staging signup and account-isolation readiness review

**Checked:** 2026-12-23  
**Environment:** GoMarket-Staging only (`xrkcbyohxnhbafqgrkfa`)  
**Method:** Read-only SQL/catalog inspection and source/test-plan review. No users, rows, schema, Auth settings, Storage objects or production resources were changed.

## Current staging baseline

Project status is `ACTIVE_HEALTHY` (PostgreSQL 17.12). Fresh counts:

| Resource | Count |
|---|---:|
| Auth users | 0 |
| Profiles | 0 |
| Listings | 0 |
| Conversations | 0 |
| Messages | 0 |
| Admin users | 0 |

The empty baseline is suitable for disposable acceptance fixtures.

## Signup/profile creation path

Verified in the database catalog:

- `auth.users` has an `AFTER INSERT` trigger `on_auth_user_created` calling `public.handle_new_user()`.
- The function is `SECURITY DEFINER`, owned by the trusted database owner, and sets an empty `search_path`.
- It creates a profile from the Auth user ID, display name (or email local-part fallback), and Auth email-confirmation state.
- `auth.users` has an email-confirmation update trigger that synchronizes `profiles.email_verified`.
- Phone verification has a separate Auth synchronization trigger.
- Profile RLS has public SELECT and owner-scoped UPDATE only; there is no browser-side profile INSERT policy.
- Profile trust-field guards reject client attempts to modify verification flags.
- Table grants inspected show no anon/authenticated profile INSERT/UPDATE/DELETE grants. Profile SELECT is available as intended.

Important: the trigger/function definitions are catalog evidence. They have not yet been exercised by a real signup and email-confirmation cycle in this staging environment.

## Account isolation controls inspected

- Listings RLS is enabled. Public reads are limited to active, unexpired listings. Authenticated listing INSERT policy binds `user_id` to `auth.uid()`; owner UPDATE/DELETE policies are scoped to the owner.
- Conversation INSERT requires the signed-in user to be the buyer, distinct buyer/seller identities, and a matching active listing owned by the seller.
- Conversation SELECT is participant-scoped and denies access when the participants have blocked one another, except for separately audited admin evidence access.
- Message INSERT binds `sender_id` to `auth.uid()`, requires conversation participation, requires `read_at IS NULL`, and denies sending when a block exists.
- Message SELECT is participant-scoped and block-aware. Read-status UPDATE is limited to received messages and has a trigger protecting message content.
- Seller-follow INSERT binds `follower_id` to the signed-in user and disallows self-follow; SELECT/DELETE are scoped to the follower.
- Listing photo reference validation, listing/message rate limits, suspended-account activation guard, expiry guard, and Jobs employer-attestation triggers are present.

These are policy/trigger inspections, not two-account RLS penetration tests. Buyer-vs-seller cross-account denials must still be exercised using independent authenticated sessions.

## What remains unknown / blocked

1. **Supabase Auth project settings:** The connected Supabase tools do not expose the Auth URL configuration, email confirmation toggle, SMTP/provider setup, password policy, CAPTCHA enablement, or per-endpoint rate-limit settings. Do not infer those settings from the database triggers or from Vercel environment variable names. An authorized dashboard inspection or actual staging signup test is still required.
2. **Vercel Preview SSO:** Preview protection is enabled at project level. Testers must have approved Vercel access or use an approved temporary preview-sharing route before they can reach the preview.
3. **Runtime signup:** No disposable accounts exist. Signup, email delivery, confirmation redirect, login, logout and password reset have not been executed.
4. **Two-account isolation:** No separate Seller A and Buyer B sessions exist yet; listing ownership, private inbox isolation, message access, blocking and account-switch cleanup remain untested.
5. **Admin:** Staging has zero admin users. Admin acceptance remains blocked pending the approved staging-only admin bootstrap.
6. **Production:** No production database, Auth, Storage, Edge Function, environment variable or deployment change was made.

## Safe next procedure

1. Resolve Preview SSO access without changing production settings.
2. Have an authorized operator inspect staging Auth URL/redirect allowlist, email-confirmation and SMTP status, CAPTCHA settings and rate limits in the Supabase dashboard. Do not paste secrets into chat.
3. Confirm the exact READY preview commit still matches the PR head and its Preview variables still point to staging.
4. Create Seller A and Buyer B through the normal signup UI using separate inboxes. Never seed `auth.users` or `profiles` with SQL and never share passwords with the assistant.
5. Verify Auth-triggered profile creation and email verification synchronization.
6. Execute the account-isolation checks in `GO_LIVE_TWO_ACCOUNT_AND_DEVICE_TEST_PLAN.md`, including negative tests from the wrong account.
7. Provision a staging-only admin only through the approved bootstrap process, then run admin checks.

**Decision:** Database-level signup/profile creation and the main RLS isolation design are present in staging. Signup and account isolation are **NOT YET RUNTIME VERIFIED**. Auth dashboard settings, Preview SSO access and two disposable accounts are the immediate prerequisites. No release gate is closed by this inspection.
