import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const runbook = await readFile(
  new URL("../docs/release/batumi-mvp-buyer-seller-admin-acceptance-runbook.md", import.meta.url),
  "utf8",
);

test("Batumi MVP acceptance covers buyer, seller, admin and unauthenticated actors", () => {
  for (const actor of ["Buyer A", "Buyer B", "Seller A", "Seller B", "Admin A", "Unauthenticated"]) {
    assert.ok(runbook.includes(actor), `missing actor: ${actor}`);
  }
});

test("acceptance runbook includes launch-critical user journeys and negative isolation checks", () => {
  for (const id of [
    "AUTH-01", "AUTH-07", "LIST-01", "LIST-05", "LIST-06",
    "SRCH-01", "FAV-01", "ADS-01", "CHAT-01", "CHAT-03",
    "CHAT-05", "MOD-01", "MOD-03", "MOD-08", "OPS-04",
  ]) {
    assert.ok(runbook.includes(id), `missing acceptance case: ${id}`);
  }
  assert.match(runbook, /P0 — authentication and account isolation/);
  assert.match(runbook, /P0 — listings, ownership and photos/);
  assert.match(runbook, /P0 — buyer\/seller text messaging/);
});

test("runbook blocks production writes and distinguishes blocked tests from passes", () => {
  assert.match(runbook, /Do not run write tests against production/);
  assert.match(runbook, /production-derived isolated clone/);
  assert.match(runbook, /Record BLOCKED separately from PASS/);
  assert.match(runbook, /Release decision:.*GO.*NO-GO/s);
});
