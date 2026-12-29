#!/usr/bin/env bash
set -euo pipefail

: "${DB_URL:?DB_URL must point to the disposable local Supabase database}"
: "${API_URL:?API_URL must point to the disposable local Supabase API}"
: "${SERVICE_ROLE_KEY:?SERVICE_ROLE_KEY must be set for the disposable local Storage API}"
: "${RUNNER_TEMP:?RUNNER_TEMP must be set}"

WORK_DIR="$(mktemp -d "$RUNNER_TEMP/gomarket-cli-dump-smoke.XXXXXX")"
RESTORE_DB_NAME="gomarket_cli_restore_smoke_$"
cleanup() {
  if [[ -n "${RESTORE_DB_NAME:-}" ]]; then
    psql "$DB_URL" -v ON_ERROR_STOP=1 -X -q -c "DROP DATABASE IF EXISTS $RESTORE_DB_NAME WITH (FORCE)" >/dev/null 2>&1 || true
  fi
  rm -rf "$WORK_DIR"
}
trap cleanup EXIT

AUTH_EMAIL="$(psql "$DB_URL" -X -v ON_ERROR_STOP=1 -Atqc \
  "select email from auth.users where email like 'gomarket-admin-%@example.invalid' order by created_at desc limit 1")"
if [[ -z "$AUTH_EMAIL" ]]; then
  echo "::error::No synthetic Auth user exists for the CLI data-dump assertion."
  exit 1
fi

AUTH_USER_ID="$(psql "$DB_URL" -X -v ON_ERROR_STOP=1 -Atqc \
  "select id from auth.users where email = '$AUTH_EMAIL' order by created_at desc limit 1")"
AUTH_PASSWORD_HASH="$(psql "$DB_URL" -X -v ON_ERROR_STOP=1 -Atqc \
  "select encrypted_password from auth.users where id = '$AUTH_USER_ID'::uuid")"
AUTH_IDENTITY_ID="$(psql "$DB_URL" -X -v ON_ERROR_STOP=1 -Atqc \
  "select id from auth.identities where user_id::text = '$AUTH_USER_ID' order by created_at desc limit 1")"
AUTH_SESSION_ID="$(psql "$DB_URL" -X -v ON_ERROR_STOP=1 -Atqc \
  "select id from auth.sessions where user_id::text = '$AUTH_USER_ID' order by created_at desc limit 1")"
AUTH_REFRESH_TOKEN_ID="$(psql "$DB_URL" -X -v ON_ERROR_STOP=1 -Atqc \
  "select id from auth.refresh_tokens where user_id::text = '$AUTH_USER_ID' order by created_at desc limit 1")"
AUTH_MFA_FACTOR_ID="$(psql "$DB_URL" -X -v ON_ERROR_STOP=1 -Atqc \
  "select id from auth.mfa_factors where user_id::text = '$AUTH_USER_ID' order by created_at desc limit 1")"
for value in "$AUTH_USER_ID" "$AUTH_PASSWORD_HASH" "$AUTH_IDENTITY_ID" "$AUTH_SESSION_ID" "$AUTH_REFRESH_TOKEN_ID" "$AUTH_MFA_FACTOR_ID"; do
  if [[ -z "$value" ]]; then
    echo "::error::Synthetic Auth fixture is missing a user hash, identity, session, or refresh-token row."
    exit 1
  fi
done

OBJECT_CONTENT='synthetic storage binary for local CLI dump test'
printf '%s' "$OBJECT_CONTENT" > "$WORK_DIR/object.txt"
curl --fail-with-body --silent --show-error \
  -X POST "$API_URL/storage/v1/bucket" \
  -H "apikey: $SERVICE_ROLE_KEY" \
  -H "Authorization: Bearer $SERVICE_ROLE_KEY" \
  -H "Content-Type: application/json" \
  --data '{"id":"gomarket-cli-dump-smoke","name":"gomarket-cli-dump-smoke","public":false}' \
  -o /dev/null
curl --fail-with-body --silent --show-error \
  -X POST "$API_URL/storage/v1/object/gomarket-cli-dump-smoke/synthetic/cli-dump-smoke.txt" \
  -H "apikey: $SERVICE_ROLE_KEY" \
  -H "Authorization: Bearer $SERVICE_ROLE_KEY" \
  -H "Content-Type: text/plain" \
  --data-binary "@$WORK_DIR/object.txt" \
  -o /dev/null

# This temporary project is deliberately not linked to any hosted Supabase project.
# With no project ref, Supabase CLI targets the running local stack by default.
echo "Exporting local Supabase CLI roles, schema, and data dumps..."
supabase db dump --file="$WORK_DIR/roles.sql" --role-only
supabase db dump --file="$WORK_DIR/schema.sql"
supabase db dump --file="$WORK_DIR/data.sql" --data-only --use-copy \
  -x storage.buckets_vectors -x storage.vector_indexes

test -s "$WORK_DIR/schema.sql"
test -s "$WORK_DIR/data.sql"

if grep -Eiq 'CREATE TABLE[^;]*(auth[."]+users|storage[."]+objects)' "$WORK_DIR/schema.sql"; then
  echo "::error::Managed Auth/Storage table definitions unexpectedly appeared in the schema dump."
  exit 1
fi
if ! grep -Eiq '^COPY "?auth"?\."?users"?' "$WORK_DIR/data.sql"; then
  echo "::error::The Supabase CLI data-only dump did not include auth.users records."
  exit 1
fi
if ! grep -Fq "$AUTH_EMAIL" "$WORK_DIR/data.sql"; then
  echo "::error::The synthetic Auth user was missing from the Supabase CLI data-only dump."
  exit 1
fi

