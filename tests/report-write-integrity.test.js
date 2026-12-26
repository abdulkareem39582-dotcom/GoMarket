import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const messages = await readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8");
const listingReport = await readFile(new URL("../src/ReportListing.jsx", import.meta.url), "utf8");
const messageReportMigration = await readFile(
  new URL("../supabase/migrations/20261219151000_add_message_level_user_reports.sql", import.meta.url),
  "utf8",
);
const reportAclMigration = await readFile(
  new URL("../supabase/migrations/20261226060000_restrict_user_report_write_privileges.sql", import.meta.url),
  "utf8",
);

function insertColumns(source, table, handlerStart) {
  const handlerIndex = source.indexOf(handlerStart);
  assert.ok(handlerIndex >= 0, `missing handler: ${handlerStart}`);
  const handler = source.slice(handlerIndex);
  const match = handler.match(new RegExp(
    String.raw`supabase\\.from\\(["']${table}["']\\)\\.insert\\(\\{([\\s\\S]*?)\\}\\);`,
  ));
  assert.ok(match, `missing ${table} insert in ${handlerStart}`);
  return [...match[1].matchAll(/^\\s*([a-z_]+)\\s*:/gm)].map(item => item[1]).sort();
}

test("user-report submissions send only reporter-controlled fields", () => {
  assert.deepEqual(
    insertColumns(messages, "user_reports", "async function reportUser()"),
    ["conversation_id", "reason", "reported_user_id", "reporter_id"].sort(),
  );
  assert.deepEqual(
    insertColumns(messages, "user_reports", "async function reportMessage(message)"),
    ["conversation_id", "message_id", "reason", "reported_user_id", "reporter_id"].sort(),
  );
});

test("listing-report submissions do not supply database identity or moderation fields", () => {
  assert.deepEqual(
    insertColumns(listingReport, "listing_reports", "async function submit(event)"),
    ["details", "listing_id", "reason", "reporter_id"].sort(),
  );
});

test("message-report schema migration precedes the least-privilege grant migration", () => {
  assert.match(messageReportMigration, /add column if not exists message_id uuid/i);
  assert.match(messageReportMigration, /message_id.*references public\\.messages\\(id\\)/is);
  assert.match(reportAclMigration, /grant insert \\(reporter_id, reported_user_id, conversation_id, reason, message_id\\)/i);
  assert.ok(
    "20261219151000_add_message_level_user_reports.sql" < "20261226060000_restrict_user_report_write_privileges.sql",
    "the message_id schema dependency must be applied before the ACL migration",
  );
});
