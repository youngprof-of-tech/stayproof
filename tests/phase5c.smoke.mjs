/* global File, FormData */
import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import {
  apiRequest as request,
  origin,
  signIn,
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
  const password = `Owner!${randomUUID()}a9`;
  const auth = await signupAndVerify({ name, email, password });
  const session = await request("/api/auth/get-session", 200, {
    cookie: auth.cookie,
  });
  return { cookie: auth.cookie, email, password, userId: session.body.user.id };
}
const route = (organizationId, suffix) =>
  `/api/organizations/${organizationId}/${suffix}`;
const create = (owner, organizationId, suffix, data) =>
  request(route(organizationId, suffix), 201, {
    cookie: owner.cookie,
    key: randomUUID(),
    data,
  });

async function setupOrganization(owner, name) {
  const organization = await request("/api/organizations", 201, {
    cookie: owner.cookie,
    data: {
      name,
      businessType: "Shortlet Operator",
      country: "NG",
      currency: "NGN",
    },
  });
  const organizationId = organization.body.id;
  const locationA = await create(owner, organizationId, "portfolio/locations", {
    name: `${name} Lekki`,
    country: "NG",
    timezone: "Africa/Lagos",
  });
  const locationB = await create(owner, organizationId, "portfolio/locations", {
    name: `${name} Ikeja`,
    country: "NG",
    timezone: "Africa/Lagos",
  });
  const unit = (locationId, unitName) =>
    create(owner, organizationId, "portfolio/units", {
      locationId,
      buildingId: null,
      name: unitName,
      apartmentType: "studio",
      bedroomCount: 1,
      bathroomCount: 1,
    });
  const unitA = await unit(locationA.body.id, `${name} Suite A`);
  const unitB = await unit(locationB.body.id, `${name} Suite B`);
  return {
    organizationId,
    locationA: locationA.body.id,
    locationB: locationB.body.id,
    unitA: unitA.body.id,
    unitB: unitB.body.id,
  };
}

async function addAsset(owner, setup, unitId, name) {
  const locationId = unitId === setup.unitA ? setup.locationA : setup.locationB;
  return create(owner, setup.organizationId, "inventory", {
    kind: "asset",
    name,
    category: "Entertainment",
    quantity: 1,
    initialCondition: "Good",
    placement: { locationId, type: "unit", targetId: unitId },
  });
}

