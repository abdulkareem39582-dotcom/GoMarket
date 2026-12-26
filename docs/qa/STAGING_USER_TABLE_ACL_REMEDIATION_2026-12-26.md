# Staging user-owned table ACL remediation — 2026-12-26

Status: APPLIED / TESTED / VERIFIED in staging. Production unchanged.

- Staging project: xrkcbyohxnhbafqgrkfa.
- Applied migration history: 20261226003419 / revoke_excess_user_owned_table_privileges.
- CLI: Supabase CLI 3.8.0; generated with supabase migration new revoke_excess_user_owned_table_privileges.
- Removed authenticated table-level REFERENCES, TRIGGER, TRUNCATE, MAINTAIN on public.user_blocks and public.user_notifications.
- Removed separate column-level REFERENCES grants from every column on both tables.
- Preserved authenticated SELECT, INSERT, UPDATE, DELETE.
- Post-apply has_table_privilege checks: all four excess privileges false; CRUD true.
- information_schema.column_privileges: zero anon/authenticated REFERENCES grants on either table.
- Seven existing RLS policies unchanged; both tables remain at zero rows; no DML performed.
- Targeted ACL tests: 3 passed.
- Full repository tests: 505 passed, 0 failed.
- npm run build: passed.
- npm audit --audit-level=high: 0 vulnerabilities.
- git diff --check: passed.
- Rollback GRANT statements are documented in the migration file; reapplying them would restore the defect and is not recommended.
- Separate remaining risk: broad public-schema default ACLs for future tables remain to be reviewed; this migration intentionally does not change global defaults.
