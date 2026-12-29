#!/usr/bin/env bash
set -euo pipefail

: "${PGHOST:?PGHOST must point to the disposable CI PostgreSQL service}"
: "${PGPORT:?PGPORT must point to the disposable CI PostgreSQL service}"
: "${PGUSER:?PGUSER must be set}"
: "${PGDATABASE:?PGDATABASE must name the disposable source database}"
: "${PGPASSWORD:?PGPASSWORD must be set for the disposable PostgreSQL service}"

RESTORE_DB="gomarket_restore_smoke"
WORK_DIR="$(mktemp -d)"
ARCHIVE="$WORK_DIR/gomarket-postgres.dump"

cleanup() {
  dropdb --if-exists "$RESTORE_DB" >/dev/null 2>&1 || true
  rm -rf "$WORK_DIR"
}
trap cleanup EXIT

SENTINEL_ID="$(psql -X -v ON_ERROR_STOP=1 -Atqc 'select gen_random_uuid()')"
psql -X -v ON_ERROR_STOP=1 -v sentinel_id="$SENTINEL_ID" <<'SQL'
create table public.restore_smoke_sentinel (
  id uuid primary key,
  payload text not null
);
insert into public.restore_smoke_sentinel(id, payload)
values (:'sentinel_id'::uuid, 'synthetic-backup-restore-roundtrip');

create table if not exists storage.buckets (
  id text primary key,
  name text not null,
  public boolean not null default false
);
insert into storage.buckets(id, name, public)
values ('gomarket-restore-smoke', 'gomarket-restore-smoke', false)
on conflict (id) do nothing;
delete from storage.objects
where bucket_id = 'gomarket-restore-smoke'
  and name = 'synthetic/restore-smoke.txt';
insert into storage.objects(bucket_id, name)
values ('gomarket-restore-smoke', 'synthetic/restore-smoke.txt');
SQL

echo "Creating a custom-format dump from the disposable schema-smoke database..."
docker run --rm --network host -v "$WORK_DIR:/backup" -e PGPASSWORD="$PGPASSWORD" postgres:17 \
  pg_dump -h "$PGHOST" -p "$PGPORT" -U "$PGUSER" --format=custom --no-owner \
  --file=/backup/gomarket-postgres.dump "$PGDATABASE"
test -s "$ARCHIVE"
docker run --rm -v "$WORK_DIR:/backup" postgres:17 \
  pg_restore --list /backup/gomarket-postgres.dump > "$WORK_DIR/archive-toc.txt"
test -s "$WORK_DIR/archive-toc.txt"
sha256sum "$ARCHIVE" > "$ARCHIVE.sha256"

echo "Creating a clean target database and restoring the archive..."
dropdb --if-exists "$RESTORE_DB" >/dev/null 2>&1 || true
createdb "$RESTORE_DB"
docker run --rm --network host -v "$WORK_DIR:/backup" -e PGPASSWORD="$PGPASSWORD" postgres:17 \
  pg_restore -h "$PGHOST" -p "$PGPORT" -U "$PGUSER" --exit-on-error --no-owner \
  --dbname="$RESTORE_DB" /backup/gomarket-postgres.dump

RESTORED_PAYLOAD="$(psql -X -d "$RESTORE_DB" -v ON_ERROR_STOP=1 -Atqc \
  "select payload from public.restore_smoke_sentinel where id = '$SENTINEL_ID'::uuid")"
if [[ "$RESTORED_PAYLOAD" != "synthetic-backup-restore-roundtrip" ]]; then
  echo "::error::Synthetic sentinel data did not survive the PostgreSQL restore."
  exit 1
fi

psql -X -d "$RESTORE_DB" -v ON_ERROR_STOP=1 <<'SQL'
do $restore_assertions$
declare
  rls_tables integer;
  policy_count integer;
