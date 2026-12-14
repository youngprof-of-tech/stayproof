import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { apiRequest as request, signupAndVerify } from "./auth.fixture.mjs";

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

test("Phase 5A overview returns truthful role and location scoped operations", async () => {
  const owner = await account("Overview Owner");
  const manager = await account("Location Manager");
  const cleaner = await account("Overview Cleaner");
  const outsider = await account("Outside Owner");
  const organization = await request("/api/organizations", 201, {
    cookie: owner.cookie,
    data: {
      name: "Overview Operations",
      businessType: "Shortlet Operator",
      country: "NG",
      currency: "NGN",
    },
  });
  const organizationId = organization.body.id;
  const create = (suffix, data, cookie = owner.cookie) =>
    request(route(organizationId, suffix), 201, {
      cookie,
      key: randomUUID(),
      data,
    });
  const lekki = await create("portfolio/locations", {
    name: "Lekki",
    country: "NG",
    timezone: "Africa/Lagos",
  });
  const ikeja = await create("portfolio/locations", {
    name: "Ikeja",
    country: "NG",
    timezone: "Africa/Lagos",
  });
  const lekkiUnit = await create("portfolio/units", {
    locationId: lekki.body.id,
    buildingId: null,
    name: "Lekki Suite",
    apartmentType: "studio",
    bedroomCount: 1,
    bathroomCount: 1,
  });
  const ikejaUnit = await create("portfolio/units", {
    locationId: ikeja.body.id,
    buildingId: null,
    name: "Ikeja Suite",
    apartmentType: "studio",
    bedroomCount: 1,
    bathroomCount: 1,
  });
  for (const [locationId, unitId, name] of [
    [lekki.body.id, lekkiUnit.body.id, "Lekki television"],
    [ikeja.body.id, ikejaUnit.body.id, "Ikeja television"],
  ])
    await create("inventory", {
      kind: "asset",
      name,
      category: "Entertainment",
      quantity: 1,
      initialCondition: "Good",
      placement: { locationId, type: "unit", targetId: unitId },
    });

  await request(route(organizationId, "portfolio/location-assignments"), 201, {
    cookie: owner.cookie,
    data: { userId: manager.userId, locationId: lekki.body.id },
  });
  await request(route(organizationId, "cleaners"), 201, {
    cookie: owner.cookie,
    data: { email: cleaner.email, locationIds: [lekki.body.id] },
  });

  const stay = await create("stays", {
    unitId: lekkiUnit.body.id,
    expectedArrivalAt: new Date(Date.now() + 3_600_000).toISOString(),
    expectedCheckoutAt: new Date(Date.now() + 86_400_000).toISOString(),
  });
  assert.ok(stay.body.id);

  const template = await request(
    route(organizationId, "checklist-templates"),
    201,
    {
      cookie: owner.cookie,
      data: {
        name: "Overview turnover",
        scopeType: "apartment",
        items: [
          {
            stage: "after",
            itemType: "cleaning_action",
            label: "Complete final clean",
            required: true,
          },
        ],
      },
    },
  );
  const job = await create("cleaning-jobs", {
    unitId: lekkiUnit.body.id,
    templateId: template.body.id,
    assignedCleanerId: cleaner.userId,
    jobType: "turnover",
    scheduledAt: new Date(Date.now() + 1_800_000).toISOString(),
  });
  let detail = await request(
    route(organizationId, `cleaning-jobs/${job.body.id}`),
    200,
    { cookie: cleaner.cookie },
  );
  await request(
    route(organizationId, `cleaning-jobs/${job.body.id}/start`),
    200,
    { cookie: cleaner.cookie, data: { version: detail.body.version } },
  );
  detail = await request(
    route(organizationId, `cleaning-jobs/${job.body.id}`),
    200,
    { cookie: cleaner.cookie },
  );
  await request(
    route(
      organizationId,
      `cleaning-jobs/${job.body.id}/items/${detail.body.items[0].id}`,
    ),
    200,
    {
      cookie: cleaner.cookie,
      method: "PATCH",
      data: {
        completed: true,
        condition: "good",
        version: detail.body.version,
      },
    },
  );
  detail = await request(
    route(organizationId, `cleaning-jobs/${job.body.id}`),
    200,
    { cookie: cleaner.cookie },
  );
  await request(
    route(organizationId, `cleaning-jobs/${job.body.id}/submit`),
    201,
    {
      cookie: cleaner.cookie,
      key: randomUUID(),
      data: { version: detail.body.version },
    },
  );

  const ownerOverview = await request(route(organizationId, "overview"), 200, {
    cookie: owner.cookie,
  });
  assert.deepEqual(ownerOverview.body.counts, {
    activeApartments: 2,
    inventoryRecords: 2,
    cleaningAwaitingApproval: 1,
    cleaningCorrections: 0,
    preCheckinInspections: 1,
    postCheckoutInspections: 0,
    openDiscrepancies: 0,
    maintenanceOpen: 0,
    maintenanceAwaitingVerification: 0,
  });
  assert.equal(ownerOverview.body.actions.length, 2);
  assert.equal(ownerOverview.body.actions[0].kind, "cleaning_review");

  const managerOverview = await request(
    `${route(organizationId, "overview")}?locationId=${lekki.body.id}`,
    200,
    { cookie: manager.cookie },
  );
  assert.equal(managerOverview.body.counts.activeApartments, 1);
  assert.equal(managerOverview.body.counts.inventoryRecords, 1);
  assert.deepEqual(
    managerOverview.body.locations.map((location) => location.id),
    [lekki.body.id],
  );
  await request(
    `${route(organizationId, "overview")}?locationId=${ikeja.body.id}`,
    404,
    { cookie: manager.cookie },
  );
  await request(route(organizationId, "overview"), 404, {
    cookie: cleaner.cookie,
  });
  await request(route(organizationId, "overview"), 404, {
    cookie: outsider.cookie,
  });

  const managerDetail = await request(
    route(organizationId, `cleaning-jobs/${job.body.id}`),
    200,
    { cookie: owner.cookie },
  );
  await request(
    route(organizationId, `cleaning-jobs/${job.body.id}/review`),
    200,
    {
      cookie: owner.cookie,
      data: {
        decision: "correction_requested",
        notes: "Please recheck the final clean.",
        version: managerDetail.body.version,
      },
    },
  );
  const corrected = await request(route(organizationId, "overview"), 200, {
    cookie: owner.cookie,
  });
  assert.equal(corrected.body.counts.cleaningAwaitingApproval, 0);
  assert.equal(corrected.body.counts.cleaningCorrections, 1);
  assert.ok(
    corrected.body.actions.some(
      (action) => action.kind === "cleaning_correction",
    ),
  );
});
