import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";

test("Vercel SEO function parses as a Node.js ES module", () => {
  const result = spawnSync(process.execPath, ["--check", "api/seo.js"], {
    encoding: "utf8"
  });
  assert.equal(result.status, 0, result.stderr || result.stdout || "api/seo.js failed Node syntax validation");
});
