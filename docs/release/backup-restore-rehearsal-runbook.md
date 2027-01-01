# GoMarket backup restoration rehearsal runbook

**Status:** procedure drafted; no hosted backup has been taken or restored. Disposable local SQL/Auth/Storage restore mechanics have been exercised in CI; no hosted or production-derived backup/restore has been performed.
**Scope:** restore only into a newly created, isolated, non-production Supabase project or an isolated local PostgreSQL target.
**Never use this procedure against production or the existing staging project.** The database restore is destructive to its target and must not be pointed at either live project.

## 1. What the current backup pair contains

Run the existing scripts separately with the exact source project ref and **the same BackupSetId**. Generate one unique ID (for example, `gomarket-20261228-preflight-01`) and pass it to both scripts. The ID is written into both manifests and both archive filenames. The scripts refuse to overwrite an existing set ID.

```powershell
$BackupSetId = "gomarket-20261228-preflight-01"
.\scripts\backup-local.ps1 -ProjectRef "<exact-project-ref>" -BackupSetId $BackupSetId -AcknowledgeSensitiveDataExport
.\scripts\backup-storage.ps1 -ProjectRef "<exact-project-ref>" -BackupSetId $BackupSetId -AcknowledgeSensitiveDataExport
```

- `scripts/backup-local.ps1`: encrypted 7-Zip archive containing `roles.sql`, `schema.sql`, `data.sql`, `storage-metadata.json`, and a manifest.
- `scripts/backup-storage.ps1`: encrypted 7-Zip archive containing the four configured Storage bucket object binaries, per-object SHA-256 manifest, and a backup manifest.

**Important coverage distinction:** the Supabase CLI schema dump excludes managed Auth/Storage table definitions, while the data-only dump includes the user data and Storage object metadata. The pinned GoMarket Supabase CLI 3.6.0 smoke verifies a synthetic `auth.users` row, encrypted password, identity, session, refresh token, verified TOTP `auth.mfa_factors` row and Storage metadata, then runs a complete two-stack local restore rehearsal. Latest PR-head CI run [52435230457](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52435230457) started a second isolated Supabase stack with its own GoTrue, PostgREST, Auth/Storage schema and database; restored the CLI roles, application schema and Auth/Storage data; and verified the restored Auth user/password hash, identity, session, refresh token, verified TOTP factor and Storage object metadata. Against the restored target's actual services, it then proved password sign-in, exchange of a pre-backup refresh token, TOTP challenge/verification to an `aal2` JWT, and a PostgREST read of the restored admin membership. The source/target stacks were local disposable instances only. The same run also built a synthetic encrypted 7z archive using the same bucket/object directory layout as `backup-storage.ps1`, verified header encryption and the archive SHA-256 sidecar, tested and extracted the archive, validated `OBJECTS-SHA256.txt`, uploaded the extracted object to the restored target, and verified byte-for-byte retrieval. This proves local synthetic archive/Storage API restore mechanics. It does not prove the actual `backup-storage.ps1` remote export against a hosted project or restoration of a production-generated archive. It does not prove remote CLI export behavior against a hosted source, a production-derived or hosted backup/restore, actual hosted/production-generated Storage archive restore, recreate custom policies/triggers on managed `auth`/`storage` schemas, or restore Auth provider/project settings, API keys, project secrets, Edge Functions, Realtime publication settings, cron jobs or Vault secrets. The current backup pair is not a complete project image. Do not claim full hosted project recoverability until these separate items and a production-derived rehearsal are proven.

The archives contain sensitive marketplace data, including database records and Storage object names/owner metadata. Restrict access, retain the encryption password separately, and do not upload them to public or unapproved storage. Both scripts require the explicit `-AcknowledgeSensitiveDataExport` switch before any remote export/download. They refuse to reuse a pre-existing temporary plaintext workspace; inspect and securely remove an interrupted workspace manually before retrying.

## 2. Prepare a safe target

1. Obtain explicit approval for any paid resource or new Supabase project. Do not create a branch/project that could incur charges without that approval.
2. Create a fresh, isolated non-production target in the same region where practical. Do not reuse production or staging.
3. Record its project ref and database connection string in a secure local secret store; never commit them or paste them into chat.
4. Confirm the target contains no valuable data. The restore procedure replaces database objects/data and is not a merge.
5. Keep production and existing staging credentials out of the restore terminal session. Use only the isolated target credentials.
6. Install the Supabase CLI, Docker, PostgreSQL client tools (`psql`), and 7-Zip. Both backup scripts fail closed unless `supabase --version` reports the currently verified CLI `3.6.0`; each archive manifest records the CLI version. To move to another CLI version, first update and pass the disposable export/Storage contract smoke, then update the script guard and tests.

