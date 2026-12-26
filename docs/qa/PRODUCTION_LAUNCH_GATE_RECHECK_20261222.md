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


## Production migration reconciliation — December 22, 2026 (read-only)

### Ledger and live-object facts

- Production migration ledger still ends at `20261213102233` (49 entries). Staging ledger has 66 entries and begins with a staging baseline at `20261203014546`. There are no shared version IDs between the ledgers. This is a history divergence, not a normal forward-only migration situation.
- Production already has a constraint named `listings_photo_count_max`, but its live definition is `CHECK (cardinality(photo_urls) <= 10)`. The staging/current target is 5. The migration `20261219011941_enforce_five_listing_photos.sql` drops the existing constraint and adds/validates a <=5 check; it must be treated as a deliberate constraint replacement after a fresh row audit, not as a simple missing-object addition.
- Production has only the old 10-argument `search_public_listings` RPC; it does not have `search_public_listings_v2`. The current integration frontend must not be promoted before the exact v2 signature and access tests are deployed.
- Production has four conversations and 24 messages in the latest read-only count. Conversation Realtime publication and sender read-receipt insert guard remain staging-only; validate actual client behavior and data semantics before enabling.
- Production already has listing expiry refresh triggers, so do not treat the trigger name alone as evidence that the newer system-managed expiry logic is installed. The live function definition and trigger behavior must be compared before replacing it.
- Production still has the legacy profile INSERT policy and authenticated INSERT/DELETE table grants; the matching staging state has only anon SELECT table grant and the public SELECT plus authenticated owner UPDATE policies. Profile migration is a high-priority candidate but requires a production-specific reviewed migration and post-change effective-grant checks.

### Candidate rollout groups — NOT APPROVED / NOT READY TO APPLY

These groups are a planning order only. They are not a ready-to-run migration bundle and must be re-derived from production's actual catalog immediately before execution.

1. **Identity and profile trust:** reconcile the current profile migration against production's actual column list, grants, Auth trigger function, existing profile trust guard, and email/phone sync behavior. Check existing rows against Auth state and preserve public seller profile SELECT. This closes forged trust-flag insertion.
2. **Moderation foundation and admin authority:** first establish the exact moderation tables/columns, audit schema, admin RPC signatures, and lock/recovery prerequisites. Then revoke direct browser writes only after all frontend callers have moved to and tested the RPCs. Preserve existing six audit records. Apply audited chat-evidence policies only after the report-to-audit RPC path is verified end-to-end.
3. **Listing ownership and lifecycle:** compare all current listing triggers/functions and column/table grants; then enforce system-managed identity/timestamps/expiry and suspended-account/moderation activation guards. Do not overwrite the production expiry function without checking its existing semantics and scheduled jobs.
4. **Listing input constraints and Jobs:** run fresh compatibility queries for title, description, city, category, price, condition, status and Jobs attestation. Validate existing data; add strict constraints only after zero violations or owner-approved remediation. Replace the <=10 photo constraint with <=5 only after confirming no listing exceeds five photos at execution time.
5. **Photo reference integrity:** deploy the listing-photo path parser, isolated SECURITY DEFINER guard schema, reference-change trigger, legacy raw-path reference check, and Storage DELETE policy as one coordinated database change. Deploy and test the matching `cleanup-listing-photos` Edge Function only after its exact code, auth, idempotency and failure behavior are reviewed. Never apply the Storage policy without the guard function and never deploy cleanup without the guard.
6. **Reports and chat:** establish message-level report schema/policies before report rate limiting; validate existing reports and trigger compatibility. Then add sender read-receipt protection and conversation Realtime publication after checking current message grants, policies, subscriptions and duplicate event behavior.
7. **Search:** add/replace the precise search RPC only after its full SQL and indexes are reviewed against production data volume, category metadata and RLS. Keep the old RPC available until the new client and RPC pass anonymous/authenticated tests; deploy client usage only after v2 exists.
8. **Edge functions and cleanup:** upgrade `moderate-user` from production v2 to the reviewed v3 only after its required moderation schema/RPCs/locks are present and the function's compensation/recovery behavior is tested. Deploy cleanup function in the same release window as the photo guard. Verify JWT remains enabled.

### Mandatory gates before any production execution

