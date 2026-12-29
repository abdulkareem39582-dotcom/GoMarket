# Admin RPC signed-JWT runtime smoke — 2026-12-29

## Result

**PASS** on RC source head `7b09c0a147d43f4505e5851a507683b42e3ff30b`.

- GitHub Actions workflow run: [52417824667](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52417824667)
- GoMarket CI with Playwright browser smoke: [52417824601](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52417824601)
- Standalone production build: [52417824517](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52417824517)

## What was exercised

The workflow starts a disposable Supabase local stack on the GitHub-hosted Ubuntu runner using the pinned Supabase CLI 3.6.0 native runtime. It runs local Postgres 17, GoTrue Auth, the API gateway, and PostgREST. Storage, Realtime, Functions, Studio, mail, analytics, and pooler are excluded because they are not needed for this authorization test.

The workflow then:

1. Loads the schema-only production baseline into the disposable local database.
2. Restores the trusted `auth.users` profile trigger contract.
3. Applies `20261227160000_admin_audit_rpc_and_write_hardening.sql`.
4. Creates three disposable users through the local Supabase Auth Admin API.
5. Signs in administrator and non-administrator users through the local password-token endpoint, obtaining actual Auth-issued signed access tokens.
6. Calls the browser-facing admin RPCs through the local API gateway and PostgREST.

Verified outcomes:

- Administrator JWT with an `admin_users` membership reaches argument validation on all ten admin RPCs.
- Authenticated non-admin JWT is rejected by all ten admin RPCs.
- Anonymous callers are denied on all ten admin RPCs.
- `service_role` is denied on all ten browser-facing admin RPCs.
- A forged JWT claiming the administrator's user ID is rejected at the API boundary.
- A valid administrator JWT successfully changes the disposable report from `open` to `reviewing` and produces exactly one matching `report_marked_reviewing` audit event.

The test harness checks the final report state and audit row directly in the disposable database. It prints no access tokens, passwords, or API keys.

## Isolation and cleanup

- The workflow does not link the CLI to a hosted Supabase project and uses no project secrets.
- No production or staging database, Auth, Storage, configuration, or customer data was touched.
- The local Supabase stack is stopped at the end of the job. Its synthetic users and rows remain only inside that disposable runner database; audit rows are intentionally append-only and are not deleted.

## Remaining limitations

This is real Auth-issued JWT verification through a local GoTrue + API gateway + PostgREST stack, not a live production/staging test. It does not replace:

- Real buyer/seller/admin acceptance journeys against the intended hosted staging environment.
- A full production-backup-derived restore rehearsal in an approved isolated environment.
- Production-specific migration reconciliation and explicit rollout approval.

PR #267 remains draft and unmerged. No deployment or hosted project mutation was performed.
