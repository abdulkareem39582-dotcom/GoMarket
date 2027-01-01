# Production seller identity verification: Storage and lifecycle audit

**Audit date:** 30 December 2026 (UTC+4)  
**Scope:** read-only inspection of the live production and staging Supabase databases, deployed Edge Function inventory, and GoMarket source at the release-candidate branch revision.  
**Reviewed application revision:** `5119e354031367b91ded809d680ea3f5c0edbf2f`.  
**Production project:** `rxfqmhcgdzcyqnaezxfp` (Tokyo region, PostgreSQL 17).  
**Staging project:** `xrkcbyohxnhbafqgrkfa` (Tokyo region, PostgreSQL 17).  
**Changes made:** none. No objects, rows, policies, functions, migrations, secrets, or project settings were modified.

This is an engineering security/lifecycle assessment, not a legal compliance opinion.

## Executive result

The `seller-verification` bucket is private in both environments, and the current production project contains zero objects in that bucket and zero rows in `seller_verification_requests`. The upload path is scoped to the signed-in user's first folder and guarded by a server-side limit of five uploads per user in a rolling 24-hour window.

However, **the production verification workflow is not release-ready**. The production database is missing two RPC functions that the shipped admin UI calls to review requests and clear document references. There is also a source/policy mismatch: the seller UI attempts to delete its own unsubmitted upload, but production has no user DELETE policy for this bucket. That cleanup request is rejected by Storage RLS and the UI only logs a warning. Pending documents have no self-service deletion path and no scheduled retention cleanup was found.

Recommendation: keep seller identity verification disabled or out of the public MVP until the production/staging mismatch and document lifecycle are resolved, tested with real JWTs in an isolated environment, and the retention/access policy is approved.

## 1. Live bucket configuration

| Bucket | Production | Staging | Limit | Allowed MIME types |
|---|---|---|---:|---|
| `seller-verification` | Private | Private | 5 MiB | JPEG, PNG, WebP, PDF |
| `listing-photos` | Public | Public | 5 MiB | JPEG, PNG, WebP |
| `chat-photos` | Private | Private | 5 MiB | JPEG, PNG, WebP |
| `chat-audio` | Private | Private | 10 MiB | MP3, WebM, Ogg, WAV, MP4 |

Production object counts at audit time: `seller-verification = 0`, `chat-photos = 0`, `listing-photos = 12`, `chat-audio = 18`. Staging returned no objects in these four buckets. Counts are point-in-time metadata only; no object names or user document contents were read.

Supabase documents that private-bucket downloads with a user JWT are subject to Storage RLS, and signed URLs grant access until expiry. The admin UI currently requests a 60-second signed URL. A signed URL is a bearer capability for that short period; changing the caller's role or RLS policy after issuing it does not individually revoke that URL.

## 2. Production access controls observed

### Upload

- `Users upload own seller verification documents`: authenticated INSERT only when bucket is `seller-verification` and the first path segment equals `auth.uid()`.
- A BEFORE INSERT trigger on `storage.objects` invokes `private.enforce_seller_verification_upload_rate_limit()`.
- The trigger function rechecks the first path segment, takes a per-user advisory transaction lock, prunes that user's upload events older than 24 hours, rejects at five recent events, then records the attempt.
- The rate-limit event table has RLS enabled and no client policies. Function EXECUTE is granted only to `postgres`.
- Bucket-level MIME and size limits are configured, and the UI also checks file type and 5 MiB size before upload.

### Download / signed URL creation

- `Users view own seller verification documents`: authenticated users can SELECT objects under their own first-level user folder.
- `Admins view seller verification documents`: any authenticated user present in `public.admin_users` can SELECT any object in the entire `seller-verification` bucket.
- The admin policy is not restricted to a request row, request status, assigned reviewer, or a separate evidence-access grant. The admin UI calls `createSignedUrl(path, 60)`.
- No application-level audit write was found in the admin document-opening handler, and there is no SELECT trigger on `storage.objects`. Confirm provider-level access logging and decide whether every identity-document view must create an immutable audit event.

### Delete

- The only authenticated DELETE policy for this bucket is `Admins delete reviewed seller verification documents`.
- It requires the caller to be an admin and a matching request whose status is approved/rejected, `reviewed_by` is the same admin, and `reviewed_at` is not null.
- There is **no user-own-document DELETE policy**. There is no pending-request delete policy for admins either.
- The table grants authenticated DELETE on `seller_verification_requests`, but no DELETE RLS policy exists; the grant alone does not authorize a row deletion.
- The production `seller_verification_requests.user_id` foreign key cascades request-row deletion when the Auth user is deleted. Storage objects are a separate service and are not removed by that Postgres foreign key.