- Obtain a verified PostgreSQL logical backup and separately verified Storage object backup; record locations, checksums, timestamps, and access controls. Perform a restore test in an isolated project. No verified backups currently exist.
- Resolve migration-history divergence without inserting fake ledger rows or replaying the staging ledger wholesale. Build a reviewed production-specific migration set with unique versions and exact SQL diffs; document which existing objects are retained, replaced, or intentionally skipped.
- Re-run preflight data checks and effective privilege/RLS checks on production immediately before the approved change window.
- Apply and test on a production-like clone first. Verify rollback/forward-recovery steps for non-transactional external changes (Edge Functions, Storage policies, publication changes) separately.
- Obtain explicit owner approval for the exact commit, SQL bundle, Edge Function versions, backup artifacts, deployment target, and timing. No approval is implied by this planning work.

No production SQL, Storage policy, Edge Function, Auth setting, or deployment was changed during this reconciliation.


### Listing column-grant hardening follow-up — December 22, 2026

- A second live privilege comparison found that production retained authenticated column-level INSERT grants on `status`, `id`, `created_at`, `updated_at`, and `expires_at`, and UPDATE grants on `user_id`, `id`, `created_at`, and `updated_at` (alongside ordinary seller fields). These survive a table-level REVOKE. The earlier `20261219010906_listing_system_managed_fields.sql` does not clear every legacy column grant before re-granting its allowlist.
- Staging's effective allowlist has no authenticated INSERT on system-managed fields or `status`, and no UPDATE on `user_id`, `id`, `created_at`, or `updated_at`.
- Added follow-up migration `20261222110000_reconcile_listing_column_write_grants.sql` on the integration branch. It revokes table-level INSERT/UPDATE and all existing column-level INSERT/UPDATE grants for PUBLIC/anon/authenticated, then restores only the intended authenticated seller INSERT and UPDATE column lists. It does not change SELECT grants or RLS policies.
- Applied this follow-up migration to the staging project only. Post-apply catalog checks confirmed: no table-level INSERT/UPDATE grants for PUBLIC/anon/authenticated; authenticated INSERT is limited to `user_id,title,price,currency,city,category,condition,description,photo_urls,details`; authenticated UPDATE is limited to `title,price,city,category,condition,description,photo_urls,status,details,expires_at,currency`. The forbidden system-managed INSERT and UPDATE grants are absent.
- This is staging catalog verification, not two-account runtime testing. Production remains unchanged and still requires this grant reconciliation as part of its separately reviewed rollout.


## Admin moderation and audit-path verification — December 23, 2026 (read-only)

### Live production versus staging

Fresh catalog queries against both projects confirmed:

| Control | Production | Staging |
|---|---|---|
| Existing admin audit rows | 6 | 0 |
| Direct authenticated INSERT policy on `admin_audit_logs` | Present | Absent |
| Authenticated UPDATE policies on user/listing reports | 2 | 0 |
| `user_moderation_events` | Missing | Present |
| `user_moderation_operation_locks` | Missing | Present |
| Append-only audit trigger | Missing | Present |

Production's direct audit INSERT policy checks that the caller is an admin and that `admin_id = auth.uid()`, but it still permits browser-side audit-row creation. Production report UPDATE policies similarly allow admins to change report status directly. These are not just missing audit metadata: the direct paths bypass the intended atomic RPC workflow.

Staging has the expected event and lock tables, admin-only read policies, no direct browser audit/report update policies, and an append-only audit trigger. Staging catalog ACLs show:
- `apply_user_moderation`, lock acquisition/release and reconciliation service functions are executable by `service_role`, not `authenticated`.
- The unlocked moderation implementation is owned by postgres and has no API-role execute grant.
- Admin report/evidence RPCs are executable by `authenticated`; each inspected function derives the acting admin from `auth.uid()` and checks membership in `admin_users`.
- Staging has no current moderation events or lock rows in the queried snapshot. Its zero audit-row count is expected for the staging environment and is not a reason to copy or fabricate audit history.

### Moderation function and Edge Function dependency chain

Source review of the integration candidate confirms the intended dependency chain:

