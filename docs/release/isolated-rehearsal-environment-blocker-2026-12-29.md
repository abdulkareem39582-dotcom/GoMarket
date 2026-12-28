# Isolated rehearsal environment blocker — 2026-12-29

## Attempt and result

The user approved creating a separate free Supabase project in the existing GoMarket organization, Tokyo region, for schema-only rehearsal.

The organization is `yvicjxadmejywiibkksd`. Supabase rejected creation because the organization is already at its limit of two active free projects. No project was created and no billing plan was changed.

Current GoMarket projects:
- Production: `rxfqmhcgdzcyqnaezxfp`
- Staging: `xrkcbyohxnhbafqgrkfa`

## Production branch attempt

The user then explicitly approved a production-derived development branch at the freshly re-quoted **$0.01344/hour**. The cost confirmation was accepted, but Supabase rejected branch creation with:

`Branching is supported only on the Pro plan or above`

No branch was created and no chargeable branch compute started. The organization was not upgraded.

A development branch would replay the production project's migration history into a fresh database; production customer data would not be copied.

## Available next paths

1. **Non-billable external isolated PostgreSQL:** If an isolated PostgreSQL environment is supplied, use it only after verifying it can safely reproduce the Supabase-specific schemas/extensions/functions needed by the migrations. A plain PostgreSQL container may not fully emulate Supabase Auth, Storage, or platform behavior.
2. **Upgrade organization to Pro:** Supabase indicates this is required for branching. This is a billing-plan change and is not approved.
3. **Use existing production or staging:** Not acceptable for rehearsal. Do not apply candidate migrations to either live environment without separate explicit approval.

## Current status

- Free project creation: blocked by two-project quota.
- Production branch creation: blocked by organization plan (Pro required).
- Candidate migrations: not applied.
- Production/staging schema, data, Auth, Storage, secrets and configuration: unchanged by these attempts.

Continue with source review and read-only preflights while identifying a genuinely isolated, non-billable rehearsal path. Do not upgrade billing, create chargeable resources, delete an existing project, or mutate either live project without explicit approval.
