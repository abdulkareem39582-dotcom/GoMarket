# Supabase SECURITY DEFINER RPC review — 2026-12-23

## Scope and method

Read-only catalog and Supabase Advisor checks were run against GoMarket-Staging (`xrkcbyohxnhbafqgrkfa`) and GoMarket production (`rxfqmhcgdzcyqnaezxfp`). No SQL writes, migrations, grants, function replacements, Auth changes, or deployments were performed.

The review inspected function definitions, owners, `SECURITY DEFINER` status, per-function search_path settings, and ACLs for the staging admin RPCs and the public seller-follower-count function.

## Findings

### Staging admin RPCs

Supabase Advisor reported 11 authenticated-callable SECURITY DEFINER functions. The 10 `admin_*` RPC definitions inspected each:

- Derive the caller from `auth.uid()`.
- Reject a null caller or caller absent from `public.admin_users` with SQLSTATE `42501` before privileged work.
- Are owned by `postgres`.
- Set an empty function search_path (`SET search_path TO ''`).
- Have EXECUTE granted to `authenticated` and the owner; no `anon` grant appeared in the inspected ACLs.

The reviewed functions are:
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

The service-payment review RPC uses a fixed SQL statement with a bound UUID parameter; it does not concatenate caller input into SQL text.

**Assessment:** The Advisor warning is expected for this design because authenticated users must be able to invoke the RPC endpoint, while the function itself performs the administrator authorization check. Source/catalog review is not a runtime authorization test. A non-admin authenticated call must still be proven denied, and an admin call must be proven successful and audited in staging.

### Seller follower count

Both projects expose `public.get_seller_follower_count(uuid)` to `anon` and `authenticated` as a stable SQL SECURITY DEFINER function. It has an empty search_path and returns only `count(*)` from `public.seller_follows` for the supplied seller ID.

**Assessment:** This is a public aggregate count, not a row-returning follower-list endpoint. The empty search_path and aggregate-only body reduce risk. Confirm that public follower totals are intended product behavior and test that no follower identities or other private columns can be obtained through this RPC. Do not remove the function or revoke grants without checking frontend dependencies.

### Multiple permissive policies

Supabase Advisor also reports multiple permissive SELECT policies on conversations, listings, messages, seller verification requests, and listing promotions (plus an UPDATE pair for listings in production). These combine distinct access cases such as participant/owner access and administrator access. The linter classifies these as performance warnings; the finding alone does not establish an RLS bypass. Review policy predicates and query plans during the separate RLS/performance pass.

### Leaked-password protection

Supabase reports leaked-password protection disabled on production and staging. This is an Auth configuration limitation on the current plan and remains a security hardening item. No plan upgrade or Auth setting change was made.

## Environment differences

- Staging contains the 10 reviewed admin RPCs; production currently has no corresponding `admin_*` RPCs.
- The follower-count function exists in both environments.
- The production and staging Advisor checks both complete; the warnings above are not runtime penetration-test results.

## Required acceptance tests

1. On staging, call every admin RPC as an ordinary authenticated non-admin and verify denial with no data mutation or audit row.
2. Provision a disposable staging-only administrator through the approved process; verify authorized actions, validation failures, and matching audit records.
3. Verify anonymous and authenticated follower-count calls return only the expected aggregate, including for unknown seller IDs.
4. Test report-evidence access before and after the required audit RPC; verify non-admin evidence access is denied.
5. Recheck Advisor findings after any approved changes.

## Status

- Catalog/function source review: **complete** for the functions listed above.
- Runtime non-admin/admin authorization tests: **pending**.
- Public aggregate privacy test: **pending**.
- Production rollout: **not authorized; no production changes made**.
