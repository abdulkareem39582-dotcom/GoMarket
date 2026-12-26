# Staging public-schema default ACL remediation — 2026-12-26

**Status: APPLIED / TESTED / VERIFIED in staging. Production unchanged.**

Staging project: xrkcbyohxnhbafqgrkfa  
Applied migration: 20261226003913 / restrict_public_default_ddl_privileges  
Migration generator: Supabase CLI 3.8.0, via supabase migration new restrict_public_default_ddl_privileges.

## Scope and cause

All 25 existing public application tables are owned by postgres. Its public-schema default ACLs previously granted anon and authenticated SELECT, INSERT, UPDATE, DELETE, REFERENCES, TRIGGER, TRUNCATE, and MAINTAIN on every future table it creates.

The migration revokes only REFERENCES, TRIGGER, TRUNCATE, and MAINTAIN from anon and authenticated for future public tables created by postgres. It preserves their default CRUD grants and all service_role default privileges. Existing table ACLs are not changed by ALTER DEFAULT PRIVILEGES; the earlier table-specific migration separately hardens user_blocks and user_notifications.

The supabase_admin public-schema defaults remain unchanged: the connected migration role is postgres, which is not a member of supabase_admin, and none of the 25 current public application tables is owned by supabase_admin. This is a residual scope limitation if future application tables are ever created by supabase_admin; do not treat those defaults as fixed.

## Verification

The migration itself creates a uniquely named disposable public table as postgres, checks that anon and authenticated have no REFERENCES, TRIGGER, TRUNCATE, or MAINTAIN, confirms their default CRUD remains, confirms service_role DDL privileges remain, then drops the probe table. The migration aborts on any failed assertion.

Post-apply:
- pg_default_acl for postgres/public has no REFERENCES, TRIGGER, TRUNCATE, or MAINTAIN grants to anon or authenticated.
- The disposable probe table does not exist after migration completion.
- Existing user_blocks and user_notifications CRUD remains available to authenticated, with RLS unchanged.
- Full repository tests: 507 passed, 0 failed.
- npm run build: passed.
- npm audit --audit-level=high: 0 vulnerabilities.
- Production project was not modified.

## Rollback

If a verified dependency requires the removed defaults, use the exact ALTER DEFAULT PRIVILEGES GRANT statement documented in the migration file. This would restore the unnecessary browser DDL privileges and is not recommended.
