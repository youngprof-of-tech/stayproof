import assert from "node:assert/strict";
import { chromium } from "playwright-core";

const baseURL = process.env.STAYPROOF_TEST_ORIGIN ?? "http://127.0.0.1:8788";
const browser = await chromium.launch({
  executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe",
  headless: true,
});

try {
  for (const [width, height] of [
    [360, 800],
    [390, 844],
    [430, 900],
    [768, 1024],
    [1024, 900],
    [1440, 900],
  ]) {
    const context = await browser.newContext({ viewport: { width, height } });
    const page = await context.newPage();
    await page.goto(baseURL, { waitUntil: "networkidle" });
    assert.equal(
      await page
        .locator("html")
        .evaluate((node) => node.scrollWidth === node.clientWidth),
      true,
      `horizontal overflow at ${width}px`,
    );
    const heading = page.getByRole("heading", { name: "Welcome back" });
    await heading.waitFor({ state: "visible", timeout: 10_000 });
    assert.equal(
      await heading.isVisible(),
      true,
      `sign-in heading at ${width}px`,
    );
    assert.equal(await page.getByLabel("Email address").isVisible(), true);
    assert.equal(
      await page.getByLabel("Password", { exact: true }).isVisible(),
      true,
    );
    assert.equal(
      await page.getByRole("link", { name: "Verify" }).getAttribute("href"),
      "#verify",
    );
    assert.equal(
      await page.getByRole("link", { name: "Guard Lite" }).getAttribute("href"),
      "#guard-lite",
    );
    if (width === 1440)
      await page.screenshot({ path: "docs/qa/auth-desktop-1440x900.png" });
    if (width === 390)
      await page.screenshot({ path: "docs/qa/auth-mobile-390x844.png" });
    await context.close();
  }

  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
  });
  const page = await context.newPage();
  await page.goto(baseURL, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Create an account" }).click();
  assert.equal(
    await page
      .getByRole("heading", { name: "Create your account" })
      .isVisible(),
    true,
  );
  assert.equal(await page.getByLabel("Full name").isVisible(), true);
  await page.getByLabel("Password", { exact: true }).fill("visible password");
  await page.getByRole("button", { name: "Show password" }).click();
  assert.equal(
    await page.getByLabel("Password", { exact: true }).getAttribute("type"),
    "text",
  );
  await page.keyboard.press("Tab");
  assert.equal(await page.locator(":focus").count(), 1);
  await context.close();
} finally {
  await browser.close();
}

console.log(
  "Responsive and interaction QA passed at 360, 390, 430, 768, 1024, and 1440px.",
);
