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
  name: "Maintenance UI Manager",
  email: `${randomUUID()}@example.com`,
  password: `Ui!${randomUUID()}a9`,
});
const org = (
  await request("/api/organizations", 201, {
    cookie: auth.cookie,
    data: {
      name: "Maintenance QA Shortlets",
      businessType: "Shortlet Operator",
      country: "NG",
      currency: "NGN",
    },
  })
).body.id;
const route = (suffix) => `/api/organizations/${org}/${suffix}`;
const location = await request(route("portfolio/locations"), 201, {
  cookie: auth.cookie,
  key: randomUUID(),
  data: {
    name: "Lekki Maintenance QA",
    country: "NG",
    timezone: "Africa/Lagos",
  },
});
const unit = await request(route("portfolio/units"), 201, {
  cookie: auth.cookie,
  key: randomUUID(),
  data: {
    locationId: location.body.id,
    buildingId: null,
    name: "Maintenance Suite",
    apartmentType: "studio",
    bedroomCount: 1,
    bathroomCount: 1,
  },
});
const item = await request(route("inventory"), 201, {
  cookie: auth.cookie,
  key: randomUUID(),
  data: {
    kind: "asset",
    name: "QA Television",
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
await request(route("maintenance-jobs"), 201, {
  cookie: auth.cookie,
  key: randomUUID(),
  data: {
    inventoryId: item.body.id,
    priority: "high",
    description: "Screen does not power on.",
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
  await page.goto(`${origin}/?organization=${org}`, {
    waitUntil: "domcontentloaded",
  });
  if (width <= 700) {
    await page.getByRole("button", { name: "More", exact: true }).click();
    await page
      .getByRole("dialog", { name: "More destinations" })
      .getByRole("button", { name: /Maintenance Faults/ })
      .click();
  } else {
    await page
      .getByRole("button", { name: "Maintenance", exact: true })
      .click();
  }
  await page
    .getByRole("heading", { name: "Asset and facility repairs" })
    .waitFor();
  await page
    .locator('select[name="inventoryId"] option')
    .filter({ hasText: "QA Television" })
    .first()
    .waitFor({ state: "attached" });
  assert.equal(
    await page.getByText("filter is not a function", { exact: false }).count(),
    0,
    "Maintenance must consume the paginated inventory response without a runtime error",
  );
  await page.getByText("QA Television", { exact: true }).waitFor();
  const overflow = await page.evaluate(
    () =>
      document.documentElement.scrollWidth -
      document.documentElement.clientWidth,
  );
  assert.ok(
    overflow <= 1,
    `${width}px maintenance overflowed by ${overflow}px`,
  );
  await page.screenshot({
    path: `docs/qa/phase5b-maintenance-${width}.png`,
    fullPage: true,
  });
  await context.close();
}
await browser.close();
console.log(
  "Phase 5B maintenance passed at 390px and 1440px without overflow.",
);
