/* global document, File, FormData */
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

const auth = await signupAndVerify({
  name: "Inspection UI Manager",
  email: `${randomUUID()}@example.com`,
  password: `Ui!${randomUUID()}a9`,
});
const organization = await request("/api/organizations", 201, {
  cookie: auth.cookie,
  data: {
    name: "Inspection UI Shortlets",
    businessType: "Shortlet Operator",
    country: "NG",
    currency: "NGN",
  },
});
const org = organization.body.id;
const route = (suffix) => `/api/organizations/${org}/${suffix}`;
const png = Uint8Array.from(
  Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
    "base64",
  ),
);
async function uploadPhoto(inspectionId, observationId) {
  const form = new FormData();
  for (const name of ["original", "thumbnail", "display"])
    form.append(name, new File([png], `${name}.png`, { type: "image/png" }));
  form.append("observationId", observationId);
  const response = await fetch(
    `${origin}${route(`stays/${stay.body.id}/inspections/${inspectionId}/evidence`)}`,
    {
      method: "POST",
      headers: {
        Cookie: auth.cookie,
        Origin: origin,
        "Idempotency-Key": randomUUID(),
      },
      body: form,
    },
  );
  assert.equal(response.status, 201, await response.text());
}
const location = await request(route("portfolio/locations"), 201, {
  cookie: auth.cookie,
  key: randomUUID(),
  data: { name: "Lekki Inspection", country: "NG", timezone: "Africa/Lagos" },
});
const unit = await request(route("portfolio/units"), 201, {
  cookie: auth.cookie,
  key: randomUUID(),
  data: {
    locationId: location.body.id,
    buildingId: null,
    name: "Condition Suite",
    apartmentType: "studio",
    bedroomCount: 1,
    bathroomCount: 1,
  },
});
for (const [name, category] of [
  ["Television", "Entertainment"],
  ["PlayStation 5", "Gaming"],
  ["Sofa", "Furniture"],
])
  await request(route("inventory"), 201, {
    cookie: auth.cookie,
    key: randomUUID(),
    data: {
      kind: "asset",
      name,
      category,
      quantity: 1,
      initialCondition: "Good",
      placement: {
        locationId: location.body.id,
        type: "unit",
        targetId: unit.body.id,
      },
    },
  });
const stay = await request(route("stays"), 201, {
  cookie: auth.cookie,
  key: randomUUID(),
  data: {
    unitId: unit.body.id,
    expectedArrivalAt: new Date(Date.now() + 86_400_000).toISOString(),
    expectedCheckoutAt: new Date(Date.now() + 3 * 86_400_000).toISOString(),
  },
});
async function completeInspection(phase, conditions) {
  const created = await request(
    route(`stays/${stay.body.id}/inspections`),
    201,
    {
      cookie: auth.cookie,
      key: randomUUID(),
      data: { phase },
    },
  );
  let detail = (
    await request(
      route(`stays/${stay.body.id}/inspections/${created.body.id}`),
      200,
      { cookie: auth.cookie },
    )
  ).body;
  for (const [index, item] of detail.items.entries()) {
    const observed = await request(
      route(
        `stays/${stay.body.id}/inspections/${created.body.id}/observations`,
      ),
      201,
      {
        cookie: auth.cookie,
        key: randomUUID(),
        data: {
          inspectionItemId: item.id,
          condition: conditions[index],
          notes:
            phase === "pre_checkin" ? "Ready for guest" : "Checkout review",
          version: detail.version,
        },
      },
    );
    detail = (
      await request(
        route(`stays/${stay.body.id}/inspections/${created.body.id}`),
        200,
        { cookie: auth.cookie },
      )
    ).body;
    await uploadPhoto(created.body.id, observed.body.id);
  }
  await request(
    route(`stays/${stay.body.id}/inspections/${created.body.id}/submit`),
    200,
    {
      cookie: auth.cookie,
      key: randomUUID(),
      data: { version: detail.version },
    },
  );
  return created.body.id;
}
await completeInspection("pre_checkin", ["good", "good", "good"]);
let stayDetail = (
  await request(route(`stays/${stay.body.id}`), 200, { cookie: auth.cookie })
).body;
await request(route(`stays/${stay.body.id}/transition`), 200, {
  cookie: auth.cookie,
  data: { status: "checked_in", version: stayDetail.version },
});
stayDetail = (
  await request(route(`stays/${stay.body.id}`), 200, { cookie: auth.cookie })
).body;
await request(route(`stays/${stay.body.id}/transition`), 200, {
  cookie: auth.cookie,
  data: { status: "checked_out", version: stayDetail.version },
});
await completeInspection("post_checkout", ["good", "damaged", "missing"]);
const comparison = (
  await request(route(`stays/${stay.body.id}/comparison`), 200, {
    cookie: auth.cookie,
  })
).body;
const before = comparison.before.items.find(
  (item) => item.name === "PlayStation 5",
);
const after = comparison.after.items.find(
  (item) => item.inventoryId === before.inventoryId,
);
await request(route(`stays/${stay.body.id}/discrepancies`), 201, {
  cookie: auth.cookie,
  data: {
    inventoryId: before.inventoryId,
    earlierObservationId: before.observationId,
    laterObservationId: after.observationId,
    kind: "damage",
    earlierCondition: before.condition,
    laterCondition: after.condition,
    description: "Condition changed; responsibility is not determined.",
  },
});

await mkdir("docs/qa", { recursive: true });
const browser = await chromium.launch({
  executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe",
  headless: true,
});
const [cookieName, cookieValue] = auth.cookie.split("=");
for (const [width, height] of [
  [390, 844],
  [1440, 900],
]) {
  const context = await browser.newContext({ viewport: { width, height } });
  await context.addCookies([
    { name: cookieName, value: cookieValue, url: origin },
  ]);
  const page = await context.newPage();
  await page.goto(`${origin}/?organization=${org}`, {
    waitUntil: "networkidle",
  });
  await page
    .getByRole("button", {
      name: width <= 700 ? "Stays" : "Stays & Issues",
      exact: true,
    })
    .click();
  await page.getByRole("button", { name: /Condition Suite/ }).click();
  await page.getByRole("button", { name: "Compare conditions" }).click();
  await page
    .getByRole("heading", { name: "Before-and-after condition comparison" })
    .waitFor();
  assert.ok(
    await page.getByText("Television", { exact: true }).first().isVisible(),
  );
  assert.ok(
    await page.getByText("damaged", { exact: true }).first().isVisible(),
  );
  assert.ok(
    await page.getByText("missing", { exact: true }).first().isVisible(),
  );
  await page.getByRole("button", { name: "Review linked evidence" }).click();
  await page.getByRole("heading", { name: "Investigation evidence" }).waitFor();
  assert.equal(
    await page
      .locator(".investigation-evidence .evidence-thumbnails img")
      .count(),
    2,
  );
  const overflow = await page.evaluate(
    () =>
      document.documentElement.scrollWidth -
      document.documentElement.clientWidth,
  );
  assert.ok(overflow <= 1, `${width}px comparison overflowed by ${overflow}px`);
  await page.screenshot({
    path: `docs/qa/phase4c-comparison-${width}.png`,
    fullPage: true,
  });
  await context.close();
}
await browser.close();
console.log("Phase 4C comparison passed at 390px and 1440px without overflow.");
