import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("support ticket submission prevents rapid duplicate requests", async () => {
  const source = await readFile(new URL("../src/SupportCenter.jsx", import.meta.url), "utf8");
  assert.match(source, /const submitInFlight = useRef\(false\)/);
  const start = source.indexOf("async function submitTicket(event)");
  const end = source.indexOf("\n  }", start);
  const handler = source.slice(start, end);
  assert.match(handler, /if \(!user\?\.id \|\| submitInFlight\.current\) return/);
  assert.ok(handler.indexOf("submitInFlight.current = true") < handler.indexOf("await supabase"));
  assert.match(handler, /finally \{[\s\S]*?submitInFlight\.current = false/);
});

test("support ticket submission ignores a response after the account changes", async () => {
  const source = await readFile(new URL("../src/SupportCenter.jsx", import.meta.url), "utf8");
  const start = source.indexOf("async function submitTicket(event)");
  const end = source.indexOf("\n  }", start);
  const handler = source.slice(start, end);
  assert.match(handler, /const submittedBy = user\.id/);
  assert.match(handler, /if \(user\?\.id !== submittedBy\) return/);
});

test("support ticket loads discard stale account responses and handle failures", async () => {
  const source = await readFile(new URL("../src/SupportCenter.jsx", import.meta.url), "utf8");
  const start = source.indexOf("async function loadTickets()");
  const end = source.indexOf("\n  useEffect", start);
  const handler = source.slice(start, end);
  assert.match(handler, /const requestId = \+\+ticketLoadRequest\.current/);
  assert.match(handler, /requestedUserId !== user\?\.id/);
  assert.match(handler, /catch \{/);
  assert.match(handler, /finally \{/);
});
