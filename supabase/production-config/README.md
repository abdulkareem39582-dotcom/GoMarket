# GoMarket Production Database Configuration

Project: GoMarket
Project Reference: rxfqmhcgdzcyqnaezxfp
Environment: Production

## Database schema
- Public and private schemas exported.
- Full schema export: ../schema-baseline-full.sql
- All 10 production table triggers verified in the export.
- RLS policies and settings included in the export.

## Installed extensions
- pg_cron 1.6.4
- pg_stat_statements 1.11
- pgcrypto 1.3
- plpgsql 1.0
- supabase_vault 0.3.2
- uuid-ossp 1.1

## Event triggers
- ensure_rls
- issue_graphql_placeholder
- issue_pg_cron_access
- issue_pg_graphql_access
- issue_pg_net_access
- pgrst_ddl_watch
- pgrst_drop_watch

## Realtime publication
Publication: supabase_realtime

Tables:
- admin_audit_logs
- listing_reports
- listings
- message_reactions
- messages
- profiles
- support_tickets
- user_blocks
- user_notifications
- user_reports

## Important
This is a production configuration record, not an executable migration.
Do not blindly recreate Supabase-managed event triggers or extensions.