1. `20261210000000_seller_trust_moderation.sql` establishes moderation event/snapshot tables, constraints, append-only guards, suspended-listing activation guard and the initial transactional state transition. It writes the admin audit row in the same DB transaction.
2. `20261211000000_moderation_operation_lock.sql` introduces the durable per-target lock, renames the original transition to the private/unlocked implementation, and exposes a service-role-only wrapper requiring a matching active lock.
3. `20261212000000_expired_suspension_recovery.sql` updates the unlocked transition to preserve unresolved listing snapshots when an expired suspension is followed by a new suspension or ban.
4. `20261213000000_moderation_lock_recovery.sql` adds the `reconciling` lock state and audited recovery RPCs. Recovery is only safe after an operator verifies the original Edge Function request has stopped.
5. `20261213120000_admin_audit_reconciliation_action.sql` allows the `moderation_lock_reconciled` audit action.
6. `20261214200000_atomic_admin_moderation_decisions.sql`, `20261214203000_admin_moderation_write_privileges.sql`, `20261214210000_admin_moderation_privilege_followup.sql`, and `20261214213000_admin_moderation_transition_guards.sql` establish admin-checked report/risk/verification/support RPCs, remove direct browser write privileges (including residual column grants), and constrain report transitions.
7. `20261219012443_gate_admin_chat_evidence_reads_by_audit.sql` makes admin chat-evidence reads depend on a recent matching `report_evidence_viewed` audit record. `20261219151000_add_message_level_user_reports.sql` adds optional message-level report targeting and a participant/sender ownership check.

The reviewed `moderate-user` Edge Function verifies the supplied JWT through Supabase Auth, derives the caller ID from the verified user, checks `admin_users`, validates target/action/duration UUID inputs, and calls the service-role-only lock and moderation RPCs. It applies the Supabase Auth ban first, then commits the database transition; ambiguous outcomes retain a durable lock for reconciliation rather than blindly undoing a potentially committed operation. The reconciliation path rechecks Auth state against database state and records an audit event before clearing the lock. Source review is not runtime proof.

### Important rollout and verification cautions

- The migration files are dependent and must be treated as a single ordered feature chain. Do not cherry-pick the privilege revocation or evidence-read policy ahead of the RPCs and frontend caller migration.
- The production migration ledger has none of these staging migration versions, and production lacks the event/lock tables. A production-specific migration bundle must be assembled against the live production schema; do not replay the staging directory wholesale.
- Preserve all six existing production audit rows. Do not drop/recreate the audit table, truncate it, or replace its history.
- Before production rollout, inspect the exact live audit action constraint and table/column grants, confirm all frontend moderation/report callers use the reviewed RPCs, then test non-admin denial, admin success, direct table-write denial, evidence audit-before-read, idempotent retries, concurrent lock acquisition, Auth compensation and recovery.
- The migration chain's database functions and Edge Function must be deployed in a coordinated order. The production Edge Function is still v2 while staging has v3; deploying v3 before its complete schema/RPC prerequisites would break moderation.
- No production SQL, data, Storage, Auth setting, Edge Function, merge or deployment was changed during this audit.

**Status:** Production moderation/audit path remains a P0 launch blocker. Staging catalog-level controls are present, but no two-admin/two-account runtime acceptance test has been completed.


### Admin frontend caller-path verification — December 23, 2026

A source-level call-site audit of `src/AdminDashboard.jsx`, `src/SupportCenter.jsx` and `src/Messages.jsx` found:

- Report status changes call `admin_update_user_report` and `admin_update_listing_report`; no direct report UPDATE call was found in the inspected admin component.
- Risk-flag decisions, seller-verification decisions/document-path clearing, listing moderation, support-ticket replies/status changes and user-warning records call their corresponding admin RPCs.
- The chat-evidence UI calls `admin_record_report_evidence_view` first. If that RPC fails, it returns without fetching or displaying conversation/message content. Only after the audit call succeeds does it query `conversations` and `messages`.
- Direct support-ticket INSERT in `SupportCenter.jsx` is the intended customer submission path; admin response operations use the admin RPC.
- User report INSERT in `Messages.jsx` is the intended reporter submission path and is constrained by RLS. No direct admin report UPDATE was found in these inspected files.

This is source-level caller verification only. It does not prove the live preview is connected to the expected staging project for every session, that the RPCs work with real admin/non-admin sessions, or that every alternate/admin client path is covered. Runtime permission tests remain required.

### Backup capability recheck — December 23, 2026

The connected Supabase toolset exposes project restore and read-only SQL/catalog operations, but no PostgreSQL logical export/backup action and no Storage-object export/backup action. A project restore action is not a substitute for a known-good, independently verified pre-change backup. No backup was created, and no production changes are authorized by this audit. The backup gate remains BLOCKED until a supported export route and separate Storage backup are arranged and a restore test is completed.


