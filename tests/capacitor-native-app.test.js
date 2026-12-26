import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("Capacitor packages GoMarket", async () => {
  const config = JSON.parse(await readFile(new URL("../capacitor.config.json", import.meta.url), "utf8"));
  const pkg = JSON.parse(await readFile(new URL("../package.json", import.meta.url), "utf8"));
  const main = await readFile(new URL("../src/main.jsx", import.meta.url), "utf8");

  assert.equal(config.appId, "com.gomarket.georgia");
  assert.equal(config.appName, "GoMarket");
  assert.equal(config.webDir, "dist");

  const platformVersions = [
    pkg.dependencies["@capacitor/core"],
    pkg.dependencies["@capacitor/android"],
    pkg.dependencies["@capacitor/ios"],
    pkg.devDependencies["@capacitor/cli"],
  ];
  assert.deepEqual(platformVersions, ["9.2.0", "9.2.0", "9.2.0", "9.2.0"]);
  assert.match(main, /Capacitor\.isNativePlatform/);
});

test("mobile docs include platform preparation and secret safety", async () => {
  const docs = await readFile(new URL("../docs/mobile-app.md", import.meta.url), "utf8");
  assert.match(docs, /cap:android:prepare/);
  assert.match(docs, /cap:ios:prepare/);
  assert.match(docs, /Never put a Supabase service-role key/);
});

test("Android workflow creates and uploads a debug APK", async () => {
  const workflow = await readFile(new URL("../.github/workflows/mobile-android.yml", import.meta.url), "utf8");
  assert.match(workflow, /workflow_dispatch/);
  assert.match(workflow, /push:\s*\n\s+branches:\s*\[main\]/);
  assert.ok(workflow.includes("actions/setup-java@v6"));
  assert.match(workflow, /cap:android:add/);
  assert.match(workflow, /assembleDebug/);
  assert.match(workflow, /gomarket-android-debug/);
});
