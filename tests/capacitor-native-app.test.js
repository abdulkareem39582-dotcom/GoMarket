import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("Capacitor is configured to package the existing GoMarket web app", async () => {
  const config = JSON.parse(await readFile(new URL("../capacitor.config.json", import.meta.url), "utf8"));
  const pkg = JSON.parse(await readFile(new URL("../package.json", import.meta.url), "utf8"));
  const main = await readFile(new URL("../src/main.jsx", import.meta.url), "utf8");
  assert.equal(config.appName, "GoMarket");
  assert.equal(config.appId, "com.gomarket.georgia");
  assert.equal(config.webDir, "dist");
  assert.equal(config.server.androidScheme, "https");
  assert.equal(pkg.dependencies["@capacitor/core"], "9.1.1");
  assert.equal(pkg.devDependencies["@capacitor/android"], "9.1.1");
  assert.equal(pkg.devDependencies["@capacitor/ios"], "9.1.1");
  assert.equal(pkg.devDependencies["@capacitor/cli"], "9.1.1");
  assert.match(main, /Capacitor\.isNativePlatform\(\)/);
});

test("native app setup documentation includes both mobile platforms", async () => {
  const docs = await readFile(new URL("../docs/mobile-app.md", import.meta.url), "utf8");
  assert.match(docs, /npm run cap:android:add/);
  assert.match(docs, /npm run cap:ios:add/);
  assert.match(docs, /iOS builds cannot be produced on Windows/);
  assert.match(docs, /Never add a service-role key/);
});
