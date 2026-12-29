# Seller-verification remediation design — 30 Dec 2026

**Status: draft design only; not a migration or deployment instruction.**

This document records a production-derived remediation proposal for seller identity verification. It is intentionally not enabled for the Batumi MVP. No hosted database, Storage, Auth, Edge Function, secret, or project configuration was changed while preparing it.

## 1. Exact live facts rechecked

Read-only SQL was run against staging project `xrkcbyohxnhbafqgrkfa` and production project `rxfqmhcgdzcyqnaezxfp`.

### RPC definitions and grants

- Staging has `public.admin_review_seller_verification(uuid,text,text)` and `public.admin_clear_seller_verification_document(uuid,text)`; production has neither.
- Both staging functions are SECURITY DEFINER with an empty search_path and explicitly check `auth.uid()` against `public.admin_users`.
- The review function accepts only `approved` / `rejected`, requires a non-empty note for rejection, caps notes at 1,000 characters, locks the request row `FOR UPDATE`, and only transitions a `pending` request. It records `reviewed_at`, `reviewed_by`, and an audit action in the same database transaction.
- The clear-path function locks the request row, requires a reviewed status and exact expected path, clears the path, and writes an audit action in one transaction. It does not itself delete the Storage object; the caller must only invoke it after Storage confirms deletion.
- Staging EXECUTE grants: authenticated = true, anon = false, service_role = false for both functions. Production has no corresponding functions/grants.
- Both functions' bodies were fetched directly from staging via `pg_get_functiondef`; do not treat staging's migration file names as production migration history.

### Audit constraint

The live production `admin_audit_logs_action_check` excludes:
- `seller_identity_verified`
- `seller_identity_verification_rejected`
- `seller_verification_document_deleted`

The staging constraint includes these actions (and also unrelated actions). A production forward-port must add only the three required actions to the existing production allowlist; copying staging's entire constraint would import unrelated feature scope.

### Storage policies

Both environments currently have:
- a private `seller-verification` bucket;
- owner-folder upload and read policies;
- a broad admin read policy for the whole bucket;
- a reviewed-document DELETE policy that requires admin membership, a matching request in approved/rejected state, `reviewed_by = auth.uid()`, and non-null `reviewed_at`.

Neither environment has an owner DELETE policy for an unsubmitted upload. The browser's failed-submit cleanup in `src/SellerProfile.jsx` calls Storage `remove()` as the owner, so that cleanup is rejected by the current policy. The admin UI also calls Storage `remove()` directly after review; if a different admin than the reviewer performs cleanup, the current DELETE policy does not authorize that second admin.

Production's audit constraint is materially narrower than staging's; production currently has no verification RPCs. These observations supersede assumptions based only on migration filenames.

## 2. Remediation principles

1. Keep seller identity verification disabled until all controls and acceptance cases below pass in an isolated production-derived environment.
2. Do not add a broad owner DELETE policy such as "first folder equals auth.uid()" without a lifecycle protocol. A simple `NOT EXISTS` request-row predicate still has a cross-transaction race with concurrent request submission.
3. Do not clear `document_path` before Storage confirms deletion. Storage and Postgres are separate systems and cannot be treated as one atomic transaction.
4. Do not widen the existing admin read/delete policies as a shortcut.
5. Keep service-role credentials server-side only. Every server endpoint must validate the caller JWT with Supabase Auth, check admin membership from trusted database state, validate the exact request/path, and emit auditable outcomes.
6. Do not add unrelated staging-only payment, moderation, or risk audit actions to production.
7. Preserve failed cleanup as explicit, retryable state; never silently claim a document was deleted when the Storage API outcome is unknown.

## 3. Proposed implementation sequence

### A. Durable upload-intent lifecycle (preferred over owner DELETE policy)

Introduce a narrowly scoped upload-intent record and state machine, designed before SQL is written:

- States: `issued`, `uploading`, `uploaded`, `finalizing`, `submitted`, `cleanup_pending`, `cleanup_in_progress`, `deleted`, `cleanup_failed`, `expired`.
- Intent is bound to `auth.uid()`, a single server-generated object path, allowed MIME/size, and an expiry.
- Submission atomically claims the intent and creates the pending verification request only when the intent is in `uploaded`; it cannot proceed after cleanup has claimed it.
- Cleanup atomically claims only an unsubmitted intent and prevents later finalization. A server-side cleanup worker then deletes the exact object using the caller-scoped Storage API or a narrowly authorized server operation, and records confirmed deletion or a retryable failure.
- The protocol must handle a browser disconnect after upload, ambiguous Storage responses, repeated cleanup, and concurrent submit/cleanup. Use row locking and state predicates in Postgres; do not rely on client booleans or timestamps as locks.
- A scheduled sweeper may claim expired intents, but only after the same state transition protocol. It must not delete objects merely because their age exceeds a threshold if a request has been committed or its state is indeterminate.

