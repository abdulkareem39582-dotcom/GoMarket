import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const runbook = await readFile(
  new URL("../docs/ops/INCIDENT_RESPONSE_RUNBOOK.md", import.meta.url),
  "utf8",
);

test("incident runbook covers every required Batumi MVP incident class", () => {
  for (const topic of [
    "Database outage or suspected data corruption",
    "Accidental Storage object deletion or corruption",
    "Compromised user or administrator account",
    "Moderation failure or unresolved moderation operation",
    "Application deployment failure and rollback",
  ]) assert.ok(runbook.includes(topic), "missing incident procedure: " + topic);
});

test("incident runbook preserves production approval and environment boundaries", () => {
  assert.match(runbook, /Production deployment\/rollback, database or Storage writes, Auth\/session changes, cron changes, secret rotation, DNS changes, and restore operations require explicit approval/);
  assert.match(runbook, /Never restore into production or the existing staging project/);
  assert.match(runbook, /Keep PR #267 draft and unmerged/);
  assert.match(runbook, /Do not run ad-hoc SQL writes/);
  assert.match(runbook, /Do not directly update moderation tables/);
});

test("incident runbook does not invent recovery objectives or operational ownership", () => {
  assert.match(runbook, /RPO\/RTO are not established/);
  assert.match(runbook, /Service owners, on-call coverage, decision authority, RPO\/RTO and escalation contacts are not yet formally assigned/);
  assert.match(runbook, /Known public support contact in source: `gomarket\.ge@gmail\.com`/);
  assert.match(runbook, /not evidence of an operational on-call mailbox/);
});

test("incident runbook prohibits sensitive data in incident records", () => {
  for (const secret of ["passwords", "API keys", "JWTs", "MFA secrets", "private chat content", "identity documents"]) {
    assert.ok(runbook.includes(secret), "missing sensitive-data warning: " + secret);
  }
  assert.match(runbook, /Do not put passwords, API keys, JWTs, MFA secrets/);
});

test("incident runbook lists operational launch gaps", () => {
  for (const item of [
    "Name primary/backup incident commander",
    "Establish staffed escalation channel",
    "Set and test RPO/RTO",
    "Conduct a tabletop exercise",
  ]) assert.ok(runbook.includes(item), "missing readiness task: " + item);
});