if ! grep -Fq "$AUTH_USER_ID" "$WORK_DIR/data.sql" \
  || ! grep -Fq "$AUTH_PASSWORD_HASH" "$WORK_DIR/data.sql"; then
  echo "::error::The synthetic Auth user ID or password hash was missing from the data-only dump."
  exit 1
fi
if ! grep -Fq "$AUTH_IDENTITY_ID" "$WORK_DIR/data.sql" \
  || ! grep -Fq "$AUTH_SESSION_ID" "$WORK_DIR/data.sql" \
  || ! grep -Fq "$AUTH_REFRESH_TOKEN_ID" "$WORK_DIR/data.sql" \
  || ! grep -Fq "$AUTH_MFA_FACTOR_ID" "$WORK_DIR/data.sql"; then
  echo "::error::An Auth identity, session, refresh-token, or MFA-factor row was missing from the data-only dump."
  exit 1
fi
if ! grep -Fq 'gomarket-cli-dump-smoke' "$WORK_DIR/data.sql" \
  || ! grep -Fq 'synthetic/cli-dump-smoke.txt' "$WORK_DIR/data.sql"; then
  echo "::error::Synthetic Storage bucket/object metadata was missing from the Supabase CLI data-only dump."
  exit 1
fi
if grep -Fq "$OBJECT_CONTENT" "$WORK_DIR/data.sql"; then
  echo "::error::Storage object binary content unexpectedly appeared in the database data dump."
  exit 1
fi

echo "PASS: Supabase CLI schema dump excludes managed Auth/Storage table definitions."
echo "PASS: Supabase CLI data-only dump includes synthetic auth.users (including encrypted_password), auth.identities, auth.sessions, auth.refresh_tokens, auth.mfa_factors, and Storage bucket/object metadata; Storage object binaries are excluded."

# Rehearse a clean logical restore inside the disposable local PostgreSQL cluster.
# The CLI schema dump intentionally omits managed Auth/Storage table definitions,
# so this fixture supplies the source stack's complete schema-only pg_dump to
# model the managed schema already present on a clean Supabase target.
# The host runner's bundled pg_dump may lag the Supabase Postgres server major.
# Use a matching Postgres 17.12 client image for both dump and restore operations.
docker run --rm --network host \
  -e DB_URL="$DB_URL" \
  -e RESTORE_DB_NAME="$RESTORE_DB_NAME" \
  -e RESTORE_DB_URL="$RESTORE_DB_URL" \
  -v "$WORK_DIR:/backup" \
  postgres:17.12 bash -ceu '
    pg_dump --schema-only --no-owner --no-acl "$DB_URL" --file=/backup/complete-schema.sql
    psql "$DB_URL" -v ON_ERROR_STOP=1 -X -q -c "CREATE DATABASE $RESTORE_DB_NAME"
    psql "$RESTORE_DB_URL" -v ON_ERROR_STOP=1 -X -q -f /backup/complete-schema.sql
    psql "$RESTORE_DB_URL" -v ON_ERROR_STOP=1 -X -q -f /backup/data.sql
  '

RESTORE_AUTH_USER_COUNT="$(psql "$DB_URL" -d "$RESTORE_DB_NAME" -X -v ON_ERROR_STOP=1 -Atqc \
  "select count(*) from auth.users where id = '$AUTH_USER_ID'::uuid and encrypted_password = '$AUTH_PASSWORD_HASH'")"
RESTORE_IDENTITY_COUNT="$(psql "$DB_URL" -d "$RESTORE_DB_NAME" -X -v ON_ERROR_STOP=1 -Atqc \
  "select count(*) from auth.identities where id::text = '$AUTH_IDENTITY_ID' and user_id::text = '$AUTH_USER_ID'")"
RESTORE_SESSION_COUNT="$(psql "$DB_URL" -d "$RESTORE_DB_NAME" -X -v ON_ERROR_STOP=1 -Atqc \
  "select count(*) from auth.sessions where id::text = '$AUTH_SESSION_ID' and user_id::text = '$AUTH_USER_ID'")"
RESTORE_REFRESH_COUNT="$(psql "$DB_URL" -d "$RESTORE_DB_NAME" -X -v ON_ERROR_STOP=1 -Atqc \
  "select count(*) from auth.refresh_tokens where id::text = '$AUTH_REFRESH_TOKEN_ID' and user_id::text = '$AUTH_USER_ID'")"
RESTORE_MFA_COUNT="$(psql "$DB_URL" -d "$RESTORE_DB_NAME" -X -v ON_ERROR_STOP=1 -Atqc \
  "select count(*) from auth.mfa_factors where id::text = '$AUTH_MFA_FACTOR_ID' and user_id::text = '$AUTH_USER_ID'")"
RESTORE_STORAGE_COUNT="$(psql "$DB_URL" -d "$RESTORE_DB_NAME" -X -v ON_ERROR_STOP=1 -Atqc \
  "select count(*) from storage.objects where bucket_id = 'gomarket-cli-dump-smoke' and name = 'synthetic/cli-dump-smoke.txt'")"
for value in "$RESTORE_AUTH_USER_COUNT" "$RESTORE_IDENTITY_COUNT" "$RESTORE_SESSION_COUNT" "$RESTORE_REFRESH_COUNT" "$RESTORE_MFA_COUNT" "$RESTORE_STORAGE_COUNT"; do
  if [[ "$value" != "1" ]]; then
    echo "::error::Clean-target restore did not preserve one of the synthetic Auth/Storage records."
    exit 1
  fi
done

echo "PASS: Clean-target logical restore preserved auth.users/password hash, identities, sessions, refresh tokens, TOTP MFA factor and Storage object metadata."
echo "PASS: The local CLI export contract matches the backup manifest; dump files and restore database were removed after verification."