This avoids granting owners a general Storage DELETE capability and gives orphan cleanup a durable record. Exact table columns, RPC signatures, grants, indexes, retention, and idempotency keys remain to be designed and rehearsed.

### B. Admin review RPCs and audit constraint

Forward-port reviewed, production-compatible definitions of the two staging RPCs only after checking every referenced column, enum/check constraint, trigger, grant, and audit behavior against production.

- Preserve the staging functions' admin check, empty search_path, strict input validation, row lock, pending-only review transition, and atomic audit insert.
- Update the production audit action CHECK with only the three seller-verification actions listed in section 1.
- Explicitly revoke EXECUTE from PUBLIC/anon and grant only to authenticated, after confirming the function body independently checks admin membership.
- Verify `proconfig`, owner, SECURITY DEFINER status, and effective ACL after migration.
- Do not include `service_payment_review_note` or unrelated moderation actions merely because staging currently permits them.

### C. Evidence access: replace broad admin bucket read

The current broad admin SELECT policy lets any administrator read every verification object in the bucket. Preferred target:

- Remove direct browser-wide admin SELECT from `storage.objects`.
- Route evidence opening through a server endpoint that validates the admin JWT and current admin membership, resolves the exact request, confirms it is still pending/reviewable, writes an evidence-access audit event, then creates a short-lived signed URL.
- Audit records should include actor, request ID, target user ID, timestamp, purpose/reason if policy requires it, and outcome; never include the document bytes or signed URL.
- Keep URL TTL short and do not persist or log the signed URL.
- Define whether reviewers may access all pending requests or only assigned requests; current schema does not demonstrate assignment, so do not invent an assignment rule.
- Revoke the broad policy only after the replacement path has been implemented and tested in isolation.

### D. Reviewed-document deletion and path clearing

Replace the current "browser Storage delete, then RPC clear path" sequence with a server-side durable cleanup state:

1. A privileged server endpoint validates the administrator and exact reviewed request.
2. A database transition records `cleanup_pending` / `cleanup_in_progress` with a unique operation ID and expected path, using row locking/CAS.
3. The server deletes exactly that object.
4. On confirmed deletion, a guarded RPC clears the exact path and records an audit outcome in the same DB transaction.
5. If deletion fails or its outcome is ambiguous, retain the path and cleanup state; reconcile by checking object existence before retrying. Never clear the reference on an unconfirmed delete.
6. Ensure the policy does not require the deleting admin to be the same person who reviewed the request unless that restriction is an explicit product policy.

A stale cleanup worker must not overwrite a newer operation. Use an operation generation/token and compare it on every state-mutating RPC; do not use age alone as ownership.

### E. Retention and account deletion

Define a written retention schedule for pending, approved, rejected, abandoned, and failed-cleanup documents. Include Storage versions, backups, exports, provider retention, and account deletion. An Auth-user cascade deleting a request row is not proof that its Storage object or backup copies are deleted. Account deletion must enqueue and verify object cleanup before removing the durable ownership record, or retain a non-identifying tombstone until cleanup is confirmed.

## 4. Required production-derived rehearsal

Build a disposable database from a verified production schema snapshot. Do not replay staging migration history. Apply the proposed forward-only migration sequence there and test:

1. Existing production audit actions remain accepted; the three required actions become accepted; unrelated staging-only actions remain rejected.
2. Anonymous, non-admin authenticated, and service-role browser contexts cannot invoke admin RPCs; authorized admin can.
3. Two admins racing to review one pending request produce exactly one decision and one audit event.
4. Repeated review after a decision fails without changing the original decision or duplicating audit events.
5. Review transaction rollback leaves request and audit unchanged if the audit insert fails.
6. User A cannot create, read, finalize, or clean User B's upload intent or object.
7. Cleanup racing with submission has exactly one winner; no committed request can lose its object through the abandoned-upload cleanup path.
8. Browser disconnect after successful upload leaves a durable intent that the sweeper can safely process.
9. Storage delete success followed by DB failure is recoverable without falsely clearing the path.
10. Storage delete timeout/unknown outcome does not trigger a competing delete or clear-path operation until object state is verified.
11. A second admin can perform permitted cleanup if policy allows it; unauthorized admins cannot.
12. Evidence access is audited before signed URL issuance; non-admins cannot obtain a URL; expired URLs stop working.
13. Repeated cleanup and concurrent cleanup workers are idempotent and fenced by operation generation.
14. Account deletion and retention sweeps do not leave untracked objects.
15. Migration applies cleanly to a production-derived snapshot and rollback/forward-recovery behavior is documented.

