import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const auth = await readFile(new URL("../src/Auth.jsx", import.meta.url), "utf8");
const app = await readFile(new URL("../src/App.jsx", import.meta.url), "utf8");

test("password reset email uses the recovery route and CAPTCHA token", () => {
  assert.match(auth, /supabase\.auth\.resetPasswordForEmail\(email,\s*\{[\s\S]*redirectTo:\s*`\$\{window\.location\.origin\}\/\?flow=recovery`[\s\S]*captchaToken/);
  assert.match(auth, /if \(!captchaToken\) throw new Error/);
});


test("signup confirmation can be resent only after an unconfirmed signup and with a fresh CAPTCHA token", () => {
  assert.match(auth, /const \[confirmationPending, setConfirmationPending\] = useState\(false\)/);
  assert.match(auth, /setConfirmationPending\(true\)/);
  assert.match(auth, /async function handleResendConfirmation\(\)[\s\S]*supabase\.auth\.resend\(\{[\s\S]*type: "signup"[\s\S]*email[\s\S]*captchaToken/);
  assert.match(auth, /confirmationPending && isSignUp && !recoveryMode && !isForgotPassword/);
  assert.match(auth, /disabled=\{loading \|\| !captchaToken\}/);
  assert.match(auth, /setConfirmationPending\(false\)/);
});

test("recovery route opens password update mode only with a valid session or recovery event", () => {
  assert.match(app, /const recoveryRedirect = new URLSearchParams\(window\.location\.search\)\.get\("flow"\) === "recovery"/);
  assert.match(app, /event === "PASSWORD_RECOVERY" \|\| \(recoveryRedirect && session\?\.user\)/);
  assert.match(app, /setPasswordRecovery\(true\)/);
  assert.match(app, /setShowAuth\(true\)/);
});

test("password recovery updates the authenticated user's password and removes the recovery URL", () => {
  assert.match(auth, /supabase\.auth\.updateUser\(\{ password \}\)/);
  assert.match(auth, /window\.history\.replaceState\(\{\}, document\.title, window\.location\.pathname\)/);
  assert.match(auth, /onLogin\?\.\(\)/);
});

test("recovery mode requires a new password of at least eight characters and does not require CAPTCHA", () => {
  assert.match(auth, /minLength=\{recoveryMode \|\| isSignUp \? 8 : undefined\}/);
  assert.match(auth, /const needsCaptcha = !recoveryMode/);
});
