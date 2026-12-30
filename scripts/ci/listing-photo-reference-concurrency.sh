#!/usr/bin/env bash
set -euo pipefail

# Concurrency regression for the shared listing-photo advisory lock.
# Runs only against the disposable PostgreSQL service in CI.
user_id="c1000000-0000-4000-8000-000000000001"
attach_listing="c2000000-0000-4000-8000-000000000002"
delete_first_listing="c3000000-0000-4000-8000-000000000003"
detach_listing="c4000000-0000-4000-8000-000000000004"
attach_path="$user_id/attach-race.jpg"
delete_first_path="$user_id/delete-first-race.jpg"
detach_path="$user_id/detach-race.jpg"
attach_url="https://example.invalid/storage/v1/object/public/listing-photos/$attach_path"
delete_first_url="https://example.invalid/storage/v1/object/public/listing-photos/$delete_first_path"
detach_url="https://example.invalid/storage/v1/object/public/listing-photos/$detach_path"
tmpdir="$(mktemp -d)"
locker_pid=""

cleanup() {
  if [[ -n "$locker_pid" ]] && kill -0 "$locker_pid" 2>/dev/null; then
    kill "$locker_pid" 2>/dev/null || true
    wait "$locker_pid" 2>/dev/null || true
  fi
  psql -v ON_ERROR_STOP=1 >/dev/null <<SQL
SET session_replication_role = replica;
DELETE FROM public.listings WHERE id IN ('$attach_listing','$delete_first_listing','$detach_listing');
DELETE FROM public.profiles WHERE id = '$user_id';
DELETE FROM auth.users WHERE id = '$user_id';
DELETE FROM storage.objects
 WHERE bucket_id = 'listing-photos'
   AND name IN ('$attach_path','$delete_first_path','$detach_path');
SET session_replication_role = origin;
SQL
  rm -rf "$tmpdir"
}
trap cleanup EXIT

wait_for_marker() {
  local log_file="$1"
  local marker="$2"
  local pid="$3"
  for attempt in $(seq 1 100); do
    if grep -q "$marker" "$log_file"; then return 0; fi
    if ! kill -0 "$pid" 2>/dev/null; then
      echo "::error::Concurrency session exited before marker $marker."
      cat "$log_file"
      return 1
    fi
    sleep 0.05
  done
  echo "::error::Timed out waiting for concurrency marker $marker."
  cat "$log_file"
  return 1
}

psql -v ON_ERROR_STOP=1 >/dev/null <<SQL
INSERT INTO auth.users(id,email,raw_user_meta_data,email_confirmed_at)
VALUES ('$user_id','photo-reference-race@example.invalid','{}'::jsonb,now());

INSERT INTO storage.objects(bucket_id,name)
VALUES
 ('listing-photos','$attach_path'),
 ('listing-photos','$delete_first_path'),
 ('listing-photos','$detach_path');

INSERT INTO public.listings(id,user_id,title,price,city,category,condition,status,photo_urls)
VALUES
 ('$attach_listing','$user_id','Photo attach race',10,'Batumi','Electronics','Used','active',ARRAY[]::text[]),
 ('$delete_first_listing','$user_id','Photo delete-first race',11,'Batumi','Electronics','Used','active',ARRAY[]::text[]),
 ('$detach_listing','$user_id','Photo detach race',12,'Batumi','Electronics','Used','active',ARRAY['$detach_url']);
SQL

# Case 1: attach wins the lock. A concurrent delete predicate must wait,
# then observe the committed reference and return false.
psql -v ON_ERROR_STOP=1 -q >"$tmpdir/attach-holder.log" 2>&1 <<SQL &
BEGIN;
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claim.sub = '$user_id';
UPDATE public.listings SET photo_urls = ARRAY['$attach_url'] WHERE id = '$attach_listing';
\echo ATTACH_LOCK_HELD
SELECT pg_catalog.pg_sleep(2);
COMMIT;
SQL
locker_pid=$!
wait_for_marker "$tmpdir/attach-holder.log" "ATTACH_LOCK_HELD" "$locker_pid"

