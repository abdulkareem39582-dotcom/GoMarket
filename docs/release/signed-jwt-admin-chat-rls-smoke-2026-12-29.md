# Signed-JWT admin, listing, profile, favorites, and chat RLS smoke — 2026-12-29

## Result

**PASS** on RC source head `cf63ab5a16549463112a19fa0a87615afe01e6db`.

- Supabase signed-JWT + local CLI dump workflow: [52420619041](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52420619041)
- GoMarket CI, including Playwright browser smoke: [52420619074](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52420619074)
- Standalone production build: [52420619166](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52420619166)

## Test environment

The workflow starts a disposable Supabase local stack on a GitHub-hosted Ubuntu runner using the pinned Supabase CLI 3.6.0 native runtime:

- PostgreSQL 17
- GoTrue Auth
- Supabase API gateway
- PostgREST

It loads the schema-only production baseline and trusted Auth profile trigger, then applies the relevant RC migrations for trusted profile creation, conversation/message grants, unread-message enforcement, conversation/listing RLS recursion, chat-report message integrity, chat-report recursion, and audited admin RPC hardening.

All identities and application rows are synthetic. The workflow does not link to a hosted Supabase project and uses no hosted project secrets.

## Admin RPC authorization results

The harness creates users through the local Auth Admin API and signs in through the local password-token endpoint to obtain real Auth-issued JWTs.

- Administrator JWT reaches argument validation on all ten browser-facing admin RPCs.
- Authenticated non-admin JWT is denied on all ten.
- Anonymous callers are denied on all ten.
- `service_role` is denied on all ten browser-facing admin RPCs.
- A forged JWT claiming the administrator's identity is rejected by the API boundary.
- A valid administrator JWT changes a disposable report from `open` to `reviewing` and writes exactly one matching `report_marked_reviewing` audit event.

## Buyer/seller, listing, profile, favorites, and chat RLS results

The harness creates two synthetic seller/buyer pairs and an outsider, obtains real signed JWTs, and exercises PostgREST:

- Buyer A and Seller A see only their own conversation and its messages.
- Buyer B and Seller B see only their separate conversation and its messages.
- A nonparticipant sees no conversations or messages.
- A buyer cannot send a message into another pair's conversation.
- A caller cannot forge the buyer identity when creating a conversation.
- Clients cannot set message IDs or `read_at` on insert.
- The recipient can mark the other participant's message as read; the sender cannot mark their own message as read.
- Seller B cannot update or delete Seller A's listing; Seller A can update their own listing.
- A user can update their own profile; another user cannot update it.
- Browser callers cannot directly insert or delete profiles, and cannot change the `identity_verified` trust flag.
- A buyer can create, read, and delete their own favorite; another buyer cannot read or delete it or forge its owner ID.
- A participant can report the other participant's message as evidence.
- A reporter cannot use their own message as evidence, and the reported user cannot read the reporter's private report.

These checks exercise actual Auth-issued JWTs through the local API gateway and PostgREST, rather than simulated request claims.

## Supabase CLI backup export contract

The same disposable local project then ran the pinned Supabase CLI 3.6.0 dump commands used by the backup workflow:

- Role-only export.
- Schema export.
- Data-only export with COPY format and the configured Storage vector-table exclusions.

Verified:
- The schema dump excludes managed Auth/Storage table definitions.
- The data-only dump contains a synthetic `auth.users` row.
- The data-only dump contains synthetic Storage bucket/object metadata.
- The uploaded synthetic Storage object binary is not present in the SQL data dump.
- The temporary dump files are removed after assertions.

This confirms the intended local CLI export boundary, not a remote production export. The local project is deliberately unlinked from any hosted Supabase project.

## Isolation and cleanup

The workflow stops the entire disposable local Supabase stack after the tests. Synthetic Auth users and rows are intentionally left only inside that temporary runner database; audit rows are append-only and are not deleted. Dump files are removed before the job ends. No production or staging database, Auth, Storage, customer data, secrets, or deployment was touched.

## Remaining release gates

This local signed-JWT and CLI export coverage does not replace:

- Hosted staging buyer/seller/admin acceptance journeys.
- A full production-backup-derived restore rehearsal in an approved isolated environment.
- Production-specific migration reconciliation and explicit rollout approval.

See also [DISASTER_RECOVERY_CHECKLIST.md](../ops/DISASTER_RECOVERY_CHECKLIST.md) for the corrected Auth/Storage archive inventory and remaining recovery gates.

PR #267 remains draft and unmerged. No deployment or hosted project mutation was performed.
