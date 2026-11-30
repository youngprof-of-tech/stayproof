/* global File, FormData */
import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import {
  apiRequest as request,
  origin,
  signupAndVerify,
} from "./auth.fixture.mjs";

const route = (org, suffix) => `/api/organizations/${org}/${suffix}`;
async function account(name) {
  const email = `${randomUUID()}@example.com`,
    password = `Test!9-${randomUUID()}`;
  const auth = await signupAndVerify({ name, email, password });
  return { cookie: auth.cookie, email };
}
const png = Uint8Array.from(
  Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
    "base64",
  ),
);
async function uploadEvidence(
  org,
  stayId,
  inspectionId,
  observationId,
  cookie,
) {
  const form = new FormData();
  for (const name of ["original", "thumbnail", "display"])
    form.append(name, new File([png], `${name}.png`, { type: "image/png" }));
  form.append("observationId", observationId);
  const response = await fetch(
    `${origin}${route(org, `stays/${stayId}/inspections/${inspectionId}/evidence`)}`,
    {
      method: "POST",
      headers: {
        Cookie: cookie,
        Origin: origin,
        "Idempotency-Key": randomUUID(),
      },
      body: form,
    },
  );
  assert.equal(response.status, 201, await response.text());
}
test("Phase 4C records stay, observations and neutral investigation with manager scope", async () => {
  const manager = await account("Stay Manager");
  const outsider = await account("Other Organization");
  const org = await request("/api/organizations", 201, {
    cookie: manager.cookie,
    data: {
      name: "Stay Workflow",
      businessType: "Shortlet Operator",
      country: "NG",
      currency: "NGN",
    },
  });
  const id = org.body.id;
  const location = await request(route(id, "portfolio/locations"), 201, {
    cookie: manager.cookie,
    key: randomUUID(),
    data: { name: "Lekki", country: "NG", timezone: "Africa/Lagos" },
  });
  const unit = await request(route(id, "portfolio/units"), 201, {
    cookie: manager.cookie,
    key: randomUUID(),
    data: {
      name: "Stay Suite",
      locationId: location.body.id,
      buildingId: null,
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
    await request(route(id, "inventory"), 201, {
      cookie: manager.cookie,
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
  const start = new Date(Date.now() + 7200000).toISOString(),
    end = new Date(Date.now() + 4 * 86400000).toISOString();
  const key = randomUUID();
  const input = {
    unitId: unit.body.id,
    expectedArrivalAt: start,
    expectedCheckoutAt: end,
    externalReference: "External booking reference",
  };
  const created = await request(route(id, "stays"), 201, {
    cookie: manager.cookie,
    key,
    data: input,
  });
  assert.ok(created.body.id);
  const again = await request(route(id, "stays"), 200, {
    cookie: manager.cookie,
    key,
    data: input,
  });
  assert.equal(again.body.id, created.body.id);
  await request(route(id, "stays"), 409, {
    cookie: manager.cookie,
    key: randomUUID(),
    data: input,
  });
  await request(route(id, `stays/${created.body.id}`), 404, {
    cookie: outsider.cookie,
  });
  let details = (
    await request(route(id, `stays/${created.body.id}`), 200, {
      cookie: manager.cookie,
    })
  ).body;
  assert.equal(details.status, "scheduled");
  assert.equal(details.baseline_job_id, null);
  const pre = await request(
    route(id, `stays/${created.body.id}/inspections`),
    201,
    {
      cookie: manager.cookie,
      key: randomUUID(),
      data: { phase: "pre_checkin" },
    },
  );
  let inspection = (
    await request(
      route(id, `stays/${created.body.id}/inspections/${pre.body.id}`),
      200,
      { cookie: manager.cookie },
    )
  ).body;
  assert.equal(inspection.items.length, 3);
  for (const item of inspection.items) {
    const observed = await request(
      route(
        id,
        `stays/${created.body.id}/inspections/${pre.body.id}/observations`,
      ),
      201,
      {
        cookie: manager.cookie,
        key: randomUUID(),
        data: {
          inspectionItemId: item.id,
          condition: "good",
          notes: "Verified before guest arrival",
          version: inspection.version,
        },
      },
    );
    inspection = (
      await request(
        route(id, `stays/${created.body.id}/inspections/${pre.body.id}`),
        200,
        { cookie: manager.cookie },
      )
    ).body;
    await uploadEvidence(
      id,
      created.body.id,
      pre.body.id,
      observed.body.id,
      manager.cookie,
    );
  }
  await request(
    route(id, `stays/${created.body.id}/inspections/${pre.body.id}/submit`),
    200,
    {
      cookie: manager.cookie,
      key: randomUUID(),
      data: { version: inspection.version },
    },
  );
  await request(route(id, `stays/${created.body.id}/transition`), 200, {
    cookie: manager.cookie,
    data: { status: "checked_in", version: details.version },
  });
  details = (
    await request(route(id, `stays/${created.body.id}`), 200, {
      cookie: manager.cookie,
    })
  ).body;
  await request(route(id, `stays/${created.body.id}/observations`), 201, {
    cookie: manager.cookie,
    data: {
      phase: "arrival",
      source: "guest_reported",
      condition: "faulty",
      description: "Guest says remote would not work",
    },
  });
  await request(route(id, `stays/${created.body.id}/observations`), 409, {
    cookie: manager.cookie,
    data: {
      phase: "checkout",
      source: "staff_observed",
      condition: "missing",
      description: "Not yet checked out",
    },
  });
  await request(route(id, `stays/${created.body.id}/transition`), 200, {
    cookie: manager.cookie,
    data: { status: "checked_out", version: details.version },
  });
  details = (
    await request(route(id, `stays/${created.body.id}`), 200, {
      cookie: manager.cookie,
    })
  ).body;
  const post = await request(
    route(id, `stays/${created.body.id}/inspections`),
    201,
    {
      cookie: manager.cookie,
      key: randomUUID(),
      data: { phase: "post_checkout" },
    },
  );
  let postInspection = (
    await request(
      route(id, `stays/${created.body.id}/inspections/${post.body.id}`),
      200,
      { cookie: manager.cookie },
    )
  ).body;
  for (const [index, item] of postInspection.items.entries()) {
    const observed = await request(
      route(
        id,
        `stays/${created.body.id}/inspections/${post.body.id}/observations`,
      ),
      201,
      {
        cookie: manager.cookie,
        key: randomUUID(),
        data: {
          inspectionItemId: item.id,
          condition: ["good", "damaged", "missing"][index],
          notes: "Recorded after checkout",
          version: postInspection.version,
        },
      },
    );
    postInspection = (
      await request(
        route(id, `stays/${created.body.id}/inspections/${post.body.id}`),
        200,
        { cookie: manager.cookie },
      )
    ).body;
    await uploadEvidence(
      id,
      created.body.id,
      post.body.id,
      observed.body.id,
      manager.cookie,
    );
  }
  await request(
    route(id, `stays/${created.body.id}/inspections/${post.body.id}/submit`),
    200,
    {
      cookie: manager.cookie,
      key: randomUUID(),
      data: { version: postInspection.version },
    },
  );
  const comparison = await request(
    route(id, `stays/${created.body.id}/comparison`),
    200,
    { cookie: manager.cookie },
  );
  assert.equal(comparison.body.before.items.length, 3);
  assert.equal(comparison.body.before.evidence.length, 3);
  assert.equal(comparison.body.after.evidence.length, 3);
  assert.deepEqual(
    comparison.body.after.items.map((item) => item.condition),
    ["good", "damaged", "missing"],
  );
  const missingAfter = comparison.body.after.items.find(
    (item) => item.condition === "missing",
  );
  const missingBefore = comparison.body.before.items.find(
    (item) => item.inventoryId === missingAfter.inventoryId,
  );
  const observed = await request(
    route(id, `stays/${created.body.id}/observations`),
    201,
    {
      cookie: manager.cookie,
      data: {
        phase: "checkout",
        source: "staff_observed",
        condition: "missing",
        description: "Remote not found after checkout",
        inventoryId: missingAfter.inventoryId,
      },
    },
  );
  const discrepancy = await request(
    route(id, `stays/${created.body.id}/discrepancies`),
    201,
    {
      cookie: manager.cookie,
      data: {
        kind: "missing_asset",
        laterCondition: "missing",
        description: "Remote missing during checkout",
        observationId: observed.body.id,
        inventoryId: missingAfter.inventoryId,
        earlierObservationId: missingBefore.observationId,
        laterObservationId: missingAfter.observationId,
      },
    },
  );
  const detailPath = route(
    id,
    `stays/${created.body.id}/discrepancies/${discrepancy.body.id}`,
  );
  let review = (await request(detailPath, 200, { cookie: manager.cookie }))
    .body;
  assert.equal(review.status, "open");
  assert.equal(review.evidence.length, 2);
  assert.deepEqual(
    review.evidence.map((item) => item.phase),
    ["post_checkout", "pre_checkin"].sort(),
  );
  assert.deepEqual(
    new Set(review.evidence.map((item) => item.observationId)),
    new Set([missingBefore.observationId, missingAfter.observationId]),
  );
  const beforePhoto = review.evidence.find(
    (item) => item.phase === "pre_checkin",
  );
  const privatePhotoPath = route(
    id,
    `stays/${created.body.id}/inspections/${beforePhoto.inspectionId}/evidence/${beforePhoto.id}/original`,
  );
  const managerPhoto = await fetch(`${origin}${privatePhotoPath}`, {
    headers: { Cookie: manager.cookie },
  });
  assert.equal(managerPhoto.status, 200);
  assert.equal(managerPhoto.headers.get("cache-control"), "private, no-store");
  const outsiderPhoto = await fetch(`${origin}${privatePhotoPath}`, {
    headers: { Cookie: outsider.cookie },
  });
  assert.equal(outsiderPhoto.status, 404);
  await request(detailPath + "/transition", 200, {
    cookie: manager.cookie,
    data: {
      version: review.version,
      status: "under_review",
      note: "Reviewing evidence",
    },
  });
  review = (await request(detailPath, 200, { cookie: manager.cookie })).body;
  await request(detailPath + "/notes", 200, {
    cookie: manager.cookie,
    data: { note: "No clear handover timestamp exists" },
  });
  await request(detailPath + "/transition", 200, {
    cookie: manager.cookie,
    data: {
      version: review.version,
      status: "resolved",
      finding: "inconclusive",
      note: "Insufficient evidence to determine responsibility",
    },
  });
  review = (await request(detailPath, 200, { cookie: manager.cookie })).body;
  assert.equal(review.finding, "inconclusive");
  assert.equal(review.events.length, 4);
  await request(detailPath, 404, { cookie: outsider.cookie });
  const final = (
    await request(route(id, `stays/${created.body.id}`), 200, {
      cookie: manager.cookie,
    })
  ).body;
  assert.equal(final.observations.length, 2);
  assert.equal(final.discrepancies.length, 1);
});
