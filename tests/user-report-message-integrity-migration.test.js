import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const migration = await readFile(
  new URL("../supabase/migrations/20261227260000_align_user_report_message_integrity.sql", import.meta.url),
  "utf8",
);
const recursionMigration = await readFile(
  new URL("../supabase/migrations/20261229210000_fix_chat_report_rls_recursion.sql", import.meta.url),
  "utf8",
);
const normalized = migration.replace(/\s+/g, " ").toLowerCase();
const recursionNormalized = recursionMigration.replace(/\s+/g, " ").toLowerCase();
const baseline = await readFile(
  new URL("../supabase/production-schema-baseline.sql", import.meta.url),
  "utf8",
);
const baselineNormalized = baseline.replace(/\s+/g, " ").toLowerCase();

test("production receives nullable chat message reference and safe foreign key", () => {
  assert.match(normalized, /alter table public\.user_reports add column if not exists message_id uuid/);
  assert.match(normalized, /grant insert \(reporter_id, reported_user_id, conversation_id, reason, message_id\) on table public\.user_reports to authenticated/);
  assert.match(normalized, /user_reports_message_id_fkey foreign key \(message_id\) references public\.messages\(id\) on delete set null/);
  assert.match(normalized, /create index if not exists user_reports_message_id_idx/);
  assert.match(normalized, /create unique index if not exists user_reports_reporter_message_unique/);
});

test("chat report RLS uses a private helper and validates authenticated participant/message identity", () => {
  assert.match(recursionNormalized, /create or replace function private\.can_submit_chat_report/);
  assert.match(recursionNormalized, /p_reporter_id = \(select auth\.uid\(\)\)/);
  assert.match(recursionNormalized, /p_reporter_id is distinct from p_reported_user_id/);
  assert.match(recursionNormalized, /message\.conversation_id = p_conversation_id/);
  assert.match(recursionNormalized, /message\.sender_id = p_reported_user_id/);
  assert.match(recursionNormalized, /message\.sender_id <> \(select auth\.uid\(\)\)/);
  assert.match(recursionNormalized, /security definer/);
  assert.match(recursionNormalized, /set search_path = ''/);
  assert.match(recursionNormalized, /alter function private\.can_submit_chat_report\(uuid, uuid, uuid, uuid\) owner to postgres/);
  assert.match(recursionNormalized, /grant execute on function private\.can_submit_chat_report\(uuid, uuid, uuid, uuid\) to authenticated/);
  assert.match(recursionNormalized, /alter policy "users can submit reports about chat participants" on public\.user_reports with check/);
  assert.match(recursionNormalized, /private\.can_submit_chat_report\( conversation_id, reporter_id, reported_user_id, message_id \)/);
});

test("production baseline remains valid before the later message_id migration", () => {
  assert.match(baselineNormalized, /create table if not exists "public"\."user_reports"/);
  assert.match(baselineNormalized, /can_submit_chat_report"\("conversation_id", "reporter_id", "reported_user_id", null::uuid\)/);
});

test("original message-link migration preserves nullable references and exact report grants", () => {
  assert.doesNotMatch(migration, /^\s*(?:begin|commit|rollback)\s*;/im);
  assert.match(normalized, /add column if not exists/);
  assert.match(normalized, /if not exists[\s\S]*user_reports_message_id_fkey/);
  assert.match(normalized, /revoke insert on table public\.user_reports from public, anon, authenticated/);
  assert.match(normalized, /information_schema\.column_privileges/);
  assert.match(normalized, /grant insert \(reporter_id, reported_user_id, conversation_id, reason, message_id\)/);
  assert.doesNotMatch(normalized, /alter column message_id set not null|update public\.user_reports set message_id/);
});

test("PostgreSQL smoke covers recursion-safe helper ACLs and a real rollback-only report insert", async () => {
  const sql = (await readFile(
    new URL("../scripts/ci/user-report-message-integrity-assertions.sql", import.meta.url),
    "utf8",
  )).toLowerCase();
  const workflow = (await readFile(
    new URL("../.github/workflows/production-migration-smoke.yml", import.meta.url),
    "utf8",
  )).toLowerCase();

  assert.match(sql, /private\.can_submit_chat_report/);
  assert.match(sql, /has_function_privilege\('anon'/);
  assert.match(sql, /has_function_privilege\('authenticated'/);
  assert.match(sql, /set local role authenticated/);
  assert.match(sql, /insert into public\.user_reports/);
  assert.match(sql, /a reporter was allowed to report their own message as evidence/);
  assert.match(sql, /a non-admin user was allowed to invoke report moderation/);
  assert.match(sql, /rollback/);
  assert.match(workflow, /20261229210000_fix_chat_report_rls_recursion\.sql/);
  assert.match(workflow, /scripts\/ci\/user-report-message-integrity-assertions\.sql/);
  assert.match(workflow, /assert user-report message integrity contracts/);
});
