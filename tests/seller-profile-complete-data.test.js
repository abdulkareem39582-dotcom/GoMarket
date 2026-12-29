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


test("seller profile and listing loaders ignore stale responses after seller navigation", async () => {
  const source = await readFile(new URL("../src/SellerProfile.jsx", import.meta.url), "utf8");
  assert.match(source, /profileRequestId = useRef\(0\)/);
  assert.match(source, /sellerListingsRequestId = useRef\(0\)/);
  const profileStart = source.indexOf("async function loadProfile()");
  const listingStart = source.indexOf("async function loadSellerListings()");
  const soldStart = source.indexOf("async function loadSoldListingsCount()");
  const profile = source.slice(profileStart, listingStart);
  const listings = source.slice(listingStart, soldStart);
  assert.match(profile, /const requestId = \+\+profileRequestId\.current/);
  assert.match(profile, /requestId !== profileRequestId\.current/);
  assert.match(profile, /requestId === profileRequestId\.current\) setLoading\(false\)/);
  assert.match(listings, /const requestId = \+\+sellerListingsRequestId\.current/);
  assert.match(listings, /requestId !== sellerListingsRequestId\.current/);
  assert.match(listings, /requestId === sellerListingsRequestId\.current\) setListingsLoading\(false\)/);
});

test("secondary seller profile loaders ignore stale responses after seller or account changes", async () => {
  const source = await readFile(new URL("../src/SellerProfile.jsx", import.meta.url), "utf8");
  for (const name of ["verificationRequestId", "reviewsRequestId", "soldCountRequestId", "eligibleChatsRequestId"]) {
    assert.ok(source.includes(name + " = useRef(0)"), name);
  }
  const cases = [
    ["loadVerificationRequest", "async function submitVerificationRequest(event)"],
    ["loadSoldListingsCount", "async function loadReviews()"],
    ["loadReviews", "async function loadEligibleChats()"],
    ["loadEligibleChats", "async function submitReview(event)"]
  ];
  for (const [fn, nextFn] of cases) {
    const start = source.indexOf("async function " + fn + "()");
    const end = source.indexOf(nextFn, start + 1);
    assert.ok(start >= 0 && end > start, fn + " bounds");
    const block = source.slice(start, end);
    const token = ({ loadVerificationRequest: "verificationRequestId", loadSoldListingsCount: "soldCountRequestId", loadReviews: "reviewsRequestId", loadEligibleChats: "eligibleChatsRequestId" })[fn];
    assert.ok(block.includes("const requestId = ++" + token + ".current"), token + " request start");
    assert.ok(block.includes("requestId !== " + token + ".current") || block.includes("requestId === " + token + ".current"), token + " stale response guard");
  }
  assert.ok(source.includes("eligibleChatsRequestId.current += 1"));
});


test("seller profile saves ignore stale account or seller responses", async () => {
  const source = await readFile(new URL("../src/SellerProfile.jsx", import.meta.url), "utf8");
  assert.match(source, /profileSaveRequestId = useRef\(0\)/);
  assert.match(source, /currentProfileContextRef\.current = \{ sellerId, userId: user\?\.id \|\| null \}/);
  const start = source.indexOf("async function saveProfile(event)");
  const end = source.indexOf("const profileCompletionItems", start);
  assert.ok(start >= 0 && end > start);
  const handler = source.slice(start, end);
  assert.match(handler, /const ownerId = user\.id/);
  assert.match(handler, /\.eq\("id", ownerId\)/);
  assert.match(handler, /const contextIsCurrent = \(\) =>/);
  assert.match(handler, /if \(!contextIsCurrent\(\)\) return/);
  assert.match(handler, /if \(contextIsCurrent\(\)\) setMessage/);
  assert.match(handler, /if \(contextIsCurrent\(\)\) setSaving\(false\)/);
  assert.match(source, /profileSaveRequestId\.current \+= 1;\s*setSaving\(false\);\s*\}, \[sellerId, user\?\.id\]\)/);
});