Run SQL authorization tests with real JWTs against local disposable Auth/PostgREST/Storage, not only static regex tests. Include negative tests for RLS and function grants.

## 5. Release gate

Identity verification remains **out of the Batumi MVP** until:
- the production-derived migration rehearsal passes;
- the full Storage/Auth/Postgres negative and concurrency suite passes;
- document access and deletion are auditable;
- retention and account-deletion behavior are documented and tested;
- legal disclosures accurately describe purpose, access, retention, deletion, and backup limitations;
- the feature is explicitly enabled only after a separately approved hosted rollout.

## 6. Evidence boundaries

- Live SQL inspection described above was read-only against staging and production.
- No hosted SQL, migration, Storage object, Auth setting, Edge Function, secret, or project configuration was changed.
- This document is a proposal, not proof that the proposed design has been implemented or tested.
- PR #267 must remain draft and unmerged.


## 7. Migration provenance gap — verified 30 Dec 2026

A fresh read of the live migration ledgers shows production has 57 recorded migrations and staging has 73. Staging records the seller-verification-related migrations:

- `20261213212450 atomic_admin_seller_verification`
- `20261213212505 seller_verification_access_hardening`
- `20261219030131 require_reviewed_seller_document_before_delete`
- `20261225233828 sync_admin_audit_action_constraint`

The current PR branch's `supabase/migrations/` directory does not contain files with those migration versions/names. Its seller-verification files are earlier migrations for private bucket setup, reviewed-document deletion policy, and upload rate limiting. This means the live staging migration ledger alone is not a reproducible source artifact for a production forward-port.

**Consequence:** do not reconstruct and ship a production migration from guessed names, partial function definitions, or a staging ledger entry. Before implementation, recover the exact SQL bodies for the four staging migrations from an authoritative source (repository history/commit, Supabase migration artifact, or a separately exported reviewed SQL bundle), compare them to live definitions, then produce a newly numbered forward-only production migration with an explicit diff. If exact migration SQL cannot be recovered, use the fetched live function definitions only as input to a newly authored, independently reviewed migration; do not claim it is a replay of staging.

### Latest live ledger and data observations

- Production ledger: 57 migrations; staging ledger: 73 migrations.
- Production `seller_verification_requests`: 0 rows at audit time.
- Production `storage.objects` objects in `seller-verification`: 0 at audit time.
- Production `admin_audit_logs` rows with `action LIKE 'seller_%'`: 0 at audit time.
- Production request table has `id`, `user_id`, nullable `document_path`, `document_type`, `status`, `submitted_at`, `reviewed_at`, `reviewed_by`, and `admin_note`. No upload-intent, cleanup-operation, assignment, or retention columns were present in the inspected table definition.

These zero counts reduce immediate exposure but do not prove that backup copies, Storage versions, logs, or external exports contain no identity documents. No such broader inventory was performed.


## 8. Authoritative migration-source recovery attempt — 30 Dec 2026

A targeted repository-history search was performed for each of the four missing migration paths:

- `supabase/migrations/20261213212450_atomic_admin_seller_verification.sql`
- `supabase/migrations/20261213212505_seller_verification_access_hardening.sql`
- `supabase/migrations/20261219030131_require_reviewed_seller_document_before_delete.sql`
- `supabase/migrations/20261225233828_sync_admin_audit_action_constraint.sql`

The GitHub commits-by-path API returned an empty history for all four exact paths. Targeted commit search for their migration names and function/action identifiers also returned no matching commits. The repository code-search connector returned no indexed matches for the two RPC names or seller-verification audit action. These negative results do not prove no copy exists in a fork, deleted branch, private artifact, or Supabase backup; they mean no authoritative SQL source was recovered through the connected repository.

**Decision:** stop trying to replay these migration identifiers. Do not create files with those historical timestamps or claim migration provenance. If implementation proceeds, it must be a new, independently authored forward-only migration with a new timestamp and a complete production-derived diff. The live staging function definitions remain reference material only and require independent review against production columns, triggers, constraints, RLS, and grants. The upload-intent protocol is a separate design and must not be conflated with the recovered RPCs.

No SQL was applied, no migration file was fabricated, and no hosted project was modified.
