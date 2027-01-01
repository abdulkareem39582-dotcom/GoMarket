#!/usr/bin/env bash
set -euo pipefail

# Concurrency-only regression test against the disposable PostgreSQL service.
# Session A owns the seller advisory lock before touching the listing row.
# Session B owns the listing row first, then the BEFORE ROW trigger must fail
# fast with SQLSTATE 40001 instead of waiting on the advisory lock and
# deadlocking with Session A.
target_id="a7000000-0000-4000-8000-000000000007"
listing_id="b7000000-0000-4000-8000-000000000007"
locker_pid=""

cleanup() {
  if [[ -n "$locker_pid" ]] && kill -0 "$locker_pid" 2>/dev/null; then
    kill "$locker_pid" 2>/dev/null || true
    wait "$locker_pid" 2>/dev/null || true
  fi
  psql -v ON_ERROR_STOP=1 <<SQL
SET session_replication_role = replica;
DELETE FROM public.user_moderation WHERE user_id = '$target_id';
DELETE FROM public.listings WHERE id = '$listing_id';
DELETE FROM public.profiles WHERE id = '$target_id';
DELETE FROM auth.users WHERE id = '$target_id';
SET session_replication_role = origin;
SQL
}
trap cleanup EXIT

psql -v ON_ERROR_STOP=1 <<SQL
INSERT INTO auth.users(id,email,raw_user_meta_data,email_confirmed_at)
VALUES ('$target_id','moderation-lock-order-smoke@example.invalid','{}'::jsonb,now());

INSERT INTO public.listings(id,user_id,title,price,city,category,condition,status)
VALUES ('$listing_id','$target_id','Moderation lock-order concurrency fixture',
        10,'Batumi','Electronics','Used','hidden');

INSERT INTO public.user_moderation(
  user_id,status,suspended_until,reason,updated_by
)
VALUES (
  '$target_id','suspended',now()+interval '1 day',
  'Disposable lock-order concurrency test','$target_id'
);
SQL

# Hold the exact advisory key used by private.prevent_suspended_listing_activation.
psql -v ON_ERROR_STOP=1 >/tmp/moderation-lock-holder.log 2>&1 <<SQL &
BEGIN;
SELECT pg_catalog.pg_advisory_xact_lock(
  pg_catalog.hashtextextended('$target_id'::text, 0)
);
\\echo LOCK_HELD
SELECT pg_catalog.pg_sleep(3);
UPDATE public.listings SET status='hidden' WHERE id='$listing_id';
COMMIT;
SQL
locker_pid=$!

# Wait for Session A to confirm it owns the advisory lock before Session B runs.
for attempt in $(seq 1 50); do
  if grep -q "LOCK_HELD" /tmp/moderation-lock-holder.log; then
    break
  fi
  sleep 0.05
done
if ! grep -q "LOCK_HELD" /tmp/moderation-lock-holder.log; then
  echo "::error::Moderation lock-holder session did not acquire the advisory lock."
  cat /tmp/moderation-lock-holder.log
  exit 1
fi

psql -v ON_ERROR_STOP=1 <<SQL
DO \$test\$
DECLARE
  v_failed_fast boolean := false;
BEGIN
  BEGIN
    UPDATE public.listings SET status='active' WHERE id='$listing_id';
  EXCEPTION WHEN SQLSTATE '40001' THEN
    v_failed_fast := true;
  END;

  IF NOT v_failed_fast THEN
    RAISE EXCEPTION 'Listing activation did not fail fast with SQLSTATE 40001';
  END IF;
END;
\$test\$;
SQL

wait "$locker_pid"
locker_pid=""

actual_status="$(psql -Atq -v ON_ERROR_STOP=1 -c "SELECT status FROM public.listings WHERE id='$listing_id'")"
if [[ "$actual_status" != "hidden" ]]; then
  echo "::error::Concurrent moderation/listing lock test ended in unexpected status: $actual_status"
  exit 1
fi

echo "Concurrent listing activation failed fast with SQLSTATE 40001; moderation session completed without deadlock."
