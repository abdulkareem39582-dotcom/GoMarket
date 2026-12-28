# Supabase security advisor and RPC ACL snapshot — 2026-12-29

## Scope and method

Read-only inspection of the live GoMarket production and staging Supabase projects. No SQL writes, migrations, Auth configuration changes, or Edge Function invocations were performed.

Advisor observations were returned with `observed_at` 2026-12-28 21:26:54 UTC. Function ownership, SECURITY DEFINER flags, function settings, ACLs, and function bodies were then read from PostgreSQL catalogs.

## Production

Security advisor findings:

- Three private-schema rate-limit / upload-event tables have RLS enabled and no policies: `private.chat_attachment_upload_events`, `private.rate_limit_events`, and `private.seller_verification_upload_events`. These are private implementation tables; no browser policy should be added merely to silence the advisor. Confirm role grants and schema exposure independently.
- `public.get_seller_follower_count(uuid)` is SECURITY DEFINER and executable by anon and authenticated. Its body only returns an aggregate count from `public.seller_follows`; it has an empty search_path and is owned by postgres. This appears to be an intentional public aggregate API, not an admin RPC. Retain only if the public follower-count feature requires it and its row visibility/aggregation behavior is accepted.
- Supabase Auth leaked-password protection is disabled. Enabling it is an Auth configuration mutation and requires explicit approval; it is a launch security improvement to schedule, not a silent change.

## Staging

Security advisor findings:

- Five RLS-enabled tables have no policies: the four private event/limit tables above plus `public.user_moderation_operation_locks`. The operation-lock table is intentionally inaccessible to browser roles; do not add a browser policy.
- Eleven SECURITY DEFINER functions are executable by authenticated users. Catalog inspection confirmed all eleven are owned by postgres, have an empty search_path, and have ACLs granting EXECUTE to authenticated (not anon). All eleven function bodies begin with a server-side `auth.uid()` / `admin_users` membership check and raise SQLSTATE 42501 when the caller is not an administrator:
  - `admin_clear_seller_verification_document`
  - `admin_moderate_listing`
  - `admin_record_report_evidence_view`
  - `admin_record_service_payment_review_note`
  - `admin_record_user_warning`
  - `admin_review_listing_risk_flag`
  - `admin_review_seller_verification`
  - `admin_update_listing_report`
  - `admin_update_support_ticket`
  - `admin_update_user_report`
  - `get_seller_follower_count`
- The ten admin RPCs are expected authenticated entry points protected by their in-function admin check. This catalog/source inspection does not replace negative runtime testing with a non-admin account. The service-payment RPC is outside the Batumi MVP scope and should remain deferred.
- `get_seller_follower_count(uuid)` is also public aggregate-only, with the same empty search_path and postgres owner as production.

## Decision and remaining validation

1. No immediate revoke of authenticated EXECUTE from the admin RPCs: doing so would break the admin console. Preserve the admin membership guard and require non-admin negative runtime tests before release.
2. Do not add policies to private event tables or the operation-lock table solely to clear informational advisor findings. Verify that anon/authenticated have no direct table privileges and that private schema remains unexposed.
3. Keep leaked-password protection as an explicit Auth configuration decision; do not change it without approval.
4. Repeat advisors and catalog checks immediately before any production rollout, because this is a time-stamped snapshot.
5. This inspection does not validate the production moderation schema reconciliation, RLS behavior under real JWTs, or buyer/seller/admin workflows.

## Evidence status

- Live advisor read: **verified**.
- PostgreSQL function owner / SECURITY DEFINER / search_path / ACL read: **verified**.
- Admin membership guard in each staging RPC body: **source/catalog verified**.
- Non-admin RPC denial at runtime: **not tested**.
- Any schema, grant, or Auth setting changes: **none**.

## Browser-role access to advisor-flagged tables

A follow-up read-only catalog check confirmed:

- In both projects, anon and authenticated have no USAGE on the `private` schema and no SELECT/INSERT/UPDATE/DELETE privileges on `private.chat_attachment_upload_events`, `private.rate_limit_events`, or `private.seller_verification_upload_events`.
- Staging `private.report_rate_limit_events` has the same deny-by-default browser-role result.
- Staging `public.user_moderation_operation_locks` has RLS enabled, but anon and authenticated have no table-level SELECT/INSERT/UPDATE/DELETE privileges. Public-schema USAGE is true as expected for the exposed schema; the missing table privileges prevent direct table access through ordinary grants.

This supports treating these no-policy findings as intentional private/internal tables rather than a need to create browser policies. It does not replace checking role inheritance, column grants, views, or function-mediated access.
