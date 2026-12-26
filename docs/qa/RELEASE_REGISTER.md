# GoMarket — Authoritative Release Register

**Last refreshed:** 27 December 2026 (Georgia time)  
**Release deadline:** NOT PROVIDED. Exact date, time and timezone are required before a reliable countdown or working-day calculation can be made.  
**Release decision:** **NOT READY**  
**Single source of truth:** This file. Historical audit documents remain supporting evidence, not competing task lists.

## Current release candidate

| Field | Verified state |
|---|---|
| Repository | `abdulkareem39582-dotcom/GoMarket` |
| Default / production branch | `main` |
| Integration branch | `integration/a11y-profile-message-security` |
| Code synchronization commit | `78a648662dfeae99056024e65486b1d24fb06253` |
| Branch relationship | 664 commits ahead, 0 behind main |
| PR | [#200](https://github.com/abdulkareem39582-dotcom/GoMarket/pull/200), open, draft, unmerged |
| Staging preview | https://go-market-3ljm7iv29-go-market2.vercel.app (READY, exact code sync commit) |
| Production deployment | `df3c2dd`, 14 December 2026; older than current main |
| CI | Run #52007966437: 519/519 tests passed; build passed; 10 Playwright smoke tests passed; 0 npm audit vulnerabilities at high threshold |
| Web build | Run #52007966405: passed |
| Android | Run #52007966440: blocked by missing `GOMARKET_STAGING_SUPABASE_PUBLISHABLE_KEY`; no APK |
| iOS | Run #52007966456: queued; no build result |
| Database changes this cycle | None. Staging and production were inspected read-only. |
| Production actions this cycle | None. |

## Prioritized top 10 unfinished tasks

### GM-001 — Recoverability and restore rehearsal

- **Priority / status:** P0 — BLOCKED
- **Task:** Prove recoverable backups for the production database and Storage objects.
- **Root cause:** A backup creation/export action is not exposed by the currently connected Supabase tools; no restore rehearsal evidence is available.
- **Branch / commit:** N/A.
- **Environment:** Production read-only; future restore must use a separate non-production target.
- **Evidence:** Supabase project metadata and tool capability inspection; no verified backup artifact or restore report.
- **Blocker:** Backup availability, retention and object-storage recovery are unverified.
- **Next action:** Obtain a provider backup or controlled database plus Storage export, then restore into an isolated project.
- **Exit criteria:** Restored database and Storage inventory pass integrity checks and core application smoke tests.

### GM-002 — Reconcile production schema and migration history

- **Priority / status:** P0 — INVESTIGATED
- **Task:** Build a production-specific, dependency-ordered migration bundle from actual object differences.
- **Root cause:** Staging and production migration ledgers are divergent: staging 71 records, production 49, zero shared version IDs. Staging has 25 public / 4 private tables; production has 22 public / 3 private tables.
- **Branch / commit:** `integration/a11y-profile-message-security` / `78a648662dfeae99056024e65486b1d24fb06253`.
- **Environment:** Both projects inspected read-only.
- **Evidence:** Staging latest migration `20261226004456`; production latest `20261213102233`; live catalog comparison.
- **Blocker:** No verified production restore/clone exists; blind replay is unsafe.
- **Next action:** Create a per-object reconciliation matrix, then rehearse the ordered bundle on a restored clone.
- **Exit criteria:** Clone matches expected tables, columns, constraints, functions, triggers, grants, RLS, Storage and Realtime state; negative security tests pass.

### GM-003 — Protect listing system-managed fields

- **Priority / status:** P0 — INVESTIGATED
- **Task:** Prevent browser clients from setting listing identity, owner, status, creation/update timestamps and expiry outside supported workflows.
- **Root cause:** Production grants authenticated clients broad listing INSERT/UPDATE privileges, including `id`, `user_id`, `status`, `created_at`, `updated_at` and `expires_at`. Owner RLS alone does not protect individual system-managed columns.
- **Branch / commit:** Integration candidate `78a648662dfeae99056024e65486b1d24fb06253`.
- **Environment:** Production catalog read-only; staging inspected.
- **Evidence:** Production `information_schema.role_table_grants`, `column_privileges` and `pg_policies` snapshots.
- **Blocker:** Production-specific grants and trigger behavior need clone-based negative tests.
- **Next action:** Rehearse least-privilege column grants and system-managed-field guards on a restored clone.
- **Exit criteria:** Direct API attempts to forge ownership, status, expiry and timestamps fail; legitimate create/edit/sold/renew flows still work.

### GM-004 — Protect seller trust and verification flags

- **Priority / status:** P0 — INVESTIGATED
- **Task:** Ensure users cannot self-assert email, phone or identity verification.
- **Root cause:** Production grants authenticated INSERT on profile verification columns `email_verified`, `phone_verified` and `identity_verified`; the production own-profile INSERT policy checks only that `id = auth.uid()`.
- **Branch / commit:** Integration candidate `78a648662dfeae99056024e65486b1d24fb06253`.
- **Environment:** Production read-only.
- **Evidence:** Production profile column grants and RLS policy catalog.
- **Blocker:** Runtime exploitability and Auth-trigger recovery behavior have not been tested on an isolated clone.
- **Next action:** Test direct profile insertion with forged flags on a clone; then remove browser INSERT authority while preserving safe signup/profile creation.
- **Exit criteria:** Users cannot create or modify trust flags through direct API calls; legitimate signup and profile updates pass.

### GM-005 — Harden report writes and audited moderation

- **Priority / status:** P0 — INVESTIGATED
- **Task:** Restrict report submissions to reporter-controlled fields and force moderation changes through audited RPCs.
- **Root cause:** Production report tables have broad browser INSERT/UPDATE grants, including report IDs, timestamps and status; admins have direct UPDATE policies. Production has no report-rate-limit triggers. Direct updates can bypass the intended audited RPC path.
- **Branch / commit:** Integration candidate `78a648662dfeae99056024e65486b1d24fb06253`; includes `20261226070000_restrict_listing_report_write_privileges.sql`.
- **Environment:** Staging verified; production read-only.
- **Evidence:** Production and staging grants/policies/functions compared. Staging has reporter-only INSERT columns, no report UPDATE policies, admin RPCs, private rate-limit table and both report triggers. Staging's live effects match the new migration, but that migration version is not recorded in its ledger and was not redundantly applied.
- **Blocker:** Production dependencies and action constraints require clone rehearsal.
- **Next action:** Rehearse the migration bundle on a restored clone and verify non-admin denial plus atomic audit writes.
- **Exit criteria:** Browser roles cannot set moderation fields or update reports; admin state changes are performed only by authorized audited RPCs.

### GM-006 — Protect shared listing photographs

- **Priority / status:** P0 — INVESTIGATED
- **Task:** Prevent deletion of a photo object still referenced by another active listing.
- **Root cause:** Production Storage DELETE policy checks only the caller-owned folder. Staging uses `listing_photo_guard.can_delete_unreferenced_listing_photo(bucket_id, name)`.
- **Branch / commit:** Integration candidate `78a648662dfeae99056024e65486b1d24fb06253`.
- **Environment:** Production read-only; staging catalog inspected.
- **Evidence:** `storage.objects` policy comparison and staging guard function/policy.
- **Blocker:** Production two-account and concurrent shared-reference tests have not run.
- **Next action:** Rehearse guard, cleanup function and policy on a clone; test shared references and races.
- **Exit criteria:** Owner can delete only unreferenced owned objects; cross-owner deletion and shared-reference deletion are denied.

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

### GM-008 — Complete two-account marketplace and messaging acceptance

- **Priority / status:** P0 — BLOCKED
- **Task:** Run seller, buyer and admin journeys plus cross-account negative tests.
- **Root cause:** Staging currently has 0 Auth users, 0 profiles, 0 listings, 0 conversations and 0 messages. The Vercel preview is SSO-protected.
- **Branch / commit:** Integration candidate `78a648662dfeae99056024e65486b1d24fb06253`.
- **Environment:** Staging only.
- **Evidence:** Read-only counts from `auth.users`, `profiles`, `listings`, `conversations` and `messages`; Vercel preview protection metadata.
- **Blocker:** No disposable buyer/seller/admin test identities or operator access path.
- **Next action:** Configure preview access and create disposable test identities through normal signup; test on two sessions/devices.
- **Exit criteria:** Buyer/seller/admin journeys pass, including text/photo/voice send and receive, unread/seen, block/report, and cross-account data isolation.

### GM-009 — Restore Android staging build

- **Priority / status:** P1 — BLOCKED
- **Task:** Produce a staging Android debug APK.
- **Root cause:** GitHub Actions secret `GOMARKET_STAGING_SUPABASE_PUBLISHABLE_KEY` is absent. The workflow correctly stops before building rather than using a placeholder.
- **Branch / commit:** Integration candidate `78a648662dfeae99056024e65486b1d24fb06253`.
- **Environment:** GitHub Actions / staging.
- **Evidence:** Run #52007966440; 519 tests passed before the configuration gate.
- **Blocker:** Repository owner must add the staging publishable key as an Actions secret. Do not paste it into chat.
- **Next action:** Add the named secret in GitHub repository Settings → Secrets and variables → Actions, then rerun the workflow.
- **Exit criteria:** Android workflow passes and uploads a debug APK artifact.

### GM-010 — Resolve iOS simulator workflow

- **Priority / status:** P1 — BLOCKED
- **Task:** Obtain a completed unsigned iOS simulator build or explicitly defer iOS from the web-first launch.
- **Root cause:** Run #52007966456 is queued and has not executed any build steps. The prior run was cancelled before compilation.
- **Branch / commit:** Integration candidate `78a648662dfeae99056024e65486b1d24fb06253`.
- **Environment:** GitHub Actions / macOS runner.
- **Evidence:** Workflow run and job state; no runner/step output.
- **Blocker:** Runner allocation or queue capacity.
- **Next action:** Inspect the configured `xcode-27` runner label and availability; rerun or formally defer.
- **Exit criteria:** Successful unsigned simulator artifact and recorded test output, or documented post-launch deferral.

## Additional release workstreams

| Priority | Workstream | Status | Evidence / next action |
|---|---|---|---|
| P1 | Production deployment freshness | INVESTIGATED | Production alias still points to `df3c2dd` from 14 Dec while main is `cbef68e` from 26 Dec. Do not deploy without explicit approval and completed release gate. |
| P1 | Production message-level reporting | INVESTIGATED | Staging has `user_reports.message_id`; production does not. Include in production reconciliation and test chat-report submission. |
| P1 | Production Realtime conversations | INVESTIGATED | Production publication includes messages but not conversations; staging includes both. Rehearse on clone. |
| P1 | Privacy policy and terms | INVESTIGATED | Drafts exist under `docs/legal/`; obtain appropriate legal review and publish final documents before launch. |
| P2 | Cloudflare inventory | BLOCKED | No Cloudflare connector is available and the inspected integration tree contains no Wrangler/Cloudflare configuration. Obtain read-only Cloudflare account access. |
| P2 | Trademark and Sakpatenti fees | DISCOVERED | Historical preliminary identical-mark search is not legal clearance. Recheck official database, similarity and current fees before filing. |
| P2 | Physical-device acceptance | BLOCKED | Playwright viewport simulations are not physical Android/iPhone tests. Perform device testing after staging identities are available. |
| P2 | iOS/Android store applications | PROPOSED | Long-term direction; do not delay the web-first marketplace unless a specific launch requirement makes native apps essential. |

## Verified safeguards and limitations

- Both Supabase projects are PostgreSQL 17 in Tokyo.
- Staging and production environment URLs in Vercel are mapped to the intended Supabase projects; no key values are recorded here.
- Chat audio, chat photos and seller-verification buckets are private in both projects; listing photos are public by design.
- Production chat attachment policies check conversation participation and blocking; runtime two-account verification remains pending.
- Production RLS is enabled on all inspected public/private tables, but grants and policy conditions still require remediation.
- No production database, Auth, Storage, function, environment variable or deployment was changed.
- No paid service or subscription was purchased.
- CI success does not prove customer journeys, production RLS, physical-device behavior or legal readiness.

## Release gate

**Current decision: NOT READY.** P0 security, recoverability and two-account acceptance evidence is incomplete. PR #200 remains draft and unmerged. Production deployment requires a separate explicit owner authorization.
