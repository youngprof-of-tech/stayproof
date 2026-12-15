import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { spawnSync } from "node:child_process";
import { test } from "node:test";
import {
  apiRequest as request,
  origin,
  signupAndVerify,
} from "./auth.fixture.mjs";

async function account(name) {
  const email = `${randomUUID()}@example.com`;
  const password = `Qr!${randomUUID()}a9`;
  const auth = await signupAndVerify({ name, email, password });
  const session = await request("/api/auth/get-session", 200, {
    cookie: auth.cookie,
  });
  return { cookie: auth.cookie, email, userId: session.body.user.id };
}
const route = (organizationId, suffix) =>
  `/api/organizations/${organizationId}/${suffix}`;

function localSql(statement) {
  const result = spawnSync(
    process.execPath,
    [
      "node_modules/wrangler/bin/wrangler.js",
      "d1",
      "execute",
      "stayproof",
      "--local",
      "--command",
      statement,
    ],
    { encoding: "utf8" },
  );
  assert.equal(result.status, 0, result.stderr || result.stdout);
}

function postRaw(path, cookie, data) {
  return fetch(`${origin}${path}`, {
    method: "POST",
    headers: {
      Cookie: cookie,
      Origin: origin,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(data),
  });
}

test("Phase 6C preserves permanent assets across secure label and verification history", async () => {
  const owner = await account("QR Owner");
  const outsider = await account("QR Outsider");
  const organization = await request("/api/organizations", 201, {
    cookie: owner.cookie,
    data: {
      name: "QR Test Stays",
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
    name: "QR Location",
    country: "NG",
    timezone: "Africa/Lagos",
  });
  const unit = await create("portfolio/units", {
    locationId: location.body.id,
    buildingId: null,
    name: "QR Apartment",
    apartmentType: "studio",
    bedroomCount: 1,
    bathroomCount: 1,
  });
  const asset = await create("inventory", {
    kind: "asset",
    name: "PlayStation 5",
    category: "Entertainment",
    quantity: 1,
    initialCondition: "Good",
    serialNumber: "SECRET-SERIAL-123",
    placement: {
      locationId: location.body.id,
      type: "unit",
      targetId: unit.body.id,
    },
  });
  const key = randomUUID();
  const label = await request(route(organizationId, "qr/labels"), 201, {
    cookie: owner.cookie,
    data: { inventoryId: asset.body.id, idempotencyKey: key },
  });
  assert.match(label.body.printablePayload, /^SPQ1\.[A-Za-z0-9_-]{43}$/);
  assert.ok(!label.body.printablePayload.includes(asset.body.id));
  const replay = await request(route(organizationId, "qr/labels"), 200, {
    cookie: owner.cookie,
    data: { inventoryId: asset.body.id, idempotencyKey: key },
  });
  assert.equal(replay.body.id, label.body.id);
  assert.equal(replay.body.printablePayload, null);
  await request(route(organizationId, "qr/labels"), 409, {
    cookie: owner.cookie,
    data: { inventoryId: asset.body.id, idempotencyKey: randomUUID() },
  });
  const lookup = await request(route(organizationId, "qr/lookup"), 200, {
    cookie: owner.cookie,
    data: { payload: label.body.printablePayload, contextType: "inventory" },
  });
  assert.equal(lookup.body.inventoryId, asset.body.id);
  assert.equal(lookup.body.serialNumberStatus, "registered");
  assert.ok(!("serialNumber" in lookup.body));
  await request(route(organizationId, "qr/lookup"), 404, {
    cookie: outsider.cookie,
    data: { payload: label.body.printablePayload, contextType: "inventory" },
  });
  await request(route(organizationId, "qr/lookup"), 404, {
    cookie: owner.cookie,
    data: { payload: `SPQ1.${"A".repeat(43)}`, contextType: "inventory" },
  });
  await request(
    route(organizationId, `qr/labels/${label.body.id}/lifecycle`),
    200,
    {
      cookie: owner.cookie,
      data: { action: "confirm_attachment", idempotencyKey: randomUUID() },
    },
  );
  const observationKey = randomUUID();
  await request(route(organizationId, "qr/verifications"), 409, {
    cookie: owner.cookie,
    data: {
      labelId: label.body.id,
      inventoryId: asset.body.id,
      method: "qr_scan",
      contextType: "inventory",
      presence: "present",
      labelIntegrity: "intact",
      serialComparison: "matched",
      idempotencyKey: randomUUID(),
    },
  });
  const observation = await request(
    route(organizationId, "qr/verifications"),
    201,
    {
      cookie: owner.cookie,
      data: {
        labelId: label.body.id,
        identificationProof: lookup.body.identificationProof,
        inventoryId: asset.body.id,
        method: "qr_scan",
        contextType: "inventory",
        presence: "present",
        labelIntegrity: "intact",
        serialComparison: "matched",
        idempotencyKey: observationKey,
      },
    },
  );
  const observationReplay = await request(
    route(organizationId, "qr/verifications"),
    200,
    {
      cookie: owner.cookie,
      data: {
        labelId: label.body.id,
        identificationProof: lookup.body.identificationProof,
        inventoryId: asset.body.id,
        method: "qr_scan",
        contextType: "inventory",
        presence: "present",
        labelIntegrity: "intact",
        serialComparison: "matched",
        idempotencyKey: observationKey,
      },
    },
  );
  assert.equal(observationReplay.body.id, observation.body.id);
  await request(
    route(organizationId, `qr/labels/${asset.body.id}/requirements`),
    200,
    {
      cookie: owner.cookie,
      data: {
        serialComparisonRequired: true,
        photographRequired: true,
        functionalCheckRequired: false,
      },
    },
  );
  await request(
    route(organizationId, `qr/verifications/${observation.body.id}/review`),
    409,
    {
      cookie: owner.cookie,
      data: {
        action: "reviewed",
        note: "Manager independently reviewed the synthetic observation.",
      },
    },
  );
  const replacement = await request(
    route(organizationId, `qr/labels/${label.body.id}/lifecycle`),
    200,
    {
      cookie: owner.cookie,
      data: { action: "replace", idempotencyKey: randomUUID() },
    },
  );
  assert.match(replacement.body.printablePayload, /^SPQ1\./);
  await request(route(organizationId, "qr/lookup"), 404, {
    cookie: owner.cookie,
    data: { payload: label.body.printablePayload, contextType: "inventory" },
  });
  const history = await request(
    route(organizationId, `qr/labels/${asset.body.id}/history`),
    200,
    { cookie: owner.cookie },
  );
  assert.equal(history.body.labels.length, 2);
  assert.equal(history.body.verifications.length, 1);
  assert.equal(history.body.verifications[0].id, observation.body.id);
  assert.equal(history.body.verifications[0].reviewStatus, "recorded");
  assert.equal(history.body.requirements.serialComparisonRequired, 1);

  const concurrentAsset = await create("inventory", {
    kind: "fixture",
    name: "Concurrent Mirror",
    category: "Fixtures",
    quantity: 1,
    expectedCondition: "Intact",
    placement: {
      locationId: location.body.id,
      type: "unit",
      targetId: unit.body.id,
    },
  });
  const post = (path, data) =>
    fetch(`${origin}${route(organizationId, path)}`, {
      method: "POST",
      headers: {
        Cookie: owner.cookie,
        Origin: origin,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(data),
    });
  const generationRace = await Promise.all([
    post("qr/labels", {
      inventoryId: concurrentAsset.body.id,
      idempotencyKey: randomUUID(),
    }),
    post("qr/labels", {
      inventoryId: concurrentAsset.body.id,
      idempotencyKey: randomUUID(),
    }),
  ]);
  assert.deepEqual(
    generationRace.map((response) => response.status).sort(),
    [201, 409],
  );
  const concurrentLabel = await generationRace
    .find((response) => response.status === 201)
    .json();
  const replacementRace = await Promise.all([
    post(`qr/labels/${concurrentLabel.id}/lifecycle`, {
      action: "replace",
      idempotencyKey: randomUUID(),
    }),
    post(`qr/labels/${concurrentLabel.id}/lifecycle`, {
      action: "replace",
      idempotencyKey: randomUUID(),
    }),
  ]);
  assert.deepEqual(
    replacementRace.map((response) => response.status).sort(),
    [200, 409],
  );
});

test("Phase 6C binds cleaner, technician and viewer access to current assignments", async () => {
  const owner = await account("Scoped QR Owner");
  const cleaner = await account("Scoped QR Cleaner");
  const technician = await account("Scoped QR Technician");
  const viewer = await account("Scoped QR Viewer");
  const organization = await request("/api/organizations", 201, {
    cookie: owner.cookie,
    data: {
      name: "Scoped QR Stays",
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
    name: "Scoped Location",
    country: "NG",
    timezone: "Africa/Lagos",
  });
  const otherLocation = await create("portfolio/locations", {
    name: "Other Location",
    country: "NG",
    timezone: "Africa/Lagos",
  });
  const unit = await create("portfolio/units", {
    locationId: location.body.id,
    buildingId: null,
    name: "Scoped Apartment",
    apartmentType: "studio",
    bedroomCount: 1,
    bathroomCount: 1,
  });
  const otherUnit = await create("portfolio/units", {
    locationId: otherLocation.body.id,
    buildingId: null,
    name: "Other Apartment",
    apartmentType: "studio",
    bedroomCount: 1,
    bathroomCount: 1,
  });
  const asset = await create("inventory", {
    kind: "asset",
    name: "Scoped Television",
    category: "Entertainment",
    quantity: 1,
    initialCondition: "Good",
    placement: {
      locationId: location.body.id,
      type: "unit",
      targetId: unit.body.id,
    },
  });
  const otherAsset = await create("inventory", {
    kind: "asset",
    name: "Other Television",
    category: "Entertainment",
    quantity: 1,
    initialCondition: "Good",
    placement: {
      locationId: otherLocation.body.id,
      type: "unit",
      targetId: otherUnit.body.id,
    },
  });
  const label = await request(route(organizationId, "qr/labels"), 201, {
    cookie: owner.cookie,
    data: { inventoryId: asset.body.id, idempotencyKey: randomUUID() },
  });
  const otherLabel = await request(route(organizationId, "qr/labels"), 201, {
    cookie: owner.cookie,
    data: { inventoryId: otherAsset.body.id, idempotencyKey: randomUUID() },
  });
  await request(route(organizationId, "cleaners"), 201, {
    cookie: owner.cookie,
    data: { email: cleaner.email, locationIds: [location.body.id] },
  });
  const template = await create("checklist-templates", {
    name: "QR turnover",
    scopeType: "apartment",
    items: [
      {
        stage: "before",
        itemType: "condition_check",
        label: "Verify registered assets",
        required: true,
        evidenceRequired: false,
      },
    ],
  });
  const cleaning = await create("cleaning-jobs", {
    unitId: unit.body.id,
    templateId: template.body.id,
    assignedCleanerId: cleaner.userId,
    jobType: "turnover",
    scheduledAt: new Date(Date.now() + 60_000).toISOString(),
  });
  await request(route(organizationId, "maintenance-workers"), 201, {
    cookie: owner.cookie,
    data: { email: technician.email, locationIds: [location.body.id] },
  });
  const maintenance = await create("maintenance-jobs", {
    inventoryId: asset.body.id,
    priority: "normal",
    description: "Synthetic scoped QR repair.",
  });
  const maintenanceDetail = await request(
    route(organizationId, `maintenance-jobs/${maintenance.body.id}`),
    200,
    { cookie: owner.cookie },
  );
  await request(
    route(organizationId, `maintenance-jobs/${maintenance.body.id}/assign`),
    200,
    {
      cookie: owner.cookie,
      data: {
        workerId: technician.userId,
        version: maintenanceDetail.body.version,
      },
    },
  );
  await request(route(organizationId, "owner-viewer/grants"), 201, {
    cookie: owner.cookie,
    data: { email: viewer.email, unitIds: [unit.body.id] },
  });

  const lookup = (cookie, payload, contextType, contextId, status) =>
    request(route(organizationId, "qr/lookup"), status, {
      cookie,
      data: { payload, contextType, ...(contextId && { contextId }) },
    });
  await lookup(
    cleaner.cookie,
    label.body.printablePayload,
    "inventory",
    null,
    404,
  );
  const cleanerAsset = await lookup(
    cleaner.cookie,
    label.body.printablePayload,
    "cleaning_job",
    cleaning.body.id,
    200,
  );
  assert.equal(cleanerAsset.body.inventoryId, asset.body.id);
  await lookup(
    owner.cookie,
    otherLabel.body.printablePayload,
    "cleaning_job",
    cleaning.body.id,
    404,
  );
  await lookup(
    owner.cookie,
    label.body.printablePayload,
    "cleaning_job",
    randomUUID(),
    404,
  );
  await lookup(
    cleaner.cookie,
    otherLabel.body.printablePayload,
    "cleaning_job",
    cleaning.body.id,
    404,
  );
  const cleanerObservation = await request(
    route(organizationId, "qr/verifications"),
    201,
    {
      cookie: cleaner.cookie,
      data: {
        labelId: label.body.id,
        identificationProof: cleanerAsset.body.identificationProof,
        inventoryId: asset.body.id,
        method: "qr_scan",
        contextType: "cleaning_job",
        contextId: cleaning.body.id,
        presence: "present",
        labelIntegrity: "intact",
        serialComparison: "not_checked",
        idempotencyKey: randomUUID(),
      },
    },
  );
  await request(
    route(
      organizationId,
      `qr/verifications/${cleanerObservation.body.id}/review`,
    ),
    200,
    {
      cookie: owner.cookie,
      data: { action: "reviewed", note: "Independent manager review." },
    },
  );

  const revokedProof = await lookup(
    cleaner.cookie,
    label.body.printablePayload,
    "cleaning_job",
    cleaning.body.id,
    200,
  );
  const revokedAt = new Date().toISOString();
  localSql(
    `UPDATE cleaner_location_access SET revoked_at='${revokedAt}',revoked_by='${owner.userId}' WHERE organization_id='${organizationId}' AND user_id='${cleaner.userId}' AND location_id='${location.body.id}'`,
  );
  await request(route(organizationId, "qr/verifications"), 404, {
    cookie: cleaner.cookie,
    data: {
      labelId: label.body.id,
      identificationProof: revokedProof.body.identificationProof,
      inventoryId: asset.body.id,
      method: "qr_scan",
      contextType: "cleaning_job",
      contextId: cleaning.body.id,
      presence: "present",
      labelIntegrity: "intact",
      serialComparison: "matched",
      idempotencyKey: randomUUID(),
    },
  });
  localSql(
    `UPDATE cleaner_location_access SET revoked_at=NULL,revoked_by=NULL WHERE organization_id='${organizationId}' AND user_id='${cleaner.userId}' AND location_id='${location.body.id}'`,
  );

  const movedProof = await lookup(
    cleaner.cookie,
    label.body.printablePayload,
    "cleaning_job",
    cleaning.body.id,
    200,
  );
  localSql(
    `UPDATE inventory_placements SET location_id='${otherLocation.body.id}',unit_id='${otherUnit.body.id}' WHERE organization_id='${organizationId}' AND inventory_id='${asset.body.id}'`,
  );
  await request(route(organizationId, "qr/verifications"), 409, {
    cookie: cleaner.cookie,
    data: {
      labelId: label.body.id,
      identificationProof: movedProof.body.identificationProof,
      inventoryId: asset.body.id,
      method: "qr_scan",
      contextType: "cleaning_job",
      contextId: cleaning.body.id,
      presence: "present",
      labelIntegrity: "intact",
      serialComparison: "matched",
      idempotencyKey: randomUUID(),
    },
  });
  localSql(
    `UPDATE inventory_placements SET location_id='${location.body.id}',unit_id='${unit.body.id}' WHERE organization_id='${organizationId}' AND inventory_id='${asset.body.id}'`,
  );

  await request(
    route(organizationId, `qr/labels/${asset.body.id}/requirements`),
    200,
    {
      cookie: owner.cookie,
      data: {
        serialComparisonRequired: true,
        photographRequired: true,
        functionalCheckRequired: true,
      },
    },
  );
  const incompleteKey = randomUUID();
  const incomplete = await request(
    route(organizationId, "qr/verifications"),
    201,
    {
      cookie: cleaner.cookie,
      data: {
        inventoryId: asset.body.id,
        method: "manual_reference",
        contextType: "cleaning_job",
        contextId: cleaning.body.id,
        presence: "present",
        labelIntegrity: "not_observed",
        serialComparison: "not_checked",
        functionalResult: "not_checked",
        evidenceRefs: [],
        idempotencyKey: incompleteKey,
      },
    },
  );
  assert.equal(incomplete.body.completionStatus, "incomplete");
  assert.equal(incomplete.body.reviewStatus, "review_required");
  await request(route(organizationId, "qr/verifications"), 409, {
    cookie: cleaner.cookie,
    data: {
      inventoryId: asset.body.id,
      method: "manual_reference",
      contextType: "cleaning_job",
      contextId: cleaning.body.id,
      presence: "present_damaged",
      labelIntegrity: "damaged",
      serialComparison: "not_checked",
      functionalResult: "not_checked",
      evidenceRefs: [],
      idempotencyKey: incompleteKey,
    },
  });
  const reviewPath = route(
    organizationId,
    `qr/verifications/${incomplete.body.id}/review`,
  );
  const reviewRace = await Promise.all([
    postRaw(reviewPath, owner.cookie, {
      action: "reviewed",
      note: "Independent concurrent review A.",
    }),
    postRaw(reviewPath, owner.cookie, {
      action: "reviewed",
      note: "Independent concurrent review B.",
    }),
  ]);
  assert.deepEqual(
    reviewRace.map((response) => response.status).sort(),
    [200, 409],
  );

  const technicianAsset = await lookup(
    technician.cookie,
    label.body.printablePayload,
    "maintenance_job",
    maintenance.body.id,
    200,
  );
  await lookup(
    technician.cookie,
    otherLabel.body.printablePayload,
    "maintenance_job",
    maintenance.body.id,
    404,
  );
  await request(route(organizationId, "qr/verifications"), 201, {
    cookie: technician.cookie,
    data: {
      labelId: label.body.id,
      identificationProof: technicianAsset.body.identificationProof,
      inventoryId: asset.body.id,
      method: "qr_scan",
      contextType: "maintenance_job",
      contextId: maintenance.body.id,
      presence: "present_faulty",
      labelIntegrity: "intact",
      serialComparison: "matched",
      functionalResult: "failed",
      idempotencyKey: randomUUID(),
    },
  });

  await lookup(
    viewer.cookie,
    label.body.printablePayload,
    "inventory",
    null,
    404,
  );
  const history = await request(
    route(organizationId, `qr/labels/${asset.body.id}/history`),
    200,
    { cookie: viewer.cookie },
  );
  assert.equal(history.body.verifications.length, 3);
  assert.ok(!("actorName" in history.body.verifications[0]));
  assert.ok(!("conditionNote" in history.body.verifications[0]));
  assert.ok(!("contextId" in history.body.verifications[0]));
  await request(route(organizationId, "qr/verifications"), 409, {
    cookie: viewer.cookie,
    data: {
      inventoryId: asset.body.id,
      method: "manual_reference",
      contextType: "inventory",
      presence: "present",
      idempotencyKey: randomUUID(),
    },
  });
  await request(route(organizationId, "qr/labels"), 404, {
    cookie: viewer.cookie,
    data: { inventoryId: asset.body.id, idempotencyKey: randomUUID() },
  });

  localSql(
    `UPDATE cleaning_jobs SET status='closed' WHERE organization_id='${organizationId}' AND id='${cleaning.body.id}'`,
  );
  await lookup(
    owner.cookie,
    label.body.printablePayload,
    "cleaning_job",
    cleaning.body.id,
    404,
  );
  localSql(
    `UPDATE cleaning_jobs SET status='assigned' WHERE organization_id='${organizationId}' AND id='${cleaning.body.id}'`,
  );

  const replacementProof = await lookup(
    owner.cookie,
    label.body.printablePayload,
    "inventory",
    null,
    200,
  );
  await request(
    route(organizationId, `qr/labels/${label.body.id}/lifecycle`),
    200,
    {
      cookie: owner.cookie,
      data: { action: "replace", idempotencyKey: randomUUID() },
    },
  );
  await request(route(organizationId, "qr/verifications"), 409, {
    cookie: owner.cookie,
    data: {
      labelId: label.body.id,
      identificationProof: replacementProof.body.identificationProof,
      inventoryId: asset.body.id,
      method: "qr_scan",
      contextType: "inventory",
      presence: "present",
      labelIntegrity: "intact",
      serialComparison: "matched",
      functionalResult: "passed",
      idempotencyKey: randomUUID(),
    },
  });
});