begin
  if not exists (
    select 1 from pg_catalog.pg_class c
    join pg_catalog.pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relname = 'messages'
      and c.relrowsecurity
  ) then
    raise exception 'Messages RLS was not restored';
  end if;

  select count(*) into rls_tables
  from pg_catalog.pg_class c
  join pg_catalog.pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public'
    and c.relkind in ('r', 'p')
    and c.relrowsecurity;
  if rls_tables < 10 then
    raise exception 'Too few public RLS tables were restored: %', rls_tables;
  end if;

  select count(*) into policy_count
  from pg_catalog.pg_policies
  where schemaname = 'public';
  if policy_count < 10 then
    raise exception 'Too few public RLS policies were restored: %', policy_count;
  end if;

  if to_regprocedure('public.admin_update_user_report(uuid,text)') is null then
    raise exception 'Audited admin RPC definition was not restored';
  end if;
  if to_regprocedure('public.user_has_listing_conversation(uuid)') is null then
    raise exception 'Conversation/listing RLS helper was not restored';
  end if;
  if to_regprocedure('private.can_submit_chat_report(uuid,uuid,uuid,uuid)') is null then
    raise exception 'Chat-report RLS helper was not restored';
  end if;

  if has_table_privilege('authenticated', 'public.profiles', 'INSERT') then
    raise exception 'Restricted profile INSERT privilege was widened by restore';
  end if;
  if not has_column_privilege('authenticated', 'public.profiles', 'bio', 'UPDATE') then
    raise exception 'Owner profile bio UPDATE grant was not restored';
  end if;
  if has_column_privilege('authenticated', 'public.profiles', 'identity_verified', 'UPDATE') then
    raise exception 'Protected identity_verified UPDATE grant was widened by restore';
  end if;
  if has_column_privilege('authenticated', 'public.messages', 'read_at', 'INSERT') then
    raise exception 'Protected message read_at INSERT grant was widened by restore';
  end if;
  if not has_column_privilege('authenticated', 'public.messages', 'read_at', 'UPDATE') then
    raise exception 'Recipient read_at UPDATE grant was not restored';
  end if;
end
$restore_assertions$;
SQL

STORAGE_METADATA="$WORK_DIR/storage-metadata.json"
psql -X -d "$RESTORE_DB" -v ON_ERROR_STOP=1 -Atqc "
select jsonb_build_object(
  'buckets', coalesce(
    (select jsonb_agg(to_jsonb(bucket_row) order by bucket_row.id)
     from storage.buckets as bucket_row),
    '[]'::jsonb
  ),
  'objects', coalesce(
    (select jsonb_agg(to_jsonb(object_row) order by object_row.bucket_id, object_row.name)
     from storage.objects as object_row),
    '[]'::jsonb
  )
)" > "$STORAGE_METADATA"

jq -e '.buckets | any(.id == "gomarket-restore-smoke")' "$STORAGE_METADATA" >/dev/null
jq -e '.objects | any(.bucket_id == "gomarket-restore-smoke" and .name == "synthetic/restore-smoke.txt")' "$STORAGE_METADATA" >/dev/null

RESTORED_OBJECT_COUNT="$(psql -X -d "$RESTORE_DB" -v ON_ERROR_STOP=1 -Atqc \
  "select count(*) from storage.objects where bucket_id = 'gomarket-restore-smoke' and name = 'synthetic/restore-smoke.txt'")"
if [[ "$RESTORED_OBJECT_COUNT" != "1" ]]; then
  echo "::error::Synthetic Storage metadata row did not survive the restore."
  exit 1
fi

echo "PASS: PostgreSQL custom archive created, listed, checksummed, and restored into a clean database."
echo "PASS: Synthetic row data, RLS policies, security helpers, and least-privilege grants survived restore."
echo "PASS: Synthetic Storage bucket/object metadata JSON exported and restored."
echo "LIMITATION: This is a disposable synthetic PostgreSQL restore smoke, not a production-derived backup, Auth-user recovery, Storage-binary restore, or hosted-project rehearsal."
