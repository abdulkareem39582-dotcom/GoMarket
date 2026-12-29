import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("support ticket submission prevents rapid duplicate requests per account", async () => {
  const source = await readFile(new URL("../src/SupportCenter.jsx", import.meta.url), "utf8");
  assert.match(source, /const submitInFlight = useRef\(new Set\(\)\)/);
  const start = source.indexOf("async function submitTicket(event)");
  const end = source.indexOf("\n  }", start);
  const handler = source.slice(start, end);
  assert.match(handler, /const submittedBy = user\?\.id/);
  assert.match(handler, /submitInFlight\.current\.has\(submittedBy\)/);
  assert.ok(handler.indexOf("submitInFlight.current.add(submittedBy)") < handler.indexOf("await supabase"));
  assert.match(handler, /submitInFlight\.current\.delete\(submittedBy\)/);
});

test("support ticket submission ignores responses after the account changes", async () => {
  const source = await readFile(new URL("../src/SupportCenter.jsx", import.meta.url), "utf8");
  const start = source.indexOf("async function submitTicket(event)");
  const end = source.indexOf("\n  }", start);
  const handler = source.slice(start, end);
  assert.match(source, /const currentUserIdRef = useRef\(user\?\.id \|\| null\)/);
  assert.match(source, /currentUserIdRef\.current = user\?\.id \|\| null/);
  assert.match(handler, /if \(currentUserIdRef\.current !== submittedBy\) return/);
  assert.match(handler, /if \(currentUserIdRef\.current === submittedBy\) setError/);
  assert.match(handler, /if \(currentUserIdRef\.current === submittedBy\) setSending\(false\)/);
});

test("support ticket loads discard stale account responses and handle failures", async () => {
  const source = await readFile(new URL("../src/SupportCenter.jsx", import.meta.url), "utf8");
  const start = source.indexOf("async function loadTickets()");
  const end = source.indexOf("\n  useEffect", start);
  const handler = source.slice(start, end);
  assert.match(handler, /const requestId = \+\+ticketLoadRequest\.current/);
  assert.match(handler, /requestedUserId !== currentUserIdRef.current/);
  assert.match(handler, /catch \{/);
  assert.match(handler, /finally \{/);
});
