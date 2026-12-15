import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { translate } from "../src/i18n.js";

test("promotion requests are owner-bound and require an active owned listing", async () => {
  const sql = await readFile(new URL("../supabase/migrations/20261210030000_listing_promotions.sql", import.meta.url), "utf8");
  assert.match(sql, /seller_id = \(select auth\.uid\(\)\)/);
  assert.match(sql, /l\.user_id = \(select auth\.uid\(\)\) and l\.status = 'active'/);
  assert.match(sql, /status = 'pending'/);
  assert.match(sql, /one_open_per_listing/);
  assert.match(sql, /public\.admin_users/);
  assert.match(sql, /expires_at > now\(\)/);
  const activation = await readFile(new URL("../supabase/paid-featured-promotion-activation.sql", import.meta.url), "utf8");
  assert.match(activation, /expire_listing_promotions_before_insert/);
  assert.match(activation, /set status = 'expired'/);
  assert.match(activation, /service_payment_order_id/);
});

test("seller promotion UI supports request and administrator approval", async () => {
  const component = await readFile(new URL("../src/SellerPromotions.jsx", import.meta.url), "utf8");
  assert.match(component, /requestPromotion/);
  assert.match(component, /Promotion history/);
  assert.match(component, /promotionHistory\.map/);
  assert.match(component, /review\(row, "active"\)/);
  assert.match(component, /7 \* 86400000/);
  assert.match(component, /new Date\(row\.expires_at\)\.getTime\(\) > Date\.now\(\)/);
  const app = await readFile(new URL("../src/App.jsx", import.meta.url), "utf8");
  assert.match(app, /featuredListingIds\.includes/);
  assert.match(app, /<SellerPromotions user=\{user\} listings=\{myAds\}/);
  const admin = await readFile(new URL("../src/AdminDashboard.jsx", import.meta.url), "utf8");
  assert.match(admin, /isAdmin onOpenSellerProfile=\{onOpenSellerProfile\} \/>/);
  for (const language of ["EN", "KA", "RU"]) {
    assert.ok(translate(language, "Promote your ad"));
    assert.ok(translate(language, "Approve for 7 days"));
    assert.ok(translate(language, "Request free feature"));
    assert.ok(translate(language, "Promotion history"));
    assert.ok(translate(language, "No previous promotions yet."));
  }
});

test("seller active featured promotions show a live remaining-time countdown", async () => {
  const component = await readFile(new URL("../src/SellerPromotions.jsx", import.meta.url), "utf8");
  assert.match(component, /setInterval\(\(\) => setClock\(Date\.now\(\)\), 60_000\)/);
  assert.match(component, /formatRemaining\(request\.expires_at\)/);
  assert.match(component, /promotion-countdown/);
  assert.match(component, /Math\.ceil\(milliseconds \/ 60_000\)/);
  for (const language of ["EN", "KA", "RU"]) {
    assert.ok(translate(language, "remaining"));
    assert.ok(translate(language, "d"));
    assert.ok(translate(language, "h"));
    assert.ok(translate(language, "m"));
  }
});

test("expired active promotion remains blocked until the database expiry job updates its status", async () => {
  const component = await readFile(new URL("../src/SellerPromotions.jsx", import.meta.url), "utf8");
  assert.ok(component.includes('row.status === "pending" || row.status === "active"'));
  assert.ok(component.includes("expiredAwaitingSync"));
  assert.ok(component.includes('t("Expiry processing")'));
  assert.ok(component.includes("disabled={Boolean(request) || busyId === item.id}"));
});

test("seller dashboard refreshes an expired promotion status without a manual page reload", async () => {
  const component = await readFile(new URL("../src/SellerPromotions.jsx", import.meta.url), "utf8");
  assert.ok(component.includes("lastExpiryRefresh = useRef(0)"));
  assert.ok(component.includes("hasExpiredActivePromotion"));
  assert.ok(component.includes("5 * 60_000"));
  assert.ok(component.includes("load();"));
});

