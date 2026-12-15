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
  for (const phase of ["pre_checkin", "post_checkout"])
    localSql(
      `INSERT INTO stay_inspections (id,organization_id,stay_id,location_id,unit_id,phase,status,version,started_by,started_at,submitted_by,submitted_at) VALUES ('${randomUUID()}','${organizationId}','${secondStay.body.id}','${location.body.id}','${unit.body.id}','${phase}','submitted',1,'${owner.userId}','${createdAt}','${owner.userId}','${createdAt}')`,
    );
  let secondDetail = await request(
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
});
