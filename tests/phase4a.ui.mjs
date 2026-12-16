import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright-core";
import {
  apiRequest as request,
  origin,
  signupAndVerify,
} from "./auth.fixture.mjs";

const password = () => `A!${randomUUID()}z9`;
async function user(name) {
  const email = `${randomUUID()}@example.com`;
  const auth = await signupAndVerify({ name, email, password: password() });
  const session = await request("/api/auth/get-session", 200, {
    cookie: auth.cookie,
  });
  return { ...auth, email, userId: session.body.user.id };
}
const path = (organizationId, suffix) =>
  `/api/organizations/${organizationId}/${suffix}`;

const manager = await user("Responsive Manager");
const cleaner = await user("Responsive Cleaner");
const organization = await request("/api/organizations", 201, {
  cookie: manager.cookie,
  data: {
    name: "Responsive Shortlets",
    businessType: "Shortlet Operator",
    country: "NG",
    currency: "NGN",
  },
});
const organizationId = organization.body.id;
const location = await request(
  path(organizationId, "portfolio/locations"),
  201,
  {
    cookie: manager.cookie,
    key: randomUUID(),
    data: { name: "Lekki", country: "NG", timezone: "Africa/Lagos" },
  },
);
const unit = await request(path(organizationId, "portfolio/units"), 201, {
  cookie: manager.cookie,
  key: randomUUID(),
  data: {
    locationId: location.body.id,
    buildingId: null,
    name: "Suite 4",
    apartmentType: "one_bedroom",
    bedroomCount: 1,
    bathroomCount: 1,
  },
});
await request(path(organizationId, "cleaners"), 201, {
  cookie: manager.cookie,
  data: { email: cleaner.email, locationIds: [location.body.id] },
});
const template = await request(
  path(organizationId, "checklist-templates"),
  201,
  {
    cookie: manager.cookie,
    data: {
      name: "Mobile turnover",
      scopeType: "apartment",
      items: [
        {
          stage: "before",
          itemType: "condition_check",
          label: "Inspect existing condition",
          required: true,
        },
        {
          stage: "during",
          itemType: "cleaning_action",
          label: "Clean floors and surfaces",
          required: true,
        },
        {
          stage: "after",
          itemType: "condition_check",
          label: "Confirm final condition",
          required: true,
        },
      ],
    },
  },
);
await request(path(organizationId, "cleaning-jobs"), 201, {
  cookie: manager.cookie,
  key: randomUUID(),
  data: {
    unitId: unit.body.id,
    templateId: template.body.id,
    assignedCleanerId: cleaner.userId,
    jobType: "turnover",
    scheduledAt: new Date(Date.now() + 3600000).toISOString(),
  },
});

await mkdir("docs/qa", { recursive: true });
const browser = await chromium.launch({
  executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe",
  headless: true,
});
const viewports = [
  { width: 360, height: 800 },
  { width: 390, height: 844 },
  { width: 768, height: 1024 },
  { width: 1024, height: 900 },
  { width: 1440, height: 900 },
];

for (const actor of [
  { name: "manager", account: manager },
  { name: "cleaner", account: cleaner },
]) {
  const [cookieName, cookieValue] = actor.account.cookie.split("=");
  for (const viewport of viewports) {
    const context = await browser.newContext({ viewport });
    await context.addCookies([
      { name: cookieName, value: cookieValue, url: origin },
    ]);
    const page = await context.newPage();
    await page.goto(`${origin}/?organization=${organizationId}`, {
      waitUntil: "networkidle",
    });
    await page.getByRole("button", { name: "Cleaning", exact: true }).click();
    await page
      .getByRole("heading", {
        name:
          actor.name === "cleaner"
            ? "My assigned work"
            : "Turnover accountability",
      })
      .waitFor();
    const overflow = await page.evaluate(
      () =>
        globalThis.document.documentElement.scrollWidth -
        globalThis.document.documentElement.clientWidth,
    );
    assert.ok(
      overflow <= 1,
      `${actor.name} ${viewport.width}px overflowed by ${overflow}px`,
    );
    await page.getByText("Suite 4", { exact: true }).first().waitFor();
    assert.ok((await page.getByText("Suite 4", { exact: true }).count()) >= 1);
    if (viewport.width === 390)
      await page.screenshot({
        path: `docs/qa/phase4a-${actor.name}-390.png`,
        fullPage: true,
      });
    await context.close();
  }
}

const [cleanerCookieName, cleanerCookieValue] = cleaner.cookie.split("=");
const offlineContext = await browser.newContext({
  viewport: { width: 390, height: 844 },
});
await offlineContext.addCookies([
  { name: cleanerCookieName, value: cleanerCookieValue, url: origin },
]);
let offlinePage = await offlineContext.newPage();
await offlinePage.goto(`${origin}/?organization=${organizationId}`, {
  waitUntil: "networkidle",
});
await offlinePage
  .getByRole("button", { name: "Cleaning", exact: true })
  .click();
