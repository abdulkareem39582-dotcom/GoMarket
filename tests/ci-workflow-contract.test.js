import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("web CI and build workflows use the committed lockfile without persisting checkout credentials", async () => {
  for (const workflowPath of ["../.github/workflows/ci.yml", "../.github/workflows/build.yml"]) {
    const workflow = await readFile(new URL(workflowPath, import.meta.url), "utf8");
    assert.match(workflow, /run: npm ci --no-audit --no-fund/, `${workflowPath} must install from package-lock.json`);
    assert.match(workflow, /persist-credentials: false/, `${workflowPath} must not persist the checkout token`);
    assert.doesNotMatch(workflow, /run: npm install --no-audit --no-fund(?:\s|$)/, `${workflowPath} must not resolve application dependencies independently`);
    if (workflowPath.endsWith("ci.yml")) {
      assert.ok(workflow.includes("run: npm install --no-save --no-package-lock --ignore-scripts @playwright/test@1.58.2"), "Playwright runner must remain an exact, lockfile-isolated test-only install");
    }
  }
});

test("web CI and build workflows pin their GitHub Actions to reviewed commit SHAs", async () => {
  const expectedPins = [
    "actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1",
    "actions/setup-node@8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce"
  ];
  for (const workflowPath of ["../.github/workflows/ci.yml", "../.github/workflows/build.yml"]) {
    const workflow = await readFile(new URL(workflowPath, import.meta.url), "utf8");
    for (const pin of expectedPins) assert.ok(workflow.includes(pin), `${workflowPath} is missing reviewed action pin ${pin}`);
  }
});

test("Android workflow pins third-party actions to verified commits", async () => {
  const workflow = await readFile(new URL("../.github/workflows/mobile-android.yml", import.meta.url), "utf8");
  const expectedPins = [
    "actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1",
    "actions/setup-node@8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce",
    "actions/setup-java@d1374f8ac74474200d16ef8ecee22c7ae7a51880",
    "android-actions/setup-android@be39fa834029ff78f1a44aa3bb0819b8fc2bd8fd",
    "actions/cache@55cc8345863c7cc4c66a329aec7e433d2d1c52a9",
    "actions/upload-artifact@cf430e030ddbb5b0abf93d22962f4752f3646cd9"
  ];
  for (const pin of expectedPins) assert.ok(workflow.includes(pin), `Android workflow is missing verified action pin ${pin}`);
  assert.match(workflow, /persist-credentials: false/);
});


test("Android debug workflow is deferred from web MVP pull requests and has a bounded timeout", async () => {
  const workflow = await readFile(new URL("../.github/workflows/mobile-android.yml", import.meta.url), "utf8");
  assert.match(workflow, /android-debug:\s*\n\s+# Native Android is post-launch scope[\s\S]*?if: github\.event_name != 'pull_request'\s*\n\s+runs-on: ubuntu-latest\s*\n\s+timeout-minutes: 35/);
});


test("production schema smoke executes and gates the read-only moderation baseline preflight", async () => {
  const workflow = await readFile(new URL("../.github/workflows/production-migration-smoke.yml", import.meta.url), "utf8");
  assert.match(workflow, /supabase\/reconciliation-candidates\/20261228_production_moderation_baseline_preflight\.sql/);
  assert.match(workflow, /psql -A -t -F '\|' -v ON_ERROR_STOP=1/);
  assert.match(workflow, /grep -Eq '\^\[\^\|\]\+\[\|\]f\[\|\]'/);
  assert.match(workflow, /Production moderation baseline preflight detected schema drift/);
});
