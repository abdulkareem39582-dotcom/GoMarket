import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const seoApi = await readFile(new URL("../api/seo.js", import.meta.url), "utf8");
const sitemapApi = await readFile(new URL("../api/sitemap.js", import.meta.url), "utf8");
const appSource = await readFile(new URL("../src/App.jsx", import.meta.url), "utf8");
const vercel = JSON.parse(await readFile(new URL("../vercel.json", import.meta.url), "utf8"));

test("SEO API selects only public listing fields and excludes expired ads", () => {
  assert.match(seoApi, /const LISTING_SELECT = "id,title,city,category,description,price,currency,condition,photo_urls,created_at,expires_at,details"/);
  assert.doesNotMatch(seoApi, /select:\s*"\*"/);
  assert.equal(seoApi.split('or: "(expires_at.is.null,expires_at.gt." + now + ")"').length - 1, 2);
  assert.match(seoApi, /status: "eq\.active"/);
});

test("SEO shell fetch uses the canonical public host, not protected preview hosts", () => {
  assert.match(seoApi, /function appOrigin\(\)\s*\{[\s\S]*?return siteUrl\(\)/);
  assert.match(seoApi, /safeDeploymentOrigin\(process\.env\.VERCEL_PROJECT_PRODUCTION_URL\)/);
  assert.doesNotMatch(seoApi, /safeDeploymentOrigin\(process\.env\.VERCEL_URL\)/);
  assert.doesNotMatch(seoApi, /req\.headers\[?["\x27](?:host|x-forwarded-host|x-forwarded-proto)["\x27]\]?/i);
});

test("SEO HTML escapes listing content and prevents JSON-LD script breakout", () => {
  assert.match(seoApi, /function escapeHtml\(value\)/);
  assert.match(seoApi, /JSON\.stringify\(options\.schema\)\.replace\(\/</);
  assert.match(seoApi, /url\.protocol === "https:"/);
  assert.match(seoApi, /req\.method !== "GET" && req\.method !== "HEAD"/);
});

test("listing and category routes load inside the app and canonicalize shared links", () => {
  assert.ok(appSource.includes(String.raw`const adMatch = path.match(/^\/ad\/([^/]+)/);`));
  assert.ok(appSource.includes(String.raw`const categoryMatch = path.match(/^\/category\/([^/]+)/);`));
  assert.ok(appSource.includes('.or("expires_at.is.null,expires_at.gt." + new Date().toISOString())'));
  assert.match(appSource, /window\.history\.pushState\(\{ gomarketAd: true \}/);
  assert.match(appSource, /window\.history\.pushState\(\{ gomarketCategory: true \}/);
  assert.match(appSource, /window\.addEventListener\("popstate", handlePopState\)/);
  assert.match(appSource, /lastSyncedRouteRef\.current = target/);
  assert.match(appSource, /path === "\/" && !new URLSearchParams\(window\.location\.search\)\.has\("category"\)/);
  assert.match(appSource, /categoryPathActive \? "All" : selectedCategory/);
});

test("category pages have crawlable internal links and unique client metadata", () => {
  assert.match(appSource, /className="seo-category-links"/);
  assert.match(appSource, /href=\{seoCategoryPath\(category\.name\)\}/);
  assert.match(appSource, /Buy and Sell \$\{categoryName\} in Georgia \| GoMarket/);
  assert.match(appSource, /canonical\.href = pageUrl/);
});

test("Jobs SEO category copy describes job opportunities, not items for sale", () => {
  assert.match(seoApi, /const isJobs = category === "Jobs"/);
  assert.match(seoApi, /Find job opportunities across Georgia/);
  assert.doesNotMatch(seoApi, /const intro = "Browse " \+ category\.toLowerCase\(\) \+ " for sale/);
});

test("shared listing URLs use stable readable paths", () => {
  assert.match(appSource, /function seoListingPath\(item\)/);
  assert.match(appSource, /const shareUrl = new URL\(seoListingPath\(listing\), window\.location\.origin\)/);
  assert.match(appSource, /function closeListingDetails\(\)/);
});

test("sitemap includes only active, unexpired listings and respects protocol limits", () => {
  assert.ok(sitemapApi.includes('or: "(expires_at.is.null,expires_at.gt." + now + ")"'));
  assert.match(sitemapApi, /status: "eq\.active"/);
  assert.match(sitemapApi, /order: "created_at\.desc,id\.desc"/);
  assert.match(sitemapApi, /const MAX_URLS = 50000/);
  assert.match(sitemapApi, /for \(let offset = 0; offset < MAX_URLS - urls\.length; offset \+= PAGE_SIZE\)/);
  assert.match(sitemapApi, /encodeURIComponent\(String\(item\.id\)\)/);
});

test("public support route is served independently from authenticated marketplace state", async () => {
  const mainSource = await readFile(new URL("../src/main.jsx", import.meta.url), "utf8");
  const supportSource = await readFile(new URL("../src/SupportPage.jsx", import.meta.url), "utf8");
  assert.match(mainSource, /isPublicSupportRoute[\\s\\S]*?<SupportPage \/> : <App \/>/);
  assert.match(supportSource, /EN:\\s*\\{/);
  assert.match(supportSource, /KA:\\s*\\{/);
  assert.match(supportSource, /RU:\\s*\\{/);
  assert.match(supportSource, /gomarket\\.ge@gmail\\.com/);
  assert.match(supportSource, /Never send your password or verification codes/);
  assert.doesNotMatch(supportSource, /from ["']\\.\\/lib\\/supabase/);
});

test("Vercel SEO rewrites preserve existing security headers", () => {
  assert.ok(vercel.headers.some(group => group.headers.some(header => header.key === "Strict-Transport-Security")));
  assert.ok(vercel.headers.some(group => group.headers.some(header => header.key === "X-Frame-Options")));
  const rewrites = new Map(vercel.rewrites.map(rule => [rule.source, rule.destination]));
  assert.equal(rewrites.get("/ad/:id/:slug"), "/api/seo?type=ad&id=:id");
  assert.equal(rewrites.get("/ad/:id"), "/api/seo?type=ad&id=:id");
  assert.equal(rewrites.get("/category/:slug"), "/api/seo?type=category&slug=:slug");
  assert.equal(rewrites.get("/sitemap.xml"), "/api/sitemap");
  assert.equal(rewrites.get("/support"), "/index.html");
});

test("route synchronization ignores stale listing fetches after navigation changes", () => {
  assert.ok(appSource.includes("const routeSyncRequestRef = useRef(0)"));
  assert.ok(appSource.includes("const requestId = ++routeSyncRequestRef.current"));
  assert.ok(appSource.includes("if (!active || requestId !== routeSyncRequestRef.current) return"));
});

test("route synchronization reruns after listing state changes so cancelled requests are retried", () => {
  assert.ok(appSource.includes("void syncRoute(true)"));
});

test("client listing routes reject malformed UUIDs before querying Supabase", () => {
  const routeSync = appSource.indexOf("const syncRoute = async");
  const routeEnd = appSource.indexOf("const handlePopState", routeSync);
  assert.ok(routeSync >= 0 && routeEnd > routeSync, "listing route synchronization handler must exist");
  const routeSource = appSource.slice(routeSync, routeEnd);
  const validation = routeSource.indexOf('if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id))');
  const query = routeSource.indexOf('.eq("id", id)');
  assert.ok(validation >= 0 && query > validation, "malformed route IDs must be rejected before the database lookup");
});

test("listing SEO rejects malformed UUIDs as not found before querying Supabase", () => {
  assert.match(seoApi, /if \(!\/\^\[0-9a-f\]\{8\}-\[0-9a-f\]\{4\}-\[0-9a-f\]\{4\}-\[0-9a-f\]\{4\}-\[0-9a-f\]\{12\}\$\/i\.test\(id\)\)/);
  const validation = seoApi.indexOf("if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id))");
  const query = seoApi.indexOf("const item = (await queryListings(params))?.[0]");
  assert.ok(validation >= 0 && query > validation, "malformed IDs must be rejected before any database query");
  assert.match(seoApi, /Listing not found \| GoMarket/);
});
