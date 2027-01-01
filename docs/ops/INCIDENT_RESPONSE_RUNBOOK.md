# GoMarket incident response runbook

**Status:** Draft operational procedure. Service owners, on-call coverage, decision authority, RPO/RTO and escalation contacts are not yet formally assigned. Do not represent this document as an active 24/7 response service.

**Scope:** Batumi MVP web application, Supabase database/Auth/Storage/Edge Functions, Vercel or Cloudflare hosting, and marketplace moderation.

**Safety rule:** This runbook is not authorization to change production. Production deployment/rollback, database or Storage writes, Auth/session changes, cron changes, secret rotation, DNS changes, and restore operations require explicit approval for the exact action. Keep PR #267 draft and unmerged. Never restore into production or the existing staging project as a rehearsal.

## 1. Incident roles and communication

Before launch, assign named primary/backup incident commanders, technical operators, support owner, and a decision-maker authorized to approve emergency production changes. Record a tested contact method and coverage hours. These are currently unresolved release tasks.

Known public support contact in source: `gomarket.ge@gmail.com`. This is not evidence of an operational on-call mailbox or response-time commitment. Do not publish response-time promises until staffed and tested.

For every incident, record:
- Incident ID, reporter, UTC start/detection time, affected service and user journey.
- Severity, customer impact, known facts, uncertainty, and current mitigation.
- Exact project/environment, deployment SHA, workflow/deployment IDs, and relevant time window.
- Actions taken, who approved each production action, results, and next review time.
- Resolution time, user communication, root cause, follow-up owner and due date.

Never put passwords, API keys, JWTs, MFA secrets, private chat content, identity documents, or raw customer files in incident tickets, chat, screenshots or GitHub issues. Preserve metadata and redacted evidence.

## 2. Severity and first response

- **SEV-1:** broad outage, active unauthorized access, confirmed exposure of private user data, destructive data loss, or privileged-account compromise. Immediately notify the assigned incident commander and technical owner; pause launch activity.
- **SEV-2:** material failure of sign-in, listing creation/search, photos, messaging, reporting or moderation affecting a meaningful user segment, without confirmed broad compromise.
- **SEV-3:** isolated defect with a safe workaround and no evidence of data exposure or integrity loss.

For all severities:
1. Acknowledge and create an incident record; establish one communication channel and one decision log.
2. Confirm whether the issue is production, staging, preview or local. Do not infer environment from a URL alone.
3. Capture read-only evidence first: UTC timestamps, HTTP status, request/correlation IDs, deployment SHA, relevant sanitized logs, and affected feature.
4. Check provider status and recent approved deployments/configuration changes.
5. Avoid speculative fixes. State what is known, unknown and being checked.
6. Do not make production changes until the named approver authorizes the exact operation. If no approver is reachable, preserve evidence and escalate; do not improvise.

## 3. Database outage or suspected data corruption

1. Confirm impact using the public app and provider status page; record failing routes, error classes and UTC window.
2. Use read-only project health, database logs, connection/pool metrics and migration history. Do not run ad-hoc SQL writes, reset the database, replay migrations, change extensions, or terminate sessions as a first response.
3. Determine whether the incident is availability-only, query/performance-related, schema drift, authorization regression or suspected corruption.
4. If a recent deployment is a credible trigger, request approval for a deployment rollback to a known-good immutable deployment. A code rollback does not reverse database migrations.
5. For suspected corruption or destructive SQL, preserve current state and relevant logs; stop further writes only through an explicitly approved containment action.
6. Recovery requires an approved isolated target first. Validate schema, grants, RLS, functions, Auth runtime, Storage metadata and object binaries, then run buyer/seller/admin acceptance. Never test restore by overwriting production or the existing staging project.
7. Record recovered data window, missing transactions/objects and measured recovery time.

**Do not claim recoverability:** the current scripts and local CI prove only limited disposable export/restore mechanics. Hosted export and production-derived restore have not been rehearsed. RPO/RTO are not established.

## 4. Accidental Storage object deletion or corruption

1. Capture the exact bucket, object path(s), UTC time window, actor/account context, request IDs and Storage error/audit evidence. Avoid copying private object contents into the incident record.
2. Identify whether affected objects are public listing photos, private chat attachments, audio or seller-verification documents. Apply stricter privacy handling to private objects.
3. Do not run broad recursive delete, bucket reset, cleanup jobs, or bulk re-upload. Do not assume database metadata means the binary exists.
4. Check whether the object is still referenced by a listing/profile/message and whether the issue is a path/authorization error rather than actual deletion.
5. Preserve the backup set and manifests if available. Verify archive integrity and object hashes before considering recovery.
6. Restore a sample into an approved isolated target and validate object path, hash, visibility, ownership and access policy. Do not copy production private objects to staging without separate privacy review and explicit approval.
7. Any production object restoration or policy change requires explicit approval and a reviewed per-object plan. Confirm that restoring an old object will not overwrite a newer valid upload.

