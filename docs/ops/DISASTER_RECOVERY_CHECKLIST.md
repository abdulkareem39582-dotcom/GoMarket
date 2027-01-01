# GoMarket Disaster Recovery Checklist

**Last reviewed:** 2026-12-29  
**Status:** Production-derived restore NOT TESTED. Disposable local PostgreSQL/Auth/Storage restore mechanics PASS in CI. No hosted backup or restore was executed during this review.

This checklist describes the current backup artifacts and the steps that must be completed before GoMarket can claim recoverability. It is not authorization to restore, overwrite, export, or mutate a hosted project.

## 1. What the current backup set contains

### Database archive — `scripts/backup-local.ps1`

The script exports roles, schema, and data using the Supabase CLI, and separately writes a `storage-metadata.json` inventory. It encrypts the resulting archive with 7-Zip and writes a SHA-256 sidecar.

Important Supabase CLI behavior:

- The schema dump excludes definitions of Supabase-managed schemas such as `auth`, `storage`, `cron`, and `vault`.
- The pinned Supabase CLI 3.6.0 local data-only smoke verified a synthetic `auth.users` row and Storage bucket/object metadata in `data.sql`. The expanded CLI smoke now also verifies a synthetic identity, session, refresh-token row, and the user's encrypted password field. A synthetic TOTP MFA-factor row is now verified in the expanded CLI smoke ([run 52425328758](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52425328758), revalidated on the latest PR head in [run 52425558420](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52425558420)); a two-stack local restore now passes in [latest PR-head run 52435230457](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52435230457), including GoTrue password sign-in, pre-backup refresh-token exchange, restored TOTP challenge/verification to `aal2`, and PostgREST authorization; a synthetic encrypted 7z archive was tested, extracted, hash-verified and restored byte-for-byte through Storage API; actual hosted/production-generated archive restore and hosted/production-derived recovery remain unverified.
- Treat `data.sql` and the encrypted database archive as highly sensitive. The synthetic Auth row confirms Auth data can be present; restrict access, retention, and transfer accordingly.
- The script separately exports bucket/object metadata to `storage-metadata.json` as an inventory; this is not a substitute for the data dump.

The initial local CLI export-contract smoke passed on 2026-12-29 ([run 52420619041](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52420619041)). The expanded Auth-row assertions passed in [run 52424215820](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52424215820) and were revalidated on the current PR head in [run 52424870090](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52424870090): synthetic `auth.users` including encrypted password, `auth.identities`, `auth.sessions`, and `auth.refresh_tokens` were present in the data-only dump, alongside Storage bucket/object metadata; Storage object binary content was excluded. Both tests used a disposable local Supabase stack, not a hosted project. A SQL-level clean-target restore passed in [run 52426325726](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52426325726) and was revalidated on the latest PR head in [run 52427125092](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52427125092). GoTrue/PostgREST runtime restore, MFA challenge/verification and separate Storage API binary transfer passed in local two-stack CI [run 52435230457](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52435230457); the actual hosted `backup-storage.ps1` export/archive restore, production-derived backup/restore, and hosted-source behavior still need explicit validation.

### Storage binary archive — `scripts/backup-storage.ps1`

The script downloads object binaries from the configured GoMarket buckets:

- `listing-photos`
- `chat-photos`
- `chat-audio`
- `seller-verification`

It hashes downloaded objects, encrypts the archive, verifies the archive, and writes a SHA-256 sidecar.

This Storage-only archive does not contain Auth records, Auth provider configuration, project secrets, or bucket/object metadata. The synthetic `auth.users` row and Storage metadata were verified in the database data-only dump and Storage metadata is separately inventoried in `storage-metadata.json`.

## 2. What still needs separate recovery

The standard database dump does not restore the managed schema definitions or all platform configuration. A complete recovery also needs reviewed procedures for:

- Custom policies and triggers attached to `auth` and `storage` tables. Do not restore the full managed schema dump over the Supabase-provisioned schemas; extract and review only the custom policies/triggers and their dependencies.
- Supabase Auth provider settings, OAuth credentials, redirect URLs, SMTP/email configuration, and other Auth service settings.
- JWT signing secrets and API keys. Generate/configure these separately; do not assume source access tokens remain valid after a restore.
- Storage object binaries, transferred separately and checked against object hashes/counts.
- Cron jobs. The managed `cron` schema and scheduled jobs are not restored by the standard dump; recreate and verify schedules separately.
- Vault secrets, Edge Functions and their environment variables, custom domains/DNS, Cloudflare configuration, Vercel project configuration, and external service credentials.
- Any custom database roles with LOGIN passwords; role passwords are not included in the standard dump and must be reissued securely.

## 3. Restore rehearsal procedure — approval required

Never rehearse a restore against production or the live staging project. Use a newly created, isolated Supabase environment with compatible Postgres, Auth, Storage, and extension versions.

Before a production-derived rehearsal:

1. Obtain explicit approval for the source backup export and isolated restore target. Confirm that the archive may contain Auth data, password hashes, MFA secrets, refresh tokens, object names, and custom metadata.
2. Record source Postgres version, Supabase CLI version, enabled extensions, project configuration, and the exact backup-set ID.
3. Verify both archive SHA-256 sidecars and test the encrypted 7-Zip archives before extracting them.
4. Prepare the isolated target and reset default privileges before restoring, so broader target defaults do not silently widen Data API access.
5. Restore roles, schema, and data in the order and transaction mode documented by Supabase. Review version mismatches and extension availability before the final restore.
6. Restore only reviewed custom Auth/Storage policies and triggers. Recreate cron jobs, Vault secrets, Auth provider settings, SMTP, Edge Functions, domains, and project secrets separately.
7. Transfer Storage binaries separately. Verify expected bucket/object counts, per-object hashes, and private/public bucket behavior.
8. Verify Auth users, sessions, password sign-in, MFA, profile creation trigger, RLS policies, grants, SECURITY DEFINER functions, triggers, cron schedules, and buyer/seller/admin journeys.
9. If the recovery policy requires users to sign in again, plan session invalidation explicitly and only after approval.
10. Record recovery time, missing objects/rows, failures, operator actions, and final sign-off. Do not expose the restored service to users until the acceptance checks pass.

