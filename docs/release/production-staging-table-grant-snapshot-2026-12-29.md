# GoMarket production/staging browser table-grant snapshot — 2026-12-29

**Scope:** read-only snapshot of table-level privileges for selected launch-critical public tables.
**Source:** direct PostgreSQL catalog query against production and staging on 2026-12-29.
**Important:** this inventory records table-level privileges only. Column-level privileges and RLS policies must be reviewed separately. It is a point-in-time observation, not a claim that the databases are synchronized.

## Production

| Table | anon | authenticated |
|---|---|---|
| conversations | — | DELETE, INSERT, SELECT, UPDATE |
| listing_reports | — | DELETE, INSERT, SELECT, UPDATE |
| listings | SELECT | DELETE, INSERT, SELECT, UPDATE |
| messages | — | DELETE, INSERT, SELECT |
| profiles | SELECT | DELETE, INSERT, SELECT |
| user_moderation | — | DELETE, INSERT, SELECT, UPDATE |
| user_notifications | — | DELETE, INSERT, SELECT, UPDATE |
| user_reports | — | DELETE, INSERT, SELECT, UPDATE |

## Staging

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

## Interpretation and release implications

1. Production still has table-level browser write grants on conversations, listing_reports, listings, messages, profiles, user_moderation, user_notifications, and user_reports. RLS remains an additional enforcement layer, but broad table-level grants are not the intended least-privilege baseline.
2. Staging has substantially narrower table-level grants on conversations, listing_reports, listings, messages, profiles, user_moderation, and user_reports. Its user_notifications table still has table-level DELETE/INSERT/UPDATE grants and needs the planned column-level reconciliation.
3. The RC migration source includes explicit hardening for these paths, including cleanup of legacy column-level grants where table-level REVOKE is insufficient. Those migrations have not been applied to either live project as part of this review.
4. A table-level grant snapshot cannot establish the complete effective access model. Before any rollout, separately compare column-level grants, RLS policies, function EXECUTE grants, owners, triggers, and role inheritance.
5. Do not treat staging as a production rehearsal. The environments have divergent migration histories and are not interchangeable.

## Safety and next steps

- No SQL writes, migration applications, Edge Function invocations, or configuration changes were performed for this snapshot.
- Re-run the catalog inventory immediately before any approved migration rehearsal.
- Validate each migration's postconditions against the actual target schema, including exact browser table and column grants.
- Do not apply these changes to production until an isolated production-derived rehearsal and negative authorization tests pass.


## Sensitive column-level write grants observed

A second read-only catalog query filtered authenticated INSERT/UPDATE privileges on system-managed identity, status, timestamp, expiry, trust, and message-read columns.

### Production

- `conversations`: INSERT and UPDATE on `id`, `created_at`, `buyer_id`, `seller_id`, and `listing_id`.
- `listings`: INSERT and UPDATE on `id`, `user_id`, `status`, `expires_at`, `created_at`, and `updated_at`.
- `messages`: INSERT on `id`, `created_at`, and `read_at`; UPDATE on `read_at`.
- `profiles`: INSERT on `id`, `created_at`, `email_verified`, `phone_verified`, and `identity_verified`.
- `listing_reports` and `user_reports`: INSERT and UPDATE on `id`, `created_at`, and `status`.
- `user_notifications`: INSERT and UPDATE on `id`, `created_at`, `user_id`, and `read_at`.

### Staging

- `conversations`: INSERT on `buyer_id`, `seller_id`, and `listing_id` only in this filtered set.
- `listings`: INSERT on `user_id`; UPDATE on `status` and `expires_at`.
- `messages`: INSERT on `sender_id`; UPDATE on `read_at`.
- `user_notifications`: still has INSERT and UPDATE on `id`, `created_at`, `user_id`, and `read_at`.
- No matching sensitive-column write grants were returned for profiles, user_reports, or listing_reports.

These findings reinforce that the production least-privilege migration set is not live, and staging is not fully reconciled either. In particular, staging's listing status/expiry UPDATE grants need to be understood together with the current seller-pause/reactivation policies and triggers; do not blindly revoke them without tracing the actual UI and trusted database paths. The notification system-field grants are also broader than the RC's intended insert/read_at allowlist.

The query deliberately filtered only selected high-risk columns. It is not a complete column-privilege inventory and does not replace the full preflight.
