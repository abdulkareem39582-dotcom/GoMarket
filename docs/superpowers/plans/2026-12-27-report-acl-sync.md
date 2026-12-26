# Integration Branch Synchronization Implementation Plan

> **For agentic workers:** Use the repository's remote GitHub workflow and verify every resulting commit against its exact SHA. Production remains read-only.

**Goal:** Bring `integration/a11y-profile-message-security` up to date with the two main-only commits while preserving all integration work and including the report-write hardening migration.

**Architecture:** Create a merge commit whose first parent is the current integration HEAD and whose second parent is current `main`. Reuse the exact migration blob already committed on `main`; preserve all other integration tree entries. No application code is rewritten and no production resources are changed.

**Tech Stack:** GitHub Git Database API, Supabase read-only catalog inspection, GitHub Actions.

**Spec:** GoMarket master autonomous CTO/security/QA/release operating system supplied by the owner; `docs/qa/PRODUCTION_MIGRATION_DEPENDENCY_REVIEW_2026-12-26.md`.

## Global Constraints

- Do not write to production databases, Auth, Storage, functions, environment variables, or deployments.
- Do not force-update the integration branch; use the observed HEAD as an expected-SHA lease.
- Do not replay the staging migration directory into production.
- Keep report write privileges least-privilege and preserve reporter-owned submission fields only.
- Verify CI against the exact resulting commit SHA.
- Do not mark runtime two-account or physical-device tests complete from source/catalog inspection.

## Review Focus

- The merge commit must preserve integration as first parent and current main as second parent.
- The integration tree must remain unchanged except for the missing main-only report ACL migration and this plan.
- The migration must not expose report IDs, timestamps, status, or admin writes to browser roles.
- The migration's admin RPCs must retain caller-derived `auth.uid()`, admin membership checks, pinned search paths, and audit writes.
- Staging catalog state must be compared before deciding whether applying the migration would be redundant; production remains read-only.

---

### Task 1: Synchronize the integration branch

**Files:**
- Add exact existing blob: `supabase/migrations/20261226070000_restrict_listing_report_write_privileges.sql`.
- Add this plan: `docs/superpowers/plans/2026-12-27-report-acl-sync.md`.

**Interfaces:**
- Input parent commits: integration `88fbec61723758816043e84960d64c10fdd45c27`, main `cbef68e91129d1a365ebeae1848e8354abb37a6f`.
- Output: merge commit with integration as first parent and main as second parent.

- [ ] Verify the only main-only file blob missing from integration is the report ACL migration.
- [ ] Create a tree based on integration, adding the exact migration blob and this plan.
- [ ] Create a two-parent merge commit and update the integration ref using an expected-SHA lease.
- [ ] Verify the branch points to the new commit and main is now an ancestor.

### Task 2: Verify the synchronized candidate

**Files:** no further code changes unless verification identifies a concrete issue.

- [ ] Inspect the exact merge commit tree and parent SHAs.
- [ ] Confirm the migration blob SHA matches the existing main commit.
- [ ] Wait for GoMarket CI and web build on the exact commit; record Android/iOS outcomes separately.
- [ ] Inspect any failures; do not weaken gates to make CI green.

### Task 3: Verify staging migration effects

**Environment:** GoMarket-Staging only; read-only catalog inspection first.

- [ ] Compare report table grants, column grants, UPDATE policies, report RPC definitions, report rate-limit triggers, and reason constraint against the migration's postconditions.
- [ ] Do not apply the migration if the exact effects are already present; record that the source migration is not in the ledger separately from the live catalog state.
- [ ] Never apply this migration to production without a separate restored-clone rehearsal and explicit owner approval.
