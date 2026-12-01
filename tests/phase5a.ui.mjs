/* global document */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright-core";
import {
  apiRequest as request,
  origin,
  signupAndVerify,
} from "./auth.fixture.mjs";

const auth = await signupAndVerify({
  name: "Overview UI Manager",
  email: `${randomUUID()}@example.com`,
  password: `Ui!${randomUUID()}a9`,
});
const organization = await request("/api/organizations", 201, {
  cookie: auth.cookie,
  data: {
    name: "Dashboard QA Shortlets",
    businessType: "Shortlet Operator",
    country: "NG",
    currency: "NGN",
  },
});
const org = organization.body.id;
const route = (suffix) => `/api/organizations/${org}/${suffix}`;
const location = await request(route("portfolio/locations"), 201, {
  cookie: auth.cookie,
  key: randomUUID(),
  data: { name: "Lekki QA", country: "NG", timezone: "Africa/Lagos" },
});
const unit = await request(route("portfolio/units"), 201, {
  cookie: auth.cookie,
  key: randomUUID(),
  data: {
    locationId: location.body.id,
    buildingId: null,
    name: "Dashboard Suite",
    apartmentType: "studio",
    bedroomCount: 1,
    bathroomCount: 1,
  },
});
await request(route("inventory"), 201, {
  cookie: auth.cookie,
  key: randomUUID(),
  data: {
    kind: "asset",
    name: "Dashboard Television",
    category: "Entertainment",
    quantity: 1,
    initialCondition: "Good",
    placement: {
      locationId: location.body.id,
      type: "unit",
      targetId: unit.body.id,
    },
  },
});
await request(route("stays"), 201, {
  cookie: auth.cookie,
  key: randomUUID(),
  data: {
    unitId: unit.body.id,
    expectedArrivalAt: new Date(Date.now() + 3_600_000).toISOString(),
    expectedCheckoutAt: new Date(Date.now() + 86_400_000).toISOString(),
  },
});

await mkdir("docs/qa", { recursive: true });
const browser = await chromium.launch({
  executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe",
  headless: true,
});
const [cookieName, cookieValue] = auth.cookie.split("=");
for (const [width, height] of [
  [390, 844],
  [1440, 900],
]) {
  const context = await browser.newContext({ viewport: { width, height } });
  await context.addCookies([
    { name: cookieName, value: cookieValue, url: origin },
  ]);
  const page = await context.newPage();
  page.setDefaultTimeout(5_000);
  await page.goto(`${origin}/?organization=${org}`, {
    waitUntil: "domcontentloaded",
  });
  await page
    .getByRole("heading", { name: "What needs your attention today?" })
    .waitFor();
  const apartmentCard = page.locator(".overview-card", {
    hasText: "Active apartments",
  });
  const inventoryCard = page.locator(".overview-card", {
    hasText: "Inventory records",
  });
  assert.match(await apartmentCard.innerText(), /1/);
  assert.match(await inventoryCard.innerText(), /1/);
  assert.equal(
    await page.getByText("Pre-check-in inspection required").isVisible(),
    true,
  );
  await page.getByLabel("Location").selectOption(location.body.id);
  await page.waitForTimeout(300);
  assert.equal(
    await page.getByLabel("Location").evaluate((element) => element.value),
    location.body.id,
  );
  const overflow = await page.evaluate(
    () =>
      document.documentElement.scrollWidth -
      document.documentElement.clientWidth,
  );
  assert.ok(overflow <= 1, `${width}px overview overflowed by ${overflow}px`);
  await page.screenshot({
    path: `docs/qa/phase5a-overview-${width}.png`,
    fullPage: true,
  });
  await inventoryCard.click();
  await page.getByRole("heading", { name: "Inventory", exact: true }).waitFor();
  await context.close();
}
await browser.close();
console.log("Phase 5A overview passed at 390px and 1440px without overflow.");
