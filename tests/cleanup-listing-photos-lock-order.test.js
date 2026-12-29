import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const cleanupSource = await readFile(
  new URL("../supabase/functions/cleanup-listing-photos/index.ts", import.meta.url),
  "utf8",
);

test("listing-photo cleanup acquires multi-object Storage deletes in deterministic path order", () => {
  const pathsStart = cleanupSource.indexOf("const paths = [...new Set(suppliedPaths)].sort();");
  const validationStart = cleanupSource.indexOf("if (paths.length !== suppliedPaths.length", pathsStart);
  const removeStart = cleanupSource.indexOf(".remove(paths)", validationStart);
  assert.ok(pathsStart >= 0, "deduplicated paths must be sorted before Storage deletion");
  assert.ok(validationStart > pathsStart, "path validation must follow canonical ordering");
  assert.ok(removeStart > validationStart, "Storage deletion must use the validated canonical path list");
});

test("listing-photo cleanup delegates Storage deletion to the caller JWT, not service role", () => {
  const userClientStart = cleanupSource.indexOf("const userClient = createClient");
  const removeStart = cleanupSource.indexOf(".remove(paths)", userClientStart);
  assert.ok(userClientStart >= 0 && removeStart > userClientStart);
  const storageCall = cleanupSource.slice(userClientStart, removeStart);
  assert.match(storageCall, /global:\s*\{\s*headers:\s*\{\s*Authorization:\s*authorization/);
  assert.match(storageCall, /\.from\(["']listing-photos["']\)/);
  assert.doesNotMatch(storageCall, /serviceRoleKey/);
});
