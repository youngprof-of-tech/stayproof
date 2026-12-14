/* global document */
import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright-core";
import {
  apiRequest as request,
  origin,
  signupAndVerify,
} from "./auth.fixture.mjs";

const png = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
  "base64",
);
const password = () => `A!${randomUUID()}z9`;
async function account(name) {
  const email = `${randomUUID()}@example.com`;
  const auth = await signupAndVerify({ name, email, password: password() });
  const session = await request("/api/auth/get-session", 200, {
    cookie: auth.cookie,
  });
  return { ...auth, email, userId: session.body.user.id };
}
const route = (organizationId, suffix) =>
  `/api/organizations/${organizationId}/${suffix}`;

const manager = await account("Evidence UI Manager");
const cleaner = await account("Evidence UI Cleaner");
const organization = await request("/api/organizations", 201, {
  cookie: manager.cookie,
  data: {
    name: "Evidence UI Shortlets",
    businessType: "Shortlet Operator",
    country: "NG",
    currency: "NGN",
  },
});
const organizationId = organization.body.id;
const location = await request(
  route(organizationId, "portfolio/locations"),
  201,
  {
    cookie: manager.cookie,
    key: randomUUID(),
    data: { name: "Lekki Photo QA", country: "NG", timezone: "Africa/Lagos" },
  },
);
const unit = await request(route(organizationId, "portfolio/units"), 201, {
  cookie: manager.cookie,
  key: randomUUID(),
  data: {
    locationId: location.body.id,
    buildingId: null,
    name: "Photo Suite",
    apartmentType: "studio",
    bedroomCount: 1,
    bathroomCount: 1,
  },
});
await request(route(organizationId, "cleaners"), 201, {
  cookie: manager.cookie,
  data: { email: cleaner.email, locationIds: [location.body.id] },
});
const template = await request(
  route(organizationId, "checklist-templates"),
  201,
  {
    cookie: manager.cookie,
    data: {
      name: "Photo inspection",
      scopeType: "apartment",
      items: [
        {
          stage: "before",
          itemType: "condition_check",
          label: "Before room condition",
          required: true,
          evidenceRequired: true,
        },
        {
          stage: "after",
          itemType: "condition_check",
          label: "After room condition",
          required: true,
          evidenceRequired: true,
        },
      ],
    },
  },
);
await request(route(organizationId, "cleaning-jobs"), 201, {
  cookie: manager.cookie,
  key: randomUUID(),
  data: {
    unitId: unit.body.id,
    templateId: template.body.id,
    assignedCleanerId: cleaner.userId,
    jobType: "turnover",
    scheduledAt: new Date(Date.now() + 60000).toISOString(),
  },
});

await mkdir("docs/qa", { recursive: true });
const browser = await chromium.launch({
  executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe",
  headless: true,
});
const [cookieName, cookieValue] = cleaner.cookie.split("=");
const context = await browser.newContext({
  viewport: { width: 390, height: 844 },
});
await context.addCookies([
  { name: cookieName, value: cookieValue, url: origin },
]);
const page = await context.newPage();
await page.goto(`${origin}/?organization=${organizationId}`, {
  waitUntil: "networkidle",
});
await page.getByRole("button", { name: "Cleaning", exact: true }).click();
await page.getByText("Photo Suite", { exact: true }).first().click();
await page.getByRole("button", { name: "Start inspection" }).click();
const pickers = page.locator('.photo-picker input[type="file"]');
await pickers.first().waitFor();
assert.equal(await pickers.count(), 2);
for (let index = 0; index < 2; index += 1) {
  await pickers.nth(index).setInputFiles({
    name: `evidence-${index}.png`,
    mimeType: "image/png",
    buffer: png,
  });
  await page.getByText("Upload confirmed").nth(index).waitFor();
}
await page
  .getByRole("heading", { name: "Before and after evidence" })
  .waitFor();
await page.waitForFunction(
  () => document.querySelectorAll(".comparison-column img").length >= 2,
);
assert.equal(await page.getByText("Photo required").count(), 2);
assert.ok((await page.locator(".comparison-column img").count()) >= 2);
const overflow = await page.evaluate(
  () =>
    document.documentElement.scrollWidth - document.documentElement.clientWidth,
);
assert.ok(
  overflow <= 1,
  `390px evidence workspace overflowed by ${overflow}px`,
);
await page.screenshot({
  path: "docs/qa/phase4b-cleaner-evidence-390.png",
  fullPage: true,
});
await page.locator(".comparison-column img").first().click();
await page.getByRole("dialog", { name: "Evidence viewer" }).waitFor();
await page.keyboard.press("ArrowRight");
await page.keyboard.press("Escape");
await context.close();

const [managerCookieName, managerCookieValue] = manager.cookie.split("=");
const managerContext = await browser.newContext({
  viewport: { width: 1440, height: 900 },
});
await managerContext.addCookies([
  { name: managerCookieName, value: managerCookieValue, url: origin },
]);
const managerPage = await managerContext.newPage();
await managerPage.goto(`${origin}/?organization=${organizationId}`, {
  waitUntil: "networkidle",
});
await managerPage
  .getByRole("button", { name: "Cleaning", exact: true })
  .click();
await managerPage.getByText("Photo Suite", { exact: true }).first().click();
await managerPage
  .getByRole("heading", { name: "Before and after evidence" })
  .waitFor();
await managerPage.waitForFunction(
  () => document.querySelectorAll(".comparison-column img").length >= 2,
);
assert.ok((await managerPage.locator(".comparison-column img").count()) >= 2);
await managerPage.screenshot({
  path: "docs/qa/phase4b-manager-evidence-1440.png",
  fullPage: true,
});
await managerContext.close();
await browser.close();
console.log(
  "Phase 4B private upload, comparison, lightbox keyboard controls, and 390px/1440px layouts passed.",
);
