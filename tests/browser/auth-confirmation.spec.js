import { test, expect } from "@playwright/test";

// These tests mock Supabase Auth and Turnstile. They verify client behavior,
// not real email delivery or Cloudflare token validation.

test("signup enters the email-confirmation state and resend uses a fresh CAPTCHA token", async ({ page }) => {
  await page.addInitScript(() => {
    let tokenNumber = 0;
    let widgetOptions;
    window.__ciTurnstileTokens = [];
    const issueToken = () => {
      const token = `ci-turnstile-token-${++tokenNumber}`;
      window.__ciTurnstileTokens.push(token);
      widgetOptions?.callback(token);
    };
    window.turnstile = {
      render(_container, options) {
        widgetOptions = options;
        setTimeout(issueToken, 0);
        return "ci-turnstile-widget";
      },
      reset() {
        setTimeout(issueToken, 0);
      },
      remove() {}
    };
  });

  const signupRequests = [];
  const resendRequests = [];

  await page.route("**/auth/v1/signup**", async (route) => {
    const request = route.request();
    signupRequests.push({
      body: request.postDataJSON(),
      headers: request.headers()
    });
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        user: {
          id: "11111111-1111-4111-8111-111111111111",
          aud: "authenticated",
          role: "authenticated",
          email: "batumi-test@example.com",
          email_confirmed_at: null,
          confirmation_sent_at: "2027-01-01T00:00:00.000Z",
          app_metadata: { provider: "email", providers: ["email"] },
          user_metadata: { display_name: "Batumi Test Seller" },
          identities: [{
            identity_id: "22222222-2222-4222-8222-222222222222",
            id: "22222222-2222-4222-8222-222222222222",
            user_id: "11111111-1111-4111-8111-111111111111",
            identity_data: { email: "batumi-test@example.com", sub: "11111111-1111-4111-8111-111111111111" },
            provider: "email",
            last_sign_in_at: null,
            created_at: "2027-01-01T00:00:00.000Z",
            updated_at: "2027-01-01T00:00:00.000Z"
          }],
          created_at: "2027-01-01T00:00:00.000Z",
          updated_at: "2027-01-01T00:00:00.000Z"
        },
        session: null
      })
    });
  });

  await page.route("**/auth/v1/resend**", async (route) => {
    const request = route.request();
    resendRequests.push({
      body: request.postDataJSON(),
      captchaToken: request.headers()["x-captcha-token"]
    });
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({})
    });
  });

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("http://127.0.0.1:4173/", { waitUntil: "domcontentloaded" });
  await page.locator(".welcome-guest-button").click();
  await page.getByRole("button", { name: /log in \/ sign up/i }).click();

  const panel = page.locator(".auth-panel");
  await panel.getByRole("button", { name: "Sign up" }).click();
  await panel.locator('input[type="email"]').fill("batumi-test@example.com");
  await panel.getByLabel("Your name").fill("Batumi Test Seller");
  await panel.locator('input[type="password"]').fill("SafeTestPassword123!");

  const createAccount = panel.locator('button[type="submit"]');
  await expect(createAccount).toBeEnabled();
  const signupCaptchaToken = await page.evaluate(() => window.__ciTurnstileTokens.at(-1));
  await createAccount.click();

  await expect(panel.getByRole("status")).toContainText("Account created. Check your email to confirm your account.");
  expect(signupRequests).toHaveLength(1);
  expect(signupRequests[0].body.email).toBe("batumi-test@example.com");
  expect(signupRequests[0].body.data.display_name).toBe("Batumi Test Seller");
  expect(signupRequests[0].body.gotrue_meta_security.captcha_token).toBe(signupCaptchaToken);

  const resend = panel.getByRole("button", { name: "Resend confirmation email" });
  await expect(resend).toBeEnabled();
  const resendCaptchaToken = await page.evaluate(() => window.__ciTurnstileTokens.at(-1));
  expect(resendCaptchaToken).not.toBe(signupCaptchaToken);
  await resend.click();

  await expect(panel.getByRole("status")).toContainText("A new confirmation email has been sent. Check your inbox.");
  expect(resendRequests).toHaveLength(1);
  expect(resendRequests[0].body.type).toBe("signup");
  expect(resendRequests[0].body.email).toBe("batumi-test@example.com");
  expect(resendRequests[0].body.gotrue_meta_security.captcha_token).toBe(resendCaptchaToken);
});


