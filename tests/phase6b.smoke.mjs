import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { test } from "node:test";
import {
  apiRequest as request,
  origin,
  signupAndVerify,
} from "./auth.fixture.mjs";

async function account(name) {
  const email = `${randomUUID()}@example.com`;
  const password = `Report!${randomUUID()}a9`;
  const auth = await signupAndVerify({ name, email, password });
  const session = await request("/api/auth/get-session", 200, {
    cookie: auth.cookie,
  });
  return { cookie: auth.cookie, email, userId: session.body.user.id };
}
const route = (organizationId, suffix) =>
  `/api/organizations/${organizationId}/${suffix}`;

test("Phase 6B creates immutable scoped reports and non-destructive lifecycle records", async () => {
  const owner = await account("Report Owner");
  const viewer = await account("Property Viewer");
  const outsider = await account("Outside User");
  const organization = await request("/api/organizations", 201, {
    cookie: owner.cookie,
    data: {
      name: "Accountable Stays",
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
    name: "Lekki Reports",
    country: "NG",
    timezone: "Africa/Lagos",
  });
  const unit = await create("portfolio/units", {
    locationId: location.body.id,
    buildingId: null,
    name: "Report Suite",
    apartmentType: "studio",
    bedroomCount: 1,
    bathroomCount: 1,
  });
  const asset = await create("inventory", {
    kind: "asset",
    name: "Television",
    category: "Entertainment",
    quantity: 1,
    initialCondition: "Good",
    placement: {
      locationId: location.body.id,
      type: "unit",
      targetId: unit.body.id,
    },
  });
  const template = await create("checklist-templates", {
    name: "Report turnover",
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
  });
  const cleaner = await account("Report Cleaner");
  await request(route(organizationId, "cleaners"), 201, {
    cookie: owner.cookie,
    data: { email: cleaner.email, locationIds: [location.body.id] },
  });
  const cleaning = await create("cleaning-jobs", {
    unitId: unit.body.id,
    templateId: template.body.id,
    assignedCleanerId: cleaner.userId,
    jobType: "turnover",
    scheduledAt: new Date(Date.now() + 60_000).toISOString(),
  });
  const maintenance = await create("maintenance-jobs", {
    inventoryId: asset.body.id,
    priority: "normal",
    description: "Screen intermittently loses power.",
  });
  const stay = await create("stays", {
    unitId: unit.body.id,
    expectedArrivalAt: new Date(Date.now() + 3_600_000).toISOString(),
    expectedCheckoutAt: new Date(Date.now() + 172_800_000).toISOString(),
    externalReference: "SYNTHETIC-REPORT",
  });
  const qrLabel = await request(route(organizationId, "qr/labels"), 201, {
    cookie: owner.cookie,
    data: { inventoryId: asset.body.id, idempotencyKey: randomUUID() },
  });
  for (const [contextType, contextId] of [
    ["cleaning_job", cleaning.body.id],
    ["maintenance_job", maintenance.body.id],
  ]) {
    const identified = await request(route(organizationId, "qr/lookup"), 200, {
      cookie: owner.cookie,
      data: {
        payload: qrLabel.body.printablePayload,
        captureMethod: "manual_payload",
        contextType,
        contextId,
      },
    });
    await request(route(organizationId, "qr/verifications"), 201, {
      cookie: owner.cookie,
      data: {
        labelId: qrLabel.body.id,
        identificationProof: identified.body.identificationProof,
        inventoryId: asset.body.id,
        method: "qr_scan",
        contextType,
        contextId,
        presence: "present",
        labelIntegrity: "intact",
        serialComparison: "matched",
        idempotencyKey: randomUUID(),
      },
    });
  }

  const reportsPath = route(organizationId, "reports");
  const generated = [];
  for (const [reportType, sourceId] of [
    ["cleaning", cleaning.body.id],
    ["maintenance", maintenance.body.id],
    ["guest_condition", stay.body.id],
    ["investigation", stay.body.id],
  ]) {
    const key = randomUUID();
    const result = await request(reportsPath, 201, {
      cookie: owner.cookie,
      data: { reportType, sourceId, audience: "manager", idempotencyKey: key },
    });
    assert.match(result.body.digest, /^[a-f0-9]{64}$/);
    const replay = await request(reportsPath, 200, {
      cookie: owner.cookie,
      data: { reportType, sourceId, audience: "manager", idempotencyKey: key },
    });
    assert.equal(replay.body.id, result.body.id);
    assert.equal(replay.body.replayed, true);
    const manifest = await request(
      `${reportsPath}/${result.body.id}/manifest`,
      200,
      { cookie: owner.cookie },
    );
    assert.equal(manifest.body.reportVersion, 1);
    if (["cleaning", "maintenance"].includes(reportType)) {
      assert.equal(manifest.body.manifest.snapshot.qrVerifications.length, 1);
      assert.ok(!JSON.stringify(manifest.body).includes("SPQ1."));
    }
    assert.match(manifest.body.manifestSha256, /^[a-f0-9]{64}$/);
    const pdf = await fetch(
      `${origin}${reportsPath}/${result.body.id}/download`,
      { headers: { Cookie: owner.cookie, Origin: origin } },
    );
    assert.equal(pdf.status, 200);
    assert.equal(pdf.headers.get("content-type"), "application/pdf");
    const pdfBytes = Buffer.from(await pdf.arrayBuffer());
    assert.equal(pdfBytes.subarray(0, 4).toString(), "%PDF");
    if (process.env.STAYPROOF_WRITE_SAMPLES === "1") {
      await mkdir("docs/qa", { recursive: true });
      await writeFile(`docs/qa/phase6b-sample-${reportType}.pdf`, pdfBytes);
    }
    generated.push(result.body.id);
  }

  await request(reportsPath, 404, { cookie: outsider.cookie });
  await request(`${reportsPath}/${generated[0]}/download`, 404, {
    cookie: outsider.cookie,
  });
  await request(reportsPath, 404, { cookie: cleaner.cookie });

  const grant = await request(
    route(organizationId, "owner-viewer/grants"),
    201,
    {
      cookie: owner.cookie,
      data: { email: viewer.email, unitIds: [unit.body.id] },
    },
  );
  const viewerList = await request(reportsPath, 200, { cookie: viewer.cookie });
  assert.ok(!viewerList.body.reports.some((item) => item.id === generated[0]));
  await request(`${reportsPath}/${generated[0]}/manifest`, 404, {
    cookie: viewer.cookie,
  });
  const ownerFacing = await request(reportsPath, 201, {
    cookie: owner.cookie,
    data: {
      reportType: "cleaning",
      sourceId: cleaning.body.id,
      audience: "owner_viewer",
      idempotencyKey: randomUUID(),
    },
  });
  const ownerManifest = await request(
    `${reportsPath}/${ownerFacing.body.id}/manifest`,
    200,
    { cookie: viewer.cookie },
  );
  assert.equal(ownerManifest.body.manifest.audience, "owner_viewer");
  assert.ok(!JSON.stringify(ownerManifest.body).includes("cleanerName"));
  assert.ok(!JSON.stringify(ownerManifest.body).includes("detail_json"));
  await request(
    route(
      organizationId,
      `owner-viewer/grants/${grant.body.grantIds[0]}/revoke`,
    ),
    200,
    { cookie: owner.cookie, data: {} },
  );
  await request(`${reportsPath}/${ownerFacing.body.id}/download`, 404, {
    cookie: viewer.cookie,
  });

  await request(
    route(organizationId, "evidence-lifecycle/retention-policies"),
    200,
    {
      cookie: owner.cookie,
      data: { category: "generated_report", retentionDays: 365 },
    },
  );
  const hold = await request(
    route(organizationId, "evidence-lifecycle/holds"),
    201,
    {
      cookie: owner.cookie,
      data: {
        resourceType: "report",
        resourceId: generated[0],
        reason: "Preserve for an active synthetic investigation.",
      },
    },
  );
  assert.ok(hold.body.id);
  const lifecycleKey = randomUUID();
  const lifecycle = await request(
    route(organizationId, "evidence-lifecycle/requests"),
    201,
    {
      cookie: owner.cookie,
      data: {
        resourceType: "report",
        resourceId: generated[0],
        action: "delete",
        reason: "Synthetic privacy request pending authorized review.",
        idempotencyKey: lifecycleKey,
      },
    },
  );
  assert.equal(lifecycle.body.status, "held");
  const lifecycleReplay = await request(
    route(organizationId, "evidence-lifecycle/requests"),
    200,
    {
      cookie: owner.cookie,
      data: {
        resourceType: "report",
        resourceId: generated[0],
        action: "delete",
        reason: "Synthetic privacy request pending authorized review.",
        idempotencyKey: lifecycleKey,
      },
    },
  );
  assert.equal(lifecycleReplay.body.replayed, true);
  const policies = await request(
    route(organizationId, "evidence-lifecycle"),
    200,
    { cookie: owner.cookie },
  );
  assert.equal(policies.body.automaticDeletionEnabled, false);
  assert.equal(policies.body.requests[0].status, "held");
});
