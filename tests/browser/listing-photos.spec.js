import { test, expect } from "@playwright/test";

function makeFile(name, mimeType = "image/png", value = name) {
  return {
    name,
    mimeType,
    buffer: Buffer.from(value),
    lastModified: 123456
  };
}

function sessionFor(user) {
  const now = Math.floor(Date.now() / 1000);
  const payload = Buffer.from(JSON.stringify({
    sub: user.id, aud: "authenticated", role: "authenticated",
    exp: now + 3600, iat: now, email: user.email
  })).toString("base64url");
  return `#access_token=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.${payload}.ci-photo-signature&expires_in=3600&refresh_token=ci-photo-refresh-token&token_type=bearer&type=signup`;
}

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

test("photo picker enforces type/size/five-photo cap, supports incremental add, reorder, remove and ordered upload", async ({ page }) => {
  const uploads = [];
  const inserts = [];
  await page.route("**/auth/v1/user**", async (route) => {
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(user) });
  });
  await page.route("**/rest/v1/**", async (route) => {
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify([]) });
  });
  await page.route("**/rest/v1/listings**", async (route) => {
    if (route.request().method() === "GET") {
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify([]) });
      return;
    }
    const body = route.request().postDataJSON();
    inserts.push(body);
    await route.fulfill({
      status: 201,
      contentType: "application/json",
      body: JSON.stringify({
        ...body, id: "ci-photo-listing", status: "active",
        created_at: new Date().toISOString(), expires_at: "2027-02-01T00:00:00.000Z"
      })
    });
  });
  await page.route("**/storage/v1/object/listing-photos/**", async (route) => {
    const path = route.request().url().split("/storage/v1/object/listing-photos/")[1];
    uploads.push(path);
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ Key: `listing-photos/${path}` }) });
  });

  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(`http://127.0.0.1:4173/${sessionFor(user)}`, { waitUntil: "domcontentloaded" });
  await page.getByRole("banner").getByRole("button", { name: /Post an ad/ }).click();
  const form = page.locator(".modal form");
  await form.locator('input[name="title"]').fill("Photo listing");
  await form.locator('input[name="price"]').fill("500");
  await form.locator('select[name="subcategory"]').selectOption("Mobile phone");
  const input = form.locator("input.listing-photo-input");

  await input.setInputFiles(makeFile("not-an-image.txt", "text/plain"));
  await expect(page.locator(".toast")).toContainText("Only JPG, PNG or WebP photos up to 5 MB are allowed.");
  await expect(form.locator(".photo-preview")).toHaveCount(0);

  await input.setInputFiles(makeFile("too-large.png", "image/png", "x".repeat(5 * 1024 * 1024 + 1)));
  await expect(page.locator(".toast")).toContainText("Only JPG, PNG or WebP photos up to 5 MB are allowed.");
  await expect(form.locator(".photo-preview")).toHaveCount(0);

  const fileA = makeFile("a.png");
  const fileB = makeFile("b.png");
  const fileC = makeFile("c.png");
  const fileD = makeFile("d.png");
  const fileE = makeFile("e.png");
  const fileF = makeFile("f.png");
  await input.setInputFiles([fileA, fileB]);
  await expect(form.locator(".photo-preview")).toHaveCount(2);
  await input.setInputFiles(fileC);
  await expect(form.locator(".photo-preview")).toHaveCount(3);
  await input.setInputFiles([fileD, fileE, fileF]);
  await expect(form.locator(".photo-preview")).toHaveCount(5);
  await expect(page.locator(".toast")).toContainText("Only 2 additional photo(s) fit this listing.");

  const originalFirstSrc = await form.locator(".photo-preview img").nth(0).getAttribute("src");
  const originalFirstContent = await page.evaluate(async (src) => await (await fetch(src)).text(), originalFirstSrc);
  await form.locator(".photo-preview").nth(0).getByRole("button", { name: "Move photo right" }).click();
  const movedSecondSrc = await form.locator(".photo-preview img").nth(1).getAttribute("src");
  const movedSecondContent = await page.evaluate(async (src) => await (await fetch(src)).text(), movedSecondSrc);
  expect(movedSecondContent).toBe(originalFirstContent);
  await form.locator(".photo-preview").nth(0).getByRole("button", { name: "Remove selected photo" }).click();
  await expect(form.locator(".photo-preview")).toHaveCount(4);
  await input.setInputFiles(fileF);
  await expect(form.locator(".photo-preview")).toHaveCount(5);

  await form.locator('button[type="submit"]').click();
  await expect.poll(() => inserts.length).toBe(1);
  expect(inserts[0].user_id).toBe(user.id);
  expect(inserts[0].photo_urls).toHaveLength(5);
  expect(uploads).toHaveLength(5);
  expect(uploads.every((path) => path.startsWith(`${user.id}/`))).toBe(true);
  expect(inserts[0].photo_urls.map((url) => new URL(url).pathname.split("/listing-photos/")[1])).toEqual(uploads);
});

test("failed multi-photo upload cleans only successfully uploaded unreferenced owner objects", async ({ page }) => {
  const uploads = [];
  const removals = [];
  let listingInsertCount = 0;
  await page.route("**/auth/v1/user**", async (route) => {
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(user) });
  });
  await page.route("**/rest/v1/**", async (route) => {
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify([]) });
  });
  await page.route("**/rest/v1/listings**", async (route) => {
    if (route.request().method() === "POST") listingInsertCount += 1;
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify([]) });
  });
  await page.route("**/storage/v1/object/listing-photos/**", async (route) => {
    const path = route.request().url().split("/storage/v1/object/listing-photos/")[1];
    uploads.push(path);
    if (uploads.length === 2) {
      await route.fulfill({
        status: 400,
        contentType: "application/json",
        body: JSON.stringify({ message: "Synthetic second-photo upload failure" })
      });
      return;
    }
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ Key: `listing-photos/${path}` }) });
  });
  await page.route("**/storage/v1/object/listing-photos", async (route) => {
    removals.push(route.request().postDataJSON());
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({}) });
  });

  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(`http://127.0.0.1:4173/${sessionFor(user)}`, { waitUntil: "domcontentloaded" });
  await page.getByRole("banner").getByRole("button", { name: /Post an ad/ }).click();
  const form = page.locator(".modal form");
  await form.locator('input[name="title"]').fill("Upload failure listing");
  await form.locator('input[name="price"]').fill("300");
  await form.locator('select[name="subcategory"]').selectOption("Mobile phone");
  await form.locator("input.listing-photo-input").setInputFiles([makeFile("first.png"), makeFile("second.png")]);
  await form.locator('button[type="submit"]').click();

  await expect(page.locator(".toast")).toContainText("Could not save your ad. Please try again.");
  expect(uploads).toHaveLength(2);
  expect(listingInsertCount).toBe(0);
  expect(removals).toHaveLength(1);
  expect(removals[0].prefixes).toEqual([uploads[0]]);
  expect(uploads[0]).toMatch(new RegExp(`^${user.id}/`));
});
