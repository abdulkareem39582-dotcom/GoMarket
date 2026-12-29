# Synthetic PostgreSQL backup/restore smoke — 2026-12-29

## Result

**PASS** on RC source head `101b16da3581bc25c27318747f45ba6e52beea0a`.

- Production schema migration + synthetic restore workflow: [52419453622](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52419453622)
- Standalone production build: [52419453591](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52419453591)

The workflow creates a PostgreSQL 17 custom-format archive from the disposable schema-migration smoke database, verifies its TOC and SHA-256, restores it into a new clean database, and checks the restored result.

## Verified after restore

- Synthetic sentinel data row survives the dump/restore round trip.
- Public RLS-enabled tables and RLS policies are present.
- Audited admin RPC and conversation/listing/chat-report security helper functions are present.
- Least-privilege contracts survive restore:
  - Authenticated users cannot INSERT profiles.
  - Authenticated users can update their own profile bio column.
  - Authenticated users cannot update `identity_verified`.
  - Authenticated users cannot INSERT a message with a client-supplied `read_at`.
  - Authenticated recipients retain the narrow `read_at` UPDATE grant.
- Synthetic Storage bucket/object metadata can be exported as the same JSON shape used by the database backup script and survives the disposable database restore.

The rehearsal runs entirely against the GitHub Actions PostgreSQL 17 service and synthetic rows. No hosted Supabase project or customer data is used.

## Important limitations

This is a **synthetic PostgreSQL restore smoke**, not a full GoMarket disaster-recovery rehearsal. It does not execute `scripts/backup-local.ps1` or `scripts/backup-storage.ps1`, and it does not verify:

- The actual remote Supabase CLI exports or encrypted 7-Zip archive workflow.
- Production-derived backup completeness or restoration into an isolated Supabase project.
- Auth users, provider configuration, refresh sessions, or project secrets.
- Storage object binaries, download integrity, or binary re-upload.
- Off-site backup retention, encryption-key custody, or recovery-time objectives.

The real production-backup-derived restore remains a release gate and requires an approved isolated environment. No production or staging changes were made. PR #267 remains draft and unmerged.
