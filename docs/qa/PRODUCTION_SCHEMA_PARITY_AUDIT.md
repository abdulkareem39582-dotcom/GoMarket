# GoMarket production schema-parity audit

**Audit date:** 2026-12-19  
**Scope:** Read-only comparison of the staging and production Supabase databases.  
**Status:** Production release blocked. No production data, schema, migrations, Edge Functions or deployment were changed during this audit.

## Executive finding

### Current production release blockers

| Priority | Production gap | Required reconciliation |
|---|---|---|
| Critical | Moderation v2 Edge Function and schema lack durable operation locks, event history, listing snapshots and recovery state | Reconcile moderation tables/functions and deploy the reviewed v3 function as one tested unit |
| Critical | Admin chat-evidence policies allow reads without an evidence-view audit; audit log is not append-only | Gate conversation/message reads on a matching audit RPC and restore immutable audit-log protections |
| Critical | Profile INSERT is still allowed for authenticated users, including trust flags; email-confirmation sync trigger is missing | Revoke browser INSERT, retain Auth-trigger creation, add email sync trigger |
| Critical | Listing-photo DELETE policy does not protect referenced photos; guard schema/trigger and cleanup function are missing | Deploy the listing-photo reference guard, Storage policy and cleanup Edge Function together |
| High | Production has broad authenticated admin table grants and legacy direct-write policies | Reconcile to staging's allowlist-checked admin RPC-only model |
| High | Message-level report column/policy/index and sender read-receipt guard are missing | Reconcile report schema and read-receipt protection, then run two-account tests |
| High | `conversations` is not in production Realtime; `search_public_listings_v2` and report rate limiting are absent | Apply reviewed schema/RPC/Realtime changes after clone testing |
| High | Jobs employer-attestation trigger and listing system-managed field restrictions are missing | Reconcile triggers and column privileges, then verify seller/admin workflows |
| Medium | Migration ledgers have 66 staging vs 49 production versions with zero shared IDs | Perform schema-based migration reconciliation; never blindly replay or bulk-push |

The audit is read-only. The current production project has not been modified.

Staging and production do not share a migration ledger history:

| Environment | Recorded migrations | Latest recorded version |
|---|---:|---|
| Staging | 66 | `20261219163536` |
| Production | 49 | `20261213102233` |

The version sets returned by `supabase_migrations.schema_migrations` had **zero common version IDs**. A fresh `list_migrations` read confirmed the same 66-versus-49 split and the exact version names. Staging and production therefore cannot safely be reconciled by blindly applying the staging-only migration list or running an unrestricted `supabase db push`. Their schema histories must first be reconciled against the actual database catalogs.

## Critical object parity

| Check | Staging | Production | Release implication |
|---|---|---|---|
| `user_reports.message_id` column | Present | Missing | Message-specific reports cannot be deployed to production yet. |
| Unique reporter/message index | Present | Missing | Duplicate message reports are not prevented in production. |
| Message-specific report INSERT policy | Strict conversation/message/sender checks | Missing | Do not expose the message-report UI in production before the migration. |
| Message sender-supplied `read_at` INSERT guard | Present | Missing | Production can accept forged read-receipt values. |
| `messages` in Realtime publication | Present | Present | Base message Realtime publication is aligned. |
| `conversations` in Realtime publication | Present | Missing | Production inbox/unread Realtime behavior is not at staging parity. |
| Protected `admin_*` RPCs | 10 | 0 | Production lacks the current admin moderation RPC layer. |
| `admin_record_report_evidence_view` audit RPC | Present | Missing | Production does not have the current audited evidence-access workflow. |
| Jobs employer-attestation trigger | Present | Missing | Production lacks the current server-side employer guard. |
| Private report-rate-limit event table/function | Present | Missing | Production lacks the current server-side user/listing report throttle. |
| `search_public_listings_v2` | Present | Missing | Production still uses the older public listing search path. |
| Listing-report `harassment` reason constraint | Allowed | Not allowed | The new listing-report reason must not be enabled in production before the matching constraint migration. |
| Unblocked-conversation visibility policy | Present | Present | This policy is already present in both environments. |
| Anonymous listing INSERT | Denied | Denied | This baseline restriction is aligned. |

## Listing column privileges — high priority

A direct privilege check found these results:

| Authenticated role privilege | Staging | Production |
|---|---:|---:|
| INSERT `listings.id` | Denied | Allowed |
| INSERT `listings.created_at` | Denied | Allowed |
| INSERT `listings.updated_at` | Denied | Allowed |
| INSERT `listings.expires_at` | Denied | Allowed |
| UPDATE `listings.id` | Denied | Allowed |
| UPDATE `listings.created_at` | Denied | Allowed |
| UPDATE `listings.updated_at` | Denied | Allowed |
| UPDATE `listings.expires_at` | Allowed through the server-guarded renewal path | Allowed |

The staging migration `20261219010906_listing_system_managed_fields.sql` revokes table-wide INSERT/UPDATE and re-grants only seller-editable columns. It also keeps expiry changes behind server-side trigger logic and the SECURITY INVOKER renewal RPC. The current production grants are broader and must be reconciled before release. The expiry UPDATE privilege is intentionally retained for the guarded renewal path; it must not be removed without preserving renewal behavior.

## Relevant integration migrations to reconcile

These are examples of current integration migrations whose effects are absent or materially different in production. This is **not** an instruction to replay them in timestamp order; first reconcile the migration history and schema state.

- `20261215172548_message_read_receipt_insert_guard.sql`
- `20261216100000_jobs_employer_attestation_guard.sql`
- `20261219010906_listing_system_managed_fields.sql`
- `20261219011356_report_rate_limits.sql`
- `20261219033000_cleanup_report_rate_limit_events.sql`
- `20261219011535_rank_public_listing_search_before_pagination.sql`
- `20261219012443_gate_admin_chat_evidence_reads_by_audit.sql`
- `20261219150000_enforce_unblocked_conversation_visibility.sql`
- `20261219151000_add_message_level_user_reports.sql`
- `20261219153000_listings_least_privilege.sql`

Some policies and objects already exist in production under older migration names. Compare actual definitions, not just migration filenames. For example, the unblocked-conversation policy already exists in production, so its integration migration is intended to establish source-of-truth tracking and idempotent parity, not introduce a new product behavior.

## Safe release sequence

