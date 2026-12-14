/* global document */
import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { chromium } from "playwright-core";
import {
  apiRequest as request,
  origin,
  signupAndVerify,
} from "./auth.fixture.mjs";

const auth = await signupAndVerify({
  name: "Report UI Manager",
  email: `${randomUUID()}@example.com`,
  password: `Report!${randomUUID()}a9`,
});
const organization = await request("/api/organizations", 201, {
  cookie: auth.cookie,
  data: {
    name: "Report UI Shortlets",
    businessType: "Shortlet Operator",
    country: "NG",
    currency: "NGN",
  },
});
const base = `/api/organizations/${organization.body.id}`;
const location = await request(`${base}/portfolio/locations`, 201, {
  cookie: auth.cookie,
  key: randomUUID(),
  data: { name: "Lekki report site", country: "NG", timezone: "Africa/Lagos" },
});
const unit = await request(`${base}/portfolio/units`, 201, {
  cookie: auth.cookie,
  key: randomUUID(),
  data: {
    locationId: location.body.id,
    buildingId: null,
    name: "Report test apartment",
    apartmentType: "studio",
    bedroomCount: 1,
    bathroomCount: 1,
  },
});
const cleaner = await signupAndVerify({
  name: "Report UI Cleaner",
  email: `${randomUUID()}@example.com`,
  password: `Report!${randomUUID()}a9`,
});
const cleanerSession = await request("/api/auth/get-session", 200, {
  cookie: cleaner.cookie,
});
await request(`${base}/cleaners`, 201, {
  cookie: auth.cookie,
  data: {
    email: cleanerSession.body.user.email,
    locationIds: [location.body.id],
  },
});
const template = await request(`${base}/checklist-templates`, 201, {
  cookie: auth.cookie,
  data: {
    name: "Report UI turnover",
    scopeType: "apartment",
    items: [
      {
        stage: "before",
        itemType: "condition_check",
        label: "Arrival condition",
        required: true,
        evidenceRequired: false,
      },
    ],
  },
});
const job = await request(`${base}/cleaning-jobs`, 201, {
  cookie: auth.cookie,
  key: randomUUID(),
  data: {
    unitId: unit.body.id,
    templateId: template.body.id,
    assignedCleanerId: cleanerSession.body.user.id,
    jobType: "turnover",
    scheduledAt: new Date(Date.now() + 60_000).toISOString(),
  },
});
const generated = await request(`${base}/reports`, 201, {
  cookie: auth.cookie,
  data: {
    reportType: "cleaning",
    sourceId: job.body.id,
    idempotencyKey: randomUUID(),
  },
});

await mkdir("docs/qa", { recursive: true });
const sample = await fetch(
  `${origin}${base}/reports/${generated.body.id}/download`,
  { headers: { Cookie: auth.cookie, Origin: origin } },
);
assert.equal(sample.status, 200);
await writeFile(
  "docs/qa/phase6b-sample-cleaning-report.pdf",
  Buffer.from(await sample.arrayBuffer()),
);
const browser = await chromium.launch({
  executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe",
  headless: true,
});
const [cookieName, cookieValue] = auth.cookie.split("=");
for (const width of [320, 360, 375, 390, 430, 768, 1024, 1440]) {
  const context = await browser.newContext({
    viewport: { width, height: width <= 430 ? 844 : 960 },
  });
  await context.addCookies([
    { name: cookieName, value: cookieValue, url: origin },
  ]);
  const page = await context.newPage();
  await page.goto(`${origin}/?organization=${organization.body.id}`, {
    waitUntil: "domcontentloaded",
  });
  await page.getByRole("heading", { name: "Secure PDF reports" }).waitFor();
  await page.getByRole("link", { name: "Download PDF" }).waitFor();
  const overflow = await page.evaluate(
    () =>
      document.documentElement.scrollWidth -
      document.documentElement.clientWidth,
  );
  assert.ok(
    overflow <= 1,
    `${width}px report panel overflowed by ${overflow}px`,
  );
  const button = await page
    .getByRole("button", { name: /Generate snapshot/ })
    .boundingBox();
  assert.ok(button && button.height >= 44);
  await page.screenshot({
    path: `docs/qa/phase6b-reports-${width}.png`,
    fullPage: true,
  });
  await context.close();
}
await browser.close();
console.log(
  "Phase 6B report UI passed at 320, 360, 375, 390, 430, 768, 1024 and 1440px.",
);
