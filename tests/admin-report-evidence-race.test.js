import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("admin report evidence ignores stale requests and account switches", async () => {
  const source = await readFile(new URL("../src/AdminDashboard.jsx", import.meta.url), "utf8");
  assert.match(source, /const evidenceRequestRef = useRef\(0\)/);
  const accountEffectStart = source.indexOf("useEffect(() => {", source.indexOf("const reportStatusFilter"));
  const accountEffectEnd = source.indexOf("}, [user.id]);", accountEffectStart);
  assert.ok(accountEffectStart >= 0 && accountEffectEnd > accountEffectStart);
  const accountEffect = source.slice(accountEffectStart, accountEffectEnd);
  assert.match(accountEffect, /evidenceRequestRef\.current \+= 1/);
  assert.match(accountEffect, /setEvidenceByReport\(\{\}\)/);
  assert.match(accountEffect, /setExpandedEvidence\(""\)/);
  assert.match(accountEffect, /setEvidenceLoading\(""\)/);
  const start = source.indexOf("async function viewReportEvidence");
  const end = source.indexOf("\n  async function moderateListing", start);
  assert.ok(start >= 0 && end > start);
  const loader = source.slice(start, end);
  assert.match(loader, /evidenceRequestRef\.current \+= 1/);
  assert.match(loader, /const requestId = \+\+evidenceRequestRef\.current/);
  assert.match(loader, /currentAdminUserIdRef\.current === requestedUserId/);
  assert.match(loader, /const isCurrentRequest = \(\) =>/);

  const auditAwait = loader.indexOf('await supabase.rpc("admin_record_report_evidence_view"');
  const conversationAwait = loader.indexOf('.maybeSingle();', auditAwait);
  const messagesAwait = loader.indexOf('.limit(200);', conversationAwait);
  const reportedMessageAwait = loader.indexOf('.maybeSingle();', messagesAwait);
  assert.ok(auditAwait >= 0 && conversationAwait > auditAwait);
  assert.ok(messagesAwait > conversationAwait);
  assert.ok(reportedMessageAwait > messagesAwait);

  for (const [label, awaitIndex] of [
    ["audit", auditAwait],
    ["conversation", conversationAwait],
    ["messages", messagesAwait],
    ["reported message", reportedMessageAwait],
  ]) {
    const nextGuard = loader.indexOf("if (!isCurrentRequest()) return;", awaitIndex);
    assert.ok(nextGuard > awaitIndex, `${label} result must be discarded if its request is stale`);
  }
  assert.match(loader, /if \(isCurrentRequest\(\)\) setEvidenceLoading\(""/);
});
