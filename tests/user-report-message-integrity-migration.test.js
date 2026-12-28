import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const migration = await readFile(
  new URL("../supabase/migrations/20261227260000_align_user_report_message_integrity.sql", import.meta.url),
  "utf8",
);
const normalized = migration.replace(/\s+/g, " ").toLowerCase();

test("production receives the nullable chat message reference and safe foreign key", () => {
  assert.match(normalized, /alter table public\.user_reports add column if not exists message_id uuid/);
  assert.match(normalized, /grant insert \(reporter_id, reported_user_id, conversation_id, reason, message_id\) on table public\.user_reports to authenticated/);
  assert.match(normalized, /user_reports_message_id_fkey foreign key \(message_id\) references public\.messages\(id\) on delete set null/);
  assert.match(normalized, /create index if not exists user_reports_message_id_idx/);
  assert.match(normalized, /create unique index if not exists user_reports_reporter_message_unique/);
});

test("reported message must belong to the same conversation and reported user", () => {
  assert.match(normalized, /alter policy "users can submit reports about chat participants" on public\.user_reports with check/);
  assert.match(normalized, /message_id is null or exists/);
  assert.match(normalized, /m\.id = user_reports\.message_id/);
  assert.match(normalized, /m\.conversation_id = user_reports\.conversation_id/);
  assert.match(normalized, /m\.sender_id = user_reports\.reported_user_id/);
  assert.match(normalized, /m\.sender_id <> \(select auth\.uid\(\)\)/);
});

test("migration is forward-only and preserves existing report policy shape", () => {
  assert.doesNotMatch(migration, /^\s*(?:begin|commit|rollback)\s*;/im);
  assert.match(normalized, /add column if not exists/);
  assert.match(normalized, /if not exists[\s\S]*user_reports_message_id_fkey/);
  assert.doesNotMatch(normalized, /drop policy|create policy|delete from public\.user_reports/);
});



test("migration removes legacy column-level INSERT grants before restoring the exact allowlist", () => {
  assert.match(normalized, /revoke insert on table public\.user_reports from public, anon, authenticated/);
  assert.match(normalized, /information_schema\.column_privileges/);
  assert.match(normalized, /privilege_type = 'insert'/);
  assert.match(normalized, /grantee in \('public', 'anon', 'authenticated'\)/);
  assert.match(normalized, /revoke insert \(%i\) on table public\.user_reports from public/);
  assert.match(normalized, /revoke insert \(%i\) on table public\.user_reports from %i/);
  assert.match(normalized, /grant insert \(reporter_id, reported_user_id, conversation_id, reason, message_id\)/);
});

test("report message linkage is nullable and preserves reports if a message is later deleted", () => {
  assert.match(normalized, /add column if not exists message_id uuid/);
  assert.match(normalized, /foreign key \(message_id\) references public\.messages\(id\) on delete set null/);
  assert.doesNotMatch(normalized, /alter column message_id set not null/);
  assert.doesNotMatch(normalized, /update public\.user_reports set message_id/);
});


test("PostgreSQL smoke verifies the FK action, indexes, policy and exact grants", async () => {
  const sql = (await readFile(
    new URL("../scripts/ci/user-report-message-integrity-assertions.sql", import.meta.url),
    "utf8",
  )).toLowerCase();
  const workflow = (await readFile(
    new URL("../.github/workflows/production-migration-smoke.yml", import.meta.url),
    "utf8",
  )).toLowerCase();

  assert.match(sql, /confdeltype <> 'n'/);
  assert.match(sql, /convalidated/);
  assert.match(sql, /user_reports_message_id_idx/);
  assert.match(sql, /user_reports_reporter_message_unique/);
  assert.match(sql, /m\.conversation_id = user_reports\.conversation_id/);
  assert.match(sql, /m\.sender_id = user_reports\.reported_user_id/);
  assert.match(sql, /has_column_privilege\('authenticated', 'public\.user_reports', 'message_id', 'insert'\)/);
  assert.match(workflow, /scripts\/ci\/user-report-message-integrity-assertions\.sql/);
  assert.match(workflow, /assert user-report message integrity contracts/);
});