## 3. Confirmed production/source mismatch — P1 if feature remains enabled

The reviewed `src/AdminDashboard.jsx` calls:

1. `supabase.rpc("admin_review_seller_verification", ...)`
2. After Storage deletion, `supabase.rpc("admin_clear_seller_verification_document", ...)`

Read-only production catalog inspection returned **no function with either name/signature**. The first RPC is required before the UI can approve/reject a request, so the production admin review handler will stop with an RPC error and will not proceed to notification or document cleanup.

Staging has both functions:
- `admin_review_seller_verification(p_request_id uuid, p_status text, p_admin_note text)`
- `admin_clear_seller_verification_document(p_request_id uuid, p_expected_document_path text)`

The staging review function checks the authenticated caller against `admin_users`, only reviews pending requests, enforces valid decisions/rejection notes, updates the request and writes an admin audit record. The clear function checks admin membership, the expected document path and reviewed status, clears the DB reference, and writes an audit record. They are SECURITY DEFINER functions with authenticated EXECUTE grants and in-function admin checks; their presence in staging is not evidence that production has them.

**Do not deploy these functions blindly.** First reconcile their exact source, dependencies, grants, audit semantics and migration history against production. Keep the feature disabled until the production path is deliberately forward-ported and tested.

## 4. Confirmed cleanup defect — P1 privacy/lifecycle risk

In `src/SellerProfile.jsx`, after uploading a document the UI defines `cleanupUnsubmittedUpload()`. It calls:

```js
supabase.storage.from("seller-verification").remove([path])
```

It invokes this cleanup when the request insert fails, the user/context changes before submission, or the submission handler throws. The production Storage policy set has no user DELETE policy for `seller-verification`; its only DELETE policy requires an administrator and a reviewed request.

Therefore the normal authenticated user's cleanup call cannot satisfy production RLS. The component catches the failure and only emits a console warning. An uploaded object can be left orphaned if the subsequent request insert fails or the page/user context changes at that point. This is a source/policy contradiction; it has not been exercised against a real user JWT in production because no test documents or users were created.

The fix must preserve the private bucket and avoid granting users broad deletion of arbitrary documents. A safe design could use a tightly scoped owner-delete policy for unreferenced uploads, or a server-side cleanup endpoint with strict ownership/path checks. If using a policy, ensure it cannot delete a document referenced by a pending or reviewed request and test races between upload, request insert and review.

## 5. Retention and account-deletion gaps

- Pending verification documents cannot be deleted by their owner under the current Storage policies.
- The reviewed production cron inventory contained no job referencing seller-verification objects or requests.
- The deployed production Edge Function inventory contained `moderate-user` only; no dedicated verification-document retention/deletion function was present.
- The Storage object trigger inventory contained upload rate-limit triggers and generic update/delete protection, but no seller-verification cleanup trigger.
- A reviewed document can be deleted only by the same administrator who reviewed it, after approval/rejection. The UI then tries to clear the request's `document_path` through the missing production RPC.
- Deleting the Auth user cascades the request row, but that foreign key does not delete the corresponding Storage object. No verified account-deletion workflow that explicitly removes seller-verification objects was found in the reviewed production deployment.

Define a retention schedule for pending, approved, rejected, abandoned and orphaned documents, and an auditable deletion process. Do not delete Storage metadata directly with SQL; use the Storage API. Retention must include backups and provider-side retention, not only the live object.

## 6. Production versus staging summary

| Control | Production | Staging |
|---|---|---|
| Private bucket and upload folder policy | Present | Present |
| Upload rate-limit trigger (5 / 24h) | Present | Present |
| User can read own document | Present | Present |
| Admin can read bucket documents | Broad admin SELECT | Broad admin SELECT |
| Owner DELETE for unsubmitted docs | Missing | Missing |
| Admin DELETE after own review | Present | Present |
| `admin_review_seller_verification` RPC | **Missing** | Present |
| `admin_clear_seller_verification_document` RPC | **Missing** | Present |
| Verification requests / objects at audit time | 0 / 0 | 0 / 0 |

Staging also has an additional duplicate own-request SELECT policy. It is redundant rather than a demonstrated exposure.

## 7. Separate Supabase security-advisor observations

