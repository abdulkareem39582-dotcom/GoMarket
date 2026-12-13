import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("mobile chat uses the full viewport without desktop backdrop padding", async () => {
  const css = await readFile(new URL("../src/index.css", import.meta.url), "utf8");
  const mobileBlock = css.slice(css.indexOf("@media (max-width: 680px) {\n  /* Use the entire phone viewport"), css.indexOf("  .messages-layout.chat-only", css.indexOf("@media (max-width: 680px) {\n  /* Use the entire phone viewport")));
  assert.match(mobileBlock, /\.messages-backdrop\s*\{[^}]*padding:\s*0\s*!important/s);
  assert.match(mobileBlock, /\.messages-backdrop\s*\{[^}]*place-items:\s*stretch\s*!important/s);
  assert.match(mobileBlock, /\.messages-window\s*\{[^}]*width:\s*100%\s*!important/s);
  assert.match(mobileBlock, /height:\s*100dvh\s*!important/);
  assert.match(mobileBlock, /border-radius:\s*0\s*!important/);
});
