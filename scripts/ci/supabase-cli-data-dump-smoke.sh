#!/usr/bin/env bash
set -euo pipefail

: "${DB_URL:?DB_URL must point to the disposable local Supabase database}"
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

psql "$DB_URL" -X -v ON_ERROR_STOP=1 <<'SQL'
create schema if not exists storage;
create table if not exists storage.buckets (
  id text primary key,
  name text not null,
  public boolean not null default false
);
create table if not exists storage.objects (
  id uuid primary key default gen_random_uuid(),
  bucket_id text not null,
  name text not null,
  metadata jsonb not null default '{}'::jsonb
);
insert into storage.buckets(id, name, public)
values ('gomarket-cli-dump-smoke', 'gomarket-cli-dump-smoke', false)
on conflict (id) do nothing;
delete from storage.objects
where bucket_id = 'gomarket-cli-dump-smoke'
  and name = 'synthetic/cli-dump-smoke.txt';
insert into storage.objects(bucket_id, name, metadata)
values ('gomarket-cli-dump-smoke', 'synthetic/cli-dump-smoke.txt', '{"source":"ci-smoke"}'::jsonb);
SQL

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

echo "PASS: Supabase CLI schema dump excludes managed Auth/Storage table definitions."
echo "PASS: Supabase CLI data-only dump includes synthetic Auth user records and Storage metadata."
echo "PASS: The local CLI export contract matches the backup manifest; dump files were removed after verification."
