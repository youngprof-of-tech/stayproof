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

const png = Uint8Array.from(
  Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
    "base64",
  ),
);
const password = () => `A!${randomUUID()}z9`;
async function account(name) {
  const email = `${randomUUID()}@example.com`;
  const auth = await signupAndVerify({ name, email, password: password() });
  const session = await request("/api/auth/get-session", 200, {
    cookie: auth.cookie,
  });
  return { cookie: auth.cookie, email, userId: session.body.user.id };
}
const route = (organizationId, suffix) =>
  `/api/organizations/${organizationId}/${suffix}`;

async function upload({
  organizationId,
  jobId,
  itemId,
  stage,
  cookie,
  key = randomUUID(),
  bytes = png,
  originalBytes = bytes,
}) {
  const form = new FormData();
  for (const name of ["original", "thumbnail", "display"])
    form.append(
      name,
      new File([name === "original" ? originalBytes : bytes], `${name}.png`, {
        type: "image/png",
      }),
    );
  form.append("jobItemId", itemId);
  form.append("stage", stage);
  form.append("deviceCapturedAt", new Date().toISOString());
  const response = await fetch(
    `${origin}${route(organizationId, `cleaning-jobs/${jobId}/evidence`)}`,
    {
      method: "POST",
      headers: { Cookie: cookie, Origin: origin, "Idempotency-Key": key },
      body: form,
    },
  );
  return { response, body: await response.json(), key };
}