1. Take and verify a fresh production backup and export schema/catalog snapshots from both environments.
2. Generate a read-only schema diff for the relevant schemas, extensions, grants, RLS policies, triggers, functions, storage policies and Realtime publication membership.
3. Map each staging-only behavior to the production catalog. Distinguish genuinely missing objects from equivalent objects installed under older names.
4. Build a reviewed production reconciliation bundle with explicit preconditions and postconditions. Do not assume every staging migration is safe to replay.
5. Apply the bundle to a production-like clone first. Run the two-account RLS, storage ownership, message-report, read-receipt, admin/non-admin, Jobs attestation, report-rate-limit and search acceptance tests.
6. Confirm rollback/restore steps and obtain explicit production-change approval.
7. Only then apply approved production changes and deploy the matching frontend/Edge Function versions. Verify the live catalog again immediately afterward.

## Guardrails

- Do not run `supabase db push`, bulk replay staging migrations, or apply a migration directly to production as a shortcut.
- Do not deploy frontend features that depend on missing production columns, policies, RPCs, Realtime publication or constraints before their approved schema rollout.
- Keep service-role credentials server-side only.
- Keep admin evidence reads behind the audit RPC and RLS gate.
- Keep the production environment unchanged until the owner explicitly approves the release step.

**Audit conclusion:** Staging has advanced substantially, but production is not schema-parity ready. The migration-history divergence plus the specific privilege, admin, chat, Jobs, report-throttling and search gaps make production rollout a controlled reconciliation project, not a routine deployment.


## Verification script

The read-only script `supabase/verify-production-schema-parity.readonly.sql` was executed against both connected projects after it was added. It reproduced the matrix above and returned the same migration counts/latest versions. It also confirmed the exact listing column privileges:
- Staging denies authenticated INSERT/UPDATE on `id`, `created_at`, and `updated_at`; INSERT on `expires_at` is denied. UPDATE on `expires_at` remains available for the server-guarded renewal path.
- Production currently allows authenticated INSERT/UPDATE on all four of those system-managed columns.

The script contains only catalog and information-schema SELECTs. It did not mutate either database.


## Important controls already aligned in both environments

The same read-only checks also confirmed these areas are aligned:

- `chat-audio` and `chat-photos` are private buckets in both projects. Audio is limited to 10 MiB and permits WAV/WebM/OGG/MP4/MPEG; photos are limited to 5 MiB and permit JPEG/PNG/WebP.
- Both environments have matching Storage RLS policies: only unblocked conversation participants can read a conversation's audio/photos; uploads require the authenticated user's own folder and conversation participation; deletes are limited to the uploader's own folder.
- `user_contact_details` has matching policies: owners can manage their own row, while an unblocked conversation participant can read the other participant's contact row. The chat client additionally queries by the other participant's ID and validates the returned `user_id`.
- `seller_follows` has matching owner-controlled INSERT/DELETE and own-follows SELECT policies. Public follower counts use `get_seller_follower_count`, a SECURITY DEFINER aggregate function with an empty search_path that returns only a count, not follower identities.
- `messages` Realtime publication and the unblocked-conversation visibility policy are present in both projects.

These aligned controls do not offset the missing production objects in the critical parity matrix above.


### Other rate-limit controls already present in both projects

A read-only function-catalog comparison found these private SECURITY DEFINER enforcement functions in both staging and production, with browser roles denied direct EXECUTE:
- `enforce_message_rate_limit`
- `enforce_listing_rate_limit`
- `enforce_chat_attachment_upload_rate_limit`
- `enforce_saved_search_limit`
- `enforce_seller_verification_upload_rate_limit`

The missing item is specifically `private.enforce_report_rate_limit` and its `private.report_rate_limit_events` ledger. Do not interpret the report-throttle gap as evidence that every other rate limit is absent.


## Row-level security catalog audit

A second read-only catalog pass checked every ordinary table in the `public` schema in both environments.