async function approvedCleaningEvidence(owner, cleaner, setup) {
  await request(route(setup.organizationId, "cleaners"), 201, {
    cookie: owner.cookie,
    data: { email: cleaner.email, locationIds: [setup.locationA] },
  });
  const template = await request(
    route(setup.organizationId, "checklist-templates"),
    201,
    {
      cookie: owner.cookie,
      data: {
        name: "Owner transparency turnover",
        scopeType: "apartment",
        items: [
          {
            stage: "before",
            itemType: "condition_check",
            label: "Arrival condition",
            required: true,
            evidenceRequired: false,
          },
        ],
      },
    },
  );
  const job = await request(route(setup.organizationId, "cleaning-jobs"), 201, {
    cookie: owner.cookie,
    key: randomUUID(),
    data: {
      unitId: setup.unitA,
      templateId: template.body.id,
      assignedCleanerId: cleaner.userId,
      jobType: "turnover",
      scheduledAt: new Date(Date.now() + 60_000).toISOString(),
    },
  });
  let detail = await request(
    route(setup.organizationId, `cleaning-jobs/${job.body.id}`),
    200,
    { cookie: cleaner.cookie },
  );
  await request(
    route(setup.organizationId, `cleaning-jobs/${job.body.id}/start`),
    200,
    { cookie: cleaner.cookie, data: { version: detail.body.version } },
  );
  detail = await request(
    route(setup.organizationId, `cleaning-jobs/${job.body.id}`),
    200,
    { cookie: cleaner.cookie },
  );
  const item = detail.body.items[0];
  await request(
    route(
      setup.organizationId,
      `cleaning-jobs/${job.body.id}/items/${item.id}`,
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
  const form = new FormData();
  for (const name of ["original", "thumbnail", "display"])
    form.append(name, new File([png], `${name}.png`, { type: "image/png" }));
  form.append("jobItemId", item.id);
  form.append("stage", "before");
  const upload = await fetch(
    `${origin}${route(setup.organizationId, `cleaning-jobs/${job.body.id}/evidence`)}`,
    {
      method: "POST",
      headers: {
        Cookie: cleaner.cookie,
        Origin: origin,
        "Idempotency-Key": randomUUID(),
      },
      body: form,
    },
  );
  assert.equal(upload.status, 201);
  const evidence = await upload.json();
  detail = await request(
    route(setup.organizationId, `cleaning-jobs/${job.body.id}`),
    200,
    { cookie: cleaner.cookie },
  );
  await request(
    route(setup.organizationId, `cleaning-jobs/${job.body.id}/submit`),
    201,
    {
      cookie: cleaner.cookie,
      key: randomUUID(),
      data: { version: detail.body.version },
    },
  );
  detail = await request(
    route(setup.organizationId, `cleaning-jobs/${job.body.id}`),
    200,
    { cookie: owner.cookie },
  );
  await request(
    route(setup.organizationId, `cleaning-jobs/${job.body.id}/review`),
    200,
    {
      cookie: owner.cookie,
      data: { decision: "approved", version: detail.body.version },
    },
  );
  return evidence.id;
}

test("Phase 5C grants isolated read-only property oversight with immediate revocation", async () => {
  const owner = await account("Owner Viewer Administrator");
  const cleaner = await account("Owner Viewer Cleaner");
  const viewer = await account("Independent Property Owner");
  const limitedViewer = await account("Limited Property Owner");
  const outsider = await account("Unrelated Account");
  const setup = await setupOrganization(owner, "Owner View Operations");
  const other = await setupOrganization(owner, "Second Owner View Operations");
  const assetA = await addAsset(
    owner,
    setup,
    setup.unitA,
    "Authorized Television",
  );
  await addAsset(owner, setup, setup.unitB, "Second Authorized Television");
  await addAsset(owner, other, other.unitA, "Other Organization Television");

  const evidenceId = await approvedCleaningEvidence(owner, cleaner, setup);

  const manage = await request(
    route(setup.organizationId, "owner-viewer/grants"),
    200,
    { cookie: owner.cookie },
  );
  assert.equal(manage.body.units.length, 2);
  await request(route(setup.organizationId, "owner-viewer/grants"), 201, {
    cookie: owner.cookie,
    data: { email: viewer.email, unitIds: [setup.unitA, setup.unitB] },
  });
  await request(route(setup.organizationId, "owner-viewer/grants"), 201, {
    cookie: owner.cookie,
    data: { email: limitedViewer.email, unitIds: [setup.unitB] },
  });
  await request(route(other.organizationId, "owner-viewer/grants"), 201, {
    cookie: owner.cookie,
    data: { email: viewer.email, unitIds: [other.unitA] },
  });
  await request(route(setup.organizationId, "owner-viewer/grants"), 400, {
    cookie: owner.cookie,
    data: { email: viewer.email, unitIds: [setup.unitA] },
  });

  const organizations = await request("/api/organizations", 200, {
    cookie: viewer.cookie,
  });
  assert.deepEqual(
    organizations.body
      .filter((entry) => entry.role === "owner_viewer")
      .map((entry) => entry.id)
      .sort(),
    [other.organizationId, setup.organizationId].sort(),
  );

  const dashboard = await request(
    route(setup.organizationId, "owner-viewer/dashboard"),
    200,
    { cookie: viewer.cookie },
  );
  assert.equal(dashboard.body.counts.accessibleApartments, 2);
  assert.equal(dashboard.body.counts.inventoryRecords, 2);
  assert.equal(dashboard.body.latestCompletedCleaning.unitId, setup.unitA);
  assert.ok(dashboard.body.recentActivity.length > 0);

  const unit = await request(
    route(setup.organizationId, `owner-viewer/units/${setup.unitA}`),
    200,
    { cookie: viewer.cookie },
  );
  assert.equal(unit.body.unit.id, setup.unitA);
  assert.equal(unit.body.inventory[0].id, assetA.body.id);
  assert.ok(unit.body.evidence.some((item) => item.id === evidenceId));

  const preview = await fetch(
    `${origin}${route(setup.organizationId, `owner-viewer/evidence/cleaning/${evidenceId}/thumbnail`)}`,
    { headers: { Cookie: viewer.cookie } },
  );
  assert.equal(preview.status, 200);
  assert.deepEqual(new Uint8Array(await preview.arrayBuffer()), png);
  const original = await fetch(
    `${origin}${route(setup.organizationId, `owner-viewer/evidence/cleaning/${evidenceId}/original`)}`,
    { headers: { Cookie: viewer.cookie } },
  );
  assert.equal(original.status, 404);
  const limitedEvidence = await fetch(
    `${origin}${route(setup.organizationId, `owner-viewer/evidence/cleaning/${evidenceId}/thumbnail`)}`,
    { headers: { Cookie: limitedViewer.cookie } },
  );
  assert.equal(limitedEvidence.status, 404);
  await request(
    route(setup.organizationId, `owner-viewer/units/${other.unitA}`),
    404,
    { cookie: viewer.cookie },
  );
  await request(
    route(other.organizationId, `owner-viewer/units/${setup.unitA}`),
    404,
    { cookie: viewer.cookie },
  );
  await request(
    route(setup.organizationId, `owner-viewer/units/${setup.unitA}`),
    404,
    { cookie: outsider.cookie },
  );

  for (const [suffix, data] of [
    ["portfolio/units", { locationId: setup.locationA }],
    ["inventory", { kind: "asset" }],
    ["cleaning-jobs", { unitId: setup.unitA }],
    ["stays", { unitId: setup.unitA }],
    ["maintenance-jobs", { inventoryId: assetA.body.id }],
    ["owner-viewer/grants", { email: outsider.email, unitIds: [setup.unitA] }],
  ]) {
    await request(route(setup.organizationId, suffix), 404, {
      cookie: viewer.cookie,
      data,
      key: randomUUID(),
    });
  }

  const active = await request(
    route(setup.organizationId, "owner-viewer/grants"),
    200,
    { cookie: owner.cookie },
  );
  const unitAGrant = active.body.grants.find(
    (grant) =>
      grant.viewerUserId === viewer.userId && grant.unitId === setup.unitA,
  );
  assert.ok(unitAGrant);
  await request(
    route(setup.organizationId, `owner-viewer/grants/${unitAGrant.id}/revoke`),
    200,
    { cookie: owner.cookie, data: {} },
  );
  await request(
    route(setup.organizationId, `owner-viewer/units/${setup.unitA}`),
    404,
    { cookie: viewer.cookie },
  );
  const afterRevoke = await request(
    route(setup.organizationId, "owner-viewer/dashboard"),
    200,
    { cookie: viewer.cookie },
  );
  assert.equal(afterRevoke.body.counts.accessibleApartments, 1);
  assert.equal(afterRevoke.body.counts.inventoryRecords, 1);

  const refreshed = await signIn(viewer.email, viewer.password);
  const refreshedDashboard = await request(
    route(setup.organizationId, "owner-viewer/dashboard"),
    200,
    { cookie: refreshed.cookie },
  );
  assert.equal(refreshedDashboard.body.counts.accessibleApartments, 1);
});