### Backup destination and Storage inventory recheck — December 23, 2026

The production project is PostgreSQL 17.12.0.002 and ACTIVE_HEALTHY. A read-only Storage metadata query found four buckets:

| Bucket | Visibility | Objects | Metadata-reported bytes |
|---|---|---:|---:|
| `chat-audio` | Private | 18 | 17,795,546 |
| `chat-photos` | Private | 0 | 0 |
| `listing-photos` | Public | 12 | 1,922,139 |
| `seller-verification` | Private | 0 | 0 |

The current snapshot therefore contains 30 objects totalling about 19.7 MB by Storage metadata. The private chat-audio files are user communications and must be treated as sensitive. The seller-verification bucket is empty in this snapshot, but its contents must be included in future backups if they appear.

The GitHub repository is currently **public**. Consequently, GitHub Actions artifacts or files committed to this repository are not an acceptable destination for unencrypted database or Storage backups. Do not put raw backup files, service-role keys, database connection strings, S3 credentials, or encryption keys in the repository, issues, logs, or public artifacts. Encryption before any external transfer is mandatory, and the encryption key must be stored separately from the backup.

Supabase's documented free-tier approach is manual logical database export with the CLI. The CLI dump excludes managed `auth`, `storage`, and extension schemas; it also excludes data and custom roles by default, so role, schema, and data dumps must be handled separately. Storage objects require their own export: the current CLI provides remote recursive storage copy, and Supabase also documents S3-compatible tools. A database dump alone is not a complete backup.

A connected Dropbox destination is not currently available. A Dropbox connection suggestion was surfaced as a possible private off-site destination; it must be explicitly connected and its file-upload capability/permissions verified before it can be used. Do not upload private user data until the destination's access controls and encryption-at-rest/client-side encryption strategy are verified.

**Backup gate remains BLOCKED:** no DB dump, object download, encrypted archive, upload, or restore test has been performed. The next implementation should use a private off-site destination and client-side encryption, with a manual trigger only after secrets are configured. After export, verify archive checksums, object counts/bytes and a restore into an isolated staging target before any production migration.


### Follow-up verification — December 23, 2026

**Dropbox connection and export boundary:** The user's Dropbox connection is now active and the connected identity check succeeded. A root listing returned no visible entries. The available Dropbox upload action accepts an existing ChatGPT conversation attachment; it does not accept a file generated directly by a Supabase export process. Supabase's connected actions still expose SQL/catalog inspection but no binary database dump or Storage-object download. Therefore, the connection is confirmed, but it is not yet a working export pipeline. No Dropbox folders or files were created, and no backup was uploaded. The earlier statement that Dropbox was not connected is superseded by this follow-up.

**Fresh production ACL checks:** Read-only catalog queries on production reconfirmed:
- public.listings has RLS enabled, but authenticated has table-level INSERT and UPDATE privileges plus column-level INSERT grants for id, user_id, status, created_at, updated_at and expires_at, and UPDATE grants for id, user_id, created_at and updated_at (in addition to normal listing fields). This is a P0 system-field ownership/integrity blocker. The narrower column grant reconciliation has been applied to staging only; production remains unchanged.
- public.profiles still has authenticated column-level INSERT grants including id, email_verified, identity_verified, and phone_verified (alongside ordinary profile fields). Authenticated UPDATE grants are limited to ordinary profile fields in the catalog result, but the INSERT grants plus the existing browser INSERT path mean trust flags must be protected by the reviewed Auth-trigger profile creation flow. The production profile trust hardening migration remains unapplied.
- These are privilege-catalog findings, not proof that every attempted write succeeds; RLS and triggers remain additional enforcement layers. Nevertheless, the broad grants must be removed in the coordinated, reviewed production migration.

**Dependency override experiment:** A scoped package.json override experiment was committed as 9da1359076669915be8d1cfc38fc6f072421fea9. The subsequent clean CI install failed for web, Android and CI workflows, so the unvalidated override was reverted in cb963f31845a399cad27242c0da3f19ab1bf149d. On the reverted commit, dependency installation succeeded and the 497 regression tests passed; CI then failed at npm audit with 9 high and 2 moderate findings. Web and Android builds were still running at the last poll and iOS was queued. No dependency fix is claimed. Do not use npm audit fix --force; its proposed Capacitor downgrades are breaking.

No production database, Storage, Auth settings, Edge Function, merge, or deployment was changed during this follow-up.