## 3. Verify and extract the backup pair

1. Verify each archive's SHA-256 against its adjacent `.sha256` sidecar before extraction.
2. Test each encrypted archive with 7-Zip's archive-test command and the separately stored password.
3. Extract each archive into separate, access-restricted temporary directories.
4. Check that the database archive contains non-empty `roles.sql`, `schema.sql`, `data.sql`, `storage-metadata.json`, and `BACKUP-MANIFEST.txt`. Confirm the manifest records Auth data as included, and compare its stated verification scope with the actual CLI version. The latest PR-head two-stack rehearsal [run 52435230457](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52435230457) verified those Auth and Storage rows in the restored target, then passed GoTrue password sign-in, pre-backup refresh-token exchange, restored TOTP challenge/verification to `aal2`, and PostgREST authorization. Synthetic encrypted 7z archive extraction, per-object SHA-256 verification and Storage API restore passed byte-for-byte; actual hosted/production-generated archive restore and hosted-source recovery remain unverified.
5. Check that the Storage archive contains all expected bucket directories and `OBJECTS-SHA256.txt`. Recompute each extracted object's SHA-256 and compare it with that manifest.
6. Stop if the two archives identify different source project refs or different BackupSetId values. They must be a coordinated pair. The exports are still sequential rather than transactionally snapshot-consistent: a busy project can change between the database metadata export and Storage binary download. Record both manifest timestamps, minimize writes during backup where operationally feasible, and reconcile metadata/object counts and hashes before calling the set restorable.

Example local checks (replace paths; do not include passwords in command arguments):

```powershell
Get-FileHash -Algorithm SHA256 -LiteralPath "C:\secure-backups\gomarket-db-<stamp>.7z"
Get-Content -LiteralPath "C:\secure-backups\gomarket-db-<stamp>.7z.sha256"
& "C:\Program Files\7-Zip\7z.exe" t "C:\secure-backups\gomarket-db-<stamp>.7z"
```

Repeat for the Storage archive. A successful archive test alone does not prove that the SQL can be restored or that the object set matches the metadata export.

## 4. Restore the database into the isolated target

Follow the current Supabase CLI backup/restore guide linked below. Use the target's connection string only.

Before schema restore, review and apply the documented target-default-privilege revocations so the fresh project's default grants do not silently widen access:

```sql
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM anon, authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON FUNCTIONS FROM anon, authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON SEQUENCES FROM anon, authenticated;
```

Then use the documented logical restore order (roles, schema, data) with `psql --single-transaction --variable ON_ERROR_STOP=1`, and the documented `SET session_replication_role = replica` before loading data where required by the project. Do not improvise around restore errors by disabling security controls or dropping objects. Record every error and stop for review.

Important:
- Review `roles.sql` for platform-managed role grants that may need to be omitted on a manually created target, following the Supabase guide's troubleshooting section.
- Recreate any non-default extensions and required database settings on the isolated target before validation.
- Do not copy the old project's migration history into the target as a shortcut. For GoMarket, production and staging migration ledgers diverge; migration reconciliation is a separate reviewed activity.
- A successful SQL restore is not proof of correct RLS, grants, triggers, functions, or runtime behavior.

## 5. Restore Storage separately

Do not insert `storage-metadata.json` directly into Supabase-managed `storage.objects` or assume restoring those rows restores the object binaries.

Use the supported Supabase Storage transfer workflow to:
1. Recreate each bucket with the correct public/private setting, file-size limit, and MIME restrictions.
2. Upload each extracted object binary to its exact bucket and object path.
3. Reapply required object custom metadata and ownership semantics through supported APIs where possible.
4. Recreate and verify the Storage RLS policies and any custom triggers/functions from reviewed migration source.
5. Compare bucket/object counts and per-object hashes with the manifests. Verify a sample of public listing photos and private chat/verification objects using authorized test identities.

Do not copy production object binaries into staging or another shared environment without a separate privacy review and explicit approval. Prefer synthetic test fixtures for functional acceptance.

## 6. Reconfigure platform-managed services

The logical database and Storage archives do not restore the whole Supabase project. Separately inventory and configure, only on the isolated target:

- Auth providers, email templates, redirect URLs, CAPTCHA/Turnstile, rate limits, leaked-password protection, and other Auth settings.
- API keys and secrets, regenerated for the target rather than copied into source control.
- Edge Functions and their per-function secrets and JWT settings.
- Realtime publication membership and settings.
- Storage bucket configuration and custom policies/triggers.
- Database extensions, webhooks, integrations, network restrictions, and project settings.

Do not copy production service-role keys, database passwords, or project secrets into test clients or GitHub.

