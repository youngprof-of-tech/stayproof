import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import {
  apiRequest as request,
  origin,
  signupAndVerify,
} from "./auth.fixture.mjs";

const png = Uint8Array.from(
  Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
    "base64",
  ),
);
async function account(name) {
  const email = `${randomUUID()}@example.com`;
  const auth = await signupAndVerify({
    name,
    email,
    password: `T!9-${randomUUID()}`,
  });
  const session = await request("/api/auth/get-session", 200, {
    cookie: auth.cookie,
  });
  return { cookie: auth.cookie, email, userId: session.body.user.id };
}
const route = (organizationId, suffix) =>
  `/api/organizations/${organizationId}/${suffix}`;

test("Phase 5B enforces scoped repair submission and independent manager verification", async () => {
  const owner = await account("Maintenance Owner"),
    technician = await account("Repair Technician"),
    outsider = await account("Outside Technician");
  const organization = await request("/api/organizations", 201, {
    cookie: owner.cookie,
    data: {
      name: "Repair Operations",
      businessType: "Shortlet Operator",
      country: "NG",
      currency: "NGN",
    },
  });
  const organizationId = organization.body.id;
  const create = (suffix, data) =>
    request(route(organizationId, suffix), 201, {
      cookie: owner.cookie,
      key: randomUUID(),
      data,
    });
  const location = await create("portfolio/locations", {
    name: "Lekki Repairs",
    country: "NG",
    timezone: "Africa/Lagos",
  });
  const otherLocation = await create("portfolio/locations", {
    name: "Ikeja Repairs",
    country: "NG",
    timezone: "Africa/Lagos",
  });
  const unit = await create("portfolio/units", {
    locationId: location.body.id,
    buildingId: null,
    name: "Repair Suite",
    apartmentType: "studio",
    bedroomCount: 1,
    bathroomCount: 1,
  });
  const facility = await create("inventory", {
    kind: "facility",
    name: "Shared Generator",
    category: "Power",
    brand: "StayProof",
    expectedCondition: "Operational",
    placement: {
      locationId: location.body.id,
      type: "unit",
      targetId: unit.body.id,
    },
  });
  await request(route(organizationId, "maintenance-workers"), 201, {
    cookie: owner.cookie,
    data: { email: technician.email, locationIds: [location.body.id] },
  });
  const workerOrganizations = await request("/api/organizations", 200, {
    cookie: technician.cookie,
  });
  assert.equal(
    workerOrganizations.body.find((item) => item.id === organizationId).role,
    "maintenance",
  );
  const created = await request(
    route(organizationId, "maintenance-jobs"),
    201,
    {
      cookie: owner.cookie,
      key: randomUUID(),
      data: {
        inventoryId: facility.body.id,
        priority: "urgent",
        description: "Generator stops after startup.",
      },
    },
  );
  let detail = await request(
    route(organizationId, `maintenance-jobs/${created.body.id}`),
    200,
    { cookie: owner.cookie },
  );
  await request(
    route(organizationId, `maintenance-jobs/${created.body.id}/assign`),
    200,
    {
      cookie: owner.cookie,
      data: { workerId: technician.userId, version: detail.body.version },
    },
  );
  detail = await request(
    route(organizationId, `maintenance-jobs/${created.body.id}`),
    200,
    { cookie: technician.cookie },
  );
  assert.equal(detail.body.status, "assigned");
  await request(
    route(organizationId, `maintenance-jobs/${created.body.id}/start`),
    200,
    { cookie: technician.cookie, data: { version: detail.body.version } },
  );
  detail = await request(
    route(organizationId, `maintenance-jobs/${created.body.id}`),
    200,
    { cookie: technician.cookie },
  );
  const upload = await fetch(
    `${origin}${route(organizationId, `maintenance-jobs/${created.body.id}/evidence`)}`,
    {
      method: "POST",
      headers: {
        Cookie: technician.cookie,
        Origin: origin,
        "Content-Type": "image/png",
        "X-Evidence-Kind": "before_repair",
        "Idempotency-Key": randomUUID(),
      },
      body: png,
    },
  );
  assert.equal(upload.status, 201);
  await request(
    route(organizationId, `maintenance-jobs/${created.body.id}/submit`),
    200,
    {
      cookie: technician.cookie,
      data: {
        workPerformed:
          "Replaced the failed starter relay and tightened terminals.",
        partsReplaced: "Starter relay",
        costMinor: 1850000,
        currency: "NGN",
        functionalTestResult: "passed",
        completionNotes: "Tested under load for twenty minutes.",
        version: detail.body.version,
      },
    },
  );
  detail = await request(
    route(organizationId, `maintenance-jobs/${created.body.id}`),
    200,
    { cookie: owner.cookie },
  );
  assert.equal(detail.body.status, "submitted");
  assert.equal(detail.body.evidence.length, 1);
  assert.ok(detail.body.events.length >= 5);
  await request(
    route(organizationId, `maintenance-jobs/${created.body.id}/review`),
    409,
    {
      cookie: technician.cookie,
      data: {
        decision: "verified",
        notes: "Self approval attempt",
        version: detail.body.version,
      },
    },
  );
  const reviewed = await request(
    route(organizationId, `maintenance-jobs/${created.body.id}/review`),
    200,
    {
      cookie: owner.cookie,
      data: {
        decision: "verified",
        notes: "Manager independently observed a successful load test.",
        version: detail.body.version,
      },
    },
  );
  assert.equal(reviewed.body.id, created.body.id);
  detail = await request(
    route(organizationId, `maintenance-jobs/${created.body.id}`),
    200,
    { cookie: owner.cookie },
  );
  assert.equal(detail.body.status, "verified");
  await request(
    route(organizationId, `maintenance-jobs/${created.body.id}/close`),
    200,
    { cookie: owner.cookie, data: { version: detail.body.version } },
  );
  await request(
    route(organizationId, `maintenance-jobs/${created.body.id}`),
    404,
    { cookie: outsider.cookie },
  );
  const otherUnit = await create("portfolio/units", {
    locationId: otherLocation.body.id,
    buildingId: null,
    name: "Ikeja Repair Suite",
    apartmentType: "studio",
    bedroomCount: 1,
    bathroomCount: 1,
  });
  const invalidAssignment = await create("inventory", {
    kind: "fixture",
    name: "Ikeja Tap",
    category: "Plumbing",
    expectedCondition: "Working",
    quantity: 1,
    placement: {
      locationId: otherLocation.body.id,
      type: "unit",
      targetId: otherUnit.body.id,
    },
  });
  const otherJob = await request(
    route(organizationId, "maintenance-jobs"),
    201,
    {
      cookie: owner.cookie,
      key: randomUUID(),
      data: {
        inventoryId: invalidAssignment.body.id,
        priority: "normal",
        description: "Tap is leaking.",
      },
    },
  );
  const otherDetail = await request(
    route(organizationId, `maintenance-jobs/${otherJob.body.id}`),
    200,
    { cookie: owner.cookie },
  );
  await request(
    route(organizationId, `maintenance-jobs/${otherJob.body.id}/assign`),
    409,
    {
      cookie: owner.cookie,
      data: { workerId: technician.userId, version: otherDetail.body.version },
    },
  );
  const overview = await request(route(organizationId, "overview"), 200, {
    cookie: owner.cookie,
  });
  assert.equal(overview.body.counts.maintenanceOpen, 1);
  assert.equal(overview.body.counts.maintenanceAwaitingVerification, 0);
});