test("existing account login creates a session that survives a page reload", async ({ page }) => {
  const user = {
    id: "55555555-5555-4555-8555-555555555555",
    aud: "authenticated",
    role: "authenticated",
    email: "existing-buyer@example.com",
    email_confirmed_at: "2027-01-01T00:00:00.000Z",
    app_metadata: { provider: "email", providers: ["email"] },
    user_metadata: { display_name: "Existing Buyer" },
    identities: [],
    created_at: "2027-01-01T00:00:00.000Z",
    updated_at: "2027-01-01T00:00:00.000Z"
  };
  const now = Math.floor(Date.now() / 1000);
  const base64url = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const accessToken = `eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.${base64url({
    sub: user.id, aud: "authenticated", role: "authenticated",
    exp: now + 3600, iat: now, email: user.email
  })}.ci-test-signature`;
  const loginRequests = [];
  const logoutRequests = [];
  await page.addInitScript(() => {
    let widgetOptions;
    window.turnstile = {
      render(_container, options) {
        widgetOptions = options;
        setTimeout(() => widgetOptions?.callback("ci-login-captcha-token"), 0);
        return "ci-login-widget";
      },
      reset() { setTimeout(() => widgetOptions?.callback("ci-login-captcha-token-2"), 0); },
      remove() {}
    };
  });
  await page.route("**/auth/v1/token**", async (route) => {
    loginRequests.push(route.request().postDataJSON());
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        access_token: accessToken,
        token_type: "bearer",
        expires_in: 3600,
        refresh_token: "ci-login-refresh-token",
        user
      })
    });
  });
  await page.route("**/auth/v1/user**", async (route) => {
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(user) });
  });
  await page.route("**/auth/v1/logout**", async (route) => {
    logoutRequests.push(route.request().headers()["authorization"]);
    await route.fulfill({ status: 204, body: "" });
  });
  await page.route("**/rest/v1/**", async (route) => {
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify([]) });
  });

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("http://127.0.0.1:4173/", { waitUntil: "domcontentloaded" });
  const panel = page.locator(".auth-panel");
  await panel.locator('input[type="email"]').fill(user.email);
  await panel.locator('input[type="password"]').fill("ExistingAccountPassword123!");
  const submit = panel.locator('button[type="submit"]');
  await expect(submit).toBeEnabled();
  await submit.click();

  await expect(page.getByRole("button", { name: "Log out" })).toBeVisible();
  expect(loginRequests).toHaveLength(1);
  expect(loginRequests[0].email).toBe(user.email);
  expect(loginRequests[0].password).toBe("ExistingAccountPassword123!");
  expect(loginRequests[0].gotrue_meta_security.captcha_token).toBe("ci-login-captcha-token");

  await page.reload({ waitUntil: "domcontentloaded" });
  await expect(page.getByRole("button", { name: "Log out" })).toBeVisible();
  await expect(page.getByRole("button", { name: "My Ads" })).toBeVisible();

  await page.getByRole("button", { name: "Log out" }).click();
  await expect(page.getByRole("button", { name: /log in \/ sign up/i })).toBeVisible();
  await expect(page.getByRole("button", { name: "Log out" })).toHaveCount(0);
  expect(logoutRequests).toHaveLength(1);
  expect(await page.evaluate(() => localStorage.getItem("sb-example-auth-token"))).toBeNull();
});

test("invalid existing-account credentials are reported without creating a session", async ({ page }) => {
  let loginRequest;
  await page.addInitScript(() => {
    let widgetOptions;
    window.turnstile = {
      render(_container, options) {
        widgetOptions = options;
        setTimeout(() => widgetOptions?.callback("ci-invalid-login-captcha-token"), 0);
        return "ci-invalid-login-widget";
      },
      reset() {},
      remove() {}
    };
  });
  await page.route("**/auth/v1/token**", async (route) => {
    loginRequest = route.request().postDataJSON();
    await route.fulfill({
      status: 400,
      contentType: "application/json",
      body: JSON.stringify({ code: "invalid_credentials", message: "Invalid login credentials" })
    });
  });

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("http://127.0.0.1:4173/", { waitUntil: "domcontentloaded" });
  const panel = page.locator(".auth-panel");
  await panel.locator('input[type="email"]').fill("existing-buyer@example.com");
  await panel.locator('input[type="password"]').fill("WrongPassword123!");
  await panel.locator('button[type="submit"]').click();

  await expect(panel.getByRole("status")).toContainText("Invalid login credentials");
  expect(loginRequest.email).toBe("existing-buyer@example.com");
  expect(loginRequest.gotrue_meta_security.captcha_token).toBe("ci-invalid-login-captcha-token");
  await expect(page.getByRole("button", { name: "Log out" })).toHaveCount(0);
});

