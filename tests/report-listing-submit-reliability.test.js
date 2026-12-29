import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("listing report submission acquires a synchronous lock per account and listing", async () => {
  const source = await readFile(new URL("../src/ReportListing.jsx", import.meta.url), "utf8");
  assert.match(source, /import \{ useEffect, useRef, useState \} from "react"/);
  assert.match(source, /const submitInFlight = useRef\(new Set\(\)\)/);
  const start = source.indexOf("async function submit(event)");
  const end = source.indexOf("\n  }", start);
  const handler = source.slice(start, end);
  assert.match(handler, /submitInFlight\.current\.has\(lockKey\)/);
  assert.ok(handler.indexOf("submitInFlight.current.add(lockKey)") < handler.indexOf("await supabase"));
});

test("listing report submission always releases its lock and only resets the current account loading state", async () => {
  const source = await readFile(new URL("../src/ReportListing.jsx", import.meta.url), "utf8");
  const start = source.indexOf("async function submit(event)");
  const end = source.indexOf("\n  }", start);
  const handler = source.slice(start, end);
  assert.match(handler, /catch \{/);
  assert.match(handler, /finally \{/);
  assert.match(handler, /submitInFlight\.current\.delete\(lockKey\)/);
  assert.match(handler, /if \(currentUserIdRef\.current === submittedBy\) setLoading\(false\)/);
});

test("listing report duplicate responses retain the existing open-report message", async () => {
  const source = await readFile(new URL("../src/ReportListing.jsx", import.meta.url), "utf8");
  assert.match(source, /error\.code === "23505" \? t\("You already have an open report for this listing\."/);
});
