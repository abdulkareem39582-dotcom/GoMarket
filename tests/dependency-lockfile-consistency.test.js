import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const packageJson = JSON.parse(await readFile(new URL("../package.json", import.meta.url), "utf8"));
const lock = JSON.parse(await readFile(new URL("../package-lock.json", import.meta.url), "utf8"));

test("npm lockfile v3 root metadata matches every pinned direct dependency", () => {
  assert.equal(lock.lockfileVersion, 3);
  for (const group of ["dependencies", "devDependencies", "optionalDependencies"]) {
    const declared = packageJson[group] || {};
    const locked = lock.packages[""][group] || {};
    assert.deepEqual(locked, declared, group + " root metadata must match package.json");
    for (const [name, version] of Object.entries(declared)) {
      const entry = lock.packages["node_modules/" + name];
      assert.ok(entry, "missing lock entry for " + name);
      assert.equal(entry.version, version, "lockfile version mismatch for " + name);
    }
  }
});

test("Vite and Supabase SDK patch updates are pinned consistently", () => {
  assert.equal(packageJson.devDependencies.vite, "8.4.6");
  assert.equal(lock.packages["node_modules/vite"].version, "8.4.6");
  assert.equal(packageJson.dependencies["@supabase/supabase-js"], "2.121.0");
  assert.equal(lock.packages["node_modules/@supabase/supabase-js"].version, "2.121.0");
});
