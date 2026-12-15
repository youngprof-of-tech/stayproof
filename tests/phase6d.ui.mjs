/* global document */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { chromium } from "playwright-core";
import {
  apiRequest as request,
  origin,
  signupAndVerify,
} from "./auth.fixture.mjs";

const auth = await signupAndVerify({
  name: "Responsible Stay UI Manager",
  email: `${randomUUID()}@example.com`,
  password: `ResponsibleUI!9-${randomUUID()}`,
});
const organization = await request("/api/organizations", 201, {
  cookie: auth.cookie,
  data: {
    name: "Responsible Stay UI Pilot",
    businessType: "Shortlet Operator",
    country: "NG",
    currency: "NGN",
  },
});
const browser = await chromium.launch({
  executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe",
  headless: true,
});
const [cookieName, cookieValue] = auth.cookie.split("=");
for (const width of [320, 360, 390, 430, 768, 1024, 1440]) {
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
  if (width <= 760) {
    await page.getByRole("button", { name: "More" }).click();
    await page.getByRole("button", { name: /Responsible Stay/ }).click();
  } else {
    await page.getByRole("button", { name: "Responsible Stay" }).click();
  }
  await page
    .getByRole("heading", { name: "Responsible Stay", exact: true })
    .waitFor();
  await page.getByText("Disabled by default").waitFor();
  const overflow = await page.evaluate(
    () =>
      document.documentElement.scrollWidth -
      document.documentElement.clientWidth,
  );
  assert.ok(
    overflow <= 1,
    `${width}px Responsible Stay overflowed by ${overflow}px`,
  );
  assert.equal(await page.getByText(/verified savings/i).count(), 0);
  const save = page.getByRole("button", { name: "Save new rules version" });
  const box = await save.boundingBox();
  assert.ok(box && box.height >= 44, `${width}px save target is too small`);
  await context.close();
}
await browser.close();
console.log("Phase 6D UI passed at 320, 360, 390, 430, 768, 1024 and 1440px.");
