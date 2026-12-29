import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const assertions = await readFile(
  new URL("../scripts/ci/production-privilege-assertions.sql", import.meta.url),
  "utf8",
);
const workflow = await readFile(
  new URL("../.github/workflows/production-migration-smoke.yml", import.meta.url),
  "utf8",
);
const normalized = assertions.replace(/\s+/g, " ").toLowerCase();

test("schema smoke rejects broad conversation and message INSERT privileges", () => {
  assert.match(normalized, /has_table_privilege\('authenticated', 'public\.conversations', 'insert'\)/);
  assert.match(normalized, /has_column_privilege\('authenticated', 'public\.conversations', 'id', 'insert'\)/);
  assert.match(normalized, /has_column_privilege\('authenticated', 'public\.conversations', 'created_at', 'insert'\)/);
  assert.match(normalized, /has_table_privilege\('authenticated', 'public\.messages', 'insert'\)/);
  assert.match(normalized, /has_column_privilege\('authenticated', 'public\.messages', 'read_at', 'insert'\)/);
  assert.ok(normalized.includes("message insert/read-receipt column allowlists are incorrect"));
});

test("schema smoke preserves recipient-only read receipt updates", () => {
  assert.match(normalized, /has_column_privilege\('authenticated', 'public\.messages', 'read_at', 'update'\)/);
  assert.match(normalized, /has_column_privilege\('authenticated', 'public\.messages', 'body', 'update'\)/);
});

test("schema smoke rejects direct report mutation and requires audited evidence reads", () => {
  assert.match(normalized, /has_table_privilege\('authenticated', 'public\.user_reports', 'update'\)/);
  assert.match(normalized, /has_table_privilege\('authenticated', 'public\.user_reports', 'delete'\)/);
  assert.ok(normalized.includes("report_evidence_viewed"));
  assert.ok(normalized.includes("00:10:00"));
  assert.ok(workflow.includes("scripts/ci/production-privilege-assertions.sql"));
});
