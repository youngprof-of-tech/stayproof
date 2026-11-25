import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { apiRequest as request, signupAndVerify } from "./auth.fixture.mjs";

const route = (org, suffix) => `/api/organizations/${org}/${suffix}`;
async function account(name) {
  const email = `${randomUUID()}@example.com`,
    password = `Test!9-${randomUUID()}`;
  const auth = await signupAndVerify({ name, email, password });
  return { cookie: auth.cookie, email };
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
