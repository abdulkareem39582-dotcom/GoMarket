import test from "node:test";
import assert from "node:assert/strict";
import { readdir } from "node:fs/promises";

const migrationDirectory = new URL("../supabase/migrations/", import.meta.url);
const migrationFiles = (await readdir(migrationDirectory))
  .filter((file) => file.endsWith(".sql"))
  .sort();

test("every SQL migration has a unique 14-digit version", () => {
  assert.ok(migrationFiles.length > 0, "the repository must contain SQL migrations");
  const seen = new Map();

  for (const file of migrationFiles) {
    const match = file.match(/^(\\d{14})_/);
    assert.ok(match, "migration filename must start with a 14-digit version: " + file);
    const version = match[1];
    assert.ok(!seen.has(version), "duplicate migration version " + version + ": " + seen.get(version) + " and " + file);
    seen.set(version, file);
  }
});
