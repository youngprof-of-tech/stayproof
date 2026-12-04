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

async function account(name) {
  const email = `${randomUUID()}@example.com`;
  const auth = await signupAndVerify({
    name,
    email,
    password: `OwnerUi!${randomUUID()}a9`,
  });
  return { cookie: auth.cookie, email };
}
const owner = await account("Owner Access Manager");
const viewer = await account("Property Owner Viewer");
const organization = await request("/api/organizations", 201, {
  cookie: owner.cookie,
  data: {
    name: "Owner Viewer QA Shortlets",
    businessType: "Shortlet Operator",
    country: "NG",
    currency: "NGN",
  },
});
const org = organization.body.id;
const route = (suffix) => `/api/organizations/${org}/${suffix}`;
const location = await request(route("portfolio/locations"), 201, {
  cookie: owner.cookie,
  key: randomUUID(),
  data: {
    name: "Lekki Owner QA",
    country: "NG",
    timezone: "Africa/Lagos",
  },
});
const unit = await request(route("portfolio/units"), 201, {
  cookie: owner.cookie,
  key: randomUUID(),
  data: {
    locationId: location.body.id,
    buildingId: null,
    name: "Ocean View Apartment",
    apartmentType: "two_bedrooms",
    bedroomCount: 2,
    bathroomCount: 2,
  },
});
await request(route("inventory"), 201, {
  cookie: owner.cookie,
  key: randomUUID(),
  data: {
    kind: "asset",
    name: "Living Room Television",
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
await request(route("owner-viewer/grants"), 201, {
  cookie: owner.cookie,
  data: { email: viewer.email, unitIds: [unit.body.id] },
});

await mkdir("docs/qa", { recursive: true });
const browser = await chromium.launch({
  executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe",
  headless: true,
});
const [cookieName, cookieValue] = viewer.cookie.split("=");
for (const [width, height] of [
  [390, 844],
  [1440, 900],
]) {
  const context = await browser.newContext({ viewport: { width, height } });
  await context.addCookies([
    { name: cookieName, value: cookieValue, url: origin },
  ]);
  const page = await context.newPage();
  page.setDefaultTimeout(7_000);
  await page.goto(`${origin}/?organization=${org}`, {
    waitUntil: "domcontentloaded",
  });
  await page
    .getByRole("heading", { name: "How your properties are being managed" })
    .waitFor();
  await page.getByText("Ocean View Apartment", { exact: true }).waitFor();
  assert.equal(
    await page.getByRole("button", { name: "Properties", exact: true }).count(),
    0,
  );
  assert.equal(
    await page
      .getByRole("button", { name: "Maintenance", exact: true })
      .count(),
    0,
  );
  const overflow = await page.evaluate(
    () =>
      document.documentElement.scrollWidth -
      document.documentElement.clientWidth,
  );
  assert.ok(overflow <= 1, `${width}px owner view overflowed by ${overflow}px`);
  await page.screenshot({
    path: `docs/qa/phase5c-owner-overview-${width}.png`,
    fullPage: true,
  });
  await page.getByRole("button", { name: /Ocean View Apartment/ }).click();
  await page.getByRole("heading", { name: "Ocean View Apartment" }).waitFor();
  await page.getByText("Living Room Television", { exact: true }).waitFor();
  await page.getByText("Read only", { exact: true }).waitFor();
  const detailOverflow = await page.evaluate(
    () =>
      document.documentElement.scrollWidth -
      document.documentElement.clientWidth,
  );
  assert.ok(
    detailOverflow <= 1,
    `${width}px owner detail overflowed by ${detailOverflow}px`,
  );
  await page.screenshot({
    path: `docs/qa/phase5c-owner-property-${width}.png`,
    fullPage: true,
  });
  await page.reload({ waitUntil: "domcontentloaded" });
  await page
    .getByRole("heading", { name: "How your properties are being managed" })
    .waitFor();
  await context.close();
}
await browser.close();
console.log(
  "Phase 5C Owner Viewer passed at 390px and 1440px without overflow.",
);
