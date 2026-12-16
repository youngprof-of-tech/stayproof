import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { chromium } from "playwright-core";

const origin = process.env.STAYPROOF_TEST_ORIGIN ?? "http://127.0.0.1:5173";
const account = {
  name: "Fast Path Browser Owner",
  email: `${randomUUID()}@example.com`,
  password: `Fast-browser-${randomUUID()}`,
};

const browser = await chromium.launch({
  executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe",
  headless: true,
});
try {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
  });
  const page = await context.newPage();
  page.setDefaultTimeout(20_000);
  await page.goto(origin, { waitUntil: "domcontentloaded" });
  await page.getByRole("button", { name: "Create an account" }).click();
  await page.getByLabel("Full name").fill(account.name);
  await page.getByLabel("Email address").fill(account.email);
  await page.locator('input[name="password"]').fill(account.password);
  await page.getByRole("button", { name: "Create account" }).click();

  await page
    .getByRole("heading", { name: "Create a business organization" })
    .waitFor();
  assert.equal(
    await page.getByRole("heading", { name: "Check your email" }).count(),
    0,
    "fast-path registration must not show the verification gate",
  );
  const session = await page.request.get(`${origin}/api/auth/get-session`);
  assert.equal(session.status(), 200);
  assert.equal((await session.json()).user.emailVerified, true);

  await page.getByLabel("Business name").fill("Fast Path Browser Stays");
  await page.getByRole("button", { name: "Create organization" }).click();
  await page.getByText("Operational overview").waitFor();
  await page.locator(".account-menu summary").click();
  await page.getByRole("button", { name: "Log out" }).click();
  await page.getByRole("heading", { name: "Welcome back" }).waitFor();
  await page.getByLabel("Email address").fill(account.email);
  await page.getByLabel("Password", { exact: true }).fill(account.password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.getByText("Operational overview").waitFor();
  assert.equal(
    await page
      .locator("html")
      .evaluate((node) => node.scrollWidth === node.clientWidth),
    true,
  );
  await context.close();
} finally {
  await browser.close();
}

console.log(
  "Local fast-path signup entered the dashboard; verified session, organization, logout and login passed.",
);
