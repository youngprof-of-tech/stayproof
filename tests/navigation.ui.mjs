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
  name: "Navigation QA Manager",
  email: `${randomUUID()}@example.com`,
  password: `Nav!${randomUUID()}a9`,
});
const organization = await request("/api/organizations", 201, {
  cookie: auth.cookie,
  data: {
    name: "Navigation QA Shortlets",
    businessType: "Shortlet Operator",
    country: "NG",
    currency: "NGN",
  },
});

await mkdir("docs/qa", { recursive: true });
const browser = await chromium.launch({
  executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe",
  headless: true,
});
const [cookieName, cookieValue] = auth.cookie.split("=");
const viewports = [320, 360, 375, 390, 430, 768, 1024, 1440];

for (const width of viewports) {
  const height = width <= 430 ? 844 : width <= 768 ? 900 : 960;
  const context = await browser.newContext({ viewport: { width, height } });
  await context.addCookies([
    { name: cookieName, value: cookieValue, url: origin },
  ]);
  const page = await context.newPage();
  await page.goto(`${origin}/?organization=${organization.body.id}`, {
    waitUntil: "domcontentloaded",
  });
  await page.getByRole("button", { name: "Overview", exact: true }).waitFor();
  const overflow = await page.evaluate(
    () =>
      document.documentElement.scrollWidth -
      document.documentElement.clientWidth,
  );
  assert.ok(overflow <= 1, `${width}px page overflowed by ${overflow}px`);

  const more = page.getByRole("button", { name: "More", exact: true });
  if (width <= 700) {
    const visibleLabels = [
      "Overview",
      "Properties",
      "Stays",
      "Cleaning",
      "More",
    ];
    for (const label of visibleLabels)
      assert.equal(
        await page
          .getByRole("button", { name: label, exact: true })
          .isVisible(),
        true,
        `${label} should be visible at ${width}px`,
      );
    for (const label of ["Inventory", "Maintenance", "Owner access", "Team"])
      assert.equal(
        await page
          .locator(".dashboard-sidebar nav")
          .getByRole("button", { name: label, exact: true })
          .isVisible(),
        false,
        `${label} should move into More at ${width}px`,
      );

    const boxes = [];
    for (const label of visibleLabels) {
      const box = await page
        .getByRole("button", { name: label, exact: true })
        .boundingBox();
      assert.ok(box && box.width >= 44 && box.height >= 44);
      boxes.push(box);
    }
    for (let index = 1; index < boxes.length; index += 1)
      assert.ok(
        boxes[index - 1].x + boxes[index - 1].width <= boxes[index].x + 1,
        `mobile navigation items overlap at ${width}px`,
      );

    await more.click();
    const dialog = page.getByRole("dialog", { name: "More destinations" });
    await dialog.waitFor();
    assert.equal(await more.getAttribute("aria-expanded"), "true");
    await page.keyboard.press("Escape");
    await dialog.waitFor({ state: "hidden" });
    assert.equal(await more.getAttribute("aria-expanded"), "false");
    assert.equal(
      await more.evaluate((element) => element === document.activeElement),
      true,
    );

    await more.click();
    await dialog.getByRole("button", { name: /Inventory Assets/ }).click();
    await dialog.waitFor({ state: "hidden" });
    assert.equal(await more.getAttribute("aria-current"), "page");

    await more.click();
    await page
      .locator(".mobile-more-backdrop")
      .click({ position: { x: 4, y: 4 } });
    await dialog.waitFor({ state: "hidden" });
  } else {
    assert.equal(await more.isVisible(), false);
    for (const label of [
      "Overview",
      "Properties",
      "Inventory",
      "Stays & Issues",
      "Cleaning",
      "Maintenance",
      "Owner access",
      "Team",
    ])
      assert.equal(
        await page
          .getByRole("button", { name: label, exact: true })
          .isVisible(),
        true,
        `${label} should remain available at ${width}px`,
      );
  }

  await page.screenshot({
    path: `docs/qa/navigation-${width}.png`,
    fullPage: true,
  });
  await context.close();
}

await browser.close();
console.log(`Navigation QA passed at ${viewports.join(", ")}px.`);
