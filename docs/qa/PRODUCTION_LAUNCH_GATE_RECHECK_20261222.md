# GoMarket production launch-gate recheck — 22 December 2026

Scope: read-only recheck of the current integration candidate, production/staging catalogs, and deployment/CI state. No production data, schema, settings, Edge Functions, merge, or production deployment was changed.

## GitHub and Vercel

- PR #200 is OPEN, DRAFT, and unmerged; head branch `integration/a11y-profile-message-security`, base `main`.
- Verified PR head: `ae66e537b9896c9095a093f3d2e3bbe7d75aefcf`.
- Integration preview deployment is READY and built from that exact SHA: [go-market-bf8tdbk9y-go-market2.vercel.app](https://go-market-bf8tdbk9y-go-market2.vercel.app).
- Workflow run results for that SHA: web build PASS; Android debug build PASS; GoMarket CI FAIL only at `Check dependency vulnerabilities`; iOS simulator job remains QUEUED.
- Production Vercel runtime error aggregation returned no errors for the preceding 24-hour window. This is not a substitute for acceptance testing.

## Production listing data compatibility

A fresh read-only query of the five production listings returned:

| Check | Violations |
|---|---:|
| Title trimmed length 3–80 | 0 |
| Description over 500 characters | 0 |
| City outside current allowed list | 0 |
| Category outside current allowed list | 0 |
| More than five photos | 0 |

The production `listings` table currently has a legacy photo-count constraint allowing up to 10 photos; staging has the intended maximum of 5. The production data is compatible with the five-photo limit at this snapshot, but the constraint is not yet enforced in production.

Both environments have the `listings_refresh_expiry` trigger. The expiry reactivation behavior is therefore not missing; it was verified directly from `pg_trigger`.

## Confirmed production security gaps

### Listing-photo deletion

Production Storage policy `Users delete photos in their own folder` allows a user to delete any object in their own listing-photo folder. It does not check whether another listing still references the object.

Staging has replaced it with `Users delete unreferenced listing photos in their own folder`, which calls `listing_photo_guard.can_delete_unreferenced_listing_photo`. The integration candidate's guard serializes deletion and listing-reference changes with an advisory lock and checks legacy paths in listing JSON. This must be reconciled together with the `cleanup-listing-photos` Edge Function; production currently has no such function, while staging has active v3.

### Admin audit and report writes

Production currently has these RLS policies:
- `Admins can create moderation audit logs` — authenticated INSERT on `admin_audit_logs`.
- `Admins can update user reports` — authenticated UPDATE on `user_reports`.
- `Admins can update listing reports` — authenticated UPDATE on `listing_reports`.
- Admin SELECT policies on conversations/messages do not require a preceding audited evidence-access event.

This means an admin can create a `report_evidence_viewed` audit row directly rather than through the intended admin RPC, and can update report status outside the atomic audit-writing RPC. Staging/integration candidates revoke direct browser writes and route actions through admin-checked SECURITY DEFINER functions. The evidence-read policy then requires the matching audit event.

Production has six existing admin audit records. Any reconciliation must preserve them.

### Other observed deployment differences

- Production `moderate-user` Edge Function is active at v2; staging is active at v3.
- Production lacks `cleanup-listing-photos`; staging has active v3.
- Production has 22 public tables, including the core moderation/report tables, but is missing several moderation model columns/tables/RPCs compared with staging as recorded in the full parity audit.
- Production and staging migration ledgers have zero common migration version IDs. Do not replay the staging migration directory wholesale or fabricate migration-history entries.

## Migration review notes

The following integration migrations were inspected at source level:
- Listing photo reference guard, helper isolation, and legacy-path retention.
- Five-photo constraint.
- Listing system-managed fields and expiry triggers.
- Report rate limiting.
- Listing core-field validation.
- Atomic admin moderation RPCs, direct-write privilege revocation, transition guards, and audited chat-evidence read policy.
- Conversation Realtime publication.

The five production listings currently pass the candidate title, description, city, category and five-photo data checks. This is a data-compatibility snapshot, not permission to apply migrations. The admin and photo-policy gaps are genuine launch blockers.

## Release decision

**NOT READY for production release.**

Remaining P0 gates:
1. Create and verify a recoverable database backup and a separate Storage-object backup. Current available connected tools do not provide a backup/export action; do not claim a backup exists.
2. Produce a production-specific migration bundle from actual object diffs, not a blind replay of staging migrations.
3. Test the bundle and Edge Function pair on a production-like clone/staging, including two-account Storage tests and admin/non-admin direct API tests.
4. Verify dependency remediation without using `npm audit fix --force` or downgrading Capacitor.
5. Complete iOS workflow and manual buyer/seller/admin acceptance testing.
6. Obtain explicit owner approval before any production database change, merge, or production deployment.

No production changes were made during this recheck.

## Additional profile-trust recheck

A fresh comparison of `profiles` privileges and `auth.users` triggers confirms another production blocker:

- Production grants authenticated users INSERT on every profile column, including `email_verified`, `phone_verified`, and `identity_verified`; the own-row INSERT policy only checks that `id = auth.uid()`.
- Production has the Auth user-created profile trigger and phone-verification sync trigger, but lacks the email-confirmation sync trigger.
- Staging has removed authenticated profile INSERT privileges and the INSERT policy, retaining owner-scoped UPDATE only. It also has `sync_profile_email_verification` on `auth.users.email_confirmed_at`.
- Both environments have profile UPDATE guards, but an UPDATE guard does not prevent a user from supplying trust flags on INSERT when the INSERT grant/policy permits it.

This means a new production user can attempt to create their own profile with forged trust flags through direct API calls. The profile hardening migration must revoke existing table-level **and column-level** browser INSERT grants, remove the browser INSERT policy, and ensure the trusted Auth trigger creates the profile. Production profile email-verification synchronization must also be reconciled. No production changes were made.


## Follow-up verification — December 22, 2026

- Rechecked the profile trust migration `20261215120000_profile_trust_flag_hardening_current_main.sql`. It revokes table-level privileges and iterates through column-level grants before restoring only public profile SELECT columns and limited authenticated UPDATE columns. It removes the browser INSERT policy, reinstalls the trusted Auth profile-creation trigger, and synchronizes email/phone verification from Auth.
- Staging migration ledger confirms `20261214205402_profile_trust_flag_hardening_current_main` is applied. Live staging catalog confirms no authenticated profile INSERT policy and no authenticated table-level INSERT/UPDATE/DELETE grants; anon retains SELECT only. The three expected Auth triggers are installed.
- Production still has the old own-row profile INSERT policy and authenticated table-level INSERT and DELETE grants (plus SELECT). The profile trust migration has not been applied to production. This remains a P0 production security blocker; do not assume that merely removing a policy is enough without revoking table- and column-level grants.
- Latest PR #200 remains open, draft, unmerged. Current checked head: `865643e64f1ff061b00d122bc47f1c9f394cc8dc`. For that head: 497/497 Node regression tests passed; GoMarket build passed; Android debug build passed; iOS simulator workflow remains queued. GoMarket CI failed only at `npm audit` after tests passed.
- The audit failure reports 7 high and 3 moderate advisories in development/native tooling. `plist@3.1.1` is constrained by Capacitor CLI/native-run dependency ranges `^3.1.0`; npm's force recommendation would downgrade Capacitor CLI to an incompatible major. The `css-what@6.2.2` issue is pulled through `@capacitor/assets@4.0.0 -> node-html-parser@5.4.2 -> css-select@4.3.0`, whose declared range is `^6.0.1`; the patched css-what 8.1.0 is outside that range. No dependency override or lockfile edit was made because compatibility and native builds have not yet been proven. Never use `npm audit fix --force` here.
- No production database, Auth setting, Edge Function, deployment, merge, or dependency files were changed during this follow-up.