The production Security Issues check was complete and reported:
- Leaked password protection is disabled.
- `public.get_seller_follower_count(uuid)` is SECURITY DEFINER and executable by anon and authenticated. Its inspected body returns only an aggregate count from `seller_follows`; this may be intentional public functionality, but should be explicitly accepted.
- `public.user_has_listing_conversation(uuid)` is SECURITY DEFINER and executable by authenticated. Its inspected body only tests whether the caller is the buyer for the supplied listing, which is consistent with its intended helper use.

Staging additionally reports the seller-verification review/clear RPCs and other admin RPCs as callable SECURITY DEFINER functions for authenticated users. The functions inspected for seller verification check `auth.uid()` against `admin_users` internally. Do not treat the generic linter warning alone as proof of an authorization bypass; review each function body and grants.

## 8. Required acceptance tests before enabling identity verification

Use disposable users and test documents in an isolated environment; never upload synthetic identity documents to production.

1. User A can upload only under A's folder; User B cannot upload under A's folder.
2. User A can read A's object; User B and anon cannot read or create signed URLs for A's object.
3. A non-admin cannot read, sign, list or delete any verification object.
4. An admin can access only the evidence permitted by the approved access model; every access is audited if required by policy.
5. An owner can clean up only an unreferenced upload they own; cannot delete a pending/reviewed request document.
6. Failed request insertion, tab close/context switch and retry do not leave orphaned objects.
7. Five uploads in a rolling 24-hour window are allowed according to the documented counting semantics; the next is rejected.
8. Only an authorized admin can review a pending request; non-admin and repeated/competing review attempts fail safely.
9. Successful review removes or schedules document deletion and clears the database path only after Storage confirms deletion; failed Storage deletion remains retryable and auditable.
10. Account deletion removes or schedules removal of the user's verification objects and does not leave inaccessible orphaned documents.
11. Verify signed URLs expire as configured and are not logged or exposed beyond the intended admin session.
12. Verify retention and backup deletion behavior against the written schedule.

## 9. Release recommendation

**Do not enable seller identity verification for the Batumi MVP yet.** The private bucket and upload-rate limit are positive controls, but the missing production RPCs and failed owner cleanup path are concrete functional/lifecycle defects. The current zero-object state reduces immediate exposure but does not make the workflow safe once users begin uploading documents.

Next implementation should be a draft-only forward-port plan with tests, not a hosted migration. Any production change requires separate explicit approval. No change was made during this audit.


## 10. Migration-history reconciliation evidence

A read-only comparison of hosted migration history returned 57 production versions and 73 staging versions. Staging-only migrations relevant to this feature include:

- `20261213212450 atomic_admin_seller_verification`
- `20261213212505 seller_verification_access_hardening`
- `20261214204718 rate_limit_seller_verification_uploads`
- `20261219030131 require_reviewed_seller_document_before_delete`

Production has differently named/numbered migrations for parts of the same feature, including:

- `20261201231904 create_private_seller_verification`
- `20261201232036 allow_admin_cleanup_of_reviewed_identity_docs`
- `20261213092414 restrict_seller_verification_document_deletion`
- `20261213092658 rate_limit_seller_verification_uploads`

The release-candidate branch contains the production-side deletion and rate-limit migration files but no corresponding migration file for staging's `atomic_admin_seller_verification` or `seller_verification_access_hardening`. This aligns with the live catalog result that production lacks the two RPCs while staging has them.

This is not permission to replay staging migrations or copy their names into production. The histories have different lineages and production contains versions not present in staging. Before a forward-port, recover and review the exact SQL and dependencies, compare the live function bodies and grants, and produce a production-derived migration rehearsal. Do not blindly replay the 16-version count difference.


## 11. Additional hidden dependency: audit-action constraint — P1

The two staging RPCs are not safe to forward-port by themselves.

The production `admin_audit_logs_action_check` currently does **not** allow these three actions used by the staging seller-verification workflow:

- `seller_identity_verified`
- `seller_identity_verification_rejected`
- `seller_verification_document_deleted`

The staging constraint includes all three. Staging migration history includes `20261225233828 sync_admin_audit_action_constraint`; that version is not present in production's applied migration history.

The staging `admin_review_seller_verification` writes the first or second action. The staging `admin_clear_seller_verification_document` writes the third. If only the functions are copied into production, the audit insert will fail the production CHECK constraint and the transaction will roll back. The seller review workflow would still fail.

The production forward-port therefore needs a deliberately minimal, reviewed constraint update that adds only the required seller-verification actions, not a blind copy of staging's entire action list (which also contains unrelated moderation/risk/service-payment actions). Rehearse the exact function + constraint + grant combination against a production-derived disposable database before proposing any hosted change.
