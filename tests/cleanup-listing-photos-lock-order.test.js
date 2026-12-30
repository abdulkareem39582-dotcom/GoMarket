import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const cleanupSource = await readFile(
  new URL("../supabase/functions/cleanup-listing-photos/index.ts", import.meta.url),
  "utf8",
);

test("listing-photo cleanup sorts paths and issues sequential single-object Storage deletes", () => {
  const pathsStart = cleanupSource.indexOf("const paths = [...new Set(suppliedPaths)].sort();");
  const validationStart = cleanupSource.indexOf("if (paths.length !== suppliedPaths.length", pathsStart);
  const loopStart = cleanupSource.indexOf("for (const path of paths)", validationStart);
  const removeStart = cleanupSource.indexOf(".remove([path])", loopStart);
  assert.ok(pathsStart >= 0, "deduplicated paths must be sorted before Storage deletion");
  assert.ok(validationStart > pathsStart, "path validation must follow canonical ordering");
  assert.ok(loopStart > validationStart, "deletes must iterate the validated canonical path list");
  assert.ok(removeStart > loopStart, "each Storage request must contain exactly one path");
  assert.doesNotMatch(cleanupSource, /\.remove\(paths\)/, "no multi-object Storage DELETE request");
  assert.doesNotMatch(cleanupSource, /Promise\\.all\\s*\\(/, "single-object deletes must remain sequential");
  assert.match(cleanupSource, /for \(const path of paths\)[\s\S]*?\.remove\(\[path\]\)/);
});

test("listing-photo cleanup delegates sequential Storage deletion to the caller JWT, not service role", () => {
  const userClientStart = cleanupSource.indexOf("const userClient = createClient");
  const loopStart = cleanupSource.indexOf("for (const path of paths)", userClientStart);
  const removeStart = cleanupSource.indexOf(".remove([path])", loopStart);
  assert.ok(userClientStart >= 0 && loopStart > userClientStart && removeStart > loopStart);
  const storageCall = cleanupSource.slice(userClientStart, removeStart);
  assert.match(storageCall, /global:\s*\{\s*headers:\s*\{\s*Authorization:\s*authorization/);
  assert.match(storageCall, /\.from\(["']listing-photos["']\)/);
  assert.doesNotMatch(storageCall, /serviceRoleKey/);
});
