import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const app = await readFile(new URL("../src/App.jsx", import.meta.url), "utf8");

test("account changes immediately clear the previous account's privileged and private overlays", () => {
  assert.match(app, /const authUserIdRef = useRef\(null\)/);
  const listenerStart = app.indexOf("supabase.auth.onAuthStateChange");
  const listenerEnd = app.indexOf("return () => subscription.unsubscribe()", listenerStart);
  assert.ok(listenerStart >= 0 && listenerEnd > listenerStart);
  const listener = app.slice(listenerStart, listenerEnd);
  const accountChangeGuard = listener.indexOf("authUserIdRef.current !== null && authUserIdRef.current !== nextUserId");
  const setAdminFalse = listener.indexOf("setIsAdmin(false)", accountChangeGuard);
  const hideAdmin = listener.indexOf("setShowAdmin(false)", accountChangeGuard);
  const hideMessages = listener.indexOf("setShowMessages(false)", accountChangeGuard);
  const updateUser = listener.indexOf("setUser(session?.user ?? null)");
  assert.ok(accountChangeGuard >= 0);
  assert.ok(setAdminFalse > accountChangeGuard && setAdminFalse < updateUser);
  assert.ok(hideAdmin > accountChangeGuard && hideAdmin < updateUser);
  assert.ok(hideMessages > accountChangeGuard && hideMessages < updateUser);
});


test("admin dashboard clears previously loaded privileged data and closes when grant check fails", async () => {
  const dashboard = await readFile(new URL("../src/AdminDashboard.jsx", import.meta.url), "utf8");
  const start = dashboard.indexOf("async function loadDashboard");
  const guardStart = dashboard.indexOf("if (grantError || !grant)", start);
  const guardEnd = dashboard.indexOf("\n    const since", guardStart);
  const guard = dashboard.slice(guardStart, guardEnd);
  for (const reset of [
    "setReports([])", "setListingReports([])", "setListings([])",
    "setSupportTickets([])", "setProfiles([])", "setAdminIds([])",
    "setModeration([])", "setLogs([])", "setTransactions([])",
    "setServicePaymentOrders([])", "setLoading(false)", "onClose?.()"
  ]) assert.ok(guard.includes(reset), `missing fail-closed action: ${reset}`);
});
