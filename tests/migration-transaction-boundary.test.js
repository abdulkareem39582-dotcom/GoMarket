import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const migrationPaths = [
  "../supabase/migrations/20261227150000_add_report_rate_limits.sql",
  "../supabase/migrations/20261227260000_align_user_report_message_integrity.sql",
  "../supabase/migrations/20261227200000_restrict_user_moderation_browser_writes.sql",
];

test("transactional migrations leave transaction ownership to the Supabase migration runner", async () => {
  for (const path of migrationPaths) {
    const sql = await readFile(new URL(path, import.meta.url), "utf8");
    assert.doesNotMatch(
      sql,
      /^\s*(?:begin|commit|rollback)\s*;/im,
      path + " must not manually open or close the runner's transaction",
    );
  }
});

test("no active migration contains a top-level transaction wrapper", async () => {
  const { readdir } = await import("node:fs/promises");
  const migrationDirectory = new URL("../supabase/migrations/", import.meta.url);
  const files = (await readdir(migrationDirectory)).filter((name) => name.endsWith(".sql"));

  assert.ok(files.length > 0, "the active migration directory must not be empty");

  for (const file of files) {
    const sql = await readFile(new URL(file, migrationDirectory), "utf8");
    assert.doesNotMatch(
      sql,
      /^(?:begin|commit|rollback)\\s*;/im,
      file + " must leave transaction ownership to the migration runner",
    );
  }
});
