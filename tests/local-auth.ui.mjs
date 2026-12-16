import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { chromium } from "playwright-core";

const origin = process.env.STAYPROOF_TEST_ORIGIN ?? "http://127.0.0.1:5173";
const account = {
  name: "Local Journey Owner",
  email: `${randomUUID()}@example.com`,
  password: `Original-${randomUUID()}`,
};
const replacement = `Replacement-${randomUUID()}`;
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
  await page.getByRole("heading", { name: "Check your email" }).waitFor();
  await page.getByRole("link", { name: "Open local email inbox" }).click();
  await page.getByRole("heading", { name: "StayProof inbox" }).waitFor();
  const html = await page.content();
  assert.equal(
    html.includes("/api/auth/verify-email"),
    false,
    "inbox list must not expose verification URLs",
  );
  assert.equal(
    html.includes("token="),
    false,
    "inbox list must not expose tokens",
  );
  const verification = page
    .locator("li")
    .filter({ hasText: account.email })
    .filter({ hasText: "Verify email" });
  await verification.getByRole("link", { name: "Open secure link" }).click();
  await page.getByRole("heading", { name: "Email verified" }).waitFor();
  await page.getByRole("button", { name: "Continue to sign in" }).click();
  await page.getByLabel("Email address").fill(account.email);
  await page.locator('input[name="password"]').fill(account.password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page
    .getByRole("heading", { name: "Create a business organization" })
    .waitFor();
  await page.getByLabel("Business name").fill("Local Reliability Stays");
  await page.getByRole("button", { name: "Create organization" }).click();
  await page.getByText("Operational overview").waitFor();
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.getByText("Operational overview").waitFor();
  await page.locator(".account-menu summary").click();
  await page.getByRole("button", { name: "Log out" }).click();
  await page.getByRole("heading", { name: "Welcome back" }).waitFor();
  const protectedResponse = await page.request.get(
    `${origin}/api/organizations`,
  );
  assert.equal(protectedResponse.status(), 401);
  await page.getByRole("button", { name: "Forgot password?" }).click();
  await page.getByLabel("Email address").fill(account.email);
  await page.getByRole("button", { name: "Send reset link" }).click();
  await page.getByRole("heading", { name: "Check your email" }).waitFor();
  await page.getByRole("link", { name: "Open local email inbox" }).click();
  const reset = page
    .locator("li")
    .filter({ hasText: account.email })
    .filter({ hasText: "Reset password" });
  await reset.getByRole("link", { name: "Open secure link" }).click();
  await page.getByRole("heading", { name: "Choose a new password" }).waitFor();
  await page.locator('input[name="password"]').fill(replacement);
  await page.getByRole("button", { name: "Update password" }).click();
  await page.getByRole("heading", { name: "Password updated" }).waitFor();
  await page.getByRole("button", { name: "Continue to sign in" }).click();
  await page.getByLabel("Email address").fill(account.email);
  await page.locator('input[name="password"]').fill(replacement);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.getByText("Operational overview").waitFor();
  assert.equal(
    await page
      .locator("html")
      .evaluate((node) => node.scrollWidth === node.clientWidth),
    true,
  );
  await context.close();
  console.log(
    "Local registration, inbox verification, session persistence, logout, recovery and replacement login passed.",
  );
} finally {
  await browser.close();
}
