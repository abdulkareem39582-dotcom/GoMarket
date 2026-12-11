import test from "node:test";
import assert from "node:assert/strict";
import { filterAdminRecords, buildAdminDailyActivity, buildAdminMarketplacePerformance } from "../src/lib/admin-filter-utils.js";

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
  const series = buildAdminDailyActivity(users, listings, now);
  assert.equal(series.length, 7);
  assert.deepEqual(series[0], { date: "2026-12-05", label: "Sat 5", users: 1, listings: 0 });
  assert.equal(series[6].users, 2);
  assert.equal(series[6].listings, 1);
});


test("marketplace performance separates asking prices by currency and ignores inactive or invalid prices", () => {
  const report = buildAdminMarketplacePerformance([
    { status: "active", category: "Phones", city: "Batumi", price: 100, currency: "GEL" },
    { status: "active", category: "Phones", city: "Batumi", price: 300, currency: "GEL" },
    { status: "active", category: "Cars", city: "Tbilisi", price: 50, currency: "USD" },
    { status: "hidden", category: "Cars", city: "Tbilisi", price: 900, currency: "GEL" },
    { status: "active", category: "Cars", city: "Tbilisi", price: "not-a-price", currency: "USD" }
  ]);
  assert.equal(report.sampleSize, 5);
  assert.equal(report.activeListings, 4);
  assert.deepEqual(report.categories, [{ name: "Cars", count: 2 }, { name: "Phones", count: 2 }]);
  assert.deepEqual(report.cities, [{ name: "Batumi", count: 2 }, { name: "Tbilisi", count: 2 }]);
  assert.deepEqual(report.askingPrices.map(({ currency, count, average, min, max }) => ({ currency, count, average, min, max })), [
    { currency: "GEL", count: 2, average: 200, min: 100, max: 300 },
    { currency: "USD", count: 1, average: 50, min: 50, max: 50 }
  ]);
});
