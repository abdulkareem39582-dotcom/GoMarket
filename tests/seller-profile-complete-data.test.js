import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("seller profile loads all active listings in bounded pages", async () => {
  const source = await readFile(new URL("../src/SellerProfile.jsx", import.meta.url), "utf8");
  const start = source.indexOf("async function loadSellerListings()");
  const end = source.indexOf("async function loadSoldListingsCount()", start);
  assert.ok(start >= 0 && end > start);
  const block = source.slice(start, end);
  assert.match(block, /const pageSize = 500/);
  assert.match(block, /\.eq\("user_id", sellerId\)[\s\S]*?\.eq\("status", "active"\)[\s\S]*?\.range\(offset, offset \+ pageSize - 1\)/);
  assert.match(block, /rows\.push\(\.\.\.page\)/);
  assert.match(block, /if \(page\.length < pageSize\) break/);
});

test("seller profile hides expired active listings", async () => {
  const source = await readFile(new URL("../src/SellerProfile.jsx", import.meta.url), "utf8");
  const start = source.indexOf("async function loadSellerListings()");
  const end = source.indexOf("async function loadSoldListingsCount()", start);
  const block = source.slice(start, end);
  assert.match(block, /!item\.expires_at \|\| new Date\(item\.expires_at\)\.getTime\(\) > now/);
});

test("seller profile loads all reviews and batches reviewer profile lookups", async () => {
  const source = await readFile(new URL("../src/SellerProfile.jsx", import.meta.url), "utf8");
  const start = source.indexOf("async function loadReviews()");
  const end = source.indexOf("async function loadEligibleChats()", start);
  assert.ok(start >= 0 && end > start);
  const block = source.slice(start, end);
  assert.match(block, /const pageSize = 500/);
  assert.match(block, /\.eq\("seller_id", sellerId\)[\s\S]*?\.range\(offset, offset \+ pageSize - 1\)/);
  assert.match(block, /rows\.push\(\.\.\.page\)/);
  assert.match(block, /reviewerIds\.slice\(offset, offset \+ 100\)/);
  assert.match(block, /\.in\("id", batch\)/);
});


test("secondary seller profile loaders ignore stale responses after seller or account changes", async () => {
  const source = await readFile(new URL("../src/SellerProfile.jsx", import.meta.url), "utf8");
  for (const name of ["followRequestId", "verificationRequestId", "reviewsRequestId", "soldCountRequestId", "eligibleChatsRequestId"]) {
    assert.match(source, new RegExp(name + " = useRef\\(0\\)"));
  }
  const cases = [
    ["loadFollowState", "followRequestId"],
    ["loadVerificationRequest", "verificationRequestId"],
    ["loadReviews", "reviewsRequestId"],
    ["loadSoldListingsCount", "soldCountRequestId"],
    ["loadEligibleChats", "eligibleChatsRequestId"]
  ];
  for (const [fn, token] of cases) {
    const start = source.indexOf("async function " + fn + "()");
    assert.ok(start >= 0, fn + " exists");
    const next = source.indexOf("\\n  async function ", start + 1);
    const block = source.slice(start, next < 0 ? source.length : next);
    assert.match(block, new RegExp("const requestId = \\+\\+" + token + "\\.current"));
    assert.match(block, new RegExp("requestId !== " + token + "\\.current|requestId === " + token + "\\.current"));
  }
});