delete_allowed="$(psql -Atq -v ON_ERROR_STOP=1 <<SQL
BEGIN;
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claim.sub = '$user_id';
SELECT listing_photo_guard.can_delete_unreferenced_listing_photo('listing-photos','$attach_path');
COMMIT;
SQL
)"
if [[ "$delete_allowed" != "f" ]]; then
  echo "::error::Delete predicate did not observe the listing reference after waiting for the attach lock: $delete_allowed"
  exit 1
fi
wait "$locker_pid"
locker_pid=""

# Case 2: delete wins the lock. Once the predicate approves and the metadata
# row is removed in the same transaction, a concurrent attach must wait and
# then fail because the Storage object no longer exists.
psql -Atq -v ON_ERROR_STOP=1 >"$tmpdir/delete-holder.log" 2>&1 <<SQL &
BEGIN;
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claim.sub = '$user_id';
SELECT listing_photo_guard.can_delete_unreferenced_listing_photo('listing-photos','$delete_first_path');
RESET ROLE;
DELETE FROM storage.objects WHERE bucket_id='listing-photos' AND name='$delete_first_path';
\echo DELETE_LOCK_HELD
SELECT pg_catalog.pg_sleep(2);
COMMIT;
SQL
locker_pid=$!
wait_for_marker "$tmpdir/delete-holder.log" "DELETE_LOCK_HELD" "$locker_pid"
if ! grep -q '^t$' "$tmpdir/delete-holder.log"; then
  echo "::error::Delete predicate did not approve the unreferenced owner object."
  cat "$tmpdir/delete-holder.log"
  exit 1
fi

psql -v ON_ERROR_STOP=1 <<SQL
BEGIN;
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claim.sub = '$user_id';
DO \$test\$
DECLARE
  v_blocked boolean := false;
BEGIN
  BEGIN
    UPDATE public.listings
      SET photo_urls = ARRAY['$delete_first_url']
      WHERE id = '$delete_first_listing';
  EXCEPTION WHEN SQLSTATE '23503' THEN
    v_blocked := true;
  END;
  IF NOT v_blocked THEN
    RAISE EXCEPTION 'Attach succeeded after the Storage object was deleted';
  END IF;
END;
\$test\$;
COMMIT;
SQL
wait "$locker_pid"
locker_pid=""

# Case 3: detach holds the lock. A concurrent delete must fail fast rather
# than wait; after the detach commits, a retry can safely proceed.
psql -v ON_ERROR_STOP=1 -q >"$tmpdir/detach-holder.log" 2>&1 <<SQL &
BEGIN;
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claim.sub = '$user_id';
UPDATE public.listings SET photo_urls = ARRAY[]::text[] WHERE id = '$detach_listing';
\\echo DETACH_LOCK_HELD
SELECT pg_catalog.pg_sleep(2);
COMMIT;
SQL
locker_pid=$!
wait_for_marker "$tmpdir/detach-holder.log" "DETACH_LOCK_HELD" "$locker_pid"

delete_during_detach="$(psql -Atq -v ON_ERROR_STOP=1 <<SQL
BEGIN;
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claim.sub = '$user_id';
SELECT listing_photo_guard.can_delete_unreferenced_listing_photo('listing-photos','$detach_path');
COMMIT;
SQL
)"
if [[ "$delete_during_detach" != "f" ]]; then
  echo "::error::Delete predicate did not fail fast while detach held the photo lock: $delete_during_detach"
  exit 1
fi
wait "$locker_pid"
locker_pid=""

delete_after_detach="$(psql -Atq -v ON_ERROR_STOP=1 <<SQL
BEGIN;
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claim.sub = '$user_id';
SELECT listing_photo_guard.can_delete_unreferenced_listing_photo('listing-photos','$detach_path');
COMMIT;
SQL
)"
if [[ "$delete_after_detach" != "t" ]]; then
  echo "::error::Delete retry did not observe the committed detach: $delete_after_detach"
  exit 1
fi

echo "Listing-photo attach/delete, delete/attach, and detach/delete races serialized safely."
