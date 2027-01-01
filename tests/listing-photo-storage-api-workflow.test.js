import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("listing-photo concurrency smoke uses an isolated local Supabase Storage API", async () => {
  const workflow = await readFile(
    new URL("../.github/workflows/listing-photo-storage-api-smoke.yml", import.meta.url),
    "utf8",
  );
  for (const expected of [
    'SUPABASE_EXPERIMENTAL_STACK_ENABLED: "1"',
    "npm install --global supabase@3.6.0",
    "supabase start --workdir /tmp/gomarket-storage-api-stack",
    "supabase status --env --workdir /tmp/gomarket-storage-api-stack",
    "listing-photo-storage-api-fixture.sql",
    "20261227130000_guard_shared_listing_photo_references.sql",
    "node scripts/ci/listing-photo-storage-api-smoke.mjs",
    "supabase stop --workdir /tmp/gomarket-storage-api-stack",
  ]) {
    assert.ok(workflow.includes(expected), `workflow is missing: ${expected}`);
  }
  assert.doesNotMatch(workflow, /supabase link|--remote=|SUPABASE_ACCESS_TOKEN|SUPABASE_DB_PASSWORD/);
});

test("real Storage API smoke verifies partial multi-delete, retry safety and positive deletion", async () => {
  const smoke = await readFile(
    new URL("../scripts/ci/listing-photo-storage-api-smoke.mjs", import.meta.url),
    "utf8",
  );
  const fixture = await readFile(
    new URL("../scripts/ci/listing-photo-storage-api-fixture.sql", import.meta.url),
    "utf8",
  );
  assert.ok(fixture.includes('create policy "CI listing owners can view their listings"'));
  assert.ok(fixture.includes("drop policy %I on storage.objects"));
  assert.ok(fixture.includes('create policy "Users delete photos in their own folder"'));
  for (const expected of [
    "claims.role !== 'authenticated'",
    "currentUser.data?.id !== userId",
    "PHOTO_API_UPDATED=1",
    "PHOTO_API_ATTACHED=yes",
    "const predicate = await psql(",
    "const extraDeletePolicies = await psql(",
    "method: 'DELETE'",
    "prefixes: pathsToRemove",
    "Promise.all([",
    "remove([paths.referenced, paths.unreferenced])",
    "remove([paths.unreferenced, paths.referenced])",
    "if (!result.response.ok)",
    "A referenced listing photo was deleted",
    "did not delete the unreferenced object",
    "Storage retry failed or did not preserve",
    "Storage API could not delete an unreferenced owner photo",
  ]) {
    assert.ok(smoke.includes(expected), `Storage API smoke is missing: ${expected}`);
  }
});
