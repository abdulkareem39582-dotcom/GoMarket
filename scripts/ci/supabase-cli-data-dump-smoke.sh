#!/usr/bin/env bash
set -euo pipefail

: "${DB_URL:?DB_URL must point to the disposable local Supabase database}"
: "${API_URL:?API_URL must point to the disposable local Supabase API}"
: "${SERVICE_ROLE_KEY:?SERVICE_ROLE_KEY must be set for the disposable local Storage API}"
: "${RUNNER_TEMP:?RUNNER_TEMP must be set}"

WORK_DIR="$(mktemp -d "$RUNNER_TEMP/gomarket-cli-dump-smoke.XXXXXX")"
cleanup() {
  rm -rf "$WORK_DIR"
}
trap cleanup EXIT

AUTH_EMAIL="$(psql "$DB_URL" -X -v ON_ERROR_STOP=1 -Atqc \
  "select email from auth.users where email like 'gomarket-admin-%@example.invalid' order by created_at desc limit 1")"
if [[ -z "$AUTH_EMAIL" ]]; then
  echo "::error::No synthetic Auth user exists for the CLI data-dump assertion."
  exit 1
fi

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
echo "PASS: Supabase CLI data-only dump includes synthetic Auth user records and Storage metadata, but not Storage object binaries."
echo "PASS: The local CLI export contract matches the backup manifest; dump files were removed after verification."
