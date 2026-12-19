import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("secondary screens are lazy-loaded and have Suspense fallbacks", async () => {
  const source = await readFile(new URL("../src/App.jsx", import.meta.url), "utf8");
  for (const component of ["Auth", "Messages", "AdminDashboard", "SellerProfile", "SupportCenter", "ReportListing"]) {
    assert.ok(source.includes(`const ${component} = lazy(() => import("./${component}")`), component + " is not lazy-loaded");
    assert.ok(source.includes(`<${component} `) || source.includes(`<${component}\n`), component + " is rendered");
  }
  assert.ok((source.match(/<Suspense fallback=/g) || []).length >= 6);
  assert.ok(source.includes("screen-loading"));
  assert.match(source, /loading=\{index < 3 \? "eager" : "lazy"\}/);
  assert.match(source, /fetchPriority=\{index === 0 \? "high" : "auto"\}/);
  assert.match(source, /decoding="async"/);
});

test("vendor dependencies are split into independently cacheable chunks", async () => {
  const viteConfig = await readFile(new URL("../vite.config.js", import.meta.url), "utf8");
  for (const chunk of ["react-vendor", "supabase-vendor", "capacitor-core", "capacitor-native"]) {
    assert.ok(viteConfig.includes(`"${chunk}"`), chunk + " chunk is missing");
  }
  assert.ok(viteConfig.includes("codeSplitting"));
  assert.ok(viteConfig.includes("groups"));
});

test("Capacitor plugins are loaded only on native platforms", async () => {
  const source = await readFile(new URL("../src/App.jsx", import.meta.url), "utf8");
  assert.ok(source.includes('import("@capacitor/app")'));
  assert.ok(source.includes('import("@capacitor/splash-screen")'));
  assert.ok(!source.includes('from "@capacitor/app"'));
  assert.ok(!source.includes('from "@capacitor/splash-screen"'));
});
