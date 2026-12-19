import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const auth = await readFile(new URL("../src/Auth.jsx", import.meta.url), "utf8");

test("login, signup and password-reset flows fail closed without a valid Turnstile token", () => {
  assert.match(auth, /const TURNSTILE_SITE_KEY = import\.meta\.env\.VITE_TURNSTILE_SITE_KEY/);
  assert.match(auth, /const needsCaptcha = !recoveryMode/);
  assert.match(auth, /const captchaConfigured = Boolean\(TURNSTILE_SITE_KEY\)/);
  assert.match(auth, /if \(!captchaConfigured\) throw new Error/);
  assert.match(auth, /if \(!captchaToken\) throw new Error/);
  assert.match(auth, /disabled=\{loading \|\| \(needsCaptcha && \(!captchaConfigured \|\| !captchaToken\)\)\}/);
});

test("Turnstile token is passed to every Supabase authentication request that requires CAPTCHA", () => {
  const reset = auth.slice(auth.indexOf("supabase.auth.resetPasswordForEmail"), auth.indexOf("} else if (isSignUp)"));
  const signup = auth.slice(auth.indexOf("supabase.auth.signUp"), auth.indexOf("} else {", auth.indexOf("supabase.auth.signUp")));
  const login = auth.slice(auth.indexOf("supabase.auth.signInWithPassword"), auth.indexOf("onLogin?.()", auth.indexOf("supabase.auth.signInWithPassword")));
  assert.match(reset, /captchaToken/);
  assert.match(signup, /captchaToken/);
  assert.match(login, /captchaToken/);
});

test("expired or failed CAPTCHA cannot leave a stale token available for submission", () => {
  assert.match(auth, /"expired-callback": \(\) => setCaptchaToken\(" "\)/);
  assert.match(auth, /"error-callback": showCaptchaError/);
  assert.match(auth, /setCaptchaToken\(" "\)/);
  assert.match(auth, /window\.turnstile\.reset\(captchaWidgetId\.current\)/);
});

test("password recovery updates the password only through the active recovery session", () => {
  assert.match(auth, /if \(recoveryMode\) \{[\s\S]*?supabase\.auth\.updateUser\(\{ password \}\)/);
  assert.match(auth, /redirectTo: \x60\$\{window\.location\.origin\}\/\?flow=recovery\x60/);
});