test("automatic expiry refresh is silent and does not toggle the dashboard loading state", async () => {
  const component = await readFile(new URL("../src/SellerPromotions.jsx", import.meta.url), "utf8");
  assert.ok(component.includes("async function load({ silent = false, refresh = false } = {})"));
  assert.match(component, /if \(!silent\) \{\s*setLoading\(true\);/);
  assert.match(component, /else if \(!silent\) setLoading\(false\)/);
  assert.ok(component.includes("load({ silent: true })"));
});


test("promotion request and admin review always release their busy state after thrown network errors", async () => {
  const component = await readFile(new URL("../src/SellerPromotions.jsx", import.meta.url), "utf8");
  assert.match(component, /async function requestPromotion\(listing\)[\s\S]*?catch \{[\s\S]*?Could not submit this promotion request\.[\s\S]*?finally \{[\s\S]*?setBusyId\(""\)/);
  assert.match(component, /async function review\(row, decision, adminNote = ""\)[\s\S]*?catch \{[\s\S]*?Could not update this promotion request\.[\s\S]*?finally \{[\s\S]*?setBusyId\(""\)/);
});


test("admin promotion review uses a pending-only compare-and-set and detects a concurrent review", async () => {
  const component = await readFile(new URL("../src/SellerPromotions.jsx", import.meta.url), "utf8");
  assert.match(component, /\.eq\("id", row\.id\)\.eq\("status", "pending"\)\.select\("id"\)\.maybeSingle\(\)/);
  assert.match(component, /else if \(!updatedPromotion\)/);
  assert.match(component, /already reviewed by another administrator/);
  for (const language of ["EN", "KA", "RU"]) {
    assert.ok(translate(language, "This request was already reviewed by another administrator. The latest status has been refreshed."));
  }
});


test("silent promotion refresh preserves existing rows and messages when the network request fails", async () => {
  const component = await readFile(new URL("../src/SellerPromotions.jsx", import.meta.url), "utf8");
  assert.match(component, /if \(!silent\) \{\s*setLoading\(true\);\s*setError\(""\);\s*\}/);
  assert.match(component, /if \(loadError\) \{[\s\S]*?if \(!silent\)[\s\S]*?setRows\(\[\]\);[\s\S]*?\} else \{\s*const enrichedRows = await attachSellerProfiles\(data \|\| \[\]\);\s*if \(sequence !== loadSequence\.current\) return;\s*setRows\(enrichedRows\);/);
});


test("older promotion refresh responses cannot overwrite a newer dashboard result", async () => {
  const component = await readFile(new URL("../src/SellerPromotions.jsx", import.meta.url), "utf8");
  assert.match(component, /const loadSequence = useRef\(0\)/);
  assert.match(component, /const sequence = \+\+loadSequence\.current/);
  assert.match(component, /if \(sequence !== loadSequence\.current\) return;/);
  assert.ok(component.indexOf("if (sequence !== loadSequence.current) return;") < component.indexOf("if (loadError)"));
});


test("promotion dashboard load handles thrown network errors and always releases initial loading", async () => {
  const component = await readFile(new URL("../src/SellerPromotions.jsx", import.meta.url), "utf8");
  assert.match(component, /async function load\(\{ silent = false, refresh = false \} = \{\}\)[\s\S]*?const pageSize = isAdmin \? 200 : 100;[\s\S]*?await query\.range\(0, pageSize - 1\)/);
  assert.match(component, /catch \{[\s\S]*?Could not load promotion requests\.[\s\S]*?setRows\(\[\]\);[\s\S]*?\} finally \{[\s\S]*?if \(sequence === loadSequence\.current\)[\s\S]*?else if \(!silent\) setLoading\(false\);/);
  assert.match(component, /if \(sequence === loadSequence\.current && !silent\) \{/);
});


test("promotion actions are serialized to prevent overlapping submissions and reviews", async () => {
  const component = await readFile(new URL("../src/SellerPromotions.jsx", import.meta.url), "utf8");
  assert.ok(component.includes("const actionLock = useRef(null)"));
  const actionBodies = [
    component.slice(component.indexOf("async function requestPromotion(listing)"), component.indexOf("async function checkOtherPendingRequests")),
    component.slice(component.indexOf("async function review(row, decision, adminNote = \"\" )".replace(' = \"\" ', ' = \"\"')), component.indexOf("\n  const listingById"))
  ];
  assert.equal(actionBodies.length, 2);
  for (const body of actionBodies) {
    assert.ok(body.length > 0);
    assert.ok(body.includes("if (actionLock.current) return;"));
    assert.ok(body.includes("actionLock.current = actionToken;"));
    assert.ok(body.includes("actionLock.current = null;"));
  }
});


test("promotion dashboard clears previous account data and invalidates loads on account change or logout", async () => {
  const component = await readFile(new URL("../src/SellerPromotions.jsx", import.meta.url), "utf8");
  assert.match(component, /useEffect\(\(\) => \{[\s\S]*?\+\+sessionSequence\.current;[\s\S]*?setRows\(\[\]\);[\s\S]*?if \(user\?\.id\) \{[\s\S]*?load\(\);[\s\S]*?return \(\) => \{[\s\S]*?\+\+loadSequence\.current;/);
});

test("promotion actions cannot update another account's dashboard after an account switch", async () => {
  const component = await readFile(new URL("../src/SellerPromotions.jsx", import.meta.url), "utf8");
  assert.ok(component.includes("const sessionSequence = useRef(0)"));
  assert.ok(component.includes("++sessionSequence.current;"));
  assert.equal((component.match(/const actionSession = sessionSequence.current;/g) || []).length, 3);
  assert.equal((component.match(/if \(actionSession !== sessionSequence.current\) return;/g) || []).length, 3);
  assert.equal((component.match(/if \(actionLock.current === actionToken\)/g) || []).length, 2);
});


test("account changes release the previous account's promotion action lock", async () => {
  const component = await readFile(new URL("../src/SellerPromotions.jsx", import.meta.url), "utf8");
  assert.match(component, /\+\+sessionSequence\.current;[\s\S]*?actionLock\.current = null;[\s\S]*?setBusyId\("+"\);[\s\S]*?setRows\(\[\]\)/);
});

test("admin promotion queue supports status filtering and searching by listing or seller", async () => {
  const component = await readFile(new URL("../src/SellerPromotions.jsx", import.meta.url), "utf8");
  assert.ok(component.includes('useState("pending")'));
  assert.ok(component.includes('value={adminStatusFilter}'));
  assert.ok(component.includes('value={adminSearch}'));
  assert.match(component, /if \(adminStatusFilter !== "all" && row\.status !== adminStatusFilter\) return false/);
  assert.match(component, /row\.listings\?\.title, row\.sellerProfile\?\.display_name, row\.seller_id, row\.listing_id, row\.status/);
  assert.ok(component.includes("No promotion requests match your filters."));
  for (const language of ["EN", "KA", "RU"]) {
    assert.ok(translate(language, "Search promotion requests"));
    assert.ok(translate(language, "All statuses"));
    assert.ok(translate(language, "No promotion requests match your filters."));
  }
});


test("admin promotion queue loads older pages without replacing current requests", async () => {
  const component = await readFile(new URL("../src/SellerPromotions.jsx", import.meta.url), "utf8");
  assert.match(component, /const pageSize = isAdmin \? 200 : 100;[\s\S]*?query\.range\(0, pageSize - 1\)/);
  assert.ok(component.includes("async function loadMoreAdminRows()"));
  assert.match(component, /\.range\(offset, offset \+ 199\)/);
  assert.match(component, /setRows\(current => \{[\s\S]*?existingIds = new Set\(current\.map\(row => row\.id\)\)[\s\S]*?pageRows\.filter\(row => !existingIds\.has\(row\.id\)\)/);
  assert.match(component, /if \(adminStatusFilter !== "all" && row\.status !== adminStatusFilter\) return false/);
  assert.ok(component.includes("Load more requests"));
  for (const language of ["EN", "KA", "RU"]) {
    assert.ok(translate(language, "Load more requests"));
    assert.ok(translate(language, "Could not load more promotion requests."));
  }
});


test("admin pagination serializes page loads, deduplicates against current rows, and releases its lock after stale requests", async () => {
  const component = await readFile(new URL("../src/SellerPromotions.jsx", import.meta.url), "utf8");
  assert.ok(component.includes("const loadMoreLock = useRef(null)"));
  assert.match(component, /if \(!isAdmin \|\| loadMoreLock\.current \|\| !hasMoreAdminRows\) return/);
  assert.match(component, /const session = sessionSequence\.current/);
  assert.match(component, /session !== sessionSequence\.current/);
  assert.match(component, /const existingIds = new Set\(current\.map\(row => row\.id\)\)/);
  assert.match(component, /if \(loadMoreLock\.current === pageToken\)[\s\S]*?loadMoreLock\.current = null/);
  assert.match(component, /loadMoreLock\.current = null;\s*setBusyId/);
});


test("admin promotion pages use a deterministic secondary sort for equal request timestamps", async () => {
  const component = await readFile(new URL("../src/SellerPromotions.jsx", import.meta.url), "utf8");
  assert.equal((component.match(/\.order\("requested_at", \{ ascending: false \}\)\s*\.order\("id", \{ ascending: false \}\)/g) || []).length, 2);
});


test("admin promotion queue enriches sellers with profile names and avatars for initial and paginated results", async () => {
  const component = await readFile(new URL("../src/SellerPromotions.jsx", import.meta.url), "utf8");
  assert.match(component, /async function attachSellerProfiles\(promotionRows\)/);
  assert.match(component, /from\("profiles"\)[\s\S]*?select\("id,display_name,avatar_url"\)/);
  assert.match(component, /sellerProfile: profileMap\.get\(row\.seller_id\) \|\| null/);
  assert.match(component, /const enrichedRows = await attachSellerProfiles\(data \|\| \[\]\)/);
  assert.match(component, /const pageRows = await attachSellerProfiles\(data \|\| \[\]\)/);
  assert.match(component, /row\.sellerProfile\?\.display_name/);
  assert.match(component, /row\.sellerProfile\?\.avatar_url/);
  assert.match(component, /className="promotion-seller-avatar"/);
  assert.match(component, /Search by ad title, seller name or ID/);
  for (const language of ["EN", "KA", "RU"]) {
    assert.ok(translate(language, "Search by ad title, seller name or ID"));
  }
});


test("promotion load ignores stale query responses before handling either success or failure", async () => {
  const component = await readFile(new URL("../src/SellerPromotions.jsx", import.meta.url), "utf8");
  assert.match(component, /await query\.range\(0, pageSize - 1\);\s*if \(sequence !== loadSequence\.current\) return;\s*if \(loadError\)/);
});


test("admin promotion queue opens the full listing detail view for the linked ad", async () => {
  const component = await readFile(new URL("../src/SellerPromotions.jsx", import.meta.url), "utf8");
  const app = await readFile(new URL("../src/App.jsx", import.meta.url), "utf8");
  assert.match(component, /listings\(\*\)/);
  assert.match(component, /onOpenListing\(row\.listings\)/);
  assert.match(component, /View listing details/);
  assert.match(app, /<SellerPromotions[^>]*isAdmin=\{isAdmin\}[^>]*onOpenListing=\{openListingDetails\}/);
  assert.match(app, /function openListingDetails\(item\)[\s\S]*?setSelectedListing\(item\)/);
  for (const language of ["EN", "KA", "RU"]) {
    assert.ok(translate(language, "View listing details"));
  }
});

test("admins can attach optional rejection feedback and sellers see it in promotion history", async () => {
  const component = await readFile(new URL("../src/SellerPromotions.jsx", import.meta.url), "utf8");
  const notificationSql = await readFile(new URL("../supabase/migrations/20261211003000_listing_promotion_rejection_feedback.sql", import.meta.url), "utf8");
  assert.match(component, /admin_note: approved \? null : \(adminNote\.trim\(\)\.slice\(0, 500\) \|\| null\)/);
  assert.match(component, /Reason for rejection \(optional\)/);
  assert.match(component, /review\(row, "rejected", rejectionReason\)/);
  assert.match(component, /row\.status === "rejected" && <div className="promotion-rejection-guidance">[\s\S]*?row\.admin_note \?/);
  assert.match(component, /Admin feedback/);
  assert.match(notificationSql, /new\.admin_note/);
  assert.match(notificationSql, /left\(btrim\(new\.admin_note\), 500\)/);
  for (const language of ["EN", "KA", "RU"]) {
    assert.ok(translate(language, "Reason for rejection (optional)"));
    assert.ok(translate(language, "Admin feedback"));
  }
});


test("sellers can resubmit a rejected promotion for an active listing from promotion history", async () => {
  const component = await readFile(new URL("../src/SellerPromotions.jsx", import.meta.url), "utf8");
  assert.match(component, /row\.status === "rejected" && \(listingById\[String\(row\.listing_id\)\] \|\| row\.listings\)\?\.status === "active"/);
  assert.match(component, /requestPromotion\(listingById\[String\(row\.listing_id\)\] \|\| row\.listings\)/);
  assert.match(component, /Resubmit promotion request/);
  for (const language of ["EN", "KA", "RU"]) {
    assert.ok(translate(language, "Resubmit promotion request"));
  }
});


test("rejected promotion history explains next steps with or without administrator feedback", async () => {
  const component = await readFile(new URL("../src/SellerPromotions.jsx", import.meta.url), "utf8");
  assert.match(component, /row\.status === "rejected" && <div className="promotion-rejection-guidance">/);
  assert.match(component, /row\.admin_note \? <p className="promotion-rejection-note">/);
  assert.match(component, /The administrator did not leave a specific reason/);
  assert.match(component, /Review the feedback, make any needed changes to your ad, then resubmit while the ad is active/);
  for (const language of ["EN", "KA", "RU"]) {
    assert.ok(translate(language, "The administrator did not leave a specific reason. Review your ad and the promotion rules before trying again."));
    assert.ok(translate(language, "Review the feedback, make any needed changes to your ad, then resubmit while the ad is active."));
  }
});


test("duplicate promotion conflicts refresh the seller history instead of leaving stale UI", async () => {
  const component = await readFile(new URL("../src/SellerPromotions.jsx", import.meta.url), "utf8");
  assert.match(component, /if \(insertError\.code === "23505"\) \{\s*setNotice\(t\("This ad already has a pending or active promotion\. The latest status has been refreshed\."\)\);\s*await load\(\);/);
  assert.match(component, /\.insert\(\{[\s\S]*?status: "pending"/);
  for (const language of ["EN", "KA", "RU"]) {
    assert.ok(translate(language, "This ad already has a pending or active promotion. The latest status has been refreshed."));
  }
});


test("admin pending promotion rows show a live localized waiting duration", async () => {
  const component = await readFile(new URL("../src/SellerPromotions.jsx", import.meta.url), "utf8");
  const styles = await readFile(new URL("../src/index.css", import.meta.url), "utf8");
  assert.match(component, /const formatWaitingTime = value =>/);
  assert.match(component, /Math\.floor\(\(clock - requestedAt\) \/ 60_000\)/);
  assert.match(component, /row\.status === "pending" && <small className="promotion-waiting-time">\{t\("Waiting"\)\}: \{formatWaitingTime\(row\.requested_at\)\}/);
  assert.match(styles, /\.promotion-waiting-time/);
  for (const language of ["EN", "KA", "RU"]) assert.ok(translate(language, "Waiting"));
});


test("admin promotion queue sorts requests oldest-first by default and supports newest-first", async () => {
  const component = await readFile(new URL("../src/SellerPromotions.jsx", import.meta.url), "utf8");
  assert.match(component, /const \[adminSortOrder, setAdminSortOrder\] = useState\("oldest"\)/);
  assert.match(component, /\.sort\(\(a, b\) => \{[\s\S]*?adminSortOrder === "oldest" \? safeA - safeB : safeB - safeA/);
  assert.match(component, /aria-label=\{t\("Sort by request date"\)\}/);
  assert.match(component, /<option value="oldest">\{t\("Oldest first"\)\}<\/option>/);
  assert.match(component, /<option value="newest">\{t\("Newest first"\)\}<\/option>/);
  for (const language of ["EN", "KA", "RU"]) {
    assert.ok(translate(language, "Sort by request date"));
    assert.ok(translate(language, "Oldest first"));
    assert.ok(translate(language, "Newest first"));
  }
});


test("admin promotion dashboard shows pending count with transparent pagination scope", async () => {
  const component = await readFile(new URL("../src/SellerPromotions.jsx", import.meta.url), "utf8");
  const styles = await readFile(new URL("../src/index.css", import.meta.url), "utf8");
  assert.match(component, /const pendingPromotionCount = rows\.filter\(row => row\.status === "pending"\)\.length/);
  assert.match(component, /hasMoreAdminRows \? t\("Among the latest 200 loaded requests"\) : t\("Across all loaded requests"\)/);
  assert.match(component, /<strong>\{pendingPromotionCount\}<\/strong>/);
  assert.match(styles, /\.promotion-pending-summary/);
  for (const language of ["EN", "KA", "RU"]) {
    assert.ok(translate(language, "Pending promotion requests"));
    assert.ok(translate(language, "Among the latest 200 loaded requests"));
    assert.ok(translate(language, "Across all loaded requests"));
  }
});


test("admin queue refresh preserves loaded rows on refresh errors and exposes translated refresh action", async () => {
  const component = await readFile(new URL("../src/SellerPromotions.jsx", import.meta.url), "utf8");
  const styles = await readFile(new URL("../src/index.css", import.meta.url), "utf8");
  assert.match(component, /async function load\(\{ silent = false, refresh = false \} = \{\}\)/);
  assert.match(component, /if \(!refresh\) setRows\(\[\]\);/);
  assert.match(component, /if \(refresh\) setRefreshing\(false\);/);
  assert.match(component, /onClick=\{\(\) => load\(\{ refresh: true \}\)\}/);
  assert.match(component, /disabled=\{refreshing \|\| loadingMoreAdminRows\}/);
  assert.match(styles, /\.promotion-refresh-button/);
  for (const language of ["EN", "KA", "RU"]) {
    assert.ok(translate(language, "Refresh requests"));
    assert.ok(translate(language, "Refreshing…"));
  }
});


test("admin approval and rejection require explicit confirmation with localized consequences", async () => {
  const component = await readFile(new URL("../src/SellerPromotions.jsx", import.meta.url), "utf8");
  const styles = await readFile(new URL("../src/index.css", import.meta.url), "utf8");
  assert.ok(component.includes('const [approvingId, setApprovingId] = useState("")'));
  assert.match(component, /setApprovingId\(approvingId === row\.id \? "" : row\.id\)/);
  assert.match(component, /onClick=\{\(\) => review\(row, "active"\)\}/);
  assert.match(component, /Confirm rejection details/);
  assert.match(component, /onClick=\{\(\) => review\(row, "rejected", rejectionReason\)\}/);
  assert.match(styles, /\.promotion-confirmation/);
  for (const language of ["EN", "KA", "RU"]) {
    assert.ok(translate(language, "Confirm approval"));
    assert.ok(translate(language, "Confirm approval details"));
    assert.ok(translate(language, "Confirm rejection details"));
  }
});


test("admin promotion queue links seller names to the existing seller profile view", async () => {
  const component = await readFile(new URL("../src/SellerPromotions.jsx", import.meta.url), "utf8");
  const app = await readFile(new URL("../src/App.jsx", import.meta.url), "utf8");
  const styles = await readFile(new URL("../src/index.css", import.meta.url), "utf8");
  assert.match(component, /onOpenSellerProfile\(row\.seller_id\)/);
  assert.match(component, /className="promotion-seller-profile-link"/);
  assert.match(app, /onOpenSellerProfile=\{setSellerProfileId\}/);
  assert.ok(app.includes("sellerProfileId && <Suspense"));
  assert.ok(app.includes("<SellerProfile"));
  const admin = await readFile(new URL("../src/AdminDashboard.jsx", import.meta.url), "utf8");
  assert.ok(admin.includes('<SellerPromotions user={user} language={language} isAdmin onOpenSellerProfile={onOpenSellerProfile} />'));
  assert.match(styles, /\.promotion-seller-profile-link/);
  for (const language of ["EN", "KA", "RU"]) assert.ok(translate(language, "Open seller profile"));
});

test("admin can check exact count of a seller's other pending promotion requests", async () => {
  const component = await readFile(new URL("../src/SellerPromotions.jsx", import.meta.url), "utf8");
  const styles = await readFile(new URL("../src/index.css", import.meta.url), "utf8");
  assert.match(component, /select\("id", \{ count: "exact", head: true \}\)/);
  assert.match(component, /\.eq\("seller_id", row\.seller_id\)/);
  assert.match(component, /\.eq\("status", "pending"\)/);
  assert.match(component, /\.neq\("id", row\.id\)/);
  assert.match(component, /checkOtherPendingRequests\(row\)/);
  assert.match(component, /Other pending requests: \{count\}/);
  assert.match(styles, /\.promotion-other-pending/);
  for (const language of ["EN", "KA", "RU"]) {
    assert.ok(translate(language, "Check other pending requests"));
    assert.ok(translate(language, "No other pending requests"));
    assert.ok(translate(language, "Could not check other requests."));
  }
});