test("duplicate-email signup response is shown and does not create a signed-in session", async ({ page }) => {
  await page.addInitScript(() => {
    let widgetOptions;
    window.turnstile = {
      render(_container, options) {
        widgetOptions = options;
        setTimeout(() => widgetOptions?.callback("ci-duplicate-email-captcha-token"), 0);
        return "ci-duplicate-email-widget";
      },
      reset() { setTimeout(() => widgetOptions?.callback("ci-duplicate-email-captcha-token-2"), 0); },
      remove() {}
    };
  });
  await page.route("**/auth/v1/signup**", async (route) => {
    await route.fulfill({
      status: 422,
      contentType: "application/json",
      body: JSON.stringify({ code: "user_already_exists", message: "User already registered" })
    });
  });

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("http://127.0.0.1:4173/", { waitUntil: "domcontentloaded" });
  const panel = page.locator(".auth-panel");
  await panel.getByRole("button", { name: "Sign up" }).click();
  await panel.locator('input[type="email"]').fill("existing-buyer@example.com");
  await panel.getByLabel("Your name").fill("Duplicate Buyer");
  await panel.locator('input[type="password"]').fill("NewAccountPassword123!");
  await panel.locator('button[type="submit"]').click();

  await expect(panel.getByRole("status")).toContainText("User already registered");
  await expect(page.getByRole("button", { name: "Log out" })).toHaveCount(0);
});

test("password reset request includes CAPTCHA and the recovery redirect", async ({ page }) => {
  const issuedTokens = [];
  let widgetOptions;
  let resetRequest;
  await page.addInitScript(() => {
    let tokenNumber = 0;
    let options;
    window.__ciResetTokens = [];
    const issueToken = () => {
      const token = `ci-reset-token-${++tokenNumber}`;
      window.__ciResetTokens.push(token);
      options?.callback(token);
    };
    window.turnstile = {
      render(_container, nextOptions) {
        options = nextOptions;
        setTimeout(issueToken, 0);
        return "ci-reset-widget";
      },
      reset() { setTimeout(issueToken, 0); },
      remove() {}
    };
  });
  await page.route("**/auth/v1/recover**", async (route) => {
    resetRequest = {
      url: route.request().url(),
      body: route.request().postDataJSON()
    };
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({}) });
  });

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("http://127.0.0.1:4173/", { waitUntil: "domcontentloaded" });
  const panel = page.locator(".auth-panel");
  await panel.getByRole("button", { name: "Forgot password?" }).click();
  await panel.locator('input[type="email"]').fill("existing-buyer@example.com");
  const submit = panel.locator('button[type="submit"]');
  await expect(submit).toBeEnabled();
  const captchaToken = await page.evaluate(() => window.__ciResetTokens.at(-1));
  await submit.click();

  await expect(panel.getByRole("status")).toContainText("Password reset email sent. Check your inbox and follow the link to choose a new password.");
  expect(resetRequest.body.email).toBe("existing-buyer@example.com");
  expect(resetRequest.body.gotrue_meta_security.captcha_token).toBe(captchaToken);
  const redirect = new URL(resetRequest.url).searchParams.get("redirect_to");
  expect(redirect).toBe("http://127.0.0.1:4173/?flow=recovery");
});

test("recovery redirect without a valid session stays in normal login mode", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("http://127.0.0.1:4173/?flow=recovery", { waitUntil: "domcontentloaded" });

  const panel = page.locator(".auth-panel");
  await expect(panel.getByRole("heading", { name: "Welcome back" })).toBeVisible();
  await expect(panel.getByRole("heading", { name: "Choose a new password" })).toHaveCount(0);
  await expect(panel.locator('input[type="password"]')).toBeVisible();
});

