import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { chromium } from "playwright-core";
import { signupAndVerify } from "./auth.fixture.mjs";

const baseURL = process.env.STAYPROOF_TEST_ORIGIN ?? "http://127.0.0.1:8788";
const browser = await chromium.launch({
  executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe",
  headless: true,
});

try {
  await Promise.all(
    [
      [360, 800],
      [390, 844],
      [430, 900],
      [768, 1024],
      [1024, 900],
      [1440, 900],
    ].map(async ([width, height]) => {
      const context = await browser.newContext({ viewport: { width, height } });
      const page = await context.newPage();
      await page.goto(baseURL, { waitUntil: "domcontentloaded" });
      assert.equal(
        await page
          .locator("html")
          .evaluate((node) => node.scrollWidth === node.clientWidth),
        true,
        `horizontal overflow at ${width}px`,
      );
      const heading = page.getByRole("heading", { name: "Welcome back" });
      await heading.waitFor({ state: "visible", timeout: 10_000 });
      assert.equal(
        await heading.isVisible(),
        true,
        `sign-in heading at ${width}px`,
      );
      assert.equal(await page.getByLabel("Email address").isVisible(), true);
      assert.equal(
        await page.getByLabel("Password", { exact: true }).isVisible(),
        true,
      );
      assert.equal(
        await page.getByRole("link", { name: "Verify" }).getAttribute("href"),
        "#verify",
      );
      assert.equal(
        await page
          .getByRole("link", { name: "Guard Lite" })
          .getAttribute("href"),
        "#guard-lite",
      );
      if (width === 1440)
        await page.screenshot({ path: "docs/qa/auth-desktop-1440x900.png" });
      if (width === 390)
        await page.screenshot({ path: "docs/qa/auth-mobile-390x844.png" });
      await context.close();
    }),
  );

  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
  });
  const page = await context.newPage();
  await page.goto(baseURL, { waitUntil: "domcontentloaded" });
  await page.getByRole("button", { name: "Create an account" }).click();
  assert.equal(
    await page
      .getByRole("heading", { name: "Create your account" })
      .isVisible(),
    true,
  );
  assert.equal(await page.getByLabel("Full name").isVisible(), true);
  await page.locator('input[name="password"]').fill("visible password");
  await page.getByRole("button", { name: "Show password" }).click();
  assert.equal(
    await page.locator('input[name="password"]').getAttribute("type"),
    "text",
  );
  await page.keyboard.press("Tab");
  assert.equal(await page.locator(":focus").count(), 1);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.getByRole("button", { name: "Resend verification" }).click();
  assert.equal(
    await page.getByRole("heading", { name: "Check your email" }).isVisible(),
    true,
  );
  assert.equal(await page.getByLabel("Email address").isVisible(), true);
  await context.close();

  const dashboardContext = await browser.newContext({
    viewport: { width: 1440, height: 900 },
  });
  const setupPage = await dashboardContext.newPage();
  const dashboardAccount = {
    name: "Phase 3A QA Owner",
    email: `${randomUUID()}@example.com`,
    password: `Qa-${randomUUID()}`,
  };
  await signupAndVerify(dashboardAccount);
  await setupPage.goto(baseURL, { waitUntil: "domcontentloaded" });
  await setupPage.getByLabel("Email address").fill(dashboardAccount.email);
  await setupPage
    .getByLabel("Password", { exact: true })
    .fill(dashboardAccount.password);
  await setupPage.getByRole("button", { name: "Sign in", exact: true }).click();
  await setupPage
    .getByRole("heading", { name: "Create a business organization" })
    .waitFor();
  await setupPage.getByLabel("Business name").fill("Phase 3A QA Stays");
  await setupPage.getByRole("button", { name: "Create organization" }).click();
  const openProperties = setupPage.getByRole("button", {
    name: "Open Properties",
  });
  if (await openProperties.isVisible({ timeout: 5_000 }).catch(() => false))
    await openProperties.click();
  else
    await setupPage
      .getByRole("button", { name: "Properties", exact: true })
      .click();
  await setupPage.getByText("Portfolio overview").waitFor();
  const organizationId = new URL(setupPage.url()).searchParams.get(
    "organization",
  );
  assert.ok(organizationId);
  await setupPage.evaluate(async (organization) => {
    async function create(kind, data) {
      const response = await fetch(
        `/api/organizations/${organization}/portfolio/${kind}`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Idempotency-Key": globalThis.crypto.randomUUID(),
          },
          body: JSON.stringify(data),
        },
      );
      if (!response.ok) throw new Error(`Could not seed ${kind}`);
      return response.json();
    }
    const location = await create("locations", {
      name: "Lekki Phase 1",
      city: "Lagos",
      state: "Lagos",
      country: "NG",
      timezone: "Africa/Lagos",
    });
    const building = await create("buildings", {
      locationId: location.id,
      name: "Building A",
      description: "Primary apartment block",
    });
    const unit = await create("units", {
      locationId: location.id,
      buildingId: building.id,
      name: "Flat 102",
      apartmentType: "two_bedrooms",
      bedroomCount: 2,
      bathroomCount: 2,
    });
    await create("rooms", {
      unitId: unit.id,
      name: "Living Room",
      zoneType: "living_area",
    });
    await create("shared-areas", {
      locationId: location.id,
      buildingId: building.id,
      name: "Shared corridor",
      areaType: "corridor",
    });
  }, organizationId);
  await setupPage.reload({ waitUntil: "domcontentloaded" });
  const storageState = await dashboardContext.storageState();
  await dashboardContext.close();

  const dashboardViewportChecks = [
    [360, 800],
    [390, 844],
    [768, 1024],
    [1024, 900],
    [1440, 900],
  ].map(async ([width, height]) => {
    const context = await browser.newContext({
      viewport: { width, height },
      storageState,
    });
    const page = await context.newPage();
    await page.goto(
      `${baseURL}/?organization=${encodeURIComponent(organizationId)}`,
      { waitUntil: "domcontentloaded" },
    );
    await page.getByRole("button", { name: "Properties", exact: true }).click();
    await page.getByText("Portfolio overview").waitFor();
    assert.equal(
      await page
        .locator("html")
        .evaluate((node) => node.scrollWidth === node.clientWidth),
      true,
      `dashboard horizontal overflow at ${width}px`,
    );
    const locationButton = page.getByRole("button", {
      name: /Lekki Phase 1/,
    });
    await locationButton.waitFor();
    assert.equal(await locationButton.isVisible(), true);
    assert.equal(
      await page
        .locator(".portfolio-metrics article")
        .filter({ hasText: "Apartments" })
        .getByText("1", { exact: true })
        .count(),
      1,
    );
    if (width === 360) {
      await page.locator(".account-menu summary").click();
      const menuBounds = await page
        .locator(".account-menu > div")
        .boundingBox();
      assert.ok(menuBounds, "mobile account menu should be visible");
      assert.ok(
        menuBounds.x >= 0,
        "mobile account menu starts inside viewport",
      );
      assert.ok(
        menuBounds.x + menuBounds.width <= width,
        "mobile account menu ends inside viewport",
      );
      assert.equal(
        await page.getByRole("button", { name: "Log out" }).isVisible(),
        true,
      );
      await page.screenshot({
        path: "docs/qa/phase3a-mobile-account-menu-360.png",
      });
      await page.locator(".account-menu summary").click();
    }
    await page.screenshot({
      path: `docs/qa/phase3a-dashboard-${width}.png`,
      fullPage: true,
    });
    await context.close();
  });

  const interactionCheck = (async () => {
    const interactionContext = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      storageState,
    });
    const interactionPage = await interactionContext.newPage();
    await interactionPage.goto(
      `${baseURL}/?organization=${encodeURIComponent(organizationId)}`,
      { waitUntil: "domcontentloaded" },
    );
    await interactionPage
      .getByRole("button", { name: "Properties", exact: true })
      .click();
    await interactionPage
      .getByRole("button", { name: /Lekki Phase 1/ })
      .click();
    await interactionPage
      .getByRole("button", { name: "Edit location" })
      .click();
    const dialog = interactionPage.getByRole("dialog", {
      name: "Edit location",
    });
    await dialog.waitFor();
    assert.equal(await dialog.getByLabel("Name").inputValue(), "Lekki Phase 1");
    await interactionPage.screenshot({
      path: "docs/qa/phase3a-edit-location-1440.png",
    });
    await interactionPage.keyboard.press("Escape");
    await dialog.waitFor({ state: "hidden" });
    await interactionPage
      .getByRole("button", { name: "Edit Building A" })
      .click();
    await interactionPage
      .getByRole("dialog", { name: "Edit building" })
      .waitFor();
    await interactionPage.keyboard.press("Escape");
    await interactionPage
      .getByRole("button", { name: "Edit Shared corridor" })
      .click();
    await interactionPage
      .getByRole("dialog", { name: "Edit shared area" })
      .waitFor();
    await interactionPage.keyboard.press("Escape");
    await interactionPage.getByRole("button", { name: /Flat 102/ }).click();
    await interactionPage
      .getByRole("button", { name: "Edit apartment details" })
      .click();
    assert.equal(
      await interactionPage.getByLabel("Apartment name").inputValue(),
      "Flat 102",
    );
    await interactionPage
      .getByRole("button", { name: "Edit Living Room" })
      .click();
    await interactionPage.getByRole("dialog", { name: "Edit room" }).waitFor();
    await interactionPage.keyboard.press("Escape");
    await interactionContext.close();
  })();
  await Promise.all([...dashboardViewportChecks, interactionCheck]);
} finally {
  await browser.close();
}

console.log(
  "Auth and authenticated dashboard QA passed at 360, 390, 768, 1024, and 1440px.",
);
