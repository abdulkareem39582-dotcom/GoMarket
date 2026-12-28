# Historical seller-trust moderation SQL — reconciliation archive

**This directory is a source archive, not a deployable migration set.**

The five SQL files in this directory were recovered from the historical Git branch
`feat/seller-trust-moderation` (historical PR #16). They are stored here so the
current release-candidate work can inspect their original behavior without placing
them in `supabase/migrations/`, where the Supabase CLI could treat them as pending
migrations.

Each SQL file retains its historical body and has an archival warning header. The
original Git blob SHAs are recorded in those headers.

| Historical file | Original blob SHA | Purpose |
|---|---|---|
| `20261210000000_seller_trust_moderation.sql` | `65367bd62bb44a6590f6c15585f3077145d86ff7` | Event history, listing snapshots, current moderation state, RLS, immutable-history guards, listing activation guard, transactional moderation RPC |
| `20261211000000_moderation_operation_lock.sql` | `9627e466cf157b3049e1524fd6f47dc9b568b2bc` | Durable per-target operation locks and service-role RPC boundaries |
| `20261212000000_expired_suspension_recovery.sql` | `c05f5bd6f57fd30089d6bacc8095014f2461c9f8` | Expired-suspension state transition and snapshot carry-forward behavior |
| `20261213000000_moderation_lock_recovery.sql` | `1325389fa00a4bc408001c31004f0a952bcbb4d0` | Manual Auth/database reconciliation workflow and recovery RPCs |
| `20261213130000_require_stale_moderation_lock_for_recovery.sql` | `241efe069db3baa4aae33630b5dea599f7df137c` | Requires a lock to be at least 180 seconds old before manual recovery can claim it |

## Current environment findings

- Production already has `public.user_moderation`, but it has no rows. It still has the legacy status constraint (only `suspended` and `permanently_banned`), requires a non-null reason, and has no `current_event_id`.
- Production is missing the moderation event, listing snapshot, and operation lock tables, and the moderation lifecycle/recovery RPC family.
- Staging has those tables and RPCs, but its deployed `begin_user_moderation_reconciliation` definition is missing the 180-second age predicate.
- The tracked RC Edge Function source has the safer recovery-lock tracking and origin allowlist, but must not be deployed until its database dependencies exist and have been rehearsed.
- The current RC admin-audit migration already expands `admin_audit_logs_action_check` to include the newer moderation and admin RPC action names. That constraint update is not a substitute for the missing moderation foundation.

## Why these files are not directly replayable

The staging and production migration ledgers are divergent and have no shared version identifiers. The historical PR #16 chain also contains other migrations that overlap with current RC privilege/policy hardening. Replaying the old chain wholesale could conflict with or weaken current allowlists and policies.

Use these files only as reference material when authoring a new production-specific, forward-only migration chain. Before any live application:

1. Restore a production clone and capture its exact schema/migration baseline.
2. Map every historical object to the clone and current staging catalog; do not infer provenance from names alone.
3. Adapt only missing moderation behavior, including 180-second recovery age protection and the recovery exception path.
4. Test suspend, ban, restore, expired suspension, listing snapshot safety, retries/idempotency, Auth compensation, and interrupted recovery on the clone.
5. Verify function ownership, SECURITY DEFINER search paths, grants, RLS, triggers, constraints, and audit actions.
6. Obtain explicit approval before any live migration or Edge Function deployment.

**Never run these archived SQL files directly against production or staging.**

## New candidate repair for interrupted recovery

A separately authored candidate exists at
`supabase/reconciliation-candidates/20261228_retry_stale_reconciling_moderation_locks.sql`.
It is also outside the active migration directory. Unlike the historical PR #16
files, this is a proposed follow-up repair, not historical source.

It preserves the 180-second `acquired_at` gate for original
`in_progress` / `needs_reconciliation` operations and additionally permits
a new administrator to reclaim a `reconciling` lock only when its
`updated_at` is at least 180 seconds old. This prevents immediate takeover
while another recovery request may still be running, while allowing a retry
after a crashed or interrupted recovery.

The RC Edge Function source was also hardened so a reconciliation write is
considered successful only when the RPC returns `true`. Failed or false
results keep the lock tracked and trigger a second best-effort persistence
attempt in the outer error handler. These changes are source-only and are not
deployed. The candidate SQL must be tested on a restored production clone
before being considered for the active migration chain.
