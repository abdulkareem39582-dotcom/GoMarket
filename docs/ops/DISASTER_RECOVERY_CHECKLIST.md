# GoMarket disaster-recovery completion checklist

**Status: NOT COMPLETE — operational plan only.**  
**Production:** `rxfqmhcgdzcyqnaezxfp`  
**Staging:** `xrkcbyohxnhbafqgrkfa`  
**Last read-only Storage inventory:** 2026-12-27  
**No backup, export, restore, or production mutation was performed while preparing this checklist.**

This document prevents a database dump or object archive from being incorrectly described as a complete GoMarket recovery set.

## 1. Required independent recovery components

| Component | Current tooling / source | Completion status |
|---|---|---|
| Postgres roles/schema/application data | `scripts/backup-local.ps1` | Script contract tests only; no real export |
| Storage object binaries | `scripts/backup-storage.ps1` | Script contract tests only; no real export |
| Storage bucket/object metadata | Supabase documented CLI schema/data dump workflow | Included by documented dump workflow; actual restore still unverified |
| Auth database records (users/identities/factors) | Supabase documented CLI data dump workflow | Included in documented data dump; restore still unverified and highly sensitive |
| Auth/project configuration | Supabase Dashboard / CLI config | Not captured or reviewed |
| Edge Function source and versions | `supabase/functions/` plus deployed inventory | Source/version reconciliation incomplete |
| Edge Function secrets / project secrets | Supabase secrets store | Not exported; must be re-entered securely |
| Vercel project settings and domains | Vercel project | Not included |
| Cloudflare DNS/Workers/rules | Cloudflare account | Access/inventory unavailable |
| Off-site encrypted copy | Independent storage provider | Not configured |
| Restore rehearsal | Disposable isolated project | Not performed |

## 2. Production Storage inventory snapshot

Read-only query results on 2026-12-27:

| Bucket | Public | Objects | Recorded bytes |
|---|---:|---:|---:|
| `chat-audio` | No | 18 | 17,795,546 |
| `chat-photos` | No | 0 | 0 |
| `listing-photos` | Yes | 12 | 1,922,139 |
| `seller-verification` | No | 0 | 0 |

Total: 30 objects, 19,717,685 recorded bytes (about 18.8 MiB). Counts and sizes are a point-in-time snapshot, not a backup verification. Re-query immediately before a real backup.

Staging contained zero objects in all four buckets at the time of this inventory. Never use staging as a substitute for production object content.

## 3. Storage binary and metadata requirements

Supabase documentation describes the database CLI backup as separate roles, schema, and data dumps. The schema/data dump workflow preserves Storage bucket/object metadata (with exclusions for unsupported vector/analytics tables where applicable); the Storage object binaries remain separate. The current `scripts/backup-local.ps1` follows that documented three-dump shape. The current `scripts/backup-storage.ps1` copies configured bucket binaries only.

Before calling the Storage backup complete:

1. Confirm the database dump actually contains the expected `storage.buckets` and `storage.objects` schema/data for this project; do not infer inclusion solely from non-empty SQL files.
2. Capture bucket definitions, visibility, file-size and MIME restrictions, and bucket policies in the schema dump; compare them after restore.
3. Ensure the object binary archive maps exactly to metadata rows. Verify object count, byte totals, per-object SHA-256, and missing/extra object paths.
4. Rehearse restoring database metadata and binaries into a disposable isolated project. Verify object downloads and private/public access behavior under intended RLS policies.
5. Do not run a restore against production as a rehearsal.

The Storage binary helper must continue to state that metadata comes from the database dump and that the combined recovery set is not restore-tested until proven in an isolated project.

## 4. Auth recovery requirements

The documented Supabase CLI data dump includes Auth database records and may contain password hashes, MFA factor secrets, and active refresh tokens. These files are highly sensitive and require strict access controls, encryption, and secure deletion after restore. Do not improvise a separate password-hash or MFA export.

The database dump does not replace a configuration inventory. Before a release, the owner/operator must prepare a restricted recovery record containing:

- Auth site URL and allowed redirect URLs.
- Email confirmation and password recovery settings.
- SMTP/provider configuration and template configuration.
- OAuth provider names, enabled state, callback URLs and setup instructions.
- CAPTCHA/Turnstile configuration identifiers and verification procedure.
- Phone/SMS provider configuration and confirmation/MFA settings.
- Auth rate limits and session/JWT settings.
- Required Auth users/identities recovery method and documented limitations.

Never store provider client secrets, SMTP passwords, signing secrets, API keys, access tokens, MFA factors, recovery codes, or raw credentials in Git, issue comments, ordinary logs, or this repository.

Do not assume users can be recreated with their original passwords. Password hashes and active sessions are not a portable recovery guarantee. Establish a tested user migration/recovery path that preserves account identity where supported and forces secure password recovery when needed. Do not export or retain password hashes or MFA secrets as an improvised backup.

A config pull/diff may help inventory supported non-secret settings, but masked values and external provider credentials are not backed up. Review any generated config locally before committing; never run config push as part of a backup.

## 5. Edge Function and platform configuration

For each deployed Edge Function, preserve:
- Exact source and dependency files.
- Function name, deployed version, JWT verification setting and source hash.
- Required secret names (not secret values) and secure re-entry procedure.
- Database dependencies and expected grants/policies.
- Smoke tests and rollback source/version.

Current read-only function inventory:
- Production: `moderate-user` v2.
- Staging: `moderate-user` v3 and `cleanup-listing-photos` v4.

This is not approval to deploy staging functions to production.

Also preserve Vercel environment-variable names and target scopes without revealing values, build settings, domains, redirects, and rollback deployment identifiers. Cloudflare inventory remains an open task.

## 6. Secure backup handling

- Use a dedicated encrypted archive with header encryption and strong unique passphrases.
- Store the passphrase in a separate approved password manager; never alongside the archive.
- Verify archive integrity and SHA-256 checksums after transfer.
- Keep at least one encrypted copy in an independent off-site location with access restricted to recovery operators.
- Keep an immutable or versioned copy where available.
- Define retention and secure deletion rules. These archives contain personal data and must not be treated as ordinary build artifacts.
- Record who created, transferred, accessed and restore-tested each backup.
- Define RPO (maximum acceptable data loss) and RTO (maximum acceptable recovery time).

## 7. Restore acceptance gates

A restore is not complete until a disposable isolated project passes all of these:

- [ ] Archive decryption, integrity and checksum verification.
- [ ] Postgres schema, roles, constraints, indexes, policies, triggers, functions and grants.
- [ ] Table row counts and application-level consistency checks.
- [ ] Storage bucket settings and object metadata reconciliation.
- [ ] All object binaries present and per-object hashes match.
- [ ] Private bucket access denied to unrelated users; owner/admin access works.
- [ ] Public listing images resolve correctly.
- [ ] Auth user/account recovery procedure works with test accounts.
- [ ] Edge Functions deploy with required secrets re-entered securely.
- [ ] Vercel preview points only to the restored isolated project.
- [ ] Two-account buyer/seller smoke tests and admin security checks pass.
- [ ] Restore duration and data-loss point are recorded; RPO/RTO are updated.

## 8. Current release decision

**DISASTER RECOVERY: NOT VERIFIED. PRODUCTION RELEASE: BLOCKED.**

The scripts are not evidence that a real backup exists. The documented CLI workflow includes Storage metadata and Auth database records, but the actual project dump contents have not been inspected or restored. No production data has been downloaded or changed as part of this checklist. The next operator run must be explicitly authorized, scheduled, encrypted, independently stored, and followed by a restore rehearsal in an isolated project.
