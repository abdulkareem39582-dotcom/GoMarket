# GoMarket — Authoritative Release Register

**Last refreshed:** 27 December 2026 (Georgia time)  
**Release deadline:** NOT PROVIDED. Exact date, time and timezone are required before a reliable countdown or working-day calculation can be made.  
**Release decision:** **NOT READY**  
**Single source of truth:** This file. Historical audit documents are supporting evidence, not competing task lists.

## Current release candidate and verified pipeline

| Field | Verified state |
|---|---|
| Repository | `abdulkareem39582-dotcom/GoMarket` |
| Default / production branch | `main` |
| Integration branch | `integration/a11y-profile-message-security` |
| Last fully verified integration source HEAD | `f8a1341eef086bc7a0721217a8a17784bf330e56` (this register refresh is documentation-only) |
| Code synchronization commit | `78a648662dfeae99056024e65486b1d24fb06253` |
| Branch relationship | Last observed: 668 commits ahead, 0 behind main; check live PR metadata for current count |
| PR | [#200](https://github.com/abdulkareem39582-dotcom/GoMarket/pull/200), open, draft, unmerged; last observed 668 commits / 216 changed files |
| Staging preview | https://go-market-pzql1sm2b-go-market2.vercel.app (READY, last fully verified source HEAD; SSO-protected) |
| Preview backend | Staging Supabase project verified; preview access is SSO-protected |
| Production deployment | `df3c2dd6a84e8e9d7680d37840b4426113e8835f`, 14 December 2026; older than current main |
| Main HEAD | `cbef68e91129d1a365ebeae1848e8354abb37a6f`, 26 December 2026 |
| CI | Run #52010226460 on source HEAD `f8a1341e`: 519 tests passed, 0 failed/skipped; production bundle built; 10 Playwright smoke tests passed; `npm audit --audit-level=high` found 0 vulnerabilities |
| Web build | Run #52010226492 on source HEAD `f8a1341e`: passed |
| Android | Run #52010226461: blocked at staging backend configuration because `GOMARKET_STAGING_SUPABASE_PUBLISHABLE_KEY` is absent/empty; no APK |
| iOS | Run #52010226454: queued, no build steps executed. The `xcode-27` runner label is documented; queue/capacity remains unresolved. |
| Database changes this cycle | None. Both projects inspected read-only. |
| Production actions this cycle | None. |

## Main-branch CI repair

- Main contains `tests/accessibility-focus.test.js` but lacks its corresponding dialog-focus implementation; Dependabot PRs #203 and #204 each report 271 passing and 4 failing tests from this mismatch.
- A focused draft repair is prepared in [PR #205](https://github.com/abdulkareem39582-dotcom/GoMarket/pull/205), branch `fix/main-accessibility-focus-ci-20261227`, last observed head `1a21aeac8c78c6a93ab746739914d925584fc270`, 12 files / 8 commits. It adds the accessibility implementation, audited dependency lockfile, Capacitor 9.2.0 alignment, and fail-closed Android staging configuration.
- PR #205 CI #52011668768 passed 275/275 tests, 0 high-severity audit findings, production build and 4 Playwright smoke tests; web build #52011668760 passed. Android workflow #52011668744 correctly fails closed because the staging publishable-key secret is absent; no APK was produced. Its preview `https://go-market-reedy1h5i-go-market2.vercel.app` is READY and SSO-protected. Keep PR #205 draft and unmerged.
- Main does not currently contain `package-lock.json`; integration does. Dependabot PRs #203/#204 change only `package.json`, not a lockfile. Keep them unmerged until the lockfile and main CI baseline are addressed.

## Prioritized top 10 unfinished tasks

### GM-001 — Recoverability and restore rehearsal

- **Priority / status:** P0 — BLOCKED
- **Task:** Prove recoverable backups for the production database and Storage objects.
- **Root cause:** A backup creation/export action is not exposed by the currently connected Supabase tools; no restore rehearsal evidence is available.
- **Branch / commit:** N/A.
- **Environment:** Production read-only; future restore must use a separate non-production target.
- **Evidence:** Supabase project metadata and tool-capability inspection; no verified backup artifact or restore report.
- **Blocker:** Backup availability, retention and object-storage recovery are unverified.
- **Next action:** Obtain a provider backup or controlled database plus Storage export, then restore into an isolated project.
- **Exit criteria:** Restored database and Storage inventory pass integrity checks and core application smoke tests.

### GM-002 — Reconcile production schema and migration history

- **Priority / status:** P0 — INVESTIGATED
- **Task:** Build a production-specific, dependency-ordered migration bundle from actual object differences.
- **Root cause:** Staging and production migration ledgers are divergent: staging 71 records, production 49, zero shared version IDs. Staging has 25 public / 4 private tables; production has 22 public / 3 private tables.
- **Branch / commit:** `integration/a11y-profile-message-security` / code sync `78a648662dfeae99056024e65486b1d24fb06253`.
- **Environment:** Both projects inspected read-only.
- **Evidence:** Staging latest migration `20261226004456`; production latest `20261213102233`; live catalog comparison.
- **Blocker:** No verified production restore/clone exists; blind replay is unsafe.
- **Next action:** Create a per-object reconciliation matrix, then rehearse the ordered bundle on a restored clone.
- **Exit criteria:** Clone matches expected tables, columns, constraints, functions, triggers, grants, RLS, Storage and Realtime state; negative security tests pass.

### GM-003 — Remove excessive public-schema default and MAINTAIN privileges

- **Priority / status:** P0 — INVESTIGATED
- **Task:** Restrict existing and future public-table privileges for `anon` and `authenticated` to the minimum required.
- **Root cause:** Production default ACLs for both `postgres` and `supabase_admin` still grant broad DML plus TRUNCATE, REFERENCES, TRIGGER and MAINTAIN on newly created public tables. Current production catalog also shows effective MAINTAIN privileges for browser roles on multiple existing tables. Staging's `postgres` defaults are narrower, but `supabase_admin` defaults remain broad and two staging tables retain authenticated MAINTAIN.
- **Branch / commit:** Integration candidate `78a648662dfeae99056024e65486b1d24fb06253`.
- **Environment:** Staging and production inspected read-only.
- **Evidence:** `pg_default_acl` and `has_table_privilege` snapshots. Latest live check did not reproduce older staging TRUNCATE/REFERENCES/TRIGGER findings on `user_blocks` or `user_notifications`; do not carry those stale findings forward.
- **Blocker:** Default privileges are owner-specific; global revocation without mapping table/API dependencies risks breaking the application.
- **Next action:** Design owner-scoped default-ACL changes and table-specific MAINTAIN revokes on a restored clone; preserve required service-role and owner capabilities.
- **Exit criteria:** Browser roles have no unintended DDL/MAINTAIN privileges on current or future public tables; RLS and legitimate row-level CRUD tests pass.

### GM-004 — Protect listing system-managed fields

- **Priority / status:** P0 — INVESTIGATED
- **Task:** Prevent browser clients from setting listing identity, owner, status, creation/update timestamps and expiry outside supported workflows.
- **Root cause:** Production grants authenticated clients broad listing INSERT/UPDATE privileges, including `id`, `user_id`, `status`, `created_at`, `updated_at` and `expires_at`. Owner RLS alone does not protect individual system-managed columns.
- **Branch / commit:** Integration candidate `78a648662dfeae99056024e65486b1d24fb06253`.
- **Environment:** Production catalog read-only; staging inspected.
- **Evidence:** Production `role_table_grants`, `column_privileges` and `pg_policies` snapshots.
- **Blocker:** Production-specific grants and trigger behavior need clone-based negative tests.
- **Next action:** Rehearse least-privilege column grants and system-managed-field guards on a restored clone.
- **Exit criteria:** Direct API attempts to forge ownership, status, expiry and timestamps fail; legitimate create/edit/sold/renew flows still work.

### GM-005 — Protect seller trust and verification flags

- **Priority / status:** P0 — INVESTIGATED
- **Task:** Ensure users cannot self-assert email, phone or identity verification.
- **Root cause:** Production grants authenticated INSERT on profile verification columns `email_verified`, `phone_verified` and `identity_verified`; the production own-profile INSERT policy checks only that `id = auth.uid()`.
- **Branch / commit:** Integration candidate `78a648662dfeae99056024e65486b1d24fb06253`.
- **Environment:** Production read-only.
- **Evidence:** Production profile column grants and RLS policy catalog.
- **Blocker:** Runtime exploitability and Auth-trigger recovery behavior have not been tested on an isolated clone.
- **Next action:** Test direct profile insertion with forged flags on a clone; then remove browser INSERT authority while preserving safe signup/profile creation.
- **Exit criteria:** Users cannot create or modify trust flags through direct API calls; legitimate signup and profile updates pass.

### GM-006 — Harden report writes and audited moderation

- **Priority / status:** P0 — INVESTIGATED
- **Task:** Restrict report submissions to reporter-controlled fields and force moderation changes through audited RPCs.
- **Root cause:** Production report tables have broad browser INSERT/UPDATE grants, including report IDs, timestamps and status; admins have direct UPDATE policies. Production has no report-rate-limit triggers. Direct updates can bypass the intended audited RPC path.
- **Branch / commit:** Integration candidate `78a648662dfeae99056024e65486b1d24fb06253`; includes `20261226070000_restrict_listing_report_write_privileges.sql`.
- **Environment:** Staging verified; production read-only.
- **Evidence:** Production and staging grants/policies/functions compared. Staging has reporter-only INSERT columns, no report UPDATE policies, admin RPCs, private rate-limit table and both report triggers. Staging's live effects match the new migration, but that migration version is not recorded in its ledger and was not redundantly applied.
- **Blocker:** Production dependencies and action constraints require clone rehearsal.
- **Next action:** Rehearse the migration bundle on a restored clone and verify non-admin denial plus atomic audit writes.
- **Exit criteria:** Browser roles cannot set moderation fields or update reports; admin state changes are performed only by authorized audited RPCs.

### GM-007 — Gate administrator access to private chat evidence

- **Priority / status:** P0 — INVESTIGATED
- **Task:** Require report-linked, audited access to private conversations and messages.
- **Root cause:** Production administrator SELECT policies allow admins to read conversations and messages without requiring a report-linked evidence-access audit. Staging contains newer audit-gated protections.
- **Branch / commit:** Integration candidate `78a648662dfeae99056024e65486b1d24fb06253`.
- **Environment:** Production read-only; staging inspected.
- **Evidence:** Production `pg_policies` on `conversations` and `messages`; staging policy comparison.
- **Blocker:** Runtime admin/non-admin and report-evidence tests are pending.
- **Next action:** Rehearse audit-gated access on a clone, including attempts to read unrelated conversations.
- **Exit criteria:** Admins can access only authorized report evidence with an audit record; unrelated private messages remain inaccessible.

### GM-008 — Protect shared listing photographs

- **Priority / status:** P0 — INVESTIGATED
- **Task:** Prevent deletion of a photo object still referenced by another active listing.
- **Root cause:** Production Storage DELETE policy checks only the caller-owned folder. Staging uses `listing_photo_guard.can_delete_unreferenced_listing_photo(bucket_id, name)`.
- **Branch / commit:** Integration candidate `78a648662dfeae99056024e65486b1d24fb06253`.
- **Environment:** Production read-only; staging catalog inspected.
- **Evidence:** `storage.objects` policy comparison and staging guard function/policy.
- **Blocker:** Production two-account and concurrent shared-reference tests have not run.
- **Next action:** Rehearse guard, cleanup function and policy on a clone; test shared references and races.
- **Exit criteria:** Owner can delete only unreferenced owned objects; cross-owner deletion and shared-reference deletion are denied.

### GM-009 — Complete two-account marketplace and messaging acceptance

- **Priority / status:** P0 — BLOCKED
- **Task:** Run seller, buyer and admin journeys plus cross-account negative tests.
- **Root cause:** Staging currently has 0 Auth users, 0 profiles, 0 listings, 0 conversations and 0 messages. The Vercel preview is SSO-protected.
- **Branch / commit:** Integration candidate `78a648662dfeae99056024e65486b1d24fb06253`.
- **Environment:** Staging only.
- **Evidence:** Read-only counts from `auth.users`, `profiles`, `listings`, `conversations` and `messages`; Vercel preview protection metadata.
- **Blocker:** No disposable buyer/seller/admin test identities or operator access path.
- **Next action:** Configure preview access and create disposable test identities through normal signup; test on two sessions/devices.
- **Exit criteria:** Buyer/seller/admin journeys pass, including text/photo/voice send and receive, unread/seen, block/report, and cross-account data isolation.

### GM-010 — Reconcile production reporting, moderation and Realtime schema

- **Priority / status:** P1 — INVESTIGATED
- **Task:** Bring production schema and Realtime behavior into parity with the customer journeys already implemented in integration.
- **Root cause:** Production lacks `user_reports.message_id`, does not publish `conversations` through Supabase Realtime, and lacks newer moderation objects present in staging.
- **Branch / commit:** Integration candidate `78a648662dfeae99056024e65486b1d24fb06253`.
- **Environment:** Production and staging read-only.
- **Evidence:** Live column/table inventory and `pg_publication_tables` comparison.
- **Blocker:** These objects are part of the broader migration-history divergence and require dependency-aware clone testing.
- **Next action:** Include these objects in the production reconciliation matrix and test message-level report creation plus inbox realtime on the clone.
- **Exit criteria:** Message reports persist with the correct message binding; conversation/message Realtime works; moderation tables/RPCs and RLS pass positive and negative tests.

## Additional release workstreams

| Priority | Workstream | Status | Evidence / next action |
|---|---|---|---|
| P1 | Production deployment freshness | INVESTIGATED | Production alias still points to `df3c2dd` from 14 Dec while main is `cbef68e` from 26 Dec. Do not deploy without explicit approval and completed release gate. |
| P1 | Android debug build | BLOCKED | Run #52008585743 stops because `GOMARKET_STAGING_SUPABASE_PUBLISHABLE_KEY` is absent/empty. Owner must add the staging publishable key in GitHub Actions secrets; do not paste it into chat. |
| P1 | iOS simulator build | BLOCKED | Run #52008585761 is queued and has not executed steps. `xcode-27` is a valid documented GitHub runner label; investigate runner allocation/capacity rather than changing the label blindly. |
| P1 | Privacy policy and terms | INVESTIGATED | Drafts exist under `docs/legal/`; obtain appropriate legal review and publish final documents before launch. |
| P2 | Cloudflare inventory | BLOCKED | No Cloudflare connector was found and the inspected integration tree contains no Wrangler/Cloudflare configuration. Obtain read-only Cloudflare account access; more integrations may be available in the Plugin Directory. |
| P2 | Trademark and Sakpatenti fees | DISCOVERED | Historical preliminary identical-mark search is not legal clearance. Recheck official database, similarity and current fees before filing. |
| P2 | Physical-device acceptance | BLOCKED | Playwright viewport simulations are not physical Android/iPhone tests. Perform device testing after staging identities are available. |
| P2 | Native app release | PROPOSED | Long-term direction; do not delay the web-first marketplace unless a specific launch requirement makes native apps essential. |

## Security-advisor classification

- `public.get_seller_follower_count(uuid)` is a SECURITY DEFINER function callable by anon/authenticated, but source inspection shows it returns only an aggregate follower count and pins an empty search path. This is an intentional public feature, not a confirmed authorization bypass; do not revoke it blindly.
- Supabase reports leaked-password protection disabled in production. This is a security improvement to evaluate against plan availability/cost; no upgrade is authorized.
- Multiple permissive SELECT policies are reported for conversations, listings and messages. Review their OR semantics and performance, but do not remove policies without preserving intended public/participant/admin behavior.
- Private-schema tables with RLS and no policies are not automatically vulnerabilities when browser roles have no grants and the schema is not exposed.

## Verified safeguards and limitations

- Both Supabase projects are PostgreSQL 17 in Tokyo.
- Staging and production Vercel backend URLs are mapped to the intended Supabase projects; no key values are recorded here.
- Chat audio, chat photos and seller-verification buckets are private in both projects; listing photos are public by design.
- Production chat attachment policies check conversation participation and blocking; runtime two-account verification remains pending.
- RLS is enabled on all inspected public/private tables, but grants, default ACLs and policy conditions still require remediation.
- The latest live check did **not** reproduce an older staging TRUNCATE/REFERENCES/TRIGGER concern on `user_blocks` or `user_notifications`; the remaining staging elevated privilege finding is MAINTAIN on `listing_risk_flags` and `support_tickets`.
- Production default ACLs remain broader than staging's postgres defaults and must be reconciled owner-by-owner on a clone.
- No production database, Auth, Storage, function, environment variable or deployment was changed.
- No paid service or subscription was purchased.
- CI success does not prove customer journeys, production RLS, physical-device behavior or legal readiness.

## Release gate

**Current decision: NOT READY.** P0 security, recoverability and two-account acceptance evidence is incomplete. PR #200 remains draft and unmerged. Production deployment requires a separate explicit owner authorization.

## Follow-up infrastructure checks — 27 December 2026

### Supabase Edge Functions

- Staging has active `cleanup-listing-photos` version 4; production has no function with that name. Staging cleanup validates the caller JWT and listing ownership, then uses the caller JWT for Storage deletion so the Storage RLS/reference guard remains authoritative. Do not deploy it to production until the production-specific Storage guard and origin configuration are rehearsed.
- Staging `moderate-user` is version 3; production is version 2. The staging version includes durable operation locks, reconciliation, snapshots and stronger audit/recovery handling. Production still runs the older implementation. Both functions require JWT verification and check the caller against `admin_users`; this static review does not replace two-account/admin runtime testing.
- No Edge Function was deployed or changed.

### Auth configuration visibility

The currently connected Supabase tools do not expose hosted Auth configuration. Current values for email confirmation, OAuth providers, CAPTCHA/Turnstile enforcement, phone provider, session limits and Auth rate limits therefore remain unverified in this cycle. Inspect these settings through read-only project dashboard access before release; historical settings are not proof of current configuration.

### GitHub macOS runner classification

The configured `xcode-27` label is a documented GitHub-hosted macOS runner label, not an invalid label. See [GitHub-hosted runners reference](https://docs.github.com/en/actions/reference/runners/github-hosted-runners). The current iOS job is queued without a runner or executed steps; treat this as runner allocation/capacity until new evidence identifies another cause. Do not change the runner label blindly.

### Cloudflare and preview access

- No Cloudflare connector was found in the available Plugin Directory search, and the inspected repository tree contains no Wrangler/Cloudflare configuration. Cloudflare account-level routes, DNS, Workers, Pages and rules remain unverified until read-only account access is connected.
- The current Vercel preview is marked READY but protected by SSO. The public website could not be independently rendered through the available web reader. This is not evidence of an application error; physical/browser acceptance still requires an authorized preview session.

### Historical PR reconciliation and deployment-cost note

- Merged historical work: #78 (chat architecture), #76 (SEO), #116 (favourites), #115 (My Ads), #120 (inbox), #127 (expiry), #74 (automation). These are already in the relevant branch history; do not recreate them.
- Closed without merge: #145, #150, #149, #151, #152, #117, #118, #148, #66, #144 and #147. Their intended work must be verified in the current integration code; a closed PR is not proof of delivery.
- Open PRs at last inspection: #200 (broad integration draft), #203 and #204 (Dependabot updates; based on stale main and failing the missing accessibility implementation), and #205 (focused main CI/dependency/Android workflow repair).
- Vercel previously reported the free 100-deployments-per-day limit was exceeded on 15 December. Current previews are READY, but minimize unnecessary commits and preview deployments; no paid upgrade is authorized.
- The main-branch preview build on PR #205 still emits a 936.30 kB minified JS chunk and Vite's >500 kB warning. The integration candidate build is code-split at approximately 356.91 kB for its main JS chunk. Track the main-branch bundle warning as P2; do not hide it by raising the warning threshold.

## Deadline operating window — 27 December 2026 (Georgia time, UTC+4)

- Owner-provided deadline: **12 hours from 01:41:11**, therefore **27 December 2026 at 13:41:11 (UTC+4)**.
- Remaining time at registration: 12 hours. Recalculate from the live clock at each work cycle; do not present this initial value as a continuously updated countdown.
- Release posture: time-boxed stabilization, not a waiver of P0 security or data-integrity gates.
- No production migration, production ACL/policy/grant change, production deployment, paid upgrade or irreversible operation is authorized by this deadline.

### Deadline critical path

1. **Recoverability and production safety:** establish a verified backup/restore path or document that it cannot be achieved in the window. No production schema work without a restorable clone and explicit approval.
2. **P0 authorization and data isolation:** prepare and test production-specific ACL/RLS/grant remediation on an isolated clone or staging equivalent; specifically address system-managed listing fields, profile verification flags, report writes, admin evidence access and photo shared-reference deletion.
3. **Staging acceptance:** seed/use separate buyer, seller and admin identities; execute core listing, search, favourite, My Ads, messaging, attachment and moderation negative tests. Do not mark unexecuted tests passed.
4. **Configuration and CI:** resolve the missing staging Android publishable-key secret through owner-side GitHub settings; rerun exact-SHA workflows. Android is not a web launch blocker unless native Android is included in the deadline scope.
5. **Release candidate:** run exact-SHA CI, production build, dependency audit, deployment configuration review, smoke tests and rollback rehearsal. Keep PRs draft until the broad diff has been reviewed.

### Time allocation (maximum 12-hour window)

- 0–1 hour: revalidate exact branches, deployment SHAs, CI and open blockers; freeze nonessential changes.
- 1–4 hours: P0 security and recoverability evidence; prepare safe, reversible fixes and clone/staging tests.
- 4–8 hours: two-account buyer/seller/admin acceptance and targeted fixes.
- 8–10 hours: regression, exact-SHA CI, dependency audit and deployment/rollback review.
- 10–12 hours: release gate, residual-risk report and owner approval decision.

### Defer from this deadline

Cosmetic redesign, advanced themes/animations, additional seller features, broad SEO polish, native app release unless explicitly required, trademark filing and nonessential expansion work.

### Exit rule

If backup/restore, production-specific security remediation, or required two-account acceptance cannot be evidenced by 13:41:11 UTC+4, the decision remains **NOT READY**. A deadline does not convert unknowns into accepted risks.

## Live parity and CI revalidation — 2026-12-27 01:42 UTC+4

Read-only execution of `supabase/verify-production-schema-parity.readonly.sql` was performed against both connected projects. No writes were executed.

### Exact database ledger state

| Check | Staging | Production |
|---|---:|---:|
| Migration count | 71 | 49 |
| Latest migration | `20261226004456` | `20261213102233` |
| Message-level reports | Present | Missing |
| Conversation Realtime | Enabled | Missing |
| Admin moderation RPC count | 10 | 0 |
| Audited admin chat evidence policies | Present | Missing |
| Append-only audit trigger | Present | Missing |
| Authenticated direct audit INSERT/UPDATE/DELETE | Denied | Allowed |
| Profile trust-flag INSERT/UPDATE | Denied | Some grants remain |
| Listing system-field INSERT | Denied | Some grants remain |
| Shared listing-photo delete guard | Present | Missing |
| Report rate-limit ledger/function | Present | Missing |
| Jobs employer-attestation trigger | Present | Missing |
| Public listing search v2 RPC | Present | Missing |

The staging snapshot also reports authenticated UPDATE privilege on `listings.expires_at`; this is not automatically classified as a vulnerability because the application has a guarded renewal flow. It remains a specific negative-test requirement: direct arbitrary expiry changes must be denied or constrained to the intended owner renewal path. Staging's authenticated DELETE on `messages` is paired with a sender-and-participant RLS policy; test that boundary rather than classifying the grant alone as an IDOR.

### Newly confirmed production audit-log integrity gap

Production catalog inspection returned:
- `authenticated` has INSERT, UPDATE and DELETE on `public.admin_audit_logs`.
- No `admin_audit_logs_immutable` trigger exists.
- An admin-only direct INSERT policy exists.
- Staging denies browser-role INSERT/UPDATE/DELETE and has the append-only trigger.

The existing staging implementation is in `20261214203000_admin_moderation_write_privileges.sql`; it revokes direct browser writes and installs `private.reject_admin_audit_mutation()` plus the immutable trigger. The existing `tests/admin-moderation-rpc-contract.test.js` verifies this staging migration contract. Production remediation must be separately reconciled against the production catalog and exercised on a restored clone; do not apply this staging migration blindly.

### Exact-commit workflow verification

For integration HEAD `eb2b649a9653fd38ab29ab7f03925eae825c91b1`:
- GoMarket CI run #52012777125: **519/519 tests passed**, 0 failed.
- Playwright browser smoke tests: **10 passed**.
- npm audit: **0 vulnerabilities**.
- Web build run #52012777133: passed.
- Android run #52012777110: failed closed at the explicit staging-key gate because `GOMARKET_STAGING_SUPABASE_PUBLISHABLE_KEY` is not configured; no APK produced.
- iOS run #52012777128: queued; no build result.

### Current release interpretation

The integration staging database has materially stronger controls than production, but staging is not production parity and still has no disposable acceptance identities/data. The production audit-log integrity gap and the other parity differences remain P0 blockers. No production schema, data, grants, policies, Auth settings, Storage settings, Edge Function or deployment was changed.

## Revalidation after parity register update — 2026-12-27 01:45 UTC+4

### Latest exact integration SHA
`98d522c719de284aaff8105d5425287e563511e3`

- CI run #52013058480 completed successfully: **519 tests passed, 0 failed**, Playwright **10 passed**, npm audit **0 vulnerabilities**.
- Web build #52013058523 completed successfully.
- Android run #52013058552 failed closed at the required staging-key check. The GitHub Actions secret `GOMARKET_STAGING_SUPABASE_PUBLISHABLE_KEY` is absent; no Android artifact was produced.
- iOS run #52013058438 remained queued; no iOS artifact or simulator evidence exists.

### Staging acceptance-data readiness
Read-only staging queries reconfirmed:
- Auth users: 0
- Profiles: 0
- Listings: 0
- Conversations: 0
- Messages: 0

Consequently, no real two-account buyer/seller or admin end-to-end acceptance can honestly be marked complete yet. Do not manufacture a pass from mocked tests. Create disposable test identities only through an explicitly controlled staging test setup, with no production identities or customer data.

### Release gate unchanged
Production remains untouched. The latest successful CI does not remediate production privilege/policy/function parity. Keep PR #200 draft and unmerged; do not merge PR #205 or deploy production without explicit approval. Android/iOS, backup/restore evidence, production-specific migration rehearsal, and two-account acceptance remain release blockers.
