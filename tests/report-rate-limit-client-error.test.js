import test from "node:test";
import assert from "node:assert/strict";
import { getReportSubmissionError } from "../src/lib/report-submit-error.js";

const translate = value => value;

test("shared hourly report limit returns a clear translated client message", () => {
  const result = getReportSubmissionError({
    code: "P0001",
    message: "You have reached the report limit for this hour. Please try again later."
  }, translate);
  assert.equal(result, "You've reached the report limit for this hour. Please try again later.");
});

test("unrelated PostgreSQL exceptions do not masquerade as report-limit errors", () => {
  const result = getReportSubmissionError({
    code: "P0001",
    message: "A different database constraint failed."
  }, translate);
  assert.equal(result, "Could not submit your report. Please try again.");
});

test("missing and non-report errors retain the safe generic fallback", () => {
  assert.equal(
    getReportSubmissionError(null, translate),
    "Could not submit your report. Please try again."
  );
  assert.equal(
    getReportSubmissionError({ code: "23505", message: "duplicate" }, translate),
    "Could not submit your report. Please try again."
  );
});

test("listing and chat report forms share the rate-limit feedback helper", async () => {
  const { readFile } = await import("node:fs/promises");
  const [listing, messages] = await Promise.all([
    readFile(new URL("../src/ReportListing.jsx", import.meta.url), "utf8"),
    readFile(new URL("../src/Messages.jsx", import.meta.url), "utf8")
  ]);
  assert.match(listing, /getReportSubmissionError\(error, t\)/);
  assert.match(messages, /getReportSubmissionError\(reportError, t\)/);
});

test("report limit feedback is translated in Georgian and Russian", async () => {
  const { readFile } = await import("node:fs/promises");
  const i18n = await readFile(new URL("../src/i18n.js", import.meta.url), "utf8");
  const key = "You've reached the report limit for this hour. Please try again later.";
  assert.ok(i18n.includes(key));
  assert.match(i18n, /ამ საათის საჩივრების ლიმიტი ამოიწურა/);
  assert.match(i18n, /Вы достигли лимита жалоб на этот час/);
});
