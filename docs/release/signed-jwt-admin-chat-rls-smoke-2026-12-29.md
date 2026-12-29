# Signed-JWT admin, listing, and chat RLS smoke — 2026-12-29

## Result

**PASS** on RC source head `abb6e5cf334bae934c2fd84be3bb9145665fd4f4`.

- Supabase signed-JWT authorization workflow: [52418454366](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52418454366)
- GoMarket CI, including Playwright browser smoke: [52418454343](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52418454343)
- Standalone production build: [52418454427](https://github.com/abdulkareem39582-dotcom/GoMarket/actions/runs/52418454427)

## Test environment

The workflow starts a disposable Supabase local stack on a GitHub-hosted Ubuntu runner using the pinned Supabase CLI 3.6.0 native runtime:

- PostgreSQL 17
- GoTrue Auth
- Supabase API gateway
- PostgREST

It loads the schema-only production baseline and trusted Auth profile trigger, then applies the relevant RC migrations for conversation/message grants, unread-message enforcement, conversation/listing RLS recursion, chat-report message integrity, chat-report recursion, and audited admin RPC hardening.

All identities and application rows are synthetic. The workflow does not link to a hosted Supabase project and uses no hosted project secrets.

## Admin RPC authorization results

The harness creates users through the local Auth Admin API and signs in through the local password-token endpoint to obtain real Auth-issued JWTs.

- Administrator JWT reaches argument validation on all ten browser-facing admin RPCs.
- Authenticated non-admin JWT is denied on all ten.
- Anonymous callers are denied on all ten.
- `service_role` is denied on all ten browser-facing admin RPCs.
- A forged JWT claiming the administrator's identity is rejected by the API boundary.
- A valid administrator JWT changes a disposable report from `open` to `reviewing` and writes exactly one matching `report_marked_reviewing` audit event.

## Buyer/seller, listing, and chat RLS results

The harness creates two synthetic seller/buyer pairs and an outsider, obtains real signed JWTs, and exercises PostgREST:

- Buyer A and Seller A see only their own conversation and its messages.
- Buyer B and Seller B see only their separate conversation and its messages.
- A nonparticipant sees no conversations or messages.
- A buyer cannot send a message into another pair's conversation.
- A caller cannot forge the buyer identity when creating a conversation.
- Clients cannot set message `read_at` or message `id` during INSERT.
- The recipient can mark the other participant's message as read; the sender cannot mark their own message as read.
- Seller B cannot update or delete Seller A's listing; Seller A can update their own listing.
- A participant can report the other participant's message as evidence.
- A reporter cannot use their own message as evidence, and the reported user cannot read the reporter's private report.

These checks exercise actual Auth-issued JWTs through the local API gateway and PostgREST, rather than simulated request claims.

## Isolation and cleanup

The workflow stops the entire disposable local Supabase stack after the tests. Synthetic Auth users and rows are intentionally left only inside that temporary runner database; audit rows are append-only and are not deleted. No production or staging database, Auth, Storage, customer data, secrets, or deployment was touched.

## Remaining release gates

This local signed-JWT runtime coverage does not replace:

- Hosted staging buyer/seller/admin acceptance journeys.
- A full production-backup-derived restore rehearsal in an approved isolated environment.
- Production-specific migration reconciliation and explicit rollout approval.

PR #267 remains draft and unmerged. No deployment or hosted project mutation was performed.
