# GoMarket — admin audit and reported-chat evidence review

**Review date:** 31 December 2026  
**Repository:** `abdulkareem39582-dotcom/GoMarket`  
**Reviewed source head:** `63ab202587e12742f213001c1a96af38e2d3376f`  
**PR:** #267, draft/open/unmerged  
**Review type:** Static review of critical migration sections plus read-only live production catalog/data checks. This is not an independent third-party audit, production rehearsal, or rollout approval.

## 1. Live production observations (read-only)

Project: `rxfqmhcgdzcyqnaezxfp`.

- PostgreSQL version: **17.12**. The candidate's `MAINTAIN` privilege revocation syntax is supported by this server version.
- `public.admin_audit_logs` currently contains **6 rows**.
- **0** existing rows have an `action` outside the candidate migration's proposed `admin_audit_logs_action_check` allowlist. This removes one concrete data-compatibility uncertainty for the constraint replacement at the time of this check; it does not prove future rows or every other migration precondition.
- The current production action constraint is narrower than the candidate list. The candidate's replacement list includes the current allowed values plus the actions used by the reviewed moderation RPCs.
- `public.admin_record_report_evidence_view(uuid)` is absent.
- `admin_audit_logs_immutable` is absent.
- The two candidate audited chat SELECT policies are absent.
- The legacy direct admin INSERT policy on `admin_audit_logs` is present.
- Authenticated still has three table-level audit write privileges (INSERT, UPDATE, DELETE) and 14 column-level INSERT/UPDATE grants.

These observations confirm that the production chat-evidence and audit-write boundary remains open. No hosted state was changed.

## 2. Candidate source review

Reviewed:
- `supabase/migrations/20261227160000_admin_audit_rpc_and_write_hardening.sql` (critical function, privilege, audit-trigger, action-constraint, and chat-policy sections).
- `supabase/migrations/20261229220000_require_chat_evidence_for_report_audit.sql`.
- `supabase/migrations/20261230010000_disable_seller_verification_browser_intake.sql` (dependency/order check only).

### Positive controls observed

- The report-evidence RPC derives the actor from `auth.uid()`, checks `admin_users`, locks the report row, and rejects reports with no associated conversation before inserting the audit event.
- The RPC is SECURITY DEFINER with an empty `search_path`; the earlier consolidated migration sets its owner and restricts EXECUTE to `authenticated`. The later `CREATE OR REPLACE` retains the existing owner and ACL.
- Both conversation and message SELECT policies require admin membership and a recent `report_evidence_viewed` event by the same admin, joined through the report's conversation, within a 10-minute window.
- The append-only audit trigger's final authoritative definition permits only nested FK-driven nullification of `report_id` and/or `target_user_id`, verifies each changed parent is absent independently, and rejects other audit mutations.
- Browser-role table writes and residual column-level INSERT/UPDATE grants are explicitly revoked; the direct admin INSERT policy is dropped. The candidate preserves SELECT for authenticated users subject to existing RLS.
- The candidate action allowlist is compatible with all six current production audit rows at the time of the live check.

### Limits / items still requiring rehearsal

- The candidate migration is a large consolidation, not a single isolated ACL patch. This review did not execute it against a production-derived clone or exhaustively prove every dependency, lock behavior, existing policy interaction, or RPC path.
- The 10-minute audit window intentionally grants the same admin temporary SELECT access to all messages in the report's conversation. Acceptance must prove no other admin, non-admin, unrelated conversation, or expired event grants access.
- Verify the complete ACL matrix after migration, including table and column privileges for PUBLIC/anon/authenticated/service_role, function EXECUTE grants, and trigger-function privileges.
- Verify direct UPDATE/DELETE of audit rows remains rejected, report/user deletion only nulls the corresponding FK, and a nested update cannot clear a still-live reference.
- Verify every moderation RPC still succeeds with the action constraint and that failed audit inserts roll back their associated moderation change.
- The seller-verification intake-disable migration is later in source order and preserves existing request rows and Storage objects. It must be tested after the broader privilege migration to ensure the final browser INSERT boundary is closed.

## 3. Decision

**Static review status:** no new confirmed defect found in the reviewed critical sections. One production data-compatibility check (existing audit action values against the candidate constraint) was completed and passed read-only.

**Rollout status: NOT APPROVED.** Production remains exposed to broad admin chat-evidence reads and direct browser-role audit writes. The production-derived rehearsal remains unavailable under current project/plan constraints. Do not apply this migration to production or staging, and do not treat disposable CI or this static review as a substitute for the clone rehearsal.

Required next gate: obtain an approved isolated production-derived environment, run the full migration and adversarial admin/non-admin/report-scope/FK/ACL matrix there, document forward-fix and rollback limitations, then seek explicit approval for any hosted production change.
