import test from "node:test";
import assert from "node:assert/strict";
import { filterAdminRecords } from "../src/lib/admin-filter-utils.js";

const reports = [
  { status: "open", reason: "scam", title: "Phone listing" },
  { status: "reviewing", reason: "misleading", title: "Apartment" },
  { status: "resolved", reason: "duplicate", title: "Laptop" },
  { status: "dismissed", reason: "other", title: "Bicycle" }
];

test("admin report filter narrows records by moderation status", () => {
  assert.deepEqual(filterAdminRecords(reports, { status: "open" }), [reports[0]]);
  assert.deepEqual(filterAdminRecords(reports, { status: "reviewing" }), [reports[1]]);
  assert.equal(filterAdminRecords(reports).length, 4);
});

test("admin report filter searches text without case sensitivity or surrounding whitespace", () => {
  const result = filterAdminRecords(reports, {
    query: "  APARTMENT ",
    getSearchText: report => report.title
  });
  assert.deepEqual(result, [reports[1]]);
});

test("admin report filter combines status and search", () => {
  const result = filterAdminRecords(reports, {
    query: "scam",
    status: "resolved",
    getSearchText: report => report.reason
  });
  assert.deepEqual(result, []);
});
