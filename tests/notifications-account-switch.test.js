import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("mark-all-notifications-read stops after the signed-in account changes", async () => {
  const app = await readFile(new URL("../src/App.jsx", import.meta.url), "utf8");
  const start = app.indexOf("async function markAllNotificationsRead()");
  const candidates = [
    app.indexOf("\n  async function ", start + 10),
    app.indexOf("\n  function ", start + 10),
  ].filter(index => index >= 0);
  const end = Math.min(...candidates);
  assert.ok(start >= 0 && Number.isFinite(end) && end > start);
  const handler = app.slice(start, end);

  assert.match(handler, /const requestedUserId = user\.id/);
  assert.match(handler, /const isCurrentAccount = \(\) => authUserIdRef\.current === requestedUserId/);
  assert.match(handler, /buyer_id\.eq\.\$\{requestedUserId\},seller_id\.eq\.\$\{requestedUserId\}/);
  assert.match(handler, /\.neq\("sender_id", requestedUserId\)/);
  assert.match(handler, /\.eq\("user_id", requestedUserId\)/);
  assert.ok((handler.match(/if \(!isCurrentAccount\(\)\) return;/g) || []).length >= 3);

  const lastGuard = handler.lastIndexOf("if (!isCurrentAccount()) return;");
  assert.ok(lastGuard >= 0 && lastGuard < handler.indexOf("setNotifications([])"));
  assert.ok(lastGuard < handler.indexOf("setUnreadMessages(0)"));
  assert.match(handler, /if \(isCurrentAccount\(\)\) setNotice/);
  assert.match(handler, /if \(isCurrentAccount\(\)\) setIsMarkingNotificationsRead\(false\)/);
});

test("account changes clear the previous notification-read loading state", async () => {
  const app = await readFile(new URL("../src/App.jsx", import.meta.url), "utf8");
  assert.match(app, /authUserIdRef\.current !== nextUserId[\s\S]*?setIsMarkingNotificationsRead\(false\)/);
});
