import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("admin dashboard ignores stale overlapping refresh results", async () => {
  const source = await readFile(new URL("../src/AdminDashboard.jsx", import.meta.url), "utf8");
  assert.match(source, /const dashboardRequestRef = useRef\(0\)/);
  assert.match(source, /const currentAdminUserIdRef = useRef\(user\.id\)/);
  const start = source.indexOf("async function loadDashboard");
  const end = source.indexOf("\n  useEffect(() => {", start);
  assert.ok(start >= 0 && end > start);
  const loader = source.slice(start, end);
  const requestId = loader.indexOf("const requestId = ++dashboardRequestRef.current");
  const grantAwait = loader.indexOf("await supabase.from(\"admin_users\")");
  const firstGuard = loader.indexOf("dashboardRequestRef.current !== requestId");
  const batchAwait = loader.indexOf("await Promise.all");
  const secondGuard = loader.indexOf("dashboardRequestRef.current !== requestId", firstGuard + 1);
  const firstDataWrite = loader.indexOf("setReports(");
  assert.ok(requestId >= 0 && requestId < grantAwait);
  assert.ok(firstGuard > grantAwait && firstGuard < firstDataWrite,
    "grant result must be checked before fail-closed state changes");
  assert.ok(batchAwait > firstGuard);
  assert.ok(secondGuard > batchAwait,
    "all parallel query results must be checked before dashboard state is updated");
  assert.match(loader.slice(firstGuard, firstGuard + 180), /currentAdminUserIdRef\.current !== requestedUserId/);
  assert.match(loader.slice(secondGuard, secondGuard + 180), /currentAdminUserIdRef\.current !== requestedUserId/);
});
