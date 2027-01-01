import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("admin verification document links are not opened after an account switch", async () => {
  const source = await readFile(new URL("../src/AdminDashboard.jsx", import.meta.url), "utf8");
  const start = source.indexOf("async function openVerificationDocument");
  const end = source.indexOf("\n  async function reviewVerificationRequest", start);
  assert.ok(start >= 0 && end > start);
  const handler = source.slice(start, end);
  const requestedUser = handler.indexOf("const requestedUserId = user.id");
  const signing = handler.indexOf("await supabase.storage.from(\"seller-verification\").createSignedUrl");
  const guard = handler.indexOf("currentAdminUserIdRef.current !== requestedUserId");
  const open = handler.indexOf("window.open(data.signedUrl");
  assert.ok(requestedUser >= 0 && requestedUser < signing);
  assert.ok(guard > signing && guard < open,
    "the signed URL must be discarded if the admin account changed while it was loading");
});
