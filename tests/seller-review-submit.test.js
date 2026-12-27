import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("seller review submission locks synchronously and releases in finally", async () => {
  const source = await readFile(new URL("../src/SellerProfile.jsx", import.meta.url), "utf8");
  assert.match(source, /const reviewSubmitInFlightRef = useRef\(false\)/);
  const start = source.indexOf("async function submitReview(event)");
  const end = source.indexOf("\n  useEffect(() => { loadFollowState();", start);
  const handler = source.slice(start, end);
  assert.match(handler, /reviewSubmitInFlightRef\.current\) return/);
  assert.match(handler, /reviewSubmitInFlightRef\.current = true/);
  assert.match(handler, /finally \{[\s\S]*reviewSubmitInFlightRef\.current = false/);
  assert.match(handler, /currentReviewContextRef\.current\.sellerId === submitContext\.sellerId/);
  assert.match(handler, /catch \(error\)/);
});
