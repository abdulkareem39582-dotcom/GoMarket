# Staging Auth and Preview access operator checklist

**Purpose:** Prepare GoMarket-Staging for two-account browser acceptance testing without weakening production security.  
**Staging project:** `GoMarket-Staging` (`xrkcbyohxnhbafqgrkfa`)  
**Preview project:** Vercel `go-market`, Preview target only.  
**Last reviewed:** 2026-12-23.

## Verified facts

- Vercel's latest integration preview is READY and its Preview environment variables target the staging Supabase project.
- Vercel project-level SSO protection is enabled for Preview deployments. Password protection is disabled, but that does not bypass SSO.
- Supabase staging is `ACTIVE_HEALTHY`; Auth users and profiles are currently zero.
- The database contains the Auth-to-profile creation trigger and email/phone verification synchronization triggers.
- The connected Supabase tools do not expose the hosted project's Auth service configuration. No conclusion is made about the live values for URL allowlists, email confirmations, SMTP, CAPTCHA or Auth endpoint limits.

## Operator checklist — Supabase dashboard

Open the Supabase Dashboard and select **GoMarket-Staging**, checking the project reference in the URL is `xrkcbyohxnhbafqgrkfa`. Do not perform these checks in the production project.

1. **Authentication → URL Configuration**
   - Confirm the Site URL is the intended staging application URL.
   - Add the exact READY Vercel preview URL to the allowed redirect URLs if the signup/confirmation flow redirects there.
   - Prefer a narrowly scoped exact URL for this test. Avoid broad wildcards unless the application demonstrably needs them.
   - Check the redirect destination used by the app's signup and recovery code.
2. **Authentication → Sign In / Providers**
   - Confirm Email provider is enabled.
   - Confirm email confirmations are enabled for staging.
   - Review OTP / confirmation-link expiry; keep it at or below one hour unless there is a documented reason otherwise.
   - Do not enable phone auth just for this test; phone verification is currently optional.
3. **Authentication → Emails → SMTP Settings**
   - Check whether a custom SMTP provider is configured and whether test emails can be delivered.
   - If using Supabase's built-in email service, respect its low-volume testing limits; do not repeatedly retry signup after rate-limit errors.
   - Never paste SMTP passwords, API keys or full secret values into chat.
4. **Authentication → CAPTCHA**
   - Confirm the staging CAPTCHA integration is enabled and its configured provider/site key matches the staging Vercel Preview variable.
   - Do not copy production secrets into staging or expose secret keys.
5. **Authentication → Rate Limits**
   - Review signup, recovery, OTP and verification limits. Keep protective limits enabled; do not raise them just to make testing easier.
6. Save screenshots or a written checklist of setting names and pass/fail only. Redact secrets and personal email addresses.

## Operator checklist — Vercel Preview access

1. Open Vercel team `go-market2` → project `go-market` → Settings → Deployment Protection.
2. Keep Preview SSO protection enabled as the default.
3. Give the two testers authorized, least-privilege Vercel access if appropriate, or create a narrowly scoped, temporary deployment share link with an expiry only after the project owner approves sharing it.
4. Do not disable SSO for all Preview deployments, do not change Production protection, and do not create a never-expiring bypass link.
5. Share only the latest READY integration preview URL, not a production URL.

## Two-account test entry criteria

Proceed only when all are true:

- [ ] Latest preview is READY and built from the current PR #200 head.
- [ ] Preview environment still targets `xrkcbyohxnhbafqgrkfa`.
- [ ] Seller and buyer testers can open the preview through approved access.
- [ ] Auth URL/redirect allowlist, email provider/confirmation, CAPTCHA and rate limits have been checked in the staging dashboard.
- [ ] Two separate test inboxes are available.

Then create Seller A and Buyer B through the normal signup UI, confirm each email, and verify profile rows are created by the Auth trigger. Never insert into `auth.users` or `profiles` with SQL. Never send passwords or confirmation links to the assistant.

## Not authorized by this checklist

This document does not authorize production changes, disabling deployment protection, broad access grants, schema changes, test account creation by SQL, paid plan upgrades, or production deployments.


## GitHub Actions native-build prerequisite — 2026-12-26

The Android and iOS workflows intentionally refuse to package a native app with placeholder or production backend credentials.

Before either staging native build can complete, add this repository Actions secret:

- **Name:** `GOMARKET_STAGING_SUPABASE_PUBLISHABLE_KEY`
- **Value:** the GoMarket-Staging Supabase **publishable** key only (project ref `xrkcbyohxnhbafqgrkfa`).
- **GitHub location:** [Repository Actions secrets](https://github.com/abdulkareem39582-dotcom/GoMarket/settings/secrets/actions).

Do not use a Supabase secret/service-role key, do not use the production project's key, and do not paste any key into chat or commit it to the repository. After saving the secret, rerun the Android and iOS workflows for the current integration head and confirm that the APK/simulator build steps and artifact upload complete. Until then, native build status is blocked by configuration, not a source-code or compiler failure.