## 7. Acceptance checklist

The rehearsal is complete only when evidence is recorded for all applicable items:

- [ ] Both encrypted archives pass SHA-256 and archive-integrity checks.
- [ ] Database restore completes with no ignored SQL errors.
- [ ] Table, column, constraint, index, trigger, function, RLS, and grant inventories match the expected source snapshot.
- [ ] Row counts for launch-critical tables are reconciled without exposing user content in logs.
- [ ] Storage bucket settings and object counts reconcile; object hashes match.
- [x] Validate a restored local target through GoTrue/PostgREST: password sign-in, pre-backup refresh-token exchange, restored MFA challenge/verification, and an authenticated PostgREST read (CI run 52435230457). This is disposable local evidence, not hosted or production-derived recovery.
- [x] Transfer a synthetic Storage object through the source and target Storage APIs and verify byte-for-byte retrieval (CI run 52435230457).
- [ ] Run the actual `backup-storage.ps1` export against an approved hosted source and restore that resulting archive to a clean isolated target; verify every object hash.
- [ ] Rehearse production-derived backup/restore in an approved isolated environment.
- [ ] Auth provider/settings and Edge Function configuration is deliberately recreated and verified.
- [ ] Buyer, seller, and admin acceptance tests pass on isolated test identities.
- [ ] Negative authorization tests prove account isolation and deny non-admin moderation access.
- [ ] Recovery time and operator steps are recorded; any missing component is listed as a gap.

Keep the evidence metadata-only where possible. Do not include user messages, private documents, tokens, passwords, or object contents in the report.

## 8. Stop conditions

Stop immediately if the target ref is not the approved isolated target; if a command resolves to production or existing staging; if the archive pair is mismatched; if restore needs an unreviewed destructive workaround; if any secret would be exposed; or if the process requires a paid resource that has not been approved.

No GoMarket production or staging database, Storage, Auth, migration history, secrets, or project settings may be changed as part of this rehearsal without explicit approval.

## References

- [Supabase: Backup and Restore using the CLI](https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore)
- [Supabase: Database Backups](https://supabase.com/docs/guides/platform/backups)
- [Supabase CLI reference: `db dump` excludes managed `auth` and `storage` schemas](https://supabase.com/docs/reference/cli/supabase-db-dump)

The procedure above is an operator runbook, not an automated restore script. The hosted procedure has not been executed. Disposable local restore tests are separate evidence and do not prove a hosted backup or production-derived restore. A successful backup archive test alone is not a restore test.

## 9. Backup retention failure handling

Both backup scripts set a completion marker only after the encrypted archive passes 7-Zip integrity testing and a SHA-256 sidecar is written. Optional `-PruneOlderBackups` cleanup is isolated in a separate try/catch. The retention candidate list also explicitly excludes the current archive by full path, so timestamp ties cannot cause the just-created backup to be selected for pruning. The prune count is reduced by one because the current archive is already retained, so `KeepLatestBackups` remains the total number of archives kept. A retention-cleanup failure emits a warning and must not remove the newly verified archive or checksum. Regression coverage is in `tests/backup-storage-script-contract.test.js`; the retention pipeline/count changes and Storage retention-failure parity passed exact-head PR CI on commit `8df594eda1bb5303f6573c1ded1ddaf79aebd2fe` on 29 Dec 2026 (GoMarket CI 52440307210; build 52440307198; production-schema smoke 52440307228; signed-JWT/Auth runtime smoke 52440307186). Push CI also passed (GoMarket CI 52440301947; build 52440301996; production-schema smoke 52440301931; signed-JWT/Auth runtime smoke 52440301982). The GoMarket CI run includes automated regression tests, native PowerShell AST validation, production bundle build, dependency audit, and Playwright browser smoke. Android debug build was skipped by workflow configuration. This is source/CI evidence only; the scripts have not been run against a hosted project.

## 10. Latest exact-head verification — 29 Dec 2026

At source commit `8df594eda1bb5303f6573c1ded1ddaf79aebd2fe`, all PR checks passed: GoMarket CI [52440307210](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52440307210), build [52440307198](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52440307198), production-schema smoke [52440307228](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52440307228), and signed-JWT/Auth runtime smoke [52440307186](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52440307186). Push workflows also passed: GoMarket CI [52440301947](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52440301947), build [52440301996](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52440301996), production-schema smoke [52440301931](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52440301931), and signed-JWT/Auth runtime smoke [52440301982](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52440301982). Android debug build was skipped by workflow configuration. The subsequent source-only cleanup removed a redundant nested Storage retention warning handler and added a regression assertion requiring exactly one handler. These latest source commits are awaiting their own CI. No hosted backup/export was run.
