import { test, expect } from "@playwright/test";

const user = {
  id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
  aud: "authenticated",
  role: "authenticated",
  email: "photo-owner@example.com",
  email_confirmed_at: "2027-01-01T00:00:00.000Z",
  app_metadata: { provider: "email", providers: ["email"] },
  user_metadata: { display_name: "Photo Owner" },
  identities: [],
  created_at: "2027-01-01T00:00:00.000Z",
  updated_at: "2027-01-01T00:00:00.000Z"
};

function makeFile(name, mimeType = "image/png", value = name) {
  return { name, mimeType, buffer: Buffer.from(value), lastModified: 123456 };
}

function sessionFor(user) {
  const now = Math.floor(Date.now() / 1000);
  const payload = Buffer.from(JSON.stringify({
    sub: user.id, aud: "authenticated", role: "authenticated",
    exp: now + 3600, iat: now, email: user.email
  })).toString("base64url");
  return `#access_token=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.${payload}.ci-photo-edit-signature&expires_in=3600&refresh_token=ci-photo-edit-refresh-token&token_type=bearer&type=signup`;
}


test("editing a listing replaces and removes only the selected owned photo after the listing update", async ({ page }) => {
  const oldPaths = [
    `${user.id}/old-cover.jpg`,
    `${user.id}/old-side.jpg`,
    `${user.id}/old-detail.jpg`
  ];
  let listing = {
    id: "ci-existing-photo-listing",
    user_id: user.id,
    title: "Existing phone listing",
    price: 500,
    currency: "GEL",
    city: "Batumi",
    category: "Electronics",
    description: "Existing listing description",
    condition: "Used",
    details: { subcategory: "Mobile phone" },
    photo_urls: oldPaths.map((path) => `https://example.supabase.co/storage/v1/object/public/listing-photos/${path}`),
    status: "active",
    created_at: "2027-01-01T00:00:00.000Z",
    expires_at: "2027-02-01T00:00:00.000Z"
  };
  const updates = [];
  const uploads = [];
  const removals = [];
  const eventOrder = [];

  await page.route("**/auth/v1/user**", async (route) => {
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(user) });
  });
  await page.route("**/rest/v1/**", async (route) => {
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify([]) });
  });
  await page.route("**/rest/v1/listings**", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (request.method() === "GET" && url.searchParams.get("select") === "*" && url.searchParams.get("user_id") === `eq.${user.id}`) {
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify([listing]) });
      return;
    }
    if (request.method() === "GET") {
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify([]) });
      return;
    }
    if (request.method() === "PATCH") {
      updates.push({ url: request.url(), body: request.postDataJSON() });
      eventOrder.push("listing-updated");
      listing = { ...listing, ...request.postDataJSON() };
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(listing) });
      return;
    }
    await route.fulfill({ status: 405, body: "" });
  });
  await page.route("**/storage/v1/object/listing-photos/**", async (route) => {
    const path = route.request().url().split("/storage/v1/object/listing-photos/")[1];
    uploads.push(path);
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ Key: `listing-photos/${path}` }) });
  });
  await page.route("**/storage/v1/object/listing-photos", async (route) => {
    removals.push(route.request().postDataJSON());
    eventOrder.push("photo-removed");
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({}) });
  });

  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(`http://127.0.0.1:4173/${sessionFor(user)}`, { waitUntil: "domcontentloaded" });
  await page.getByRole("banner").getByRole("button", { name: "My Ads" }).click();
  const row = page.getByTestId("my-ad-row");
  await expect(row).toBeVisible();
  await row.getByRole("button", { name: "Edit" }).click();

  const form = page.locator(".modal form");
  await expect(form.locator('input[name="title"]')).toHaveValue("Existing phone listing");
  await expect(form.locator(".photo-preview")).toHaveCount(3);
  await form.locator(".photo-preview").nth(0).getByRole("button", { name: "Remove existing photo" }).click();
  await expect(form.locator(".photo-preview")).toHaveCount(2);
  await form.locator(".photo-preview").nth(0).getByRole("button", { name: "Move photo right" }).click();
  await form.locator("input.listing-photo-input").setInputFiles(makeFile("replacement.png"));

  await form.locator('button[type="submit"]').click();
  await expect.poll(() => updates.length).toBe(1);
  await expect(page.locator(".toast")).toContainText("Your ad has been updated!");
  expect(updates[0].url).toContain(`user_id=eq.${user.id}`);
  expect(updates[0].url).toContain("id=eq.ci-existing-photo-listing");
  expect(uploads).toHaveLength(1);
  expect(uploads[0]).toMatch(new RegExp(`^${user.id}/`));
  expect(listing.photo_urls).toHaveLength(3);
  expect(listing.photo_urls[0]).toBe(`https://example.supabase.co/storage/v1/object/public/listing-photos/${oldPaths[2]}`);
  expect(listing.photo_urls[1]).toBe(`https://example.supabase.co/storage/v1/object/public/listing-photos/${oldPaths[1]}`);
  expect(listing.photo_urls[2]).toContain(uploads[0]);
  expect(removals).toHaveLength(1);
  expect(removals[0].prefixes).toEqual([oldPaths[0]]);
  expect(eventOrder).toEqual(["listing-updated", "photo-removed"]);
});
