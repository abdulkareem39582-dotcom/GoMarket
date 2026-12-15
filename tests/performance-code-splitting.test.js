import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const source = await readFile(new URL("../src/App.jsx", import.meta.url), "utf8");

test("secondary screens are split into on-demand chunks", () => {
  for (const component of ["Auth", "Messages", "AdminDashboard", "SellerProfile", "SupportCenter", "ReportListing"]) {
    assert.match(source, new RegExp(`const ${component} = lazy\\(\\(\\) => import\\(`));
    assert.match(source, new RegExp(`<Suspense fallback=\\{null\\}>[\\s\\S]*?<${component}\\b`));
  }
});

test("main marketplace remains the eagerly loaded entry point", async () => {
  assert.match(source, /import \{ lazy, Suspense,/);
  assert.match(source, /<main>/);
  assert.doesNotMatch(source, /const App = lazy/);
  const viteConfig = await readFile(new URL("../vite.config.js", import.meta.url), "utf8");
  assert.match(viteConfig, /codeSplitting/);
  for (const group of ["react-vendor", "supabase-vendor", "capacitor-vendor", "vendor"]) {
    assert.ok(viteConfig.includes(`name: "${group}"`), group + " chunk group is configured");
  }
});
