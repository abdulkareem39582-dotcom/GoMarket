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


test("a recovery session opens password update mode and submits the new password with its session", async ({ page }) => {
  const updateRequests = [];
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

  await page.addInitScript((sessionUser) => {
    const now = Math.floor(Date.now() / 1000);
    const payload = btoa(JSON.stringify({
      sub: sessionUser.id,
      aud: "authenticated",
      role: "authenticated",
      exp: now + 3600,
      iat: now,
      email: sessionUser.email
    })).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
    const accessToken = `eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.${payload}.ci-test-signature`;
    localStorage.setItem("sb-example-auth-token", JSON.stringify({
      access_token: accessToken,
      refresh_token: "ci-recovery-refresh-token",
      token_type: "bearer",
      expires_in: 3600,
      expires_at: now + 3600,
      user: sessionUser
    }));
  }, user);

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
  await page.route("**/rest/v1/**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify([])
    });
  });

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("http://127.0.0.1:4173/?flow=recovery", { waitUntil: "domcontentloaded" });

  const panel = page.locator(".auth-panel");
  await expect(panel.getByRole("heading", { name: "Choose a new password" })).toBeVisible();
  const password = "NewSafePassword123!";
  await panel.locator('input[type="password"]').fill(password);
  await panel.locator('button[type="submit"]').click();

  await expect(page.locator(".welcome-auth-modal")).toBeHidden();
  await expect(page).toHaveURL("http://127.0.0.1:4173/");
  expect(updateRequests).toHaveLength(1);
  expect(updateRequests[0].body.password).toBe(password);
  expect(updateRequests[0].authorization).toMatch(/^Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9\\./);
});
