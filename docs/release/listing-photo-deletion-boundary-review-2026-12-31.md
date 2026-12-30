# GoMarket — production listing-photo deletion boundary review

**Review date:** 31 December 2026  
**Repository head reviewed:** `62452bdc09b8c82c5b2aede6f61dacffb20c039b`  
**PR:** #267 — open, draft, unmerged  
**Production project:** `rxfqmhcgdzcyqnaezxfp`  
**Review type:** static migration/Edge Function/test review plus read-only production catalog and aggregate inventory checks. No hosted state was changed.

## 1. Live production evidence

Read-only checks confirmed:

- The only authenticated DELETE policy on `storage.objects` for the listing-photo bucket is `Users delete photos in their own folder`. Its predicate checks bucket and first folder equals `auth.uid()`; it does not check listing or avatar references.
- No additional PUBLIC or authenticated DELETE/ALL policy was found for `storage.objects` that would independently bypass the candidate's replacement policy.
- The bucket `listing-photos` is public and allows JPEG, PNG and WebP up to 5 MiB.
- There are **12** objects in the bucket; all 12 have the expected single owner-folder path shape, with no nested/root objects.
- Listings contain **9** public listing-photo URLs in the expected URL format.
- Profiles contain **2** populated avatar URLs, both using the public listing-photo bucket format.
- Production has no `listing_photo_guard` schema/functions or the candidate listing/profile reference triggers (consistent with the existing release evidence).

These counts are an inventory snapshot, not proof that all future/legacy JSON references have been exhaustively enumerated. No object names, URLs, user IDs, or listing content were returned in the aggregate inventory query.

## 2. Candidate source review

Reviewed:
- `supabase/migrations/20261227130000_guard_shared_listing_photo_references.sql`
- `supabase/functions/cleanup-listing-photos/index.ts`
- `scripts/preflight/production-listing-photo-guard-preflight.sql`
- `scripts/ci/listing-photo-guard-assertions.sql`
- `scripts/ci/listing-photo-reference-concurrency.sh`
- `tests/listing-photo-reference-guard-migration.test.js`
- `tests/cleanup-listing-photos-lock-order.test.js`
- `docs/release/production-forward-port-sequence-2026-12-30.md`

### Positive controls observed

- The candidate replaces the exact legacy owner-folder DELETE policy found in production with a narrow authenticated policy that calls a SECURITY DEFINER reference-check function.
- The delete predicate checks listing photo URLs, legacy URL references embedded in listing details, and profile avatar URLs. Hidden/non-public listings are included because the helper executes with its privileged owner context.
- Owner-folder and single-folder-depth checks remain in place. New listing references are owner-checked and must point to an existing Storage object; legacy references already on a row are preserved.
- Listing attachment/detachment, avatar attachment/detachment, and deletion use the same normalized path advisory-lock namespace. Multi-path acquisition in listing/profile triggers is sorted.
- Privileged functions are postgres-owned, use an empty search_path, and have narrow EXECUTE grants. Authenticated receives schema USAGE and EXECUTE only on the delete predicate; direct execution of internal trigger/parser helpers is revoked.
- The Edge Function validates the caller JWT, validates owner-scoped paths, uses the caller JWT for Storage deletion (so RLS remains the final gate), and reports actual deleted versus retained paths rather than claiming every requested path was removed.
- Existing disposable CI assertions cover percent-encoding, invalid UTF-8 rejection, listing/avatar reference retention, owner/nested path denial, and attach/delete, delete/attach, detach/delete concurrency cases.

## 3. Unresolved concurrency question — multi-object Storage DELETE

The Edge Function sorts its requested path array before calling Storage `.remove(paths)`. This is useful input canonicalization, but it does **not by itself prove** that the Storage service's SQL DELETE processes rows in that same order. The row-level RLS predicate acquires advisory locks as rows are evaluated; PostgreSQL does not promise that a multi-row DELETE evaluates rows in client array order.

Therefore, two concurrent multi-object deletes with overlapping but differently ordered sets could theoretically acquire the same advisory locks in different orders. The existing concurrency script tests single-object attach/delete and detach/delete races; it does not test two overlapping multi-object Storage DELETE statements with opposing path sets. This remains a **potential deadlock risk, not a reproduced defect**.

A source-level mitigation has now been added to `cleanup-listing-photos`: the Edge Function sorts and validates paths, then sends one Storage `remove([path])` request at a time, sequentially. This means that this Edge Function no longer submits a multi-object DELETE transaction. A regression test asserts the single-path call, sequential loop, and absence of `Promise.all` or `.remove(paths)`. The mitigation is committed in source but has not yet been observed passing CI.

**Important limitation:** the Storage DELETE RLS policy remains directly callable by authenticated clients. A client that bypasses the Edge Function and calls the Storage API with multiple paths can still create a multi-object DELETE statement. The new Edge Function behavior therefore narrows the normal application path but does not close the database-level concurrency question or establish safety against direct Storage API calls.

Before rollout, add a disposable test with two authenticated sessions issuing overlapping multi-object Storage deletes in opposing orders, including the direct Storage API-equivalent path. Then choose and test a database-enforced strategy. Options include a common serialization lock acquired by every photo-reference mutation and delete (safe but potentially serializes all photo operations), or a redesigned deletion boundary that prevents direct multi-object deletes and makes each delete a separate transaction in canonical order. Do not treat client-side sorting or the Edge Function-only mitigation as proof of database lock safety.

## 4. Forward-port decision

The existing migration is not approved for production application yet. The production inventory supports its basic current assumptions, but a production-derived clone and the multi-object concurrency question remain unresolved.

Keep the forward-port split already documented:
1. Listing reference parsing/validation, listing triggers, owner-scoped Storage deletion guard, and listing-only concurrency acceptance.
2. Profile-avatar trigger/validation only after testing actual avatar upload, replacement, clear, and deletion races against a production-derived clone.

Do not deploy `cleanup-listing-photos` before the matching Storage policy is installed and rehearsed. Do not enable client-side avatar cleanup until the avatar reference guard has passed its own acceptance suite.

## 5. Decision

**Static review:** no new confirmed security defect found in the reviewed candidate. The live production gap is confirmed. The possible multi-object lock-order issue is explicitly unresolved and needs a reproducer/test.

**Rollout status: NOT APPROVED.** No production/staging migration, policy, trigger, function, Storage object, Auth setting, or deployment was changed. The full production-derived rehearsal remains unavailable under the current organization/project constraints.

Required next gate: obtain an approved isolated production-derived environment; run the preflight and migration there; test buyer/seller ownership, referenced/unreferenced/legacy/avatar paths, direct Storage API deletion, multi-object opposing-order concurrency, and post-migration ACL/policy/trigger inventory. Only then prepare a separately approved production rollout request.
