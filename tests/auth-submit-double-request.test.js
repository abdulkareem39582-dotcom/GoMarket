import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("authentication submit handler blocks duplicate requests synchronously", async () => {
  const source = await readFile(new URL("../src/Auth.jsx", import.meta.url), "utf8");
  assert.match(source, /const submitInFlight = useRef\(false\)/);
  const start = source.indexOf("async function handleSubmit(event)");
  const end = source.indexOf("\n  async function handleResendConfirmation", start);
  assert.ok(start >= 0 && end > start);
  const handler = source.slice(start, end);
  const guard = handler.indexOf("if (submitInFlight.current) return;");
  const acquire = handler.indexOf("submitInFlight.current = true;");
  const loading = handler.indexOf("setLoading(true);");
  const release = handler.indexOf("submitInFlight.current = false;");
  const finallyStart = handler.lastIndexOf("finally");
  assert.ok(guard >= 0 && guard < acquire && acquire < loading);
  assert.ok(finallyStart >= 0 && release > finallyStart);
  assert.match(handler.slice(finallyStart), /submitInFlight\.current = false;[\s\S]*setLoading\(false\)/);
});
