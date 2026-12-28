# Isolated rehearsal environment blocker — 2026-12-29

## Attempt and result

The user approved creating a separate free Supabase project in the existing GoMarket organization, Tokyo region, for schema-only rehearsal.

The organization is `yvicjxadmejywiibkksd`. The project-creation request was rejected by Supabase because the organization is already at its limit of two active free projects. No project was created and no billing plan was changed.

Current active GoMarket projects:
- Production: `rxfqmhcgdzcyqnaezxfp`
- Staging: `xrkcbyohxnhbafqgrkfa`

The organization-level quoted project cost was $0/month, but the free-project quota prevents creating a third free project.

## Available next paths

1. **Production development branch:** Supabase quoted a branch at $0.01344/hour. A branch replays the source project's migration history into a fresh database and does not copy production data. A production-derived branch is the closest available rehearsal environment, but the hourly cost requires explicit user approval before creation. Stop the branch after the rehearsal to limit cost.
2. **Upgrade organization:** Supabase offered a Pro upgrade. This is not approved and must not be initiated.
3. **Use existing production or staging:** Not acceptable for migration rehearsal; do not apply candidate migrations to either live environment without explicit approval.

## Next safe action

Request explicit approval for a time-limited production development branch at the quoted $0.01344/hour, or use another non-billable isolated PostgreSQL environment if one is supplied. Do not create a paid resource, upgrade billing, delete an existing project, or mutate either live project without approval.
