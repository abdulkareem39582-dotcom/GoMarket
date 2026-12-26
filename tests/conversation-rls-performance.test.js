import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("conversation participant RLS wraps auth.uid() in a scalar subquery", async () => {
  const migration = await readFile(
    new URL("../supabase/migrations/20261219030108_optimize_conversation_rls_initplan.sql", import.meta.url),
    "utf8",
  );
  assert.match(migration, /\(\(select auth\.uid\(\)\) = buyer_id or \(select auth\.uid\(\)\) = seller_id\)/i);
  assert.doesNotMatch(migration, /\bauth\.uid\(\)\s*=\s*(buyer_id|seller_id)/i);
  assert.match(migration, /not exists\s*\([\s\S]*?from public\.user_blocks/i);
});

test("future blocked-conversation migration preserves the optimized RLS expression", async () => {
  const migration = await readFile(
    new URL("../supabase/migrations/20261219150000_enforce_unblocked_conversation_visibility.sql", import.meta.url),
    "utf8",
  );
  assert.match(migration, /\(\(select auth\.uid\(\)\) = buyer_id or \(select auth\.uid\(\)\) = seller_id\)/i);
  assert.doesNotMatch(migration, /\bauth\.uid\(\)\s*=\s*(buyer_id|seller_id)/i);
});
