# Supabase security-advisor baseline — 2026-12-29

Scope: read-only inspection of the GoMarket production project and staging project. No schema, Auth, Storage, Edge Function, or project settings were changed.

## Production

Security advisor findings:

- `rls_enabled_no_policy` (INFO): three private-schema event/rate-limit tables have RLS enabled and no policies:
  - `private.chat_attachment_upload_events`
  - `private.rate_limit_events`
  - `private.seller_verification_upload_events`
- `anon_security_definer_function_executable` and `authenticated_security_definer_function_executable` (WARN): `public.get_seller_follower_count(uuid)` is callable by both browser roles. Its reviewed body returns only `count(*)` from `public.seller_follows`, is SQL/STABLE, and pins `search_path = ''`. This is an intentional public aggregate endpoint, not an admin mutation endpoint.
- `auth_leaked_password_protection` (WARN): leaked-password protection is disabled. This is an Auth project setting and remains an explicit-approval/configuration task; it was not changed.

## Staging

Security advisor findings:

- `rls_enabled_no_policy` (INFO): the same four private event/rate-limit tables, plus `public.user_moderation_operation_locks`, have RLS enabled and no policies.
- The five tables were checked directly: neither `anon` nor `authenticated` has SELECT, INSERT, UPDATE, or DELETE table privileges. The lack of policies is therefore closed-by-default for browser roles, not an exposed table.
- The advisor flags authenticated EXECUTE on ten `admin_*` SECURITY DEFINER functions. Each of the ten function definitions was checked and contains both an `auth.uid()` check and an `admin_users` membership check, with an explicit administrator-access error. Authenticated EXECUTE is required by the current admin client path; the function bodies enforce authorization.
- The public `get_seller_follower_count(uuid)` aggregate endpoint has the same intentional exposure as production.

## Interpretation and remaining work

- Do not blindly revoke the public follower-count function or authenticated admin RPC grants: doing so would break intended product paths. Preserve the function-level authorization checks and test them with non-admin and admin accounts during acceptance.
- Keep the private event tables inaccessible to browser roles. Do not add permissive policies merely to silence the advisor.
- Enable production leaked-password protection only after explicit approval and a controlled Auth configuration change.
- These advisor results do not establish full application security. They do not replace negative authorization tests, a production-schema clone rehearsal, or real buyer/seller/admin acceptance.

## Evidence boundary

Catalog and function-definition queries only; no user rows, message bodies, report contents, credentials, or Storage objects were read. No migrations were applied and no project settings were changed.
