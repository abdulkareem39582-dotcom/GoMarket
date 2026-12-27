import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("web CI and build workflows use the committed lockfile without persisting checkout credentials", async () => {
  for (const workflowPath of ["../.github/workflows/ci.yml", "../.github/workflows/build.yml"]) {
    const workflow = await readFile(new URL(workflowPath, import.meta.url), "utf8");
    assert.match(workflow, /run: npm ci --no-audit --no-fund/, `${workflowPath} must install from package-lock.json`);
    assert.match(workflow, /persist-credentials: false/, `${workflowPath} must not persist the checkout token`);
    assert.doesNotMatch(workflow, /run: npm install(?:\s|$)/, `${workflowPath} must not resolve dependencies independently`);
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
