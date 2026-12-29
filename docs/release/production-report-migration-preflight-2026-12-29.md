# Production report-migration preflight — 2026-12-29

Read-only catalog and aggregate checks for the GoMarket release-candidate migrations. No migration was applied and no live configuration or records were changed.

## Report/message integrity migration

Target migration: `20261227260000_align_user_report_message_integrity.sql`

| Check | Production | Staging |
|---|---|---|
| `user_reports.message_id uuid` exists | No | Yes |
| `user_reports_message_id_fkey` exists | No | Yes |
| `user_reports_reporter_message_unique` exists | No | Yes |
| INSERT policy `Users can submit reports about chat participants` exists | Yes | Yes |
| `messages` INSERT policy `Participants can send messages as themselves` exists | Yes | Yes |

Staging aggregate-only integrity check:
- Duplicate `(reporter_id, message_id)` pairs: 0
- Message reports without a conversation: 0
- Orphaned message references: 0

**Superseded by fresh live catalog inspection later on 29 Dec 2026:** production does have `user_reports.message_id`, the validated `ON DELETE SET NULL` foreign key, and both message-report indexes. The earlier statement that production lacked this column is stale. The current blocker is not the presence of the message reference; it is the remaining broad authenticated table/column write privileges and missing evidence-access audit gate, documented in `live-chat-security-comparison-2026-12-29.md`.

## Report rate-limit migration

Target migrations:
- `20261227150000_add_report_rate_limits.sql`
- `20261228200100_schedule_report_rate_limit_cleanup.sql`

Production read-only preflight:
- `private` schema exists.
- `pg_cron` extension is installed.
- Both report tables expose UUID `reporter_id`.
- `private.report_rate_limit_events` is absent.
- `private.enforce_report_rate_limit()` is absent.
- Both report-table rate-limit triggers are absent.
- Named cleanup job `gomarket-clean-report-rate-limit-events` is absent.

Staging already has the report-rate-limit event table and named cleanup job. The migration uses the existing named job and a shared per-user hourly budget for both report types.

## Moderation foundation remains a separate blocker

The report migrations do not resolve production's missing moderation event-history, listing-snapshot and operation-lock tables or the ten lifecycle/recovery RPCs. The production-specific moderation forward-port still requires a production-derived isolated rehearsal. Do not apply the staging migration history to production.

## Evidence boundary

Checks used schema/catalog metadata and aggregate counts only. No user IDs, message bodies, report text, Auth records, or Storage objects were read. No database writes, migrations, or cron scheduling operations were performed.
