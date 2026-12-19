# GoMarket production release runbook

**Status:** Draft operational procedure. No production migration or deployment is authorized by this document.  
**Current release candidate:** PR #200, draft.  
**Staging project:** `xrkcbyohxnhbafqgrkfa`  
**Production project:** `rxfqmhcgdzcyqnaezxfp`

## 1. Release gates — all must pass before production changes

- [ ] Owner explicitly approves the exact PR head and production rollout window.
- [ ] PR #200 is reviewed and merged only after all code checks and required runtime QA pass.
- [ ] Two-account buyer/seller/admin QA passes on staging, including sender/receiver voice playback after reload.
- [ ] Physical Android/iOS device checks are recorded.
- [ ] Legal policy drafts are completed and approved by qualified Georgian counsel; operator identity, retention and provider disclosures are verified.
- [ ] Production backup/PITR status and restore procedure are confirmed.
- [ ] Rollback owner, incident contact, monitoring and support coverage are assigned.
- [ ] Production environment variables and Edge Function secrets are verified without exposing secret values.

**Never run the staging test plan against production. Never use real customer accounts for destructive QA.**

## 2. Mandatory schema and migration preflight

Production and staging have different migration histories. Do **not** blindly replay the entire repository migration folder and do not infer that a migration is missing solely because its version string differs.

Before applying each migration:
1. Compare its target tables, columns, indexes, constraints, policies, grants, triggers and function definitions with production.
2. Check the production migration ledger and identify equivalent migrations recorded under earlier version/name pairs.
3. Classify it as already present, equivalent under a different migration ID, required, or unsafe/needs redesign.
4. Take a fresh backup and record a before-state snapshot of the affected objects.
5. Apply only the approved migration set in dependency order.
6. Re-query effective grants and RLS policies; compare results with staging.
7. Run the smoke tests in section 5 before proceeding to the next group.

Known production/staging differences from the December 19, 2026 review:
- Staging has `public.conversations` and `public.messages` in `supabase_realtime`; production currently publishes `public.messages` but not `public.conversations`.
- Staging has the additional security/reconciliation tables `user_moderation_events`, `user_moderation_listing_snapshots` and `user_moderation_operation_locks`.
- Staging previously lacked `listing_promotions` and `saved_searches`; both have now been restored and their RLS policy definitions and authenticated table grants match production.
- Production still requires a reviewed rollout of the newer listing least-privilege/system-managed-field controls, shared-photo deletion guard, profile trust hardening, report rate limits, search improvements, Jobs employer attestation, admin evidence-read audit gate and associated moderation controls.

## 3. Database rollout groups

Apply only after the preflight in section 2 confirms the exact migration is not already represented in production.

### A. Core listing safety
- Listing system-managed fields and explicit seller-writable column grants.
- Listing core field constraints and five-photo limit.
- Server-side expiry/reactivation/renewal guard and suspended-account activation guard.
- Jobs employer-attestation database guard.

### B. Storage and seller trust
- Shared listing-photo reference guard and serialized deletion.
- Authenticated cleanup Edge Function using caller JWT and Storage RLS.
- Profile trust-flag/verification-column hardening.
- Seller-verification private bucket and owner/admin access controls.

### C. Search, saved searches and promotions
- Search filters/ranking before pagination.
- Saved-search table, own-row RLS, server-side ten-search limit and matching-listing notification trigger.
- Listing promotion table, public display-only column access, seller request policy and admin-only review policy.
- Confirm the saved-search notification trigger uses the existing `user_notifications` dedupe key/index.

### D. Reports and moderation
- Report-rate-limit ledger and reporter-bound triggers.
- Admin RPC membership checks, direct-write revocations and audit integrity.
- Audited chat-evidence read gate.
- Durable moderation operation locks/recovery and transition guards.
- Review Edge Function deployment only after matching database functions/policies are in place.

### E. Realtime and notifications
- Add `public.conversations` to `supabase_realtime` only after confirming the production inbox depends on conversation-created events.
- Verify `messages`, `conversations` and `user_notifications` publication and RLS behavior.
- Confirm publication changes do not expose private rows to unauthorized clients.

## 4. Edge Function rollout order

For each function, compare source, secrets, JWT verification setting and current deployed version before rollout.

1. Apply and verify the database objects/policies the function depends on.
2. Deploy the matching function version to production only after explicit approval.
3. Confirm JWT verification and caller identity checks.
4. Test allowed owner/admin path and denied unrelated-user path using disposable test accounts.
5. Check logs for errors and confirm no service-role key is exposed to the browser.
6. Record deployed function version and rollback instructions.

Functions requiring coordinated review include `cleanup-listing-photos` and `moderate-user`. Do not deploy a function from staging merely because its staging version is active.

## 5. Post-migration smoke tests

- [ ] Anonymous visitor can browse only public active, unexpired listings and currently active promotion badges.
- [ ] Seller can create/update/delete only their own listing and cannot write system-managed fields.
- [ ] Seller can attach no more than five allowed photos; deleting a shared photo reference does not remove the still-used object.
- [ ] Buyer can create/read/delete only their own favourites and saved searches.
- [ ] A matching new listing produces a deduplicated saved-search notification.
- [ ] Seller can request promotion only for their own active listing; only admins can approve/reject.
- [ ] Jobs without valid employer attestation are rejected by the database.
- [ ] Search filters, sort and pagination operate server-side and exclude expired/inactive listings.
- [ ] Reports are reporter-bound and rate-limited.
- [ ] Non-admin cannot invoke moderation actions or read admin audit/chat evidence.
- [ ] Conversation creation appears in the inbox via Realtime; unrelated users cannot read the conversation.
- [ ] Sender and receiver can both play the same voice note after refresh on separate accounts/devices.
- [ ] Production Auth, CAPTCHA, email confirmation and password recovery work after rollout.

## 6. Rollback and monitoring

- [ ] Keep the previous production deployment available for Vercel rollback.
- [ ] Record every database migration and function deployment in the release log.
- [ ] Prefer forward-fix migrations for schema changes; do not drop tables/columns or reverse data migrations without a reviewed recovery plan.
- [ ] If a security regression appears, disable the affected feature or revert the application deployment while preserving evidence and audit records.
- [ ] Monitor authentication errors, listing write failures, Storage denials, chat/Realtime delivery, report volume, Edge Function errors and Vercel runtime errors.
- [ ] Verify backups and restore readiness; a successful backup job is not a restore test.
- [ ] Keep a named person responsible for the report queue, user support, incident triage and rollback decision.

## 7. Known plan limitation

Supabase leaked-password protection is unavailable on the current Free plan and requires a Pro plan. Keep this explicitly documented in the release risk register; do not claim it is enabled.
