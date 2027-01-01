#!/usr/bin/env bash
set -euo pipefail

: "${DB_URL:?DB_URL must point to the disposable local Supabase database}"
: "${API_URL:?API_URL must point to the disposable local Supabase API}"
: "${SERVICE_ROLE_KEY:?SERVICE_ROLE_KEY must be set for the disposable local Storage API}"
: "${RUNNER_TEMP:?RUNNER_TEMP must be set}"
: "${AUTH_RESTORE_FIXTURE_FILE:?AUTH_RESTORE_FIXTURE_FILE must point to the ephemeral synthetic Auth fixture}"

WORK_DIR="$(mktemp -d "$RUNNER_TEMP/gomarket-cli-dump-smoke.XXXXXX")"
RESTORE_STACK_STARTED=0
cleanup() {
  if [[ "$RESTORE_STACK_STARTED" == "1" ]]; then
    supabase stop --stack restore >/dev/null 2>&1 || true
  fi
  rm -f "$AUTH_RESTORE_FIXTURE_FILE"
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

# Start a second, isolated Supabase stack as a clean restore target. The named
# stack provisions its own managed Auth/Storage schemas and independent services.
supabase stack --help >/dev/null
echo "Starting a second isolated Supabase stack for Auth/PostgREST restore testing..."
supabase start --stack restore --runtime native --exclude realtime,functions,studio,mail,analytics,pooler
RESTORE_STACK_STARTED=1
supabase status --stack restore --output-format json > "$WORK_DIR/restore-status.json"
RESTORE_DB_URL="$(jq -r '.env.DB_URL // empty' "$WORK_DIR/restore-status.json")"
RESTORE_API_URL="$(jq -r '.env.API_URL // empty' "$WORK_DIR/restore-status.json")"
RESTORE_ANON_KEY="$(jq -r '.env.ANON_KEY // empty' "$WORK_DIR/restore-status.json")"
RESTORE_SERVICE_ROLE_KEY="$(jq -r '.env.SERVICE_ROLE_KEY // empty' "$WORK_DIR/restore-status.json")"
if [[ -z "$RESTORE_DB_URL" || -z "$RESTORE_API_URL" || -z "$RESTORE_ANON_KEY" || -z "$RESTORE_SERVICE_ROLE_KEY" || "$RESTORE_DB_URL" == "$DB_URL" ]]; then
  echo "::error::The isolated restore stack did not expose independent database and API endpoints."
  exit 1
fi
echo "::add-mask::$RESTORE_SERVICE_ROLE_KEY"
export RESTORE_API_URL RESTORE_ANON_KEY

if [[ ! -s "$AUTH_RESTORE_FIXTURE_FILE" ]]; then
  echo "::error::The synthetic Auth restore fixture is missing or empty."
  exit 1
fi
FIXTURE_EMAIL="$(jq -r '.email // empty' "$AUTH_RESTORE_FIXTURE_FILE")"
if [[ "$FIXTURE_EMAIL" != "$AUTH_EMAIL" ]]; then
  echo "::error::The Auth restore fixture does not match the synthetic user selected from the source database."
  exit 1
fi

# Supabase's platform dump intentionally omits managed auth/storage definitions.
# The target stack supplies those schemas; restore platform roles, app schema and
# data in the documented order, with the target's default public grants reset.
cat > "$WORK_DIR/privileges.sql" <<'SQL'
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  REVOKE ALL ON TABLES FROM anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  REVOKE ALL ON SEQUENCES FROM anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  REVOKE ALL ON FUNCTIONS FROM anon, authenticated, service_role;
SQL

echo "Restoring CLI roles, application schema, and Auth/Storage data into the isolated Supabase target..."
psql "$RESTORE_DB_URL" \
  --single-transaction \
  --variable ON_ERROR_STOP=1 \
  -X -q \
  --file "$WORK_DIR/privileges.sql" \
  --file "$WORK_DIR/roles.sql" \
  --file "$WORK_DIR/schema.sql" \
  --command 'SET session_replication_role = replica' \
  --file "$WORK_DIR/data.sql"

RESTORE_AUTH_USER_COUNT="$(psql "$RESTORE_DB_URL" -X -v ON_ERROR_STOP=1 -Atqc \
  "select count(*) from auth.users where id = '$AUTH_USER_ID'::uuid and encrypted_password = '$AUTH_PASSWORD_HASH'")"
RESTORE_IDENTITY_COUNT="$(psql "$RESTORE_DB_URL" -X -v ON_ERROR_STOP=1 -Atqc \
  "select count(*) from auth.identities where id::text = '$AUTH_IDENTITY_ID' and user_id::text = '$AUTH_USER_ID'")"
RESTORE_SESSION_COUNT="$(psql "$RESTORE_DB_URL" -X -v ON_ERROR_STOP=1 -Atqc \
  "select count(*) from auth.sessions where id::text = '$AUTH_SESSION_ID' and user_id::text = '$AUTH_USER_ID'")"
RESTORE_REFRESH_COUNT="$(psql "$RESTORE_DB_URL" -X -v ON_ERROR_STOP=1 -Atqc \
  "select count(*) from auth.refresh_tokens where id::text = '$AUTH_REFRESH_TOKEN_ID' and user_id::text = '$AUTH_USER_ID'")"
RESTORE_MFA_COUNT="$(psql "$RESTORE_DB_URL" -X -v ON_ERROR_STOP=1 -Atqc \
  "select count(*) from auth.mfa_factors where id::text = '$AUTH_MFA_FACTOR_ID' and user_id::text = '$AUTH_USER_ID' and status = 'verified'")"
RESTORE_STORAGE_COUNT="$(psql "$RESTORE_DB_URL" -X -v ON_ERROR_STOP=1 -Atqc \
  "select count(*) from storage.objects where bucket_id = 'gomarket-cli-dump-smoke' and name = 'synthetic/cli-dump-smoke.txt'")"
for value in "$RESTORE_AUTH_USER_COUNT" "$RESTORE_IDENTITY_COUNT" "$RESTORE_SESSION_COUNT" "$RESTORE_REFRESH_COUNT" "$RESTORE_MFA_COUNT" "$RESTORE_STORAGE_COUNT"; do
  if [[ "$value" != "1" ]]; then
    echo "::error::Clean Supabase target restore did not preserve one of the synthetic Auth/Storage records."
    exit 1
  fi
done

echo "PASS: Clean Supabase target contains the restored Auth user/hash, identity, session, refresh token, verified TOTP factor, and Storage object metadata."
node --check "$GITHUB_WORKSPACE/scripts/ci/auth-restore-runtime-smoke.mjs"
node "$GITHUB_WORKSPACE/scripts/ci/auth-restore-runtime-smoke.mjs"
echo "PASS: GoTrue password sign-in, refresh-token exchange, MFA challenge/verify, and PostgREST authorization succeeded after restore."

# Database dumps carry Storage object metadata, not the binary payload. Build a
# synthetic encrypted 7z archive in the same bucket/object layout as backup-storage.ps1.
ARCHIVE_INPUT="$WORK_DIR/storage-archive-input"
EXTRACT_DIR="$WORK_DIR/storage-archive-extracted"
ARCHIVE="$WORK_DIR/gomarket-storage-restore-smoke.7z"
ARCHIVE_PASSWORD="$(openssl rand -hex 24)"
mkdir -p "$ARCHIVE_INPUT/gomarket-cli-dump-smoke/synthetic"
curl --fail-with-body --silent --show-error \
  "$API_URL/storage/v1/object/gomarket-cli-dump-smoke/synthetic/cli-dump-smoke.txt" \
  -H "apikey: $SERVICE_ROLE_KEY" \
  -H "Authorization: Bearer $SERVICE_ROLE_KEY" \
  -o "$ARCHIVE_INPUT/gomarket-cli-dump-smoke/synthetic/cli-dump-smoke.txt"
cmp "$WORK_DIR/object.txt" "$ARCHIVE_INPUT/gomarket-cli-dump-smoke/synthetic/cli-dump-smoke.txt"
cat > "$ARCHIVE_INPUT/STORAGE-BACKUP-MANIFEST.txt" <<'MANIFEST'
Synthetic local Storage archive restore rehearsal
Bucket: gomarket-cli-dump-smoke
Object: synthetic/cli-dump-smoke.txt
MANIFEST
(
  cd "$ARCHIVE_INPUT"
  sha256sum gomarket-cli-dump-smoke/synthetic/cli-dump-smoke.txt > OBJECTS-SHA256.txt
  7z a -t7z -mhe=on -p"$ARCHIVE_PASSWORD" "$ARCHIVE" ./* >/dev/null
)
sha256sum "$ARCHIVE" > "$ARCHIVE.sha256"
sha256sum -c "$ARCHIVE.sha256"
if 7z l "$ARCHIVE" >/dev/null 2>&1; then
  echo "::error::Synthetic Storage archive headers were readable without the encryption password."
  exit 1
fi
7z t -t7z -p"$ARCHIVE_PASSWORD" "$ARCHIVE" >/dev/null
mkdir -p "$EXTRACT_DIR"
7z x -t7z -p"$ARCHIVE_PASSWORD" "$ARCHIVE" "-o$EXTRACT_DIR" -y >/dev/null
(
  cd "$EXTRACT_DIR"
  sha256sum -c OBJECTS-SHA256.txt
)
EXTRACTED_OBJECT="$EXTRACT_DIR/gomarket-cli-dump-smoke/synthetic/cli-dump-smoke.txt"
test -s "$EXTRACTED_OBJECT"
curl --fail-with-body --silent --show-error \
  -X POST "$RESTORE_API_URL/storage/v1/object/gomarket-cli-dump-smoke/synthetic/cli-dump-smoke.txt" \
  -H "apikey: $RESTORE_SERVICE_ROLE_KEY" \
  -H "Authorization: Bearer $RESTORE_SERVICE_ROLE_KEY" \
  -H "Content-Type: text/plain" \
  -H "x-upsert: true" \
  --data-binary "@$EXTRACTED_OBJECT" \
  -o /dev/null
curl --fail-with-body --silent --show-error \
  "$RESTORE_API_URL/storage/v1/object/gomarket-cli-dump-smoke/synthetic/cli-dump-smoke.txt" \
  -H "apikey: $RESTORE_SERVICE_ROLE_KEY" \
  -H "Authorization: Bearer $RESTORE_SERVICE_ROLE_KEY" \
  -o "$WORK_DIR/target-object-restored.txt"
cmp "$WORK_DIR/object.txt" "$WORK_DIR/target-object-restored.txt"
echo "PASS: Synthetic encrypted 7z Storage archive rejected passwordless listing, passed integrity and per-object SHA-256 checks, and restored byte-for-byte through the target Storage API."
echo "PASS: The isolated restore stack, synthetic credentials, SQL dumps, and fixture were stopped or removed after verification."