## 5. Compromised user or administrator account

1. Treat suspected administrator compromise, unauthorized privileged action or private-data access as SEV-1. Preserve sanitized Auth/audit evidence and exact UTC windows.
2. Confirm the affected account and observed actions through trusted Auth/admin records. Do not rely on a screenshot or user-supplied identity claim alone.
3. Escalate to the assigned incident commander and security owner. Notify affected users only through the approved communications process.
4. Containment may require session revocation, credential reset, MFA re-enrollment, temporary account restriction or key rotation. Each is a production Auth/security change and requires explicit approval and a verified operator. Never ask a user to send a password, recovery code, token or MFA secret.
5. Review admin membership, audit records, recent moderation actions, data exports, Edge Function invocations and service-role exposure. Do not delete or rewrite audit history.
6. If a service secret is suspected exposed, rotate it only under an approved, dependency-aware plan; verify all consumers and remove exposed values from logs/tickets/source history through the appropriate controlled process.
7. Verify account recovery and admin access with separate authorized identities; document any sessions that could not be invalidated.

## 6. Moderation failure or unresolved moderation operation

1. Identify the affected report/listing/user, operation ID, current state and whether an external Auth action may have succeeded despite a failed response.
2. Use the audited admin RPC and documented moderation reconciliation procedure. Do not directly update moderation tables, listings, profiles or audit logs from a browser or ad-hoc SQL.
3. Preserve operation-lock and reconciliation evidence. Do not repeatedly retry an indeterminate operation or clear a lock merely to unblock the UI.
4. Confirm admin authorization, audit insertion and the final user/listing state independently.
5. For a suspected false positive or unauthorized hide/suspension, require a second authorized reviewer before restoring access where practical.
6. If the deployed Edge Function version differs from reviewed source, stop rollout and reconcile exact deployed source/RPC dependencies before proposing a fix.

See [moderation unresolved-lock operator runbook](../release/moderation-unresolved-lock-operator-runbook.md) and [production forward-port sequence](../release/production-forward-port-sequence-2026-12-30.md).

## 7. Application deployment failure and rollback

1. Record provider deployment ID, source SHA, build logs, deployment state, target domain and the last known-good deployment.
2. Determine whether the failure is build, runtime, routing, environment-variable, Auth redirect, Turnstile, CORS or backend compatibility.
3. Prefer a reversible code/deployment rollback only after the authorized owner approves the exact target deployment. Verify the deployment belongs to the intended project and domain.
4. A frontend rollback does not reverse database schema, Storage policy, Edge Function or Auth changes. Never assume an old frontend is compatible with a newer schema.
5. Validate HTTPS, SPA routes, Auth sign-in/recovery, Turnstile, listing browse/create, Storage upload, text chat and support/legal routes after an approved rollback.
6. DNS/domain cutover, hosting-plan changes, secret changes and production redeployments require separate explicit approval and a tested rollback plan.

## 8. Recovery and closure

- Maintain the incident timeline and approvals.
- Run the smallest safe validation first, then the buyer/seller/admin acceptance matrix.
- Confirm private-data boundaries, RLS, Storage ownership, audit integrity, report/block and moderation behavior.
- Communicate impact, workarounds and resolution without exposing sensitive details.
- Complete a blameless review with root cause, contributing factors, detection gap, corrective action, owner and due date.
- Update runbooks and tests; do not close a SEV-1/SEV-2 while material user impact or an unresolved security question remains.

## 9. Launch blockers to close

- [ ] Name primary/backup incident commander and security/technical owners.
- [ ] Establish staffed escalation channel and verify mailbox ownership/monitoring.
- [ ] Approve user notification and regulatory/privacy escalation process with qualified local counsel.
- [ ] Set and test RPO/RTO; perform hosted production-derived database and Storage restore in an approved isolated environment.
- [ ] Establish monitoring/alert thresholds for auth failures, search latency/errors, upload failures, chat delivery, report abuse and moderation operations.
- [ ] Document the actual production host rollback procedure and verify the last-known-good deployment.
- [ ] Conduct a tabletop exercise for database outage, Storage deletion, compromised admin and moderation failure.

Until these are completed, the runbook is a draft procedure, not proof of operational readiness.
