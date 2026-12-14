import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("Android CI restores and saves Gradle dependency caches before APK compilation", async () => {
  const workflow = await readFile(new URL("../.github/workflows/mobile-android.yml", import.meta.url), "utf8");
  const cacheStep = workflow.indexOf("name: Cache Gradle dependencies");
  const buildStep = workflow.indexOf("./gradlew assembleDebug");
  assert.notEqual(cacheStep, -1);
  assert.ok(cacheStep < buildStep, "Gradle cache must be restored before compilation");
  assert.match(workflow, /uses: actions\/cache@v\d+/);
  assert.match(workflow, /~\/\.gradle\/caches/);
  assert.match(workflow, /~\/\.gradle\/wrapper/);
  assert.match(workflow, /hashFiles\('android\/\*\*\/\*\.gradle\*', 'android\/gradle\/wrapper\/gradle-wrapper\.properties'\)/);
  assert.ok(workflow.includes("runner.os }}-gradle-"), "Gradle cache must include a reusable restore key");
});
