/* global document */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright-core";
import {
  apiRequest as request,
  capturedEmail,
  origin,
  signupAndVerify,
} from "./auth.fixture.mjs";

const auth = await signupAndVerify({
  name: "Team UI Manager",
  email: `${randomUUID()}@example.com`,
  password: `Team!${randomUUID()}a9`,
});
const organization = await request("/api/organizations", 201, {
  cookie: auth.cookie,
  data: {
    name: "Team UI Shortlets",
    businessType: "Shortlet Operator",
    country: "NG",
    currency: "NGN",
  },
});
const location = await request(
  `/api/organizations/${organization.body.id}/portfolio/locations`,
  201,
  {
    cookie: auth.cookie,
    key: randomUUID(),
    data: {
      name: "Lekki team site",
      country: "NG",
      timezone: "Africa/Lagos",
    },
  },
);
await request(
  `/api/organizations/${organization.body.id}/portfolio/units`,
  201,
  {
    cookie: auth.cookie,
    key: randomUUID(),
    data: {
      locationId: location.body.id,
      buildingId: null,
      name: "Team test apartment",
      apartmentType: "studio",
      bedroomCount: 1,
      bathroomCount: 1,
    },
  },
);
const cleanerEmail = `${randomUUID()}@example.com`;
const cleaner = await signupAndVerify({
  name: "Team UI Cleaner",
  email: cleanerEmail,
  password: `Team!${randomUUID()}a9`,
});
await request(
  `/api/organizations/${organization.body.id}/team-invitations`,
  201,
  {
    cookie: auth.cookie,
    data: {
      email: cleanerEmail,
      role: "cleaner",
      locationIds: [location.body.id],
      unitIds: [],
    },
  },
);
const invitationUrl = new URL(
  await capturedEmail(cleanerEmail, "team-invitation"),
);
await request("/api/team-invitations/accept", 200, {
  cookie: cleaner.cookie,
  data: { token: invitationUrl.searchParams.get("invitation") },
});

await mkdir("docs/qa", { recursive: true });
const browser = await chromium.launch({
  executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe",
  headless: true,
});
const [cookieName, cookieValue] = auth.cookie.split("=");
const viewports = [320, 360, 375, 390, 430, 768, 1024, 1440];

for (const width of viewports) {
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
  await page.getByRole("button", { name: "Overview", exact: true }).waitFor();
  if (width <= 700) {
    await page.getByRole("button", { name: "More", exact: true }).click();
    await page
      .getByRole("dialog", { name: "More destinations" })
      .getByRole("button", { name: /Team & Invitations/ })
      .click();
  } else {
    await page.getByRole("button", { name: "Team", exact: true }).click();
  }
  await page.getByRole("heading", { name: /Individual access/ }).waitFor();
  await page.getByRole("heading", { name: "Invite a team member" }).waitFor();
  await page.getByText("Lekki team site", { exact: true }).waitFor();
  await page.getByRole("button", { name: /Change access/ }).waitFor();
  await page.getByRole("button", { name: /Deactivate/ }).waitFor();
  const overflow = await page.evaluate(
    () =>
      document.documentElement.scrollWidth -
      document.documentElement.clientWidth,
  );
  assert.ok(overflow <= 1, `${width}px Team page overflowed by ${overflow}px`);
  const box = await page
    .locator(".team-invite-card .input-wrap")
    .first()
    .boundingBox();
  assert.ok(box && box.width >= 160 && box.height >= 44);
  await page.screenshot({
    path: `docs/qa/phase6a-team-${width}.png`,
    fullPage: true,
  });
  await context.close();
}

await browser.close();
console.log(`Phase 6A Team UI passed at ${viewports.join(", ")}px.`);
