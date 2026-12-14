import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const app = await readFile(new URL("../src/App.jsx", import.meta.url), "utf8");
const start = app.indexOf('supabase.from("admin_users").select("user_id")');
const effectStart = app.lastIndexOf("useEffect(() => {", start);
const effectEnd = app.indexOf("}, [user?.id]);", start);
const effect = app.slice(effectStart, effectEnd);

test("admin state and dashboard reset before checking a changed account", () => {
  const resetAdmin = effect.indexOf("setIsAdmin(false);");
  const closeDashboard = effect.indexOf("setShowAdmin(false);");
  const lookup = effect.indexOf('supabase.from("admin_users")');
  assert.ok(resetAdmin >= 0 && closeDashboard > resetAdmin && lookup > closeDashboard);
});

test("admin lookup fails closed when the allowlist query errors", () => {
  assert.ok(effect.includes("setIsAdmin(!error && Boolean(data))"));
});
