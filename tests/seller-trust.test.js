import test from "node:test";
import assert from "node:assert/strict";
import {
  formatAccountAge, LISTING_REPORT_REASONS, USER_REPORT_REASONS,
  validateReportPayload, transitionModerationState
} from "../src/lib/seller-trust-utils.js";

const NOW = Date.parse("2026-12-06T00:00:00Z");

test("account age is safely formatted in EN, KA and RU", () => {
  assert.equal(formatAccountAge("2026-11-20T00:00:00Z", "EN", NOW), "New account");
  assert.equal(formatAccountAge("2026-09-07T00:00:00Z", "EN", NOW), "3 months");
  assert.equal(formatAccountAge("2024-12-06T00:00:00Z", "EN", NOW), "2 years");
  assert.equal(formatAccountAge("2026-09-07T00:00:00Z", "KA", NOW), "3 თვე");
  assert.equal(formatAccountAge("2024-12-06T00:00:00Z", "RU", NOW), "2 года");
  assert.equal(formatAccountAge("not-a-date", "EN", NOW), null);
  assert.equal(formatAccountAge("2027-01-01T00:00:00Z", "EN", NOW), null);
});

test("report payload validation accepts only allowed reasons and bounded details", () => {
  assert.equal(validateReportPayload({ targetId: "listing-1", reporterId: "user-1", reason: "harassment", details: "  unsafe  " }, LISTING_REPORT_REASONS).valid, true);
  assert.equal(validateReportPayload({ targetId: "user-2", reporterId: "user-1", reason: "threats" }, USER_REPORT_REASONS).valid, true);
  assert.equal(validateReportPayload({ targetId: "x", reporterId: "y", reason: "unknown" }, USER_REPORT_REASONS).error, "invalid_reason");
  assert.equal(validateReportPayload({ targetId: "x", reporterId: "y", reason: "other", details: "x".repeat(1001) }, USER_REPORT_REASONS).error, "invalid_details");
  assert.equal(validateReportPayload({ targetId: "", reporterId: "y", reason: "other" }, USER_REPORT_REASONS).error, "missing_identity");
});

test("suspension transitions fail closed for non-admins and are reversible", () => {
  const original = { status: "active", reason: null, suspended_at: null };
  assert.equal(transitionModerationState(original, "suspend", false).error, "admin_required");
  const suspended = transitionModerationState(original, "suspend", true, "fraud", "2026-12-06T00:00:00Z");
  assert.equal(suspended.ok, true);
  assert.equal(suspended.state.status, "suspended");
  assert.equal(suspended.state.reason, "fraud");
  assert.equal(transitionModerationState(suspended.state, "suspend", true).error, "already_suspended");
  const restored = transitionModerationState(suspended.state, "restore", true, "", "2026-12-07T00:00:00Z");
  assert.equal(restored.ok, true);
  assert.equal(restored.state.status, "active");
  assert.equal(restored.state.reason, null);
  assert.equal(restored.state.suspended_at, null);
  assert.equal(transitionModerationState(original, "delete", true).error, "unsupported_action");
  const banned = { status: "permanently_banned", reason: "fraud" };
  assert.equal(transitionModerationState(banned, "suspend", true).error, "already_permanently_banned");
  assert.equal(transitionModerationState(banned, "restore", true).state.status, "active");
});