test("expired password recovery links show guidance and return to login", async ({ page }) => {
  await page.addInitScript(() => {
    window.turnstile = {
      render() { return "ci-expired-link-widget"; },
      reset() {},
      remove() {}
    };
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("http://127.0.0.1:4173/?flow=recovery&error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired", { waitUntil: "domcontentloaded" });

  await expect(page.locator(".toast")).toContainText("This password reset link is invalid or has expired. Request a new reset email.");
  const panel = page.locator(".auth-panel");
  await expect(panel.getByRole("heading", { name: "Welcome back" })).toBeVisible();
  await expect(panel.getByRole("heading", { name: "Choose a new password" })).toHaveCount(0);
  await expect(page).toHaveURL("http://127.0.0.1:4173/");
});

test("a recovery link opens password update mode and submits the new password with its session", async ({ page }) => {
  const updateRequests = [];
  const loginRequests = [];
  const logoutRequests = [];
  const user = {
    id: "33333333-3333-4333-8333-333333333333",
    aud: "authenticated",
    role: "authenticated",
    email: "batumi-test@example.com",
    email_confirmed_at: "2027-01-01T00:00:00.000Z",
    app_metadata: { provider: "email", providers: ["email"] },
    user_metadata: { display_name: "Batumi Test Seller" },
    identities: [{
      identity_id: "44444444-4444-4444-8444-444444444444",
      id: "44444444-4444-4444-8444-444444444444",
      user_id: "33333333-3333-4333-8333-333333333333",
      identity_data: { email: "batumi-test@example.com", sub: "33333333-3333-4333-8333-333333333333" },
      provider: "email",
      created_at: "2027-01-01T00:00:00.000Z",
      updated_at: "2027-01-01T00:00:00.000Z"
    }],
    created_at: "2027-01-01T00:00:00.000Z",
    updated_at: "2027-01-01T00:00:00.000Z"
  };
  const now = Math.floor(Date.now() / 1000);
  const base64url = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const accessToken = `eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.${base64url({
    sub: user.id,
    aud: "authenticated",
    role: "authenticated",
    exp: now + 3600,
    iat: now,
    email: user.email
  })}.ci-test-signature`;

  await page.addInitScript(() => {
    let tokenNumber = 0;
    let widgetOptions;
    const issueToken = () => widgetOptions?.callback(`ci-relogin-captcha-${++tokenNumber}`);
    window.turnstile = {
      render(_container, options) {
        widgetOptions = options;
        setTimeout(issueToken, 0);
        return "ci-relogin-widget";
      },
      reset() { setTimeout(issueToken, 0); },
      remove() {}
    };
  });
  await page.route("**/auth/v1/token**", async (route) => {
    loginRequests.push(route.request().postDataJSON());
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        access_token: accessToken,
        token_type: "bearer",
        expires_in: 3600,
        refresh_token: "ci-relogin-refresh-token",
        user
      })
    });
  });
  await page.route("**/auth/v1/user**", async (route) => {
    const request = route.request();
    if (request.method() === "PUT") {
      updateRequests.push({
        body: request.postDataJSON(),
        authorization: request.headers()["authorization"]
      });
    }
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(user)
    });
  });
  await page.route("**/auth/v1/logout**", async (route) => {
    logoutRequests.push(route.request().headers()["authorization"]);
    await route.fulfill({ status: 204, body: "" });
  });
  await page.route("**/rest/v1/**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify([])
    });
  });

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`http://127.0.0.1:4173/?flow=recovery#access_token=${accessToken}&expires_in=3600&refresh_token=ci-recovery-refresh-token&token_type=bearer&type=recovery`, { waitUntil: "domcontentloaded" });

  const panel = page.locator(".auth-panel");
  await expect(panel.getByRole("heading", { name: "Choose a new password" })).toBeVisible();
  const password = "NewSafePassword123!";
  await panel.locator('input[type="password"]').fill(password);
  await panel.locator('button[type="submit"]').click();

  await expect(page.locator(".welcome-auth-modal")).toBeHidden();
  await expect(page).toHaveURL("http://127.0.0.1:4173/");
  expect(updateRequests).toHaveLength(1);
  expect(updateRequests[0].body.password).toBe(password);
  expect(updateRequests[0].authorization).toBe(`Bearer ${accessToken}`);

  await expect(page.getByRole("button", { name: "Log out" })).toBeVisible();
  await page.getByRole("button", { name: "Log out" }).click();
  await expect(page.getByRole("button", { name: /log in \/ sign up/i })).toBeVisible();
  expect(logoutRequests).toHaveLength(1);

  await page.getByRole("button", { name: /log in \/ sign up/i }).click();
  const loginPanel = page.locator(".auth-panel");
  await loginPanel.locator('input[type="email"]').fill(user.email);
  await loginPanel.locator('input[type="password"]').fill(password);
  const loginSubmit = loginPanel.locator('button[type="submit"]');
  await expect(loginSubmit).toBeEnabled();
  await loginSubmit.click();

  await expect(page.getByRole("button", { name: "Log out" })).toBeVisible();
  expect(loginRequests).toHaveLength(1);
  expect(loginRequests[0].email).toBe(user.email);
  expect(loginRequests[0].password).toBe(password);
  expect(loginRequests[0].gotrue_meta_security.captcha_token).toBe("ci-relogin-captcha-1");
});
