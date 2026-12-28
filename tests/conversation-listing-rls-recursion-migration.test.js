import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const migration = await readFile(
  new URL("../supabase/migrations/20261229200000_fix_conversation_listing_rls_recursion.sql", import.meta.url),
  "utf8",
);
const normalized = migration.replace(/\s+/g, " ").toLowerCase();

test("listing conversation visibility uses a narrow SECURITY DEFINER helper to avoid RLS recursion", () => {
  assert.match(normalized, /create or replace function public\.user_has_listing_conversation\(p_listing_id uuid\)/);
  assert.match(normalized, /security definer/);
  assert.match(normalized, /set search_path = ''/);
  assert.match(normalized, /conversation\.buyer_id = \(select auth\.uid\(\)\)/);
  assert.match(normalized, /alter function public\.user_has_listing_conversation\(uuid\) owner to postgres/);
});

test("the helper is authenticated-only and the listing policy no longer queries conversations directly", () => {
  assert.match(normalized, /revoke all on function public\.user_has_listing_conversation\(uuid\) from public, anon, authenticated/);
  assert.match(normalized, /grant execute on function public\.user_has_listing_conversation\(uuid\) to authenticated/);
  assert.match(normalized, /using \(public\.user_has_listing_conversation\(id\)\)/);
  assert.doesNotMatch(normalized, /drop policy[^;]*buyers can start conversations/);
});

test("the PostgreSQL smoke test verifies helper ACLs and a real buyer conversation insert with rollback", async () => {
  const sql = (await readFile(
    new URL("../scripts/ci/conversation-listing-rls-recursion-assertions.sql", import.meta.url),
    "utf8",
  )).toLowerCase();
  const workflow = (await readFile(
    new URL("../.github/workflows/production-migration-smoke.yml", import.meta.url),
    "utf8",
  )).toLowerCase();

  assert.match(sql, /security definer/);
  assert.match(sql, /search_path/);
  assert.match(sql, /has_function_privilege\('anon'/);
  assert.match(sql, /has_function_privilege\('authenticated'/);
  assert.match(sql, /set local role authenticated/);
  assert.match(sql, /insert into public\.conversations/);
  assert.match(sql, /rollback/);
  assert.match(workflow, /20261229200000_fix_conversation_listing_rls_recursion\.sql/);
  assert.match(workflow, /scripts\/ci\/conversation-listing-rls-recursion-assertions\.sql/);
});