test("private evidence is validated, scoped, immutable and required before submission", async () => {
  const owner = await account("Evidence Manager");
  const cleaner = await account("Evidence Cleaner");
  const outsider = await account("Outside User");
  const unassigned = await account("Unassigned Cleaner");
  const organization = await request("/api/organizations", 201, {
    cookie: owner.cookie,
    data: {
      name: "Evidence Operations",
      businessType: "Shortlet Operator",
      country: "NG",
      currency: "NGN",
    },
  });
  const organizationId = organization.body.id;
  const location = await request(
    route(organizationId, "portfolio/locations"),
    201,
    {
      cookie: owner.cookie,
      key: randomUUID(),
      data: { name: "Lekki Evidence", country: "NG", timezone: "Africa/Lagos" },
    },
  );
  const revokedLocation = await request(
    route(organizationId, "portfolio/locations"),
    201,
    {
      cookie: owner.cookie,
      key: randomUUID(),
      data: {
        name: "Ikeja Evidence",
        country: "NG",
        timezone: "Africa/Lagos",
      },
    },
  );
  await request("/api/organizations", 201, {
    cookie: outsider.cookie,
    data: {
      name: "Outside Evidence Organization",
      businessType: "Shortlet Operator",
      country: "NG",
      currency: "NGN",
    },
  });
  const unit = await request(route(organizationId, "portfolio/units"), 201, {
    cookie: owner.cookie,
    key: randomUUID(),
    data: {
      locationId: location.body.id,
      buildingId: null,
      name: "Evidence Suite",
      apartmentType: "studio",
      bedroomCount: 1,
      bathroomCount: 1,
    },
  });
  await request(route(organizationId, "cleaners"), 201, {
    cookie: owner.cookie,
    data: { email: cleaner.email, locationIds: [location.body.id] },
  });
  await request(route(organizationId, "cleaners"), 201, {
    cookie: owner.cookie,
    data: { email: unassigned.email, locationIds: [location.body.id] },
  });
  const template = await request(
    route(organizationId, "checklist-templates"),
    201,
    {
      cookie: owner.cookie,
      data: {
        name: "Evidence turnover",
        scopeType: "apartment",
        items: [
          {
            stage: "before",
            itemType: "condition_check",
            label: "Before condition",
            required: true,
            evidenceRequired: true,
          },
          {
            stage: "after",
            itemType: "condition_check",
            label: "After condition",
            required: true,
            evidenceRequired: true,
          },
        ],
      },
    },
  );
  const created = await request(route(organizationId, "cleaning-jobs"), 201, {
    cookie: owner.cookie,
    key: randomUUID(),
    data: {
      unitId: unit.body.id,
      templateId: template.body.id,
      assignedCleanerId: cleaner.userId,
      jobType: "turnover",
      scheduledAt: new Date(Date.now() + 60000).toISOString(),
    },
  });
  let detail = await request(
    route(organizationId, `cleaning-jobs/${created.body.id}`),
    200,
    { cookie: cleaner.cookie },
  );
  await request(
    route(organizationId, `cleaning-jobs/${created.body.id}/start`),
    200,
    {
      cookie: cleaner.cookie,
      data: { version: detail.body.version },
    },
  );
  detail = await request(
    route(organizationId, `cleaning-jobs/${created.body.id}`),
    200,
    { cookie: cleaner.cookie },
  );
  for (const item of detail.body.items) {
    await request(
      route(
        organizationId,
        `cleaning-jobs/${created.body.id}/items/${item.id}`,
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
      route(organizationId, `cleaning-jobs/${created.body.id}`),
      200,
      { cookie: cleaner.cookie },
    );
  }
  await request(
    route(organizationId, `cleaning-jobs/${created.body.id}/submit`),
    409,
    {
      cookie: cleaner.cookie,
      key: randomUUID(),
      data: { version: detail.body.version },
    },
  );
  const [beforeItem, afterItem] = detail.body.items;
  const before = await upload({
    organizationId,
    jobId: created.body.id,
    itemId: beforeItem.id,
    stage: "before",
    cookie: cleaner.cookie,
  });
  assert.equal(before.response.status, 201);
  for (const variant of ["thumbnail", "display"]) {
    const cleanerVariant = await fetch(
      `${origin}${route(organizationId, `cleaning-jobs/${created.body.id}/evidence/${before.body.id}/${variant}`)}`,
      { headers: { Cookie: cleaner.cookie } },
    );
    assert.equal(cleanerVariant.status, 200);
  }
  const replay = await upload({
    organizationId,
    jobId: created.body.id,
    itemId: beforeItem.id,
    stage: "before",
    cookie: cleaner.cookie,
    key: before.key,
  });
  assert.equal(replay.response.status, 200);
  assert.equal(replay.body.id, before.body.id);
  const malformed = await upload({
    organizationId,
    jobId: created.body.id,
    itemId: afterItem.id,
    stage: "after",
    cookie: cleaner.cookie,
    bytes: new Uint8Array([137, 80, 78, 71]),
  });
  assert.equal(malformed.response.status, 400);
  const oversized = await upload({
    organizationId,
    jobId: created.body.id,
    itemId: afterItem.id,
    stage: "after",
    cookie: cleaner.cookie,
    originalBytes: new Uint8Array(8 * 1024 * 1024 + 1),
  });
  assert.equal(oversized.response.status, 400);
  const after = await upload({
    organizationId,
    jobId: created.body.id,
    itemId: afterItem.id,
    stage: "after",
    cookie: cleaner.cookie,
  });
  assert.equal(after.response.status, 201);
  const cleanerOriginal = await fetch(
    `${origin}${route(organizationId, `cleaning-jobs/${created.body.id}/evidence/${before.body.id}/original`)}`,
    { headers: { Cookie: cleaner.cookie } },
  );
  assert.equal(cleanerOriginal.status, 404);
  const ownerOriginal = await fetch(
    `${origin}${route(organizationId, `cleaning-jobs/${created.body.id}/evidence/${before.body.id}/original`)}`,
    { headers: { Cookie: owner.cookie } },
  );
  assert.equal(ownerOriginal.status, 200);
  assert.deepEqual(new Uint8Array(await ownerOriginal.arrayBuffer()), png);
  const outsiderDisplay = await fetch(
    `${origin}${route(organizationId, `cleaning-jobs/${created.body.id}/evidence/${before.body.id}/display`)}`,
    { headers: { Cookie: outsider.cookie } },
  );
  assert.equal(outsiderDisplay.status, 404);
  const unassignedDisplay = await fetch(
    `${origin}${route(organizationId, `cleaning-jobs/${created.body.id}/evidence/${before.body.id}/display`)}`,
    { headers: { Cookie: unassigned.cookie } },
  );
  assert.equal(unassignedDisplay.status, 404);
  await request(
    route(organizationId, `team-members/${cleaner.userId}/access`),
    200,
    {
      cookie: owner.cookie,
      data: {
        role: "cleaner",
        locationIds: [revokedLocation.body.id],
        unitIds: [],
      },
    },
  );
  for (const variant of ["thumbnail", "display"]) {
    const revokedVariant = await fetch(
      `${origin}${route(organizationId, `cleaning-jobs/${created.body.id}/evidence/${before.body.id}/${variant}`)}`,
      { headers: { Cookie: cleaner.cookie } },
    );
    assert.equal(revokedVariant.status, 404);
  }
  const revokedReplay = await upload({
    organizationId,
    jobId: created.body.id,
    itemId: beforeItem.id,
    stage: "before",
    cookie: cleaner.cookie,
    key: before.key,
  });
  assert.equal(revokedReplay.response.status, 404);
  const revokedUpload = await upload({
    organizationId,
    jobId: created.body.id,
    itemId: afterItem.id,
    stage: "after",
    cookie: cleaner.cookie,
  });
  assert.equal(revokedUpload.response.status, 404);
  const managerAfterRevocation = await fetch(
    `${origin}${route(organizationId, `cleaning-jobs/${created.body.id}/evidence/${before.body.id}/display`)}`,
    { headers: { Cookie: owner.cookie } },
  );
  assert.equal(managerAfterRevocation.status, 200);
  const crossOrganizationDisplay = await fetch(
    `${origin}${route(organizationId, `cleaning-jobs/${created.body.id}/evidence/${before.body.id}/thumbnail`)}`,
    { headers: { Cookie: outsider.cookie } },
  );
  assert.equal(crossOrganizationDisplay.status, 404);
  await request(
    route(organizationId, `team-members/${cleaner.userId}/access`),
    200,
    {
      cookie: owner.cookie,
      data: {
        role: "cleaner",
        locationIds: [location.body.id],
        unitIds: [],
      },
    },
  );
  detail = await request(
    route(organizationId, `cleaning-jobs/${created.body.id}`),
    200,
    { cookie: cleaner.cookie },
  );
  assert.equal(detail.body.evidence.length, 2);
  await request(
    route(organizationId, `cleaning-jobs/${created.body.id}/submit`),
    201,
    {
      cookie: cleaner.cookie,
      key: randomUUID(),
      data: { version: detail.body.version },
    },
  );
  const closedUpload = await upload({
    organizationId,
    jobId: created.body.id,
    itemId: afterItem.id,
    stage: "after",
    cookie: cleaner.cookie,
  });
  assert.equal(closedUpload.response.status, 409);
});