await offlinePage
  .locator(".job-list > button")
  .filter({ hasText: "Suite 4" })
  .first()
  .click();
await offlinePage.locator(".job-detail").waitFor();
const start = offlinePage.getByRole("button", { name: "Start inspection" });
if (await start.count()) await start.click();
await offlinePage.getByText("Checklist progress").waitFor();
const cameraButton = offlinePage.getByRole("button", {
  name: "Scan with camera",
});
if (await cameraButton.count()) {
  await cameraButton.click();
  await offlinePage.getByText(/Camera unavailable or denied/).waitFor();
}
await offlinePage.waitForFunction(
  () => !globalThis.document.querySelector('input[type="checkbox"]')?.disabled,
);
await offlinePage.waitForFunction(() =>
  Boolean(globalThis.navigator.serviceWorker?.controller),
);
const restartPage = await offlineContext.newPage();
await restartPage.goto(`${origin}/`, { waitUntil: "domcontentloaded" });
let fieldApiRequests = 0;
await offlinePage.route("**/api/**", async (route) => {
  await new Promise((resolve) => globalThis.setTimeout(resolve, 150));
  await route.continue();
});
offlinePage.on("request", (request) => {
  if (request.url().includes("/api/")) fieldApiRequests += 1;
});
const draftStartedAt = Date.now();
await offlineContext.setOffline(true);
await offlinePage.waitForFunction(() => !globalThis.navigator.onLine);
await offlinePage
  .getByLabel("Condition for Inspect existing condition")
  .selectOption("fair");
const indexedRecordCount = (storeName) =>
  offlinePage.evaluate(
    (name) =>
      new Promise((resolve, reject) => {
        const request = globalThis.indexedDB.open("stayproof-field-v1");
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
          const db = request.result;
          const count = db.transaction(name).objectStore(name).count();
          count.onerror = () => reject(count.error);
          count.onsuccess = () => resolve(count.result);
        };
      }),
    storeName,
  );
await offlinePage.waitForFunction(
  () =>
    new Promise((resolve) => {
      const request = globalThis.indexedDB.open("stayproof-field-v1");
      request.onsuccess = () => {
        const count = request.result
          .transaction("drafts")
          .objectStore("drafts")
          .count();
        count.onsuccess = () => resolve(count.result > 0);
      };
    }),
);
await offlinePage
  .getByRole("button", { name: "Retry synchronization" })
  .waitFor();
assert.equal((await indexedRecordCount("drafts")) > 0, true);
assert.equal((await indexedRecordCount("queue")) > 0, true);
const draftSaveMs = Date.now() - draftStartedAt;
assert.equal(
  await restartPage.evaluate(
    () =>
      new Promise((resolve) => {
        const request = globalThis.indexedDB.open("stayproof-field-v1");
        request.onsuccess = () => {
          const count = request.result
            .transaction("drafts")
            .objectStore("drafts")
            .count();
          count.onsuccess = () => resolve(count.result > 0);
        };
      }),
  ),
  true,
);
await restartPage.close();
await offlinePage.close();
offlinePage = await offlineContext.newPage();
offlinePage.on("request", (request) => {
  if (request.url().includes("/api/")) fieldApiRequests += 1;
});
const offlineShellResponse = await offlinePage.goto(`${origin}/`, {
  waitUntil: "domcontentloaded",
});
assert.equal(offlineShellResponse?.status(), 200);
assert.match(await offlinePage.title(), /StayProof/);
assert.equal(await indexedRecordCount("drafts"), 1);
const recoveryStartedAt = Date.now();
await offlineContext.setOffline(false);
await offlinePage.waitForFunction(() => globalThis.navigator.onLine);
await offlinePage.reload({ waitUntil: "networkidle" });
await offlinePage
  .getByRole("button", { name: "Cleaning", exact: true })
  .click();
await offlinePage
  .locator(".job-list > button")
  .filter({ hasText: "Suite 4" })
  .first()
  .click();
await offlinePage.locator(".job-detail").waitFor();
await offlinePage
  .getByRole("button", { name: "Retry synchronization" })
  .click();
await offlinePage.getByText("Synchronized").waitFor();
const recoveryMs = Date.now() - recoveryStartedAt;
const storageEstimate = await offlinePage.evaluate(() =>
  globalThis.navigator.storage.estimate(),
);
await offlineContext.close();
await browser.close();
console.log(
  "Phase 4A manager and cleaner UI passed at 360, 390, 768, 1024 and 1440px; offline draft and retry passed.",
);
console.log(
  `Measured offline sample: draft persisted in ${draftSaveMs}ms; reconnect recovered in ${recoveryMs}ms; ${fieldApiRequests} API requests observed during edit/recovery; origin storage usage ${storageEstimate.usage ?? "unavailable"} bytes.`,
);
