import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const source = await readFile(new URL("../src/SellerProfile.jsx", import.meta.url), "utf8");

test("seller follow mutation is synchronously locked and always released", () => {
  assert.match(source, /const followMutationInFlightRef = useRef\(false\)/);
  const start = source.indexOf("async function toggleFollowSeller()");
  const end = source.indexOf("async function loadVerificationRequest()", start);
  assert.ok(start >= 0 && end > start);
  const handler = source.slice(start, end);
  assert.match(handler, /followMutationInFlightRef\.current\) return/);
  assert.match(handler, /followMutationInFlightRef\.current = true/);
  assert.match(handler, /finally \{[\s\S]*followMutationInFlightRef\.current = false/);
  assert.match(handler, /\.eq\("follower_id", requestedUserId\)\.eq\("seller_id", requestedSellerId\)/);
});

test("stale seller-follow loads cannot overwrite a newer profile context", () => {
  assert.match(source, /const followLoadRequestRef = useRef\(0\)/);
  const start = source.indexOf("async function loadFollowState()");
  const end = source.indexOf("async function toggleFollowSeller()", start);
  const handler = source.slice(start, end);
  assert.match(handler, /const requestId = \+\+followLoadRequestRef\.current/);
  assert.match(handler, /if \(requestId !== followLoadRequestRef\.current\) return/);
});

test("seller-follow loads are invalidated when the profile context changes or unmounts", () => {
  const effectStart = source.indexOf("loadFollowState();", source.indexOf("async function loadEligibleChats"));
  const effectEnd = source.indexOf("}, [sellerId, user?.id]);", effectStart);
  const effect = source.slice(effectStart, effectEnd);
  assert.match(effect, /return \(\) => \{/);
  for (const request of ["followLoadRequestRef", "profileRequestId", "sellerListingsRequestId", "verificationRequestId", "reviewsRequestId", "soldCountRequestId", "eligibleChatsRequestId"]) {
    assert.ok(effect.includes(request + ".current += 1"), request);
  }
});
