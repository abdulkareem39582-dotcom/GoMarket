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

test("daily admin activity groups registrations and listings over the last seven UTC days", () => {
  const now = new Date("2026-12-11T15:30:00.000Z");
  const users = [
    { created_at: "2026-12-05T08:00:00.000Z" },
    { created_at: "2026-12-11T09:00:00.000Z" },
    { created_at: "2026-12-11T12:00:00.000Z" },
    { created_at: "2026-12-04T23:59:00.000Z" }
  ];
  const listings = [
    { created_at: "2026-12-06T08:00:00.000Z" },
    { created_at: "2026-12-11T10:00:00.000Z" }
  ];
  const { buildAdminDailyActivity } = await import("../src/lib/admin-filter-utils.js");
  const series = buildAdminDailyActivity(users, listings, now);
  assert.equal(series.length, 7);
  assert.deepEqual(series[0], { date: "2026-12-05", label: "Sat 5", users: 1, listings: 0 });
  assert.equal(series[6].users, 2);
  assert.equal(series[6].listings, 1);
});