Follow the current Supabase guide for exact CLI export/restore commands and version-specific caveats: https://supabase.com/docs/guides/self-hosting/restore-from-platform

## 4. Current evidence and gaps

| Area | Current evidence | Status |
|---|---|---|
| Database backup script | Source-reviewed; not run against a hosted project | Not operationally verified |
| Storage binary backup script | Source-reviewed; not run against a hosted project | Not operationally verified |
| Synthetic PostgreSQL archive/restore | PostgreSQL 17 custom archive restored into a clean disposable database; RLS, helpers, grants and synthetic data checked | PASS |
| Supabase CLI local export contract | Local CLI 3.6.0 smoke confirmed managed table definitions are omitted while a synthetic `auth.users` row and Storage metadata are included in data-only output; Storage object binary content is excluded. Synthetic verified TOTP factor and two-stack local restore verified; GoTrue password/refresh/MFA runtime, PostgREST authorization and Storage API binary transfer passed in CI run 52435230457; actual hosted/production-generated Storage archive and hosted-source recovery remain unverified. | PASS (limited local evidence) |
| Supabase CLI remote export | Not executed against a hosted project | Not verified |
| Production-derived restore | Not executed | Release gate |
| Auth-user/session recovery | Local two-stack restore verified password hash, identity, session and pre-backup refresh-token exchange; GoTrue password login and TOTP challenge/verify to `aal2` passed, with PostgREST admin-row read. Production-derived and hosted restore remain untested. | PASS (limited local evidence) |
| Storage bucket/object metadata | Synthetic bucket/object rows appeared in local data-only dump and metadata inventory | PASS (local only) |
| Storage object binary recovery | Synthetic encrypted 7z archive header protection, archive test/extract, per-object SHA-256, target Storage upload and byte-for-byte retrieval passed; actual hosted `backup-storage.ps1` archive restore remains untested | Partial local evidence |
| Auth/Storage custom policies and triggers | Separate reviewed extraction/recovery still required | Not verified |
| Off-site backup | Not uploaded | Not configured |
| Retention | Local retention is opt-in; off-site retention not configured | Incomplete |
| RPO/RTO | Not established | Open |

The synthetic PostgreSQL smoke is documented in [synthetic-backup-restore-smoke-2026-12-29.md](synthetic-backup-restore-smoke-2026-12-29.md). It is deliberately not described as a production restore or as proof that the PowerShell remote backup scripts work.

## 5. Safety boundaries

- Do not download or extract production customer data without explicit approval.
- Do not restore into production or staging during a rehearsal.
- Do not apply migrations, change Auth/Storage settings, rotate secrets, or modify project configuration as part of a restore test without explicit approval.
- Keep PR #267 draft and unmerged until release gates are reviewed.
- No production-derived restore or hosted project mutation was performed while preparing this checklist.


## 5. Backup retention failure protection

Both `scripts/backup-local.ps1` and `scripts/backup-storage.ps1` now preserve a newly verified archive and its SHA-256 sidecar if optional older-backup pruning fails. The scripts mark completion only after archive integrity verification and checksum creation, isolate retention cleanup errors as warnings, and restrict outer failure cleanup to incomplete archives. The retention candidate list explicitly excludes the current archive by full path, preventing timestamp ties from selecting the newly created backup for pruning. The prune count is reduced by one because the current archive is already retained, so `KeepLatestBackups` remains the total number of archives kept. The retention pipeline/count changes and Storage retention-failure parity passed exact-head PR CI on commit `8df594eda1bb5303f6573c1ded1ddaf79aebd2fe` on 29 Dec 2026 (GoMarket CI 52440307210; build 52440307198; production-schema smoke 52440307228; signed-JWT/Auth runtime smoke 52440307186). Push CI also passed (GoMarket CI 52440301947; build 52440301996; production-schema smoke 52440301931; signed-JWT/Auth runtime smoke 52440301982). The GoMarket CI run includes automated regression tests, native PowerShell AST validation, production bundle build, dependency audit, and Playwright browser smoke. Android debug build was skipped by workflow configuration. This does not establish hosted backup/restore success; no hosted export was performed.

## 6. Latest exact-head backup verification — 29 Dec 2026

At source commit `8df594eda1bb5303f6573c1ded1ddaf79aebd2fe`, PR GoMarket CI [52440307210](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52440307210), build [52440307198](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52440307198), production-schema smoke [52440307228](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52440307228), and signed-JWT/Auth runtime smoke [52440307186](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52440307186) all passed. Push GoMarket CI [52440301947](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52440301947), build [52440301996](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52440301996), production-schema smoke [52440301931](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52440301931), and signed-JWT/Auth runtime smoke [52440301982](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52440301982) also passed. Android debug build was skipped. The subsequent source-only cleanup removed a redundant nested Storage retention warning handler and added a regression assertion requiring exactly one handler; CI for those later commits is pending. No hosted backup/export/restore was run.