- **All public ordinary tables returned by the catalog have RLS enabled** in both staging and production.
- The anonymous-role policies in both environments are limited to four named cases: SELECT active/unexpired listings, SELECT active promotions, SELECT public seller reviews, and INSERT a listing-view event for an active listing (excluding the signed-in owner's own listing).
- No anonymous policy was found on admin, conversation, message, contact, support, verification, moderation, or report tables.
- The staging-only `user_moderation_operation_locks` table has RLS enabled and no anon/authenticated table grants. The staging-only `user_moderation_listing_snapshots` table grants authenticated SELECT only, further restricted by its admin-only RLS policy. Both tables are absent from production's public-table catalog.

### Production has older direct admin write policies that staging deliberately does not use

The staging Admin Dashboard performs privileged moderation/report/support/verification changes through dedicated `admin_*` RPCs. The staging catalog has no direct authenticated UPDATE/INSERT policy on the following admin-controlled records. Production still has older direct authenticated admin write policies:

- `admin_audit_logs`: production allows direct authenticated INSERT when the caller is an admin; staging exposes SELECT only and uses audited server-side RPCs to write logs.
- `listing_reports`: production has a direct admin UPDATE policy; staging uses `admin_update_listing_report`.
- `user_reports`: production has a direct admin UPDATE policy; staging uses `admin_update_user_report`.
- `support_tickets`: production has a direct admin UPDATE policy; staging uses `admin_update_support_ticket`.
- `seller_verification_requests`: production has a direct admin UPDATE policy; staging uses `admin_review_seller_verification` and the separate document-clear RPC.
- `listings`: production has a direct admin UPDATE policy; staging routes moderation through `admin_moderate_listing`.

Production also has a direct authenticated profile INSERT policy and duplicate own-request SELECT policies for seller verification; staging has moved profile creation to its controlled flow and has one canonical own-request policy. These differences should be reconciled by reviewing the staging RPC and trigger behavior, not by blindly copying old production policies.

**Security recommendation:** prefer the staging least-privilege model in the production reconciliation bundle. Before removing legacy production policies, verify each UI workflow uses the corresponding RPC, compare RPC/Edge Function behavior and audit logging, and run admin/non-admin tests on a production-like clone. Do not modify production during this audit.


### Admin RPC and browser privilege verification

The ten staging `admin_*` RPCs were inspected from the live PostgreSQL function catalog. All ten:
- are `SECURITY DEFINER`;
- set an empty `search_path`;
- derive the acting user from `auth.uid()`;
- check membership in `public.admin_users` before changing data;
- are not executable by `anon`; and
- are executable by `authenticated`, with the in-function admin allowlist check providing the authorization boundary.

The repository's `tests/admin-moderation-rpc-contract.test.js` asserts these contracts and confirms that the dashboard uses the RPCs rather than inserting audit logs directly.

A separate table-grant comparison confirms the production browser-role grants are broader than staging:

| Authenticated table-level privilege | Staging | Production |
|---|---:|---:|
| INSERT/UPDATE/DELETE on `admin_audit_logs` | No | Yes |
| INSERT/UPDATE/DELETE on `user_reports` | No | Yes |
| INSERT/UPDATE/DELETE on `listing_reports` | No | Yes |
| UPDATE on `listing_risk_flags` | No | Yes |
| INSERT/UPDATE/DELETE on `seller_verification_requests` | No | Yes |

Staging restores only the narrow seller-facing column INSERT grants for verification requests and uses RPCs for all admin decisions. Production's broader grants remain constrained by its current RLS policies, but they provide unnecessary capability and depend on those legacy policies remaining correct. The approved reconciliation should remove these broad table-level grants and keep only the minimum user submission/read grants plus the protected RPC path. This is a production security hardening task; no grant or policy was changed during the audit.


## Edge Function deployment parity

The live Edge Function catalog was inspected in both projects:

| Function | Staging | Production |
|---|---|---|
| `moderate-user` | ACTIVE, version 3 | ACTIVE, version 2 |
| `cleanup-listing-photos` | ACTIVE, version 3 | **Not deployed** |

The deployed production `moderate-user` v2 is materially older than staging v3. Production v2 has no durable per-user operation lock, operation idempotency, lock recovery/reconciliation, or Auth/database compensation path. It applies the Supabase Auth ban and then writes the database moderation record; if that write fails, it can leave Auth and the moderation table inconsistent. Staging v3 adds operation IDs, a durable lock, idempotent retries, explicit reconciliation, verification of the resulting Auth ban state, and compensation/retention behavior for uncertain failures.

The repository contains source for both current functions:
- `supabase/functions/moderate-user/index.ts`
- `supabase/functions/cleanup-listing-photos/index.ts`

The current repository sources are not byte-identical to the currently deployed staging v3 sources: the branch includes additional explicit CORS origin allowlisting and known production alias handling. Before deploying the branch sources to staging, verify the preview origins that need to invoke them and configure the staging function's `APP_ORIGINS` environment variable if required. Do not replace the wildcard-CORS staging versions with allowlisted versions until preview and local development origins are tested.

The cleanup function is absent from production. It validates the signed-in user's ownership of photo paths, uses the user's JWT for Storage deletion so Storage RLS applies, and reports actually deleted versus retained paths. The absence means the production cleanup workflow is not at staging parity; test listing photo replacement/deletion and orphan cleanup before any production deployment.

**Release blocker:** do not deploy the production frontend version that expects these newer Edge Function behaviors until the matching function versions, database RPCs, environment variables, and two-account ownership/authorization tests are reconciled. No Edge Function was deployed or changed during this audit.


## Full public-column inventory comparison

A second read-only comparison enumerated every `information_schema.columns` row in the `public` schema and compared table/column names, types, nullability and defaults.

| | Staging | Production |
|---|---:|---:|
| Public columns | 185 | 157 |
| Staging-only columns | 28 | — |
| Production-only columns | — | 0 |
| Shared columns with a definition difference | 1 | 1 |

The 28 staging-only columns are:
- `user_reports.message_id` (message-specific report evidence);
- `user_moderation.current_event_id`;
- all 10 columns of `user_moderation_events` (operation/event history);
- all 8 columns of `user_moderation_listing_snapshots` (listing state captured during moderation); and
- all 8 columns of `user_moderation_operation_locks` (durable moderation operation locks/reconciliation state).

The one shared-column definition difference is `user_moderation.reason`: nullable in staging, NOT NULL in production. The current staging workflow permits an empty reason for restore/reconciliation events while requiring a reason for suspension/ban actions in the Edge Function; production's NOT NULL constraint is an older stricter shape.

No production-only public columns were found. This confirms the earlier finding that the production moderation schema is missing the entire event/snapshot/lock model, not merely one RPC or one Edge Function version. These columns and tables must be reconciled with a reviewed migration and tested on a production-like clone before any rollout.


## Supabase database-linter findings

The current Supabase Issues/Advisors checks completed for both projects at warning severity; neither returned a critical-severity finding.

### Security warnings reviewed

- `public.get_seller_follower_count(uuid)` is a public `SECURITY DEFINER` function executable by anon and authenticated. Its live definition uses an empty `search_path` and returns only `count(*)` from `seller_follows`; it exposes no follower identities or row contents. Public execution is currently required for anonymous visitors to see seller follower totals. Treat this as an intentional, narrowly scoped aggregate exception, keep the function body count-only, and add an explicit test for that contract.
- The ten staging `admin_*` SECURITY DEFINER RPCs are flagged because authenticated users can call their endpoints. This is intentional: each function checks `auth.uid()` against `admin_users` before it performs any privileged action; anon EXECUTE is revoked. The source-level contract tests cover the check, empty search path, and grants.
- Production has the additional `auth_leaked_password_protection` warning. This HaveIBeenPwned-backed feature is currently a Pro-only Supabase feature; it remains disabled to preserve the project's low-cost plan. Keep it listed as an accepted residual risk unless the owner chooses to upgrade.
- No other SECURITY DEFINER function was identified as publicly executable in these advisor results.

### Performance warnings reviewed

The linter reports multiple permissive policies on conversations, listings, listing promotions, messages and seller verification requests. Most are intentional layered access paths (public active listings, owner rows, conversation participants, and audited admin evidence). Staging also has a redundant duplicate own-request SELECT policy on `seller_verification_requests` (`Users can view own verification requests` and `Users can view their own seller verification requests`). Remove only the duplicate in a future versioned migration after confirming the canonical policy; no live policy was changed during this audit.

Production additionally reports a permissive `listings` UPDATE policy for admin moderation alongside the owner policy. Staging uses the protected `admin_moderate_listing` RPC instead, consistent with the least-privilege parity recommendation above.

Advisor remediation references:
- [SECURITY DEFINER functions executable by anon](https://supabase.com/docs/guides/database/database-linter?lint=0028_anon_security_definer_function_executable)
- [SECURITY DEFINER functions executable by authenticated](https://supabase.com/docs/guides/database/database-linter?lint=0029_authenticated_security_definer_function_executable)
- [Multiple permissive policies](https://supabase.com/docs/guides/database/database-linter?lint=0006_multiple_permissive_policies)
- [Leaked-password protection](https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection)


### Live staging non-admin RPC authorization test

A database-level test set a synthetic, non-admin UUID in the transaction-local Supabase JWT claim settings and confirmed that `auth.uid()` resolved to that UUID with role `authenticated`. It then called all ten `admin_*` RPCs with null arguments. Every function rejected the caller with SQLSTATE `42501` (insufficient privilege) before argument validation or any data mutation. The test would have raised an exception if any RPC returned or failed with a different SQLSTATE.

**Result:** 10/10 admin RPCs denied a signed-in non-admin identity. This is a live staging database authorization test, not only a source-code assertion. It does not replace the separate real admin/non-admin browser workflow test.


## Profile trust-field and email-verification parity

A focused live comparison of `profiles` found another production-only risk:

| Control | Staging | Production |
|---|---|---|
| Authenticated INSERT policy on `profiles` | None | `Users can insert their own profile` |
| Authenticated column INSERT privileges | None | All profile columns |
| Authenticated UPDATE of `phone_verified`, `email_verified`, `identity_verified` | Denied | Denied |
| Phone-verification insert guard | Present | Present |
| Trust-field UPDATE guard | Present | Present |
| `auth.users` email-confirmation sync trigger | Present | **Missing** |

Both environments create profiles through the `on_auth_user_created` trigger and `handle_new_user()` SECURITY DEFINER function. Staging has removed direct browser INSERT access, so clients cannot create a profile row or supply trust flags. Production still allows an authenticated user to INSERT every profile column under an own-row RLS policy. The phone guard rejects `phone_verified=true`, but the trust-field guard is UPDATE-only; it does not protect `email_verified` or `identity_verified` on INSERT. Normal signup usually creates the row first, but the remaining insert permission is an unnecessary trust-spoofing path if a profile row is absent.

Production is also missing the staging `sync_profile_email_verification` trigger on `auth.users.email_confirmed_at`. Its `email_verified` profile field is set at signup and can be refreshed incidentally by the phone-sync trigger, but phone auth is currently disabled; therefore email verification may not update in the production profile after the user confirms their email.

**Recommended production reconciliation:** remove the authenticated profile INSERT policy and all authenticated INSERT column/table grants (profile creation remains handled by the auth trigger); add the missing email-confirmation sync trigger; keep trust flags non-user-writable; and test signup, email confirmation, profile editing, and the verified-badge display on a production-like clone. Do not apply these production changes during this audit.


The staging fix is already represented by `supabase/migrations/20261215120000_profile_trust_flag_hardening_current_main.sql` and covered by `tests/profile-trust-flag-hardening.test.js`. The migration revokes all browser-role table privileges, restores only public profile SELECT and the four editable profile columns, removes the own-profile INSERT policy, and installs the email-confirmation sync trigger. This source is in the integration branch; the production catalog still lacks those changes.


## Storage bucket and object-policy parity

All four Storage buckets have matching settings in staging and production:

| Bucket | Visibility | Size limit | Allowed MIME types |
|---|---|---:|---|
| `listing-photos` | Public (listing imagery) | 5 MiB | JPEG, PNG, WebP |
| `chat-audio` | Private | 10 MiB | MPEG, WebM/Opus, OGG, WAV, MP4 |
| `chat-photos` | Private | 5 MiB | JPEG, PNG, WebP |
| `seller-verification` | Private | 5 MiB | JPEG, PNG, WebP, PDF |

The chat and seller-verification object policies match across both projects: chat files are readable only by unblocked conversation participants, uploads are constrained to the caller's own folder and conversation, and verification documents are private to the owner and authorized admins. Public listing-photo reads are intentional.

### Listing-photo deletion integrity is not aligned

Staging has:
- the `listing_photo_guard` schema;
- `can_delete_unreferenced_listing_photo`, a SECURITY DEFINER guard with empty search_path that verifies the caller owns the folder, serializes the delete with an advisory lock, and rejects deletion while the object is referenced by any listing photo URL/details;
- `guard_listing_photo_reference_changes` on listing INSERT/UPDATE, which verifies new referenced paths exist and uses the same advisory lock; and
- Storage DELETE policy `Users delete unreferenced listing photos in their own folder`.

Production has none of that guard schema/function/trigger and still uses the older `Users delete photos in their own folder` policy. A seller can therefore delete a photo object that remains referenced by a listing, leaving a broken public listing image. The production `cleanup-listing-photos` Edge Function is also absent, while staging has version 3.

**Release blocker:** reconcile the listing-photo guard schema, trigger, Storage policy and cleanup Edge Function together. Test deleting a photo that is still referenced by the same listing, a photo shared by two listings, an unreferenced own photo, and another user's photo. Do not apply only the Storage policy or only the Edge Function; the database trigger and object deletion guard must move together.


## Production runtime log review and optional feature gating

A read-only aggregate of the production Supabase Edge/API logs for the default last-24-hour window found:
- 18 POST requests to `/rest/v1/rpc/record_user_activity` returned 404. The RPC and `user_activity` table are absent from both staging and production.
- 1 GET request to `/rest/v1/service_payment_orders` returned 404. That table is absent from both environments.
- No other API/Edge request with a 4xx or 5xx status appeared in the aggregated log result.
- The corresponding OPTIONS preflight requests returned 200; these were not application successes.

The integration branch now includes `src/lib/feature-flags.js` and defaults three optional backend features to **off** unless explicitly enabled:
- `VITE_ENABLE_USER_ACTIVITY_TRACKING`
- `VITE_ENABLE_MARKETPLACE_TRANSACTIONS`
- `VITE_ENABLE_SERVICE_PAYMENT_ORDERS`

The app no longer calls `record_user_activity` unless the first flag is enabled. The admin dashboard no longer queries the three absent tables unless their respective flags are enabled. `.env.example` documents all flags as false. This removes known missing-endpoint requests without pretending the optional backend features are implemented. Enable a flag only after its versioned migration, RLS, and end-to-end tests exist in the target environment.

The Privacy Policy draft was corrected: first-party last-active tracking is currently disabled; provider technical logs may separately include request metadata such as IP address, user-agent, request time/path and approximate region. Exact retention and transfer disclosures remain a legal publication check.


## Report-rate-limit event retention

A further read-only cron catalog check found that both environments run a daily cleanup of the general `private.rate_limit_events` table, but neither had a cleanup job for `private.report_rate_limit_events`. The report trigger enforces a one-hour limit and deletes the current actor's events older than 24 hours on that actor's next report; without a scheduled job, inactive users' old rows could remain indefinitely.

The integration now adds `20261219033000_cleanup_report_rate_limit_events.sql`, which replaces a named cron job idempotently and removes report-rate-limit events older than two days once daily. A regression test checks the job name, schedule, bounded retention and duplicate-safe replacement. This is a versioned migration only; it has **not** been applied to staging or production. Add it to the controlled reconciliation bundle and verify the scheduled job after the approved environment migration.


## Staging admin RPC privilege review

The ten staging `admin_*` functions were inspected from PostgreSQL's function catalog and definitions. All ten are SECURITY DEFINER functions with an empty `search_path`; all deny direct EXECUTE to `anon`. Authenticated users have EXECUTE permission, but every function checks that `auth.uid()` is non-null and has a matching row in `public.admin_users` before performing an action. The protected functions also use row locks for the records they moderate/update and write admin audit-log entries for their privileged actions.

This catalog/definition review is not a substitute for runtime negative tests using an ordinary authenticated account. The two-account QA plan still requires proving a non-admin cannot call each protected RPC or read restricted evidence. Production currently has zero of these ten functions, so this staging review does not establish production readiness.


## Follow-up verification — staging admin RPCs

A second read-only catalog query checked all ten current `public.admin_*` functions individually. Every function:
- is SECURITY DEFINER with an empty `search_path`;
- denies EXECUTE to `anon`;
- allows EXECUTE to `authenticated`, while checking both `auth.uid()` and membership in `public.admin_users` inside the function;
- contains row-locking logic and writes to the admin audit log.

The repository test `tests/admin-moderation-rpc-contract.test.js` also checks the ten function definitions, grants/revokes, dashboard RPC usage, restricted direct table mutations, and that chat evidence is audited before its conversation/messages are fetched. This static test does not replace the required negative runtime test using a normal authenticated non-admin account. Production still has none of these ten functions.


## Staging-only follow-up — report-ledger cleanup

The versioned cleanup migration `20261219033000_cleanup_report_rate_limit_events.sql` has now been applied to **staging only** using the Supabase migration workflow. Supabase recorded the applied migration as `20261219163536` (`cleanup_report_rate_limit_events`). Read-only verification confirmed:
- the private report-rate-limit ledger table exists;
- the active cron job `gomarket-clean-report-rate-limit-events` exists;
- its schedule is `17 3 * * *` (daily at 03:17 UTC);
- it deletes only report-rate-limit events older than two days.

Production was not touched. This staging migration does not resolve the production migration-history divergence; it must still be included in the reviewed production reconciliation bundle.


## Read-receipt and admin-evidence policy definition comparison

A fresh read-only query compared the actual `public.messages` policies in staging and production:

- Staging's `Participants can send messages as themselves` INSERT policy requires `sender_id = auth.uid()`, `read_at IS NULL`, valid conversation participation, and no active block.
- Production's same-named INSERT policy checks sender identity, conversation participation and blocks, but **does not require `read_at IS NULL`**. A sender can therefore attempt to insert a message already marked Seen.
- Both environments have a recipient-only UPDATE policy that requires the actor not to be the sender and the resulting `read_at` to be non-null. The missing INSERT guard is still a real production gap.
- Staging's admin conversation/message evidence SELECT policies require a recent `report_evidence_viewed` audit row for the current admin and matching report/conversation. Production's older `Admins can review reported chat evidence` policy checks admin membership only and does not require that audit record.

The current typing indicator uses Realtime Presence/Broadcast rather than database rows. Source review confirms it stops on composer blur, text/photo send, voice send, and conversation-channel cleanup. Device-level presence testing remains pending.


## Follow-up — production report-table grants and RLS

A read-only catalog comparison found that staging revokes direct authenticated table-level INSERT/UPDATE/DELETE on `user_reports`, `listing_reports`, and `admin_audit_logs`, while production still grants those table privileges to `authenticated`. Production RLS currently narrows the effective paths:
- Report INSERT is limited by reporter identity and a valid listing/conversation relationship.
- Report UPDATE is allowed to users in `admin_users` through direct UPDATE policies on `user_reports` and `listing_reports`.
- `admin_audit_logs` has admin-only SELECT and INSERT policies, but no UPDATE or DELETE policy, so its broad table grants do not by themselves bypass RLS for those commands.
- No user-report or listing-report audit trigger was found in the production trigger catalog.

This means production admins can still directly update report rows through the table policies/grants instead of using the current atomic, row-locked, audited RPC workflow. The staging privilege hardening revokes those direct report-table mutations and routes moderation through the protected RPCs. Include this grant/policy/trigger mismatch in the production reconciliation bundle and test both admin and non-admin direct REST requests. No privileges or policies were changed by this audit.


## Supabase Security Advisor snapshot

The connected staging and production projects were checked with Supabase's current issue/advisor API on 2026-12-19. Both security/performance/health checks reported complete, and neither returned any **critical-severity** findings. This does not replace application-specific RLS and runtime testing.

Warnings returned:
- **Staging:** one public SECURITY DEFINER warning for `get_seller_follower_count`, 11 authenticated SECURITY DEFINER warnings (the ten protected admin RPCs plus the follower-count function), and five multiple-permissive-policy performance warnings.
- **Production:** one public SECURITY DEFINER warning for `get_seller_follower_count`, one authenticated SECURITY DEFINER warning for that same function, six multiple-permissive-policy performance warnings, and leaked-password protection disabled.

The follower-count function was inspected in both projects: it has an empty `search_path` and returns only `count(*)` for a seller ID; it does not expose follower identities. Its public execution is intentional for public seller counts, but remains a documented SECURITY DEFINER warning. The staging admin RPC warnings are expected for authenticated RPC endpoints: each of the ten functions checks the signed-in actor against `public.admin_users`, uses an empty search_path, and writes audit records. Runtime non-admin denial still needs to be tested.

Production leaked-password protection remains disabled. Supabase's advisor points to the HaveIBeenPwned-backed protection feature. Do not change plans or incur a subscription cost automatically; evaluate the plan requirement and cost separately before enabling it. Multiple permissive policies are performance warnings and should be reviewed for query-plan cost, not treated as evidence of an authorization bypass by themselves.


### Expanded table-level privilege snapshot

The reusable read-only SQL script was expanded to check moderation, chat and contact table grants and re-run against both projects. It confirmed:

| Authenticated table-level privilege | Staging | Production |
|---|---:|---:|
| UPDATE `user_reports` | false | true |
| UPDATE `listing_reports` | false | true |
| UPDATE `admin_audit_logs` | false | true |
| DELETE `admin_audit_logs` | false | true |
| UPDATE `conversations` | false | true |
| DELETE `conversations` | false | true |
| INSERT `messages` (table-wide) | false | true |
| UPDATE `messages` | false | false |
| DELETE `messages` | true | true |
| Anonymous SELECT `user_contact_details` | false | false |

Staging's table-wide `INSERT messages` privilege is false because its grants are column-scoped; the message insert flow remains supported through the explicit allowed-column grants. Production's broader table-level INSERT/UPDATE/DELETE grants are narrowed by RLS. In particular, production's report UPDATE policies allow admins to update reports directly, while staging removes those direct table-level UPDATE grants and uses the audited RPC workflow. Production's broad `admin_audit_logs` UPDATE/DELETE and `conversations` UPDATE/DELETE grants currently have no matching RLS policies, so RLS denies those operations; they should still be revoked to match least-privilege staging.


## Critical additional finding — production admin chat-evidence access is not audited

A direct comparison of the live `pg_policies` definitions found a privacy issue more serious than the advisor warning:

- **Staging `conversations` SELECT:** admin access requires an `admin_users` membership AND a matching `admin_audit_logs` row for the same report and conversation, created by that admin within the preceding 10 minutes.
- **Production `conversations` SELECT:** the policy `Admins can investigate reported conversations` grants every admin access without checking an evidence-view audit.
- **Staging `messages` SELECT:** admin access likewise requires the matching report-evidence audit for the same conversation and admin within the preceding 10 minutes.
- **Production `messages` SELECT:** the policy `Admins can review reported chat evidence` grants every admin access without the audit check.

This means production administrators can read reported private chat content without the evidence-view audit trail that staging enforces. This is a **critical privacy release blocker**. Do not expose the new evidence-review workflow on production until the audited policy is reconciled and verified with an admin and a non-admin account.

The production `listings` table also has a direct `Admins can moderate listings` UPDATE policy. Staging uses the guarded `admin_moderate_listing` RPC and does not have this direct admin UPDATE policy. Combined with production's broad authenticated column UPDATE grants, this is a further reason to reconcile listing moderation permissions before rollout.

## Security Advisor interpretation

The connected Supabase Security Advisor was checked on both projects:

- Staging reports one anonymous SECURITY DEFINER warning for `get_seller_follower_count` and eleven authenticated SECURITY DEFINER functions (ten admin RPCs plus the follower-count RPC).
- Production reports the same public follower-count warning and one authenticated follower-count warning, plus leaked-password protection disabled (a Supabase Pro-only feature on this plan).
- Every inspected admin SECURITY DEFINER RPC explicitly obtains `auth.uid()`, checks membership in `public.admin_users`, and raises SQLSTATE `42501` when the caller is not an administrator. Each uses an empty `search_path` and schema-qualified object references. The advisor detects callable SECURITY DEFINER functions but does not inspect these in-function authorization checks; treat those findings as requiring review, not automatic proof of an exploitable admin bypass.
- `get_seller_follower_count(uuid)` is intentionally public so seller profiles can show a follower total without exposing follower identities. It is a read-only aggregate over `seller_follows`, uses an empty `search_path`, and returns only a count. The warning is therefore intentional but should remain documented and covered by a regression test; do not revoke anonymous execution unless the public follower-count feature is redesigned.
- The private rate-limit event tables have RLS enabled and no policies. This is intentional deny-by-default for private bookkeeping tables, not a missing public-user policy. Verify that browser roles have no schema/table privileges and that only trusted SECURITY DEFINER enforcement functions can write them.
- The performance advisor reports multiple permissive SELECT policies on conversations, listings, messages, promotions and seller verification requests. The seller-verification request table has two identical own-row SELECT policies in staging; that is redundant and can be cleaned up in a later, isolated migration. Do not combine this low-priority cleanup with the production security reconciliation.
- Production has a leaked-password protection warning. The feature is Pro-only for this project, so record it as a plan limitation rather than enabling an unapproved paid upgrade.

Supabase advisor references:
- [SECURITY DEFINER callable without sign-in](https://supabase.com/docs/guides/database/database-linter?lint=0028_anon_security_definer_function_executable)
- [SECURITY DEFINER callable by signed-in users](https://supabase.com/docs/guides/database/database-linter?lint=0029_authenticated_security_definer_function_executable)
- [RLS enabled with no policies](https://supabase.com/docs/guides/database/database-linter?lint=0008_rls_enabled_no_policy)
- [Multiple permissive RLS policies](https://supabase.com/docs/guides/database/database-linter?lint=0006_multiple_permissive_policies)
- [Leaked password protection](https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection)


## Further production write-permission and audit-log differences

The read-only grant and policy checks found additional staging/production differences:

| Control | Staging | Production |
|---|---|---|
| Browser-role access to `private` schema | No USAGE for anon/authenticated | No USAGE for anon/authenticated |
| `admin_audit_logs` immutable trigger | Present | Missing |
| Direct admin INSERT policy on audit logs | Missing; writes use audited SECURITY DEFINER RPCs | Present |
| Direct admin UPDATE policy on `listing_reports` | Missing; updates use moderation RPC | Present |
| Direct admin UPDATE policy on `user_reports` | Missing; updates use moderation RPC | Present |
| Authenticated table-level writes on `admin_audit_logs` | SELECT only | INSERT, UPDATE and DELETE grants exist (RLS still applies) |
| Authenticated table-level writes on `conversations` | SELECT only | INSERT, UPDATE and DELETE grants exist (RLS still applies) |
| Authenticated table-level writes on `listing_reports` | SELECT only | INSERT, UPDATE and DELETE grants exist (RLS still applies) |
| Authenticated table-level writes on `user_reports` | SELECT only | INSERT, UPDATE and DELETE grants exist (RLS still applies) |

The broad production grants alone do not prove a non-admin can mutate protected rows: RLS policies still apply, and the policies inspected restrict these writes to administrators or participants. They do, however, weaken least-privilege defense in depth. More importantly, the production admin UPDATE policies allow direct report changes outside the audited moderation RPC workflow, and the production audit log lacks the append-only trigger and has a direct admin INSERT policy. Staging has already moved these writes behind SECURITY DEFINER RPCs and an immutable audit-log trigger.

The production reconciliation must therefore:
1. Remove direct browser-role INSERT/UPDATE/DELETE grants and residual column grants from moderation/audit tables.
2. Remove direct admin UPDATE policies for user and listing reports and route changes through the audited moderation RPCs.
3. Remove the direct audit-log INSERT policy; preserve only the admin read policy.
4. Install the append-only audit-log trigger.
5. Retain the existing participant-scoped message delete behavior only if product policy requires sender deletion; do not accidentally remove it during grant cleanup.
6. Verify admin and non-admin access with real JWT-backed accounts after the schema changes.

The `private` schema itself is not exposed to anon or authenticated roles in either project, and those roles have no direct access to the report-rate-limit ledger. This is a positive control already aligned across environments.


## Vercel preview-to-Supabase environment separation

The latest READY preview inspected during this audit was for commit `9bbd570cdbac4171f27734d5c0e433f9cd54ac83`. Later branch commits changed only migrations, tests and documentation; no newer READY preview was present at the last check. Project environment-variable metadata (queried without requesting decrypted values) confirms:
- Preview/Development `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` target the GoMarket staging project.
- Production `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` target the production project.
- The public Turnstile site key is separated between Preview/Development and Production.
- No branch-specific environment-variable override was present for the integration branch.

The preview environment is therefore configured for staging, while production variables remain scoped to Production. No secret values were retrieved or copied into the repository.


## Additional verified critical gaps — moderation, profiles and listing-photo deletion

These findings were checked against the live staging and production catalogs and Edge Function inventories on December 19, 2026.

### Account moderation durability

| Control | Staging | Production |
|---|---|---|
| `moderate-user` Edge Function | Active v3 | Active v2 |
| `user_moderation_operation_locks` | Present | Missing |
| `user_moderation_events` | Present | Missing |
| `user_moderation_listing_snapshots` | Present | Missing |
| Durable lock acquisition/release and reconciliation RPCs | Present | Missing |
| Idempotent operation ID and retry handling | v3 implementation | Older v2 implementation |

Staging v3 holds a durable per-target lock across the external Supabase Auth request, uses operation IDs for idempotency, records moderation events, and retains locks for manual reconciliation when Auth/database outcomes are uncertain. Production v2 directly updates Auth and the moderation row, can leave them inconsistent if one step fails, and has no equivalent durable lock/event/snapshot/recovery layer. Do not deploy the current admin moderation UI/behavior against production until the schema and Edge Function are reconciled together and tested.

### Profile trust-field and email synchronization

| Control | Staging | Production |
|---|---|---|
| Authenticated direct INSERT privilege on `public.profiles` | Denied | Allowed |
| Authenticated profile INSERT RLS policy | Missing | Present |
| Auth user profile-creation trigger | Present | Present |
| Auth user email-sync trigger | Present | Missing |

Production still allows authenticated users to INSERT their own profile row directly, while staging removes that browser write path and relies on the Auth trigger. Production also lacks the email synchronization trigger that staging has. This is a trust-field integrity and account-data consistency gap. Reconcile the profile grants/policy and email-sync trigger before release.

### Listing-photo reference protection

| Control | Staging | Production |
|---|---|---|
| Dedicated `listing_photo_guard` schema/functions | Present | Missing |
| Listing reference-change guard trigger | Present | Missing |
| Storage DELETE policy checks that photo is unreferenced | Present | Missing |
| Storage DELETE policy restricts path to caller's own folder | Yes | Yes |
| `cleanup-listing-photos` Edge Function | Active v3 | Missing |

Production's Storage DELETE policy checks only that the object is in the caller's own folder; it does not check whether the object is still referenced by any listing. Staging's `listing_photo_guard.can_delete_unreferenced_listing_photo` checks the caller, bucket, path and all current listing references under an advisory lock. The listing trigger prevents a listing from being updated to reference a photo that no longer exists. Staging also has a JWT-verified cleanup Edge Function that validates listing ownership and uses the caller JWT for Storage deletion so the Storage RLS policy is enforced.

This is a critical cross-listing data-integrity issue: a seller can potentially delete a photo that another listing still references if the object path is known and owned by that seller. Do not roll out the current listing-photo deletion behavior to production until the guard schema, trigger, Storage policy and cleanup function are reconciled and two-account/shared-reference tests pass.

### Reconciliation priority update

The production blockers are now ranked:
1. **Critical privacy:** admin chat evidence must be gated by an evidence-view audit.
2. **Critical data integrity:** listing-photo deletion must reject objects referenced by any listing.
3. **Critical account integrity:** remove direct profile INSERT and restore email synchronization.
4. **Critical moderation consistency:** deploy moderation v3 with its durable lock/event/snapshot/recovery schema and functions as one unit.
5. High: close broad admin direct-write grants/policies and make audit logs append-only.
6. High: align message reporting, read-receipt guard, Realtime conversations, Jobs employer attestation, report rate limits, listing system-managed fields and v2 search.

These four critical areas are independent release gates. Passing CI or having a READY Vercel preview does not make production safe while any remains unresolved.


## Repeatable parity script — latest execution

The expanded `supabase/verify-production-schema-parity.readonly.sql` was re-run separately against both live projects. It returned:
- Staging: 66 migrations, latest `20261219163536`; all audited-admin, audit-immutability, moderation lock/event/snapshot, email-sync, profile least-privilege, listing-photo guard, message-report, read-receipt, Realtime, Jobs attestation, report-throttle and search-v2 checks present.
- Production: 49 migrations, latest `20261213102233`; those corresponding current protections are absent. Production still allows authenticated profile INSERT and has the legacy profile INSERT policy; its photo delete policy is the old own-folder-only policy; its moderation lock/event/snapshot tables are absent.

The separate Edge Function inventory confirmed staging has active `moderate-user` v3 and `cleanup-listing-photos` v3, while production has only `moderate-user` v2 and no `cleanup-listing-photos` function. The preview Vercel environment is configured to use staging; production Supabase variables remain scoped to the Production environment.

This execution was SELECT-only and read-only. No production or staging data/schema/function/deployment was modified by the audit.


A column-level privilege check confirmed the profile risk precisely:

| Authenticated column privilege | Staging | Production |
|---|---:|---:|
| INSERT `profiles.id` | Denied | Allowed |
| INSERT `profiles.email_verified` | Denied | Allowed |
| INSERT `profiles.phone_verified` | Denied | Allowed |
| INSERT `profiles.identity_verified` | Denied | Allowed |
| UPDATE any of the three verification flags | Denied | Denied |
| UPDATE `profiles.display_name` / `avatar_url` | Allowed | Allowed |

So the production trust-flag integrity issue is specifically the INSERT path: users cannot update existing verification flags directly, but can still create their own profile row with client-supplied verification flags while the INSERT grant/policy remains. Staging denies all browser INSERTs and leaves profile creation to the trusted Auth trigger.


## Candidate source-of-truth files for a production reconciliation bundle

The following files in the integration branch contain the current reviewed behavior. They are listed as a source map for a future, reviewed reconciliation bundle — **not** as a command to replay them directly against production. Because the live migration ledgers have zero shared IDs, the production bundle must be generated from a schema diff and validated against a production-like clone.

| Release gate | Candidate migration / function sources |
|---|---|
| Profile trust-field and email sync | `supabase/migrations/20261215120000_profile_trust_flag_hardening_current_main.sql` |
| Listing-photo reference guard | `supabase/migrations/20261213103908_guard_shared_listing_photo_deletion.sql`; `20261213104004_isolate_listing_photo_guard_functions.sql`; `20261213104128_include_legacy_photo_path_references.sql`; `supabase/functions/cleanup-listing-photos/index.ts` |
| Durable account moderation | `supabase/migrations/20261210000000_seller_trust_moderation.sql`; `20261211000000_moderation_operation_lock.sql`; `20261213000000_moderation_lock_recovery.sql`; `20261213130000_require_stale_moderation_lock_for_recovery.sql`; `supabase/functions/moderate-user/index.ts` |
| Atomic admin moderation and append-only audit | `supabase/migrations/20261214200000_atomic_admin_moderation_decisions.sql`; `20261214203000_admin_moderation_write_privileges.sql`; `20261214210000_admin_moderation_privilege_followup.sql`; `20261214213000_admin_moderation_transition_guards.sql`; `20261219013000_admin_users_read_only_browser_grants.sql` |
| Audited admin chat evidence | `supabase/migrations/20261219012443_gate_admin_chat_evidence_reads_by_audit.sql` |
| Message-level reports | `supabase/migrations/20261219151000_add_message_level_user_reports.sql` |
| Listing system-managed columns | `supabase/migrations/20261219010906_listing_system_managed_fields.sql`; `20261219153000_listings_least_privilege.sql` |
| Sender read-receipt protection | `supabase/migrations/20261215172548_message_read_receipt_insert_guard.sql` |
| Jobs employer attestation | `supabase/migrations/20261216100000_jobs_employer_attestation_guard.sql` |
| Report rate limiting | `supabase/migrations/20261219011356_report_rate_limits.sql` |
| Search ordering/pagination | `supabase/migrations/20261219011535_rank_public_listing_search_before_pagination.sql` |
| Inbox Realtime | `supabase/migrations/20261219011558_enable_conversation_realtime.sql` |

Before preparing the production bundle, compare each candidate against the live catalog and account for existing equivalent objects installed under older names. Preserve dependencies and ordering (e.g. moderation tables/functions before v3 Edge Function; photo guard schema and trigger before cleanup function; report column/index/policy before message-report UI). Test rollback on a clone. Do not run a bulk push.


### Reconciliation hardening discovered while reviewing the profile migration

The production profile INSERT grants are recorded as **column-level grants** on `profiles` (including `id`, `email_verified`, `phone_verified` and `identity_verified`). PostgreSQL table-level `REVOKE ALL PRIVILEGES ON TABLE` does not remove those existing column-level grants. The first version of the candidate profile migration only revoked table-level privileges, so replaying it alone would not have closed this production gap.

I corrected the integration-branch migration `20261215120000_profile_trust_flag_hardening_current_main.sql` to enumerate and revoke all existing column-level privileges for `PUBLIC`, `anon` and `authenticated` before re-granting the intended public SELECT columns and seller-editable UPDATE columns. The regression test now checks this cleanup loop. This is a branch-only migration fix; it has not been applied to either Supabase project.


### Production frontend confirms the unsafe photo-cleanup path is live

The currently deployed Vercel Production deployment was identified as branch `main`, commit `df3c2dd6a84e8e9d7680d37840b4426113e8835f`. The deployed `src/lib/my-ads-utils.js` performs a browser-side, RLS-scoped listing scan and then calls `supabase.storage.from("listing-photos").remove(orphanPaths)` directly. It does not invoke the guarded cleanup Edge Function. A seller's browser cannot necessarily see another seller's hidden/non-public listings, so this scan is not an authoritative reference check. The production Storage policy also lacks the shared-reference guard. This confirms that the shared-photo deletion gap is present in the live production code path, not merely an unused schema difference.

The integration candidate replaces this with the `cleanup-listing-photos` Edge Function and a Storage RLS policy that performs the authoritative all-listings reference check. The integration candidate has not been merged or deployed to production.


## Fresh RLS policy-definition recheck — 2026-12-23

A new read-only query compared the live `pg_policies` definitions for `listings`, `conversations`, `messages`, `seller_verification_requests` and `listing_promotions` in staging (`xrkcbyohxnhbafqgrkfa`) and production (`rxfqmhcgdzcyqnaezxfp`). No policy or data was changed.

### Confirmed security-relevant differences

1. **Conversation evidence SELECT**
   - Staging policy `Admins can investigate audited reported conversations` requires an `admin_users` membership check and a matching `report_evidence_viewed` audit record by the same admin within the last ten minutes.
   - Production policy `Admins can investigate reported conversations` checks only `admin_users` membership. It does not require an evidence-view audit.

2. **Message evidence SELECT**
   - Staging policy `Admins can review audited reported chat evidence` requires admin membership plus the matching recent evidence-view audit record.
   - Production policy `Admins can review reported chat evidence` checks only admin membership. It does not require an evidence-view audit.

3. **Direct listing moderation UPDATE**
   - Production has an additional permissive policy `Admins can moderate listings` allowing an authenticated admin to update listings directly, in addition to the owner-update policy.
   - Staging does not have that direct admin UPDATE policy; moderation is routed through the protected admin workflow/RPC path.

4. **Seller verification SELECT duplication**
   - Both environments contain two own-row SELECT policies with equivalent `user_id = auth.uid()` predicates, plus an admin SELECT policy. This is redundant policy definition, not evidence of broader access by itself.

5. **Other reviewed policies**
   - Listing owner/public/admin/buyer SELECT policies, listing owner INSERT/UPDATE/DELETE policies, conversation participant SELECT and buyer INSERT, message participant SELECT/INSERT/read-status UPDATE, seller verification owner INSERT, and listing promotion request/read/review policies were otherwise aligned in the compared definitions.
   - The audited evidence policy difference is material: PostgreSQL combines permissive policies with OR semantics. A broad production admin policy is independently sufficient to allow the row, even when a separate staging policy requires an audit record.

### Required remediation and tests

- Keep production admin conversation/message evidence reads blocked until the audit-gated policies, report relationship, audit RPC and grants are reconciled as one reviewed change.
- Remove/restrict the production direct listing moderation path only as part of a coordinated migration that preserves required admin functionality through tested protected RPCs.
- Retain the seller-verification own-row SELECT policy only once in the final reconciled schema after checking dependencies; this is cleanup, not the priority security fix.
- On staging, test non-admin denial; test admin denial before evidence audit; perform the exact report evidence audit; verify access only to the matching conversation/message evidence during the permitted window; verify expiry and unrelated-report denial.
- Test admin listing moderation through the intended RPC and verify direct table UPDATE is denied. Test owner listing edits still work and cannot alter system-managed columns.

**Assessment:** The evidence-read and direct-moderation differences are confirmed production release blockers. This was catalog-level inspection only; it does not replace runtime authorization tests. No production or staging changes were made.
