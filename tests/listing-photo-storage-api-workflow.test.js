import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("listing-photo concurrency smoke uses an isolated local Supabase Storage API", async () => {
  const workflow = await readFile(
    new URL("../.github/workflows/listing-photo-storage-api-smoke.yml", import.meta.url),
    "utf8",
  );
  assert.match(workflow, /SUPABASE_EXPERIMENTAL_STACK_ENABLED:\\s*["']1["']/);
  assert.match(workflow, /npm install --global supabase@3\\.6\\.0/);
  assert.match(workflow, /run: supabase start --workdir \/tmp\/gomarket-storage-api-stack/);
  assert.match(workflow, /supabase status --env --workdir \/tmp\/gomarket-storage-api-stack/);
  assert.match(workflow, /listing-photo-storage-api-fixture\\.sql/);
  assert.match(workflow, /20261227130000_guard_shared_listing_photo_references\\.sql/);
  assert.match(workflow, /node scripts\\/ci\\/listing-photo-storage-api-smoke\\.mjs/);
  assert.match(workflow, /supabase stop --workdir \/tmp\/gomarket-storage-api-stack/);
  assert.doesNotMatch(workflow, /supabase link|--remote=|SUPABASE_ACCESS_TOKEN|SUPABASE_DB_PASSWORD/);
});

test("real Storage API smoke verifies partial multi-delete, retry safety and positive deletion", async () => {
  const smoke = await readFile(
    new URL("../scripts/ci/listing-photo-storage-api-smoke.mjs", import.meta.url),
    "utf8",
  );
  assert.match(smoke, /method:\\s*'DELETE'/);
  assert.match(smoke, /prefixes:\\s*pathsToRemove/);
  assert.match(smoke, /Promise\\.all\\(\\[[\\s\\S]*?remove\\(\\[paths\\.referenced, paths\\.unreferenced\\]\\)[\\s\\S]*?remove\\(\\[paths\\.unreferenced, paths\\.referenced\\]\\)/);
  assert.match(smoke, /if \\(!result\\.response\\.ok\\)/);
  assert.match(smoke, /A referenced listing photo was deleted/);
  assert.match(smoke, /did not delete the unreferenced object/);
  assert.match(smoke, /Storage retry failed or did not preserve/);
  assert.match(smoke, /Storage API could not delete an unreferenced owner photo/);
});
