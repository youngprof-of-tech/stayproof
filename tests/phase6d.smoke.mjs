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
  const auth = await signupAndVerify({
    name,
    email,
    password: `Responsible!9-${randomUUID()}`,
  });
  const session = await request("/api/auth/get-session", 200, {
    cookie: auth.cookie,
  });
  return { cookie: auth.cookie, userId: session.body.user.id };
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

function localRows(statement) {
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
      "--json",
    ],
    { encoding: "utf8" },
  );
  assert.equal(result.status, 0, result.stderr || result.stdout);
  return JSON.parse(result.stdout)[0].results;
}

test("Phase 6D versions voluntary pilot terms and prevents unsupported reward conclusions", async () => {
  const owner = await account("Responsible Stay Owner");
  const outsider = await account("Outside Operator");
  const organization = await request("/api/organizations", 201, {
    cookie: owner.cookie,
    data: {
      name: "Responsible Stay Pilot",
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
    name: "Pilot Location",
    country: "NG",
    timezone: "Africa/Lagos",
  });
  const unit = await create("portfolio/units", {
    locationId: location.body.id,
    buildingId: null,
    name: "Pilot Apartment",
    apartmentType: "studio",
    bedroomCount: 1,
    bathroomCount: 1,
  });
  const locationManager = await account("Responsible Stay Location Manager");
  const assignedAt = new Date().toISOString();
  localSql(
    `INSERT INTO memberships VALUES ('${organizationId}','${locationManager.userId}','manager','${assignedAt}'); INSERT INTO membership_scopes VALUES ('${organizationId}','${locationManager.userId}','location','${assignedAt}','${assignedAt}'); INSERT INTO location_assignments VALUES ('${organizationId}','${location.body.id}','${locationManager.userId}','${assignedAt}')`,
  );
  const start = new Date(Date.now() + 86_400_000).toISOString();
  const end = new Date(Date.now() + 172_800_000).toISOString();
  const stay = await create("stays", {
    unitId: unit.body.id,
    expectedArrivalAt: start,
    expectedCheckoutAt: end,
  });
  let dashboard = await request(
    route(organizationId, "responsible-stay"),
    200,
    {
      cookie: owner.cookie,
    },
  );
  assert.equal(dashboard.body.program, null);
  await request(route(organizationId, "responsible-stay/participations"), 400, {
    cookie: owner.cookie,
    key: randomUUID(),
    data: { stayId: stay.body.id, voluntaryAgreement: true, informedAt: start },
  });
  const configured = await request(
    route(organizationId, "responsible-stay/configuration"),
    200,
    {
      cookie: owner.cookie,
      data: {
        enabled: true,
        unitIds: [unit.body.id],
        eligibilityConditions:
          "Voluntary participation and manager-reviewed evidence.",
        propertyCareRequirements: "Follow the documented apartment care rules.",
        energyTargetValue: 20,
        energyTargetUnit: "kWh",
        rewardType: "future_stay_discount",
        maximumRewardMinor: 100000,
        currency: "NGN",
        terms: "Pilot terms version one.",
        effectiveFrom: new Date().toISOString(),
        effectiveUntil: null,
      },
    },
  );
  assert.ok(configured.body.ruleVersionId);
  await request(route(organizationId, "responsible-stay/configuration"), 403, {
    cookie: locationManager.cookie,
    data: {
      enabled: false,
      unitIds: [],
      eligibilityConditions: "A location manager must not replace these rules.",
      propertyCareRequirements: "No unauthorized changes.",
      energyTargetValue: null,
      energyTargetUnit: null,
      rewardType: "future_stay_discount",
      maximumRewardMinor: 0,
      currency: "NGN",
      terms: "Unauthorized location-manager attempt.",
      effectiveFrom: new Date().toISOString(),
      effectiveUntil: null,
    },
  });
  await request(route(organizationId, "responsible-stay/participations"), 400, {
    cookie: owner.cookie,
    key: randomUUID(),
    data: {
      stayId: stay.body.id,
      voluntaryAgreement: false,
      informedAt: new Date().toISOString(),
    },
  });
  const key = randomUUID();
  const participation = await request(
    route(organizationId, "responsible-stay/participations"),
    201,
    {
      cookie: owner.cookie,
      key,
      data: {
        stayId: stay.body.id,
        voluntaryAgreement: true,
        informedAt: start,
      },
    },
  );
  const replay = await request(
    route(organizationId, "responsible-stay/participations"),
    200,
    {
      cookie: owner.cookie,
      key,
      data: {
        stayId: stay.body.id,
        voluntaryAgreement: true,
        informedAt: start,
      },
    },
  );
  assert.equal(replay.body.id, participation.body.id);
  await request(route(organizationId, "responsible-stay/participations"), 409, {
    cookie: owner.cookie,
    key,
    data: {
      stayId: stay.body.id,
      voluntaryAgreement: false,
      informedAt: start,
    },
  });
  dashboard = await request(route(organizationId, "responsible-stay"), 200, {
    cookie: owner.cookie,
  });
  await request(route(organizationId, "responsible-stay/configuration"), 200, {
    cookie: owner.cookie,
    data: {
      enabled: true,
      unitIds: [unit.body.id],
      eligibilityConditions:
        "Updated rules for future participating stays only.",
      propertyCareRequirements: "Updated care terms.",
      energyTargetValue: null,
      energyTargetUnit: null,
      rewardType: "complimentary_service",
      maximumRewardMinor: 50000,
      currency: "NGN",
      terms: "Pilot terms version two.",
      effectiveFrom: new Date().toISOString(),
      effectiveUntil: null,
      version: dashboard.body.program.version,
    },
  });
  let detail = await request(
    route(
      organizationId,
      `responsible-stay/participations/${participation.body.id}`,
    ),
    200,
    { cookie: owner.cookie },
  );
  assert.equal(detail.body.terms, "Pilot terms version one.");
  await request(
    route(
      organizationId,
      `responsible-stay/participations/${participation.body.id}`,
    ),
    404,
    { cookie: outsider.cookie },
  );
  await request(
    route(
      organizationId,
      `responsible-stay/participations/${participation.body.id}/readings`,
    ),
    400,
    {
      cookie: owner.cookie,
      data: {
        stage: "opening",
        meterIdentity: "Apartment meter",
        readingValue: 12,
        readingUnit: "kWh",
        capturedAt: start,
        reliability: "reliable",
        evidenceId: null,
      },
    },
  );
  await request(
    route(
      organizationId,
      `responsible-stay/participations/${participation.body.id}/readings`,
    ),
    201,
    {
      cookie: owner.cookie,
      data: {
        stage: "opening",
        meterIdentity: "Shared estate meter",
        readingValue: null,
        readingUnit: "kWh",
        capturedAt: start,
        reliability: "shared_meter",
        note: "Cannot attribute this meter to one apartment.",
        evidenceId: null,
      },
    },
  );
  detail = await request(
    route(
      organizationId,
      `responsible-stay/participations/${participation.body.id}`,
    ),
    200,
    { cookie: owner.cookie },
  );
  assert.equal(detail.body.consumptionStatus, "undetermined");
  await request(
    route(
      organizationId,
      `responsible-stay/participations/${participation.body.id}/review`,
    ),
    409,
    {
      cookie: owner.cookie,
      data: {
        version: detail.body.version,
        status: "eligible",
        reason: "Should fail while inspections are incomplete.",
        rewardType: null,
        rewardAmountMinor: null,
        externalReference: null,
      },
    },
  );
  await request(
    route(
      organizationId,
      `responsible-stay/participations/${participation.body.id}/review`,
    ),
    200,
    {
      cookie: owner.cookie,
      data: {
        version: detail.body.version,
        status: "evidence_incomplete",
        reason: "Checkout inspection is still pending.",
        rewardType: null,
        rewardAmountMinor: null,
        externalReference: null,
      },
    },
  );
  detail = await request(
    route(
      organizationId,
      `responsible-stay/participations/${participation.body.id}`,
    ),
    200,
    { cookie: owner.cookie },
  );
  const decisions = ["not_eligible", "disputed"].map((status) =>
    fetch(
      `${origin}${route(organizationId, `responsible-stay/participations/${participation.body.id}/review`)}`,
      {
        method: "POST",
        headers: {
          Cookie: owner.cookie,
          Origin: origin,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          version: detail.body.version,
          status,
          reason: "Concurrent synthetic review.",
          rewardType: null,
          rewardAmountMinor: null,
          externalReference: null,
        }),
      },
    ),
  );
  assert.deepEqual(
    (await Promise.all(decisions)).map((response) => response.status).sort(),
    [200, 409],
  );
  const concurrentDetail = await request(
    route(
      organizationId,
      `responsible-stay/participations/${participation.body.id}`,
    ),
    200,
    { cookie: owner.cookie },
  );
  assert.equal(
    concurrentDetail.body.reviews.filter(
      (review) => review.reason === "Concurrent synthetic review.",
    ).length,
    1,
  );
  assert.equal(
    Number(
      localRows(
        `SELECT COUNT(*) AS count FROM responsible_stay_events WHERE organization_id='${organizationId}' AND participation_id='${participation.body.id}' AND action='review_status_changed' AND json_extract(detail_json,'$.from')='evidence_incomplete'`,
      )[0].count,
    ),
    1,
  );

  // Create submitted inspection records to exercise the eligible → approval → fulfilment chain.
  const secondStay = await create("stays", {
    unitId: unit.body.id,
    expectedArrivalAt: new Date(Date.now() + 259_200_000).toISOString(),
    expectedCheckoutAt: new Date(Date.now() + 345_600_000).toISOString(),
  });
  const secondParticipation = await request(
    route(organizationId, "responsible-stay/participations"),
    201,
    {
      cookie: owner.cookie,
      key: randomUUID(),
      data: {
        stayId: secondStay.body.id,
        voluntaryAgreement: true,
        informedAt: start,
      },
    },
  );
  const createdAt = new Date().toISOString();
  const inspectionIds = {};
  for (const phase of ["pre_checkin", "post_checkout"]) {
    inspectionIds[phase] = randomUUID();
    localSql(
      `INSERT INTO stay_inspections (id,organization_id,stay_id,location_id,unit_id,phase,status,version,started_by,started_at,submitted_by,submitted_at) VALUES ('${inspectionIds[phase]}','${organizationId}','${secondStay.body.id}','${location.body.id}','${unit.body.id}','${phase}','submitted',1,'${owner.userId}','${createdAt}','${owner.userId}','${createdAt}')`,
    );
  }
  const meterInventoryId = randomUUID();
  localSql(
    `INSERT INTO inventory_records VALUES ('${meterInventoryId}','${organizationId}','operational_check','Electricity meter','Utilities',NULL,'active',1,'${owner.userId}','${createdAt}','${createdAt}')`,
  );
  const evidenceIds = {};
  for (const phase of ["pre_checkin", "post_checkout"]) {
    const itemId = randomUUID();
    const observationId = randomUUID();
    const evidenceId = randomUUID();
    evidenceIds[phase] = evidenceId;
    localSql(
      `INSERT INTO stay_inspection_items VALUES ('${itemId}','${organizationId}','${inspectionIds[phase]}','${meterInventoryId}','Electricity meter','operational_check','Utilities','Pilot apartment','active',1); INSERT INTO stay_inspection_observations VALUES ('${observationId}','${organizationId}','${inspectionIds[phase]}','${itemId}','good',NULL,'${owner.userId}','${createdAt}',NULL,1,1); INSERT INTO stay_inspection_evidence VALUES ('${evidenceId}','${organizationId}','${inspectionIds[phase]}','${observationId}','${meterInventoryId}','${owner.userId}','responsible-test/${evidenceId}.jpg','image/jpeg',10,10,10,'${"a".repeat(64)}','${createdAt}','${createdAt}','+01:00')`,
    );
  }
  await request(
    route(
      organizationId,
      `responsible-stay/participations/${secondParticipation.body.id}/readings`,
    ),
    400,
    {
      cookie: owner.cookie,
      data: {
        stage: "opening",
        meterIdentity: "Apartment meter A",
        readingValue: 1000,
        readingUnit: "Wh",
        capturedAt: createdAt,
        reliability: "reliable",
        evidenceId: evidenceIds.post_checkout,
      },
    },
  );
  await request(
    route(
      organizationId,
      `responsible-stay/participations/${secondParticipation.body.id}/readings`,
    ),
    201,
    {
      cookie: owner.cookie,
      data: {
        stage: "opening",
        meterIdentity: "Apartment meter A",
        readingValue: 1000,
        readingUnit: "Wh",
        capturedAt: createdAt,
        reliability: "reliable",
        evidenceId: evidenceIds.pre_checkin,
      },
    },
  );
  await request(
    route(
      organizationId,
      `responsible-stay/participations/${secondParticipation.body.id}/readings`,
    ),
    201,
    {
      cookie: owner.cookie,
      data: {
        stage: "closing",
        meterIdentity: "Apartment meter B",
        readingValue: 2,
        readingUnit: "kWh",
        capturedAt: new Date(Date.parse(createdAt) + 1000).toISOString(),
        reliability: "reliable",
        evidenceId: evidenceIds.post_checkout,
      },
    },
  );
  let secondDetail = await request(
    route(
      organizationId,
      `responsible-stay/participations/${secondParticipation.body.id}`,
    ),
    200,
    { cookie: owner.cookie },
  );
  assert.equal(secondDetail.body.consumptionStatus, "undetermined");
  await request(
    route(
      organizationId,
      `responsible-stay/participations/${secondParticipation.body.id}/review`,
    ),
    200,
    {
      cookie: owner.cookie,
      data: {
        version: secondDetail.body.version,
        status: "eligible",
        reason: "Manager reviewed complete synthetic evidence.",
        rewardType: null,
        rewardAmountMinor: null,
        externalReference: null,
      },
    },
  );
  secondDetail = await request(
    route(
      organizationId,
      `responsible-stay/participations/${secondParticipation.body.id}`,
    ),
    200,
    { cookie: owner.cookie },
  );
  await request(
    route(
      organizationId,
      `responsible-stay/participations/${secondParticipation.body.id}/review`,
    ),
    200,
    {
      cookie: owner.cookie,
      data: {
        version: secondDetail.body.version,
        status: "approved_external_fulfilment",
        reason: "Approved within snapshotted terms.",
        rewardType: "complimentary_service",
        rewardAmountMinor: 50000,
        externalReference: null,
      },
    },
  );
  await request(
    route(
      organizationId,
      `responsible-stay/participations/${secondParticipation.body.id}/review`,
    ),
    409,
    {
      cookie: owner.cookie,
      data: {
        version: secondDetail.body.version,
        status: "approved_external_fulfilment",
        reason: "Duplicate approval must fail.",
        rewardType: "complimentary_service",
        rewardAmountMinor: 50000,
        externalReference: null,
      },
    },
  );
  secondDetail = await request(
    route(
      organizationId,
      `responsible-stay/participations/${secondParticipation.body.id}`,
    ),
    200,
    { cookie: owner.cookie },
  );
  await request(
    route(
      organizationId,
      `responsible-stay/participations/${secondParticipation.body.id}/review`,
    ),
    409,
    {
      cookie: owner.cookie,
      data: {
        version: secondDetail.body.version,
        status: "externally_fulfilled",
        reason: "Mismatched fulfilment must fail.",
        rewardType: "complimentary_service",
        rewardAmountMinor: 49999,
        externalReference: "SYNTHETIC-MISMATCH",
      },
    },
  );
  await request(
    route(
      organizationId,
      `responsible-stay/participations/${secondParticipation.body.id}/review`,
    ),
    200,
    {
      cookie: owner.cookie,
      data: {
        version: secondDetail.body.version,
        status: "externally_fulfilled",
        reason: "Operator recorded fulfilment outside StayProof.",
        rewardType: "complimentary_service",
        rewardAmountMinor: 50000,
        externalReference: "SYNTHETIC-SERVICE-001",
      },
    },
  );

  const managerStay = await create("stays", {
    unitId: unit.body.id,
    expectedArrivalAt: new Date(Date.now() + 432_000_000).toISOString(),
    expectedCheckoutAt: new Date(Date.now() + 518_400_000).toISOString(),
  });
  const managerKey = randomUUID();
  const managerInformedAt = new Date().toISOString();
  const managerParticipation = await request(
    route(organizationId, "responsible-stay/participations"),
    201,
    {
      cookie: locationManager.cookie,
      key: managerKey,
      data: {
        stayId: managerStay.body.id,
        voluntaryAgreement: true,
        informedAt: managerInformedAt,
      },
    },
  );
  localSql(
    `DELETE FROM location_assignments WHERE organization_id='${organizationId}' AND user_id='${locationManager.userId}' AND location_id='${location.body.id}'`,
  );
  await request(route(organizationId, "responsible-stay/participations"), 400, {
    cookie: locationManager.cookie,
    key: managerKey,
    data: {
      stayId: managerStay.body.id,
      voluntaryAgreement: true,
      informedAt: managerInformedAt,
    },
  });
  assert.ok(managerParticipation.body.id);

  const bulkPrefix = `bulk-${randomUUID()}`;
  localSql(
    `WITH RECURSIVE n(x) AS (VALUES(1) UNION ALL SELECT x+1 FROM n WHERE x<201) INSERT INTO guest_stays (id,organization_id,location_id,unit_id,expected_arrival_at,expected_checkout_at,status,version,created_by,created_at,updated_at) SELECT printf('${bulkPrefix}-stay-%03d',x),'${organizationId}','${location.body.id}','${unit.body.id}',datetime('${start}','+1000 days',printf('+%d days',x)),datetime('${start}','+1000 days',printf('+%d days',x),'+12 hours'),'completed',1,'${owner.userId}','${createdAt}','${createdAt}' FROM n; WITH RECURSIVE n(x) AS (VALUES(1) UNION ALL SELECT x+1 FROM n WHERE x<201) INSERT INTO responsible_stay_participations (id,organization_id,program_id,stay_id,rule_version_id,informed_at,informed_by,voluntary_agreement,agreed_at,status,version,created_at,updated_at) SELECT printf('${bulkPrefix}-participation-%03d',x),'${organizationId}','${configured.body.id}',printf('${bulkPrefix}-stay-%03d',x),'${configured.body.ruleVersionId}','${createdAt}','${owner.userId}',1,'${createdAt}','pending_review',1,'${createdAt}','${createdAt}' FROM n`,
  );
  const countedDashboard = await request(
    route(organizationId, "responsible-stay"),
    200,
    { cookie: owner.cookie },
  );
  assert.ok(
    countedDashboard.body.counts.participating >
      countedDashboard.body.participations.length,
  );
});
