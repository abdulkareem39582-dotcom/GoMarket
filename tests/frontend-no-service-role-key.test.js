import test from "node:test";
import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

async function collectSourceFiles(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const fullPath = path.join(directory, entry.name);
    if (entry.isDirectory()) files.push(...await collectSourceFiles(fullPath));
    else if (/\.(?:js|jsx|ts|tsx)$/.test(entry.name)) files.push(fullPath);
  }
  return files;
}

test("frontend source never references Supabase service-role credentials", async () => {
  const sourceDirectory = fileURLToPath(new URL("../src", import.meta.url));
  const sourceFiles = await collectSourceFiles(sourceDirectory);
  const forbidden = /SUPABASE_SERVICE_ROLE_KEY|service_role|serviceRoleKey|VITE_[A-Z0-9_]*SERVICE[A-Z0-9_]*/i;
  const violations = [];
  for (const file of sourceFiles) {
    const source = await readFile(file, "utf8");
    if (forbidden.test(source)) violations.push(path.relative(sourceDirectory, file));
  }
  assert.deepEqual(violations, [], "Service-role credentials must remain server-side and out of the browser bundle.");
});
