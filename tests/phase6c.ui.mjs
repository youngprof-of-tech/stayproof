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
  name: "QR UI Manager",
  email: `${randomUUID()}@example.com`,
  password: `QrUI!${randomUUID()}a9`,
});
const organization = await request("/api/organizations", 201, {
  cookie: auth.cookie,
  data: {
    name: "QR UI Shortlets",
    businessType: "Shortlet Operator",
    country: "NG",
    currency: "NGN",
  },
});
const base = `/api/organizations/${organization.body.id}`;
const location = await request(`${base}/portfolio/locations`, 201, {
  cookie: auth.cookie,
  key: randomUUID(),
  data: { name: "QR UI Location", country: "NG", timezone: "Africa/Lagos" },
});
const unit = await request(`${base}/portfolio/units`, 201, {
  cookie: auth.cookie,
  key: randomUUID(),
  data: {
    locationId: location.body.id,
    buildingId: null,
    name: "QR UI Apartment",
    apartmentType: "studio",
    bedroomCount: 1,
    bathroomCount: 1,
  },
});
const asset = await request(`${base}/inventory`, 201, {
  cookie: auth.cookie,
  key: randomUUID(),
  data: {
    kind: "asset",
    name: "QR UI Television",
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
const label = await request(`${base}/qr/labels`, 201, {
  cookie: auth.cookie,
  data: { inventoryId: asset.body.id, idempotencyKey: randomUUID() },
});
await mkdir("docs/qa", { recursive: true });
const browser = await chromium.launch({
  executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe",
  headless: true,
});
const [cookieName, cookieValue] = auth.cookie.split("=");
for (const width of [320, 360, 375, 390, 430, 768, 1024, 1440]) {
  const context = await browser.newContext({
    viewport: { width, height: width <= 430 ? 844 : 960 },
    permissions: [],
  });
  await context.addCookies([
    { name: cookieName, value: cookieValue, url: origin },
  ]);
  const page = await context.newPage();
  await page.goto(`${origin}/?organization=${organization.body.id}`, {
    waitUntil: "domcontentloaded",
  });
  await page
    .getByRole("button", { name: /Inventory/ })
    .first()
    .click();
  await page.getByRole("button", { name: /QR UI Television/ }).click();
  await page.getByRole("heading", { name: "QR asset label" }).waitFor();
  const overflow = await page.evaluate(
    () =>
      document.documentElement.scrollWidth -
      document.documentElement.clientWidth,
  );
  assert.ok(overflow <= 1, `${width}px QR detail overflowed by ${overflow}px`);
  const scan = page.getByRole("button", { name: "Scan with camera" });
  const box = await scan.boundingBox();
  assert.ok(box && box.height >= 44);
  if (width === 390) {
    await scan.click();
    await page
      .getByText(/Camera access is unavailable|Camera unavailable or denied/)
      .waitFor();
    await page
      .getByLabel("Scan result or manual QR payload")
      .fill(label.body.printablePayload);
    await page.getByRole("button", { name: "Identify asset" }).click();
    await page.getByText(/Asset identified/).waitFor();
  }
  await page.screenshot({
    path: `docs/qa/phase6c-asset-qr-${width}.png`,
    fullPage: true,
  });
  await context.close();
}
await browser.close();
console.log(
  "Phase 6C QR UI passed at 320, 360, 375, 390, 430, 768, 1024 and 1440px.",
);
