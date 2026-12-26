import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const migration = await readFile(
  new URL("../supabase/migrations/20261227110000_enable_conversation_realtime.sql", import.meta.url),
  "utf8",
);
const normalized = migration.replace(/\s+/g, " ").toLowerCase();

test("conversation table is added to Realtime only when absent", () => {
  assert.ok(normalized.includes("pg_catalog.pg_publication_tables"));
  assert.ok(normalized.includes("pubname = 'supabase_realtime'"));
  assert.ok(normalized.includes("schemaname = 'public'"));
  assert.ok(normalized.includes("tablename = 'conversations'"));
  assert.ok(normalized.includes("alter publication supabase_realtime add table public.conversations"));
});

test("Realtime migration is idempotent and does not republish messages", () => {
  assert.ok(normalized.includes("if not exists"));
  assert.doesNotMatch(normalized, /add table public\.messages/);
  assert.doesNotMatch(normalized, /drop publication|drop table/);
});
