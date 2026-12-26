# Admin payment-review RPC and production report ACL — 2026-12-26

## Staging admin RPC correction

**Status: APPLIED / TESTED in staging; positive admin path remains unverified.**

- Staging migration history records 20261226004456 / fix_service_payment_review_row_detection.
- The function still derives its actor from auth.uid(), checks public.admin_users before doing work, remains SECURITY DEFINER with an empty search_path, and is executable only by authenticated.
- The dynamic SELECT now uses GET DIAGNOSTICS v_rows = ROW_COUNT and an explicit v_rows = 0 check. It no longer relies on FOUND after EXECUTE, which does not update FOUND in PL/pgSQL.
- A staging negative authorization test passed: a non-admin authenticated caller received exactly "Administrator access is required" before the function attempted the payment-order lookup.
- Static contract test: 13 passed, 0 failed.

**Feature limitation:** public.service_payment_orders does not exist in staging. The Vite feature flag VITE_ENABLE_SERVICE_PAYMENT_ORDERS defaults to false. Do not enable this feature until its order table, provider integration, and successful admin-review journey are implemented and tested. The successful admin path was not tested.

## Production user-report ACL gap

Production public.user_reports still grants authenticated table-level INSERT, UPDATE, DELETE and broad column-level INSERT/UPDATE, including fields such as id, created_at, and status. The reporter RLS INSERT check binds reporter_id to auth.uid() and validates the conversation participants, but the broad column grants allow a reporter to supply system/moderation fields on creation; table-level UPDATE/DELETE are also unnecessary for browser users.

Staging is already narrower:
- authenticated has SELECT.
- INSERT is column-limited to reporter_id, reported_user_id, conversation_id, reason, and message_id.
- No authenticated table-level UPDATE or DELETE is granted.
- Existing reporter/admin RLS policies remain the row-level authorization layer.

The repository contains a targeted migration named restrict_user_report_write_privileges that revokes browser INSERT/UPDATE/DELETE and redundant column grants, then restores only the reporter-supplied INSERT columns. Live staging grants already match this intended state, so the migration was not redundantly applied there. Production remains unchanged and this is a P0 release blocker pending explicit production-change approval.

## Environment safety

No production database, Auth, Storage, environment variable, merge, or production deployment was changed.


## Full admin SECURITY DEFINER function-body review

All ten live staging function bodies were individually retrieved with pg_get_functiondef and reviewed, not merely screened by catalog metadata:

- admin_clear_seller_verification_document
- admin_moderate_listing
- admin_record_report_evidence_view
- admin_record_service_payment_review_note
- admin_record_user_warning
- admin_review_listing_risk_flag
- admin_review_seller_verification
- admin_update_listing_report
- admin_update_support_ticket
- admin_update_user_report

Confirmed common controls: each function derives the actor from auth.uid(), checks membership in public.admin_users before target-row work, pins search_path to an empty string, schema-qualifies sensitive objects, validates its inputs, and writes an admin_audit_logs record. Mutable target rows are locked where needed. The one dynamic SQL statement uses a bound parameter; its stale-FOUND bug is fixed by migration 20261226004456.

The staging negative authorization test against all ten RPCs passed: every non-admin authenticated invocation was denied with the expected Administrator access error. Positive admin actions remain untested because staging has zero Auth users and zero admin_users rows. This review is source-level plus non-admin runtime verification, not full admin acceptance.
