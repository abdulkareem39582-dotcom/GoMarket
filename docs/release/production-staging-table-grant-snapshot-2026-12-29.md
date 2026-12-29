# GoMarket production/staging browser table-grant snapshot — 2026-12-29

**Scope:** read-only table-level privilege inventory for selected launch-critical public tables.
**Source:** direct PostgreSQL catalog query against production and staging on 2026-12-29. A second production-only query was run later in this review to refresh the earlier snapshot.
**Important:** table-level grants do not include column-level grants, RLS policy effects, function EXECUTE privileges, role inheritance, or ownership. This is a point-in-time observation, not a synchronization claim.

## Latest production table-level grants

The later production query supersedes the older production rows previously recorded below.

| Table | anon | authenticated |
|---|---|---|
| admin_audit_logs | — | DELETE, INSERT, SELECT, UPDATE |
| conversations | — | INSERT, SELECT |
| listing_reports | — | DELETE, INSERT, SELECT, UPDATE |
| listings | SELECT | DELETE, INSERT, SELECT, UPDATE |
| messages | — | DELETE, INSERT, SELECT |
| profiles | — | — |
| seller_verification_requests | — | DELETE, INSERT, SELECT, UPDATE |
| support_tickets | — | SELECT |
| user_moderation | — | SELECT |
| user_notifications | — | DELETE, INSERT, SELECT, UPDATE |
| user_reports | — | DELETE, INSERT, SELECT, UPDATE |

**Correction:** production `user_moderation` currently grants authenticated SELECT only. The earlier note claiming authenticated table-level INSERT/UPDATE/DELETE is stale. The later query also shows production `conversations` has INSERT and SELECT only (not table-level DELETE/UPDATE), and `profiles` has no matching anon/authenticated table-level grants in this query.

## Staging table-level grants (earlier read-only snapshot)

| Table | anon | authenticated |
|---|---|---|
| conversations | — | SELECT |
| listing_reports | — | SELECT |
| listings | SELECT | DELETE, SELECT |
| messages | — | DELETE, SELECT |
| profiles | SELECT | — |
| user_moderation | — | SELECT |
| user_notifications | — | DELETE, INSERT, SELECT, UPDATE |
| user_reports | — | SELECT |

The staging table above is retained as the earlier staging observation; it was not refreshed by the later production-only query.

## Interpretation and release implications

1. Production still has table-level browser write grants on `admin_audit_logs`, `conversations`, `listing_reports`, `listings`, `messages`, `seller_verification_requests`, `user_notifications`, and `user_reports`. These grants must be assessed alongside RLS and column grants; they are not proof that every write succeeds.
2. Production `user_moderation` is currently authenticated SELECT only. Do not use the older table-level grant statement as current evidence.
3. Production `profiles` has no matching table-level grant for anon/authenticated in the later query. Do not infer that profile operations are broken or safe without checking column grants, policies, and actual app paths.
4. Staging has narrower table-level grants on several moderation/report/chat tables, but its `user_notifications` grants remain broad in the earlier snapshot.
5. A table-level grant snapshot cannot establish the complete effective access model. Review column-level grants, RLS policies, function EXECUTE grants, owners, triggers, and role inheritance separately.
6. Do not treat staging as a production rehearsal. The environments have divergent migration histories and are not interchangeable.

## Safety and next steps

- No SQL writes, migration applications, Edge Function invocations, or configuration changes were performed for this snapshot.
- Re-run the complete catalog inventory immediately before any approved migration rehearsal.
- Validate each migration's postconditions against the actual target schema, including exact browser table and column grants.
- Do not apply changes to production until an isolated production-derived rehearsal and negative authorization tests pass.

## Sensitive column-level write grants observed in the earlier filtered query

The earlier query filtered authenticated INSERT/UPDATE privileges on selected system-managed identity, status, timestamp, expiry, trust, and message-read columns. It was not a complete column-privilege inventory.

### Production (earlier filtered observation)

- `conversations`: INSERT and UPDATE on `id`, `created_at`, `buyer_id`, `seller_id`, and `listing_id`.
- `listings`: INSERT and UPDATE on `id`, `user_id`, `status`, `expires_at`, `created_at`, and `updated_at`.
- `messages`: INSERT on `id`, `created_at`, and `read_at`; UPDATE on `read_at`.
- `profiles`: INSERT on `id`, `created_at`, `email_verified`, `phone_verified`, and `identity_verified`.
- `listing_reports` and `user_reports`: INSERT and UPDATE on `id`, `created_at`, and `status`.
- `user_notifications`: INSERT and UPDATE on `id`, `created_at`, `user_id`, and `read_at`.

### Staging (earlier filtered observation)

- `conversations`: INSERT on `buyer_id`, `seller_id`, and `listing_id` only in this filtered set.
- `listings`: INSERT on `user_id`; UPDATE on `status` and `expires_at`.
- `messages`: INSERT on `sender_id`; UPDATE on `read_at`.
- `user_notifications`: INSERT and UPDATE on `id`, `created_at`, `user_id`, and `read_at`.
- No matching sensitive-column write grants were returned for profiles, user_reports, or listing_reports.

These filtered observations reinforce that production least-privilege reconciliation is incomplete. In particular, understand listing status/expiry writes together with seller-pause/reactivation policies and triggers, and trace notification writers before revoking their grants. Do not blindly revoke a column grant based only on its name.

The filtered query did not cover every column or privilege and does not replace a complete preflight.


## Follow-up trusted-server grant inspection — 29 Dec 2026

A later read-only production query included `service_role`, which was not part of the earlier browser-only snapshot. It found that `service_role` currently has table-level `SELECT, INSERT, UPDATE, DELETE, REFERENCES, TRIGGER,` and `TRUNCATE` on `public.user_moderation`, plus column-level `SELECT, INSERT, UPDATE,` and `REFERENCES` on each of the six legacy columns (`user_id`, `status`, `suspended_until`, `reason`, `updated_by`, `updated_at`).

The RC migration `20261227200000_restrict_user_moderation_browser_writes.sql` has therefore been extended to revoke direct write/maintenance privileges from `service_role` as well as `PUBLIC`, `anon`, and `authenticated`. It deliberately preserves `service_role` SELECT because the trusted `moderate-user` Edge Function reads the current moderation state before reconciling Auth. Writes are intended to occur through the service-role-only SECURITY DEFINER RPC layer.

This is a source change only. No production privilege was changed. The disposable postflight now explicitly requires service_role SELECT to remain available while direct service_role INSERT/UPDATE/DELETE is absent.
