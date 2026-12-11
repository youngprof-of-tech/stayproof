import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { chromium } from "playwright-core";
import {
  apiRequest as request,
  origin,
  signupAndVerify,
} from "./auth.fixture.mjs";

const account = {
  name: "Inventory UI Owner",
  email: `${randomUUID()}@example.com`,
  password: `Inventory-${randomUUID()}`,
};
console.log("Preparing Phase 3B browser fixture...");
const auth = await signupAndVerify(account);
const organization = await request("/api/organizations", 201, {
  cookie: auth.cookie,
  data: {
    name: "Inventory QA Stays",
    businessType: "Shortlet Operator",
    country: "NG",
    currency: "NGN",
  },
});
const base = `/api/organizations/${organization.body.id}`;
async function create(path, data) {
  return request(base + path, 201, {
    cookie: auth.cookie,
    data,
    key: randomUUID(),
  });
}
const location = await create("/portfolio/locations", {
  name: "Lekki Phase 1",
  country: "NG",
  timezone: "Africa/Lagos",
});
const building = await create("/portfolio/buildings", {
  locationId: location.body.id,
  name: "Building A",
});
const flat = await create("/portfolio/units", {
  locationId: location.body.id,
  buildingId: building.body.id,
  name: "Flat 102",
  apartmentType: "two_bedrooms",
  bedroomCount: 2,
  bathroomCount: 2,
});
const area = await create("/portfolio/shared-areas", {
  locationId: location.body.id,
  buildingId: building.body.id,
  name: "Generator Area",
  areaType: "utility",
});
await create("/inventory", {
  kind: "asset",
  name: "PlayStation 5",
  category: "Gaming",
  brand: "Sony",
  quantity: 1,
  initialCondition: "Working",
  placement: {
    locationId: location.body.id,
    type: "unit",
    targetId: flat.body.id,
  },
});
const generator = await create("/inventory", {
  kind: "facility",
  name: "Shared generator",
  category: "Power equipment",
  expectedCondition: "Operational",
  placement: {
    locationId: location.body.id,
    type: "shared_area",
    targetId: area.body.id,
  },
});
await create(`/inventory/${generator.body.id}/service-links`, {
  targetType: "unit",
  targetId: flat.body.id,
});

const browser = await chromium.launch({
  executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe",
  headless: true,
});
console.log("Browser launched.");
try {
  const login = await browser.newContext({
    viewport: { width: 1440, height: 900 },
  });
  const page = await login.newPage();
  page.setDefaultTimeout(20_000);
  await page.goto(origin, { waitUntil: "domcontentloaded" });
  await page.getByLabel("Email address").fill(account.email);
  await page.getByLabel("Password", { exact: true }).fill(account.password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.getByRole("heading", { name: "Inventory QA Stays" }).waitFor();
  await page.getByRole("button", { name: "Inventory", exact: true }).click();
  await page.getByRole("heading", { name: "Inventory", exact: true }).waitFor();
  const storageState = await login.storageState();
  await login.close();
  console.log("Authenticated inventory workspace.");

  await Promise.all(
    [
      [360, 800],
      [390, 844],
      [768, 1024],
      [1024, 900],
      [1440, 900],
    ].map(async ([width, height]) => {
      const context = await browser.newContext({
        viewport: { width, height },
        storageState,
      });
      const current = await context.newPage();
      await current.goto(origin, { waitUntil: "domcontentloaded" });
      if (width <= 700) {
        const workspaceNavigation = current.getByRole("navigation", {
          name: "Workspace navigation",
        });
        await workspaceNavigation
          .getByRole("button", { name: "Properties", exact: true })
          .waitFor();
        const mobileNavigation = await workspaceNavigation
          .getByRole("button")
          .evaluateAll((buttons) =>
            buttons.map((button) => {
              const bounds = button.getBoundingClientRect();
              return {
                label: button.textContent?.trim(),
                fontSize: Number.parseFloat(
                  button.ownerDocument.defaultView?.getComputedStyle(button)
                    .fontSize ?? "0",
                ),
                left: bounds.left,
                right: bounds.right,
                top: bounds.top,
              };
            }),
          );
        const propertiesTab = mobileNavigation.find(
          ({ label }) => label === "Properties",
        );
        const moreTab = mobileNavigation.find(({ label }) => label === "More");
        assert.ok(propertiesTab, "mobile Properties tab is missing");
        assert.ok(moreTab, "mobile More tab is missing");
        assert.ok(propertiesTab.fontSize >= 11, "Properties label is hidden");
        assert.ok(moreTab.fontSize >= 10, "More label is hidden");
        assert.ok(
          Math.abs(propertiesTab.top - moreTab.top) < 2,
          "mobile workspace tabs are not in one horizontal row",
        );
        assert.ok(propertiesTab.left >= 0 && moreTab.right <= width);
        await workspaceNavigation
          .getByRole("button", { name: "More", exact: true })
          .click();
        await current
          .getByRole("dialog", { name: "More destinations" })
          .getByRole("button", { name: /Inventory Assets/ })
          .click();
      } else {
        await current
          .getByRole("button", { name: "Inventory", exact: true })
          .click();
      }
      await current.getByText("PlayStation 5", { exact: true }).waitFor();
      assert.equal(
        await current
          .locator("html")
          .evaluate((node) => node.scrollWidth === node.clientWidth),
        true,
        `inventory overflow at ${width}px`,
      );
      assert.equal(
        await current
          .getByText("Shared generator", { exact: true })
          .isVisible(),
        true,
      );
      if (width === 360 || width === 768 || width === 1440)
        await current.screenshot({
          path: `docs/qa/phase3b-inventory-${width}.png`,
          fullPage: true,
        });
      console.log(`Validated ${width}px inventory layout.`);
      await context.close();
    }),
  );

  const interaction = await browser.newContext({
    viewport: { width: 390, height: 844 },
    storageState,
  });
  const mobile = await interaction.newPage();
  await mobile.goto(origin, { waitUntil: "domcontentloaded" });
  await mobile.getByRole("button", { name: "More", exact: true }).click();
  await mobile
    .getByRole("dialog", { name: "More destinations" })
    .getByRole("button", { name: /Inventory Assets/ })
    .click();
  await mobile.getByRole("button", { name: /PlayStation 5/ }).click();
  await mobile.getByText("Stable record ID").waitFor();
  await mobile.getByRole("button", { name: "Edit", exact: true }).click();
  await mobile
    .getByRole("heading", { name: "Edit inventory record" })
    .waitFor();
  await mobile.getByRole("button", { name: "Cancel" }).click();
  await mobile.getByRole("button", { name: /Inventory overview/ }).click();
  await mobile.getByRole("button", { name: "Add item" }).click();
  await mobile.getByRole("heading", { name: "Register inventory" }).waitFor();
  assert.equal(
    await mobile.getByText("Movable asset", { exact: true }).isVisible(),
    true,
  );
  await interaction.close();
} finally {
  await browser.close();
}

console.log("Phase 3B inventory UI passed at 360, 390, 768, 1024, and 1440px.");
