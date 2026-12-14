import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { apiRequest as request, signupAndVerify } from "./auth.fixture.mjs";

const password = () => `A!${randomUUID()}z9`;
async function account(name) {
  const email = `${randomUUID()}@example.com`;
  const auth = await signupAndVerify({ name, email, password: password() });
  const session = await request("/api/auth/get-session", 200, {
    cookie: auth.cookie,
  });
  return { cookie: auth.cookie, email, userId: session.body.user.id };
}
const orgRoute = (organizationId, suffix) =>
  `/api/organizations/${organizationId}/${suffix}`;

test("manager and assigned cleaner complete correction and independent review with preserved history", async () => {
  const owner = await account("Operations Manager");
  const cleaner = await account("Assigned Cleaner");
  const unassigned = await account("Unassigned Cleaner");
  const organization = await request("/api/organizations", 201, {
    cookie: owner.cookie,
    data: {
      name: "Phase 4A Operations",
      businessType: "Shortlet Operator",
      country: "NG",
      currency: "NGN",
    },
  });
  const organizationId = organization.body.id;
  const portfolio = (suffix) => orgRoute(organizationId, `portfolio/${suffix}`);
  const location = await request(portfolio("locations"), 201, {
    cookie: owner.cookie,
    key: randomUUID(),
    data: { name: "Lekki", country: "NG", timezone: "Africa/Lagos" },
  });
  const unit = await request(portfolio("units"), 201, {
    cookie: owner.cookie,
    key: randomUUID(),
    data: {
      locationId: location.body.id,
      buildingId: null,
      name: "Apartment 3",
      apartmentType: "one_bedroom",
      bedroomCount: 1,
      bathroomCount: 1,
    },
  });

  await request(orgRoute(organizationId, "cleaners"), 201, {
    cookie: owner.cookie,
    data: {
      email: cleaner.email,
      companyName: "Trusted Clean NG",
      locationIds: [location.body.id],
    },
  });
  await request(orgRoute(organizationId, "cleaners"), 201, {
    cookie: owner.cookie,
    data: { email: unassigned.email, locationIds: [location.body.id] },
  });
  const template = await request(
    orgRoute(organizationId, "checklist-templates"),
    201,
    {
      cookie: owner.cookie,
      data: {
        name: "Turnover standard",
        scopeType: "apartment",
        items: [
          {
            stage: "before",
            itemType: "condition_check",
            label: "Inspect pre-cleaning condition",
            required: true,
          },
          {
            stage: "during",
            itemType: "cleaning_action",
            label: "Clean floors",
            required: true,
          },
          {
            stage: "after",
            itemType: "condition_check",
            label: "Complete final check",
            required: true,
          },
        ],
      },
    },
  );
  const jobKey = randomUUID();
  const created = await request(
    orgRoute(organizationId, "cleaning-jobs"),
    201,
    {
      cookie: owner.cookie,
      key: jobKey,
      data: {
        unitId: unit.body.id,
        templateId: template.body.id,
        assignedCleanerId: cleaner.userId,
        jobType: "turnover",
        scheduledAt: new Date(Date.now() + 3600000).toISOString(),
        instructions: "Report every exception.",
      },
    },
  );
  const replay = await request(orgRoute(organizationId, "cleaning-jobs"), 200, {
    cookie: owner.cookie,
    key: jobKey,
    data: {
      unitId: unit.body.id,
      templateId: template.body.id,
      assignedCleanerId: cleaner.userId,
      jobType: "turnover",
      scheduledAt: new Date(Date.now() + 3600000).toISOString(),
    },
  });
  assert.equal(replay.body.id, created.body.id);
  assert.equal(replay.body.replayed, true);

  const cleanerOrganizations = await request("/api/organizations", 200, {
    cookie: cleaner.cookie,
  });
  assert.equal(cleanerOrganizations.body[0].role, "cleaner");
  const assigned = await request(
    orgRoute(organizationId, "cleaning-jobs"),
    200,
    { cookie: cleaner.cookie },
  );
  assert.equal(assigned.body.length, 1);
  const hidden = await request(orgRoute(organizationId, "cleaning-jobs"), 200, {
    cookie: unassigned.cookie,
  });
  assert.equal(hidden.body.length, 0);

  let detail = await request(
    orgRoute(organizationId, `cleaning-jobs/${created.body.id}`),
    200,
    { cookie: cleaner.cookie },
  );
  await request(
    orgRoute(organizationId, `cleaning-jobs/${created.body.id}/start`),
    200,
    { cookie: cleaner.cookie, data: { version: detail.body.version } },
  );
  detail = await request(
    orgRoute(organizationId, `cleaning-jobs/${created.body.id}`),
    200,
    { cookie: cleaner.cookie },
  );
  for (const [index, item] of detail.body.items.entries()) {
    await request(
      orgRoute(
        organizationId,
        `cleaning-jobs/${created.body.id}/items/${item.id}`,
      ),
      200,
      {
        cookie: cleaner.cookie,
        method: "PATCH",
        data: {
          completed: true,
          condition: index === 0 ? "fair" : "good",
          exceptionNote:
            index === 0 ? "Small mark recorded before cleaning" : undefined,
          version: detail.body.version,
        },
      },
    );
    detail = await request(
      orgRoute(organizationId, `cleaning-jobs/${created.body.id}`),
      200,
      { cookie: cleaner.cookie },
    );
  }
  const submitKey = randomUUID();
  const submission = await request(
    orgRoute(organizationId, `cleaning-jobs/${created.body.id}/submit`),
    201,
    {
      cookie: cleaner.cookie,
      key: submitKey,
      data: { version: detail.body.version },
    },
  );
  const duplicate = await request(
    orgRoute(organizationId, `cleaning-jobs/${created.body.id}/submit`),
    200,
    {
      cookie: cleaner.cookie,
      key: submitKey,
      data: { version: detail.body.version },
    },
  );
  assert.equal(duplicate.body.id, submission.body.id);

  let managerDetail = await request(
    orgRoute(organizationId, `cleaning-jobs/${created.body.id}`),
    200,
    { cookie: owner.cookie },
  );
  await request(
    orgRoute(organizationId, `cleaning-jobs/${created.body.id}/review`),
    409,
    {
      cookie: cleaner.cookie,
      data: { decision: "approved", version: managerDetail.body.version },
    },
  );
  await request(
    orgRoute(organizationId, `cleaning-jobs/${created.body.id}/review`),
    200,
    {
      cookie: owner.cookie,
      data: {
        decision: "correction_requested",
        notes: "Recheck the final floor condition.",
        version: managerDetail.body.version,
      },
    },
  );
  detail = await request(
    orgRoute(organizationId, `cleaning-jobs/${created.body.id}`),
    200,
    { cookie: cleaner.cookie },
  );
  await request(
    orgRoute(organizationId, `cleaning-jobs/${created.body.id}/start`),
    200,
    { cookie: cleaner.cookie, data: { version: detail.body.version } },
  );
  detail = await request(
    orgRoute(organizationId, `cleaning-jobs/${created.body.id}`),
    200,
    { cookie: cleaner.cookie },
  );
  await request(
    orgRoute(organizationId, `cleaning-jobs/${created.body.id}/submit`),
    201,
    {
      cookie: cleaner.cookie,
      key: randomUUID(),
      data: { version: detail.body.version },
    },
  );
  managerDetail = await request(
    orgRoute(organizationId, `cleaning-jobs/${created.body.id}`),
    200,
    { cookie: owner.cookie },
  );
  await request(
    orgRoute(organizationId, `cleaning-jobs/${created.body.id}/review`),
    200,
    {
      cookie: owner.cookie,
      data: {
        decision: "approved",
        notes: "Correction confirmed.",
        version: managerDetail.body.version,
      },
    },
  );
  const final = await request(
    orgRoute(organizationId, `cleaning-jobs/${created.body.id}`),
    200,
    { cookie: owner.cookie },
  );
  assert.equal(final.body.status, "reviewed");
  assert.equal(final.body.submissions.length, 2);
  assert.equal(final.body.reviews.length, 2);
  assert.ok(final.body.events.length >= 6);
  await request(
    orgRoute(organizationId, `cleaning-jobs/${created.body.id}/close`),
    200,
    {
      cookie: owner.cookie,
      data: { version: final.body.version },
    },
  );
  const closed = await request(
    orgRoute(organizationId, `cleaning-jobs/${created.body.id}`),
    200,
    { cookie: owner.cookie },
  );
  assert.equal(closed.body.status, "closed");

  const cancellable = await request(
    orgRoute(organizationId, "cleaning-jobs"),
    201,
    {
      cookie: owner.cookie,
      key: randomUUID(),
      data: {
        unitId: unit.body.id,
        templateId: template.body.id,
        jobType: "routine",
        scheduledAt: new Date(Date.now() + 7200000).toISOString(),
      },
    },
  );
  const cancellableDetail = await request(
    orgRoute(organizationId, `cleaning-jobs/${cancellable.body.id}`),
    200,
    { cookie: owner.cookie },
  );
  await request(
    orgRoute(organizationId, `cleaning-jobs/${cancellable.body.id}/cancel`),
    200,
    { cookie: owner.cookie, data: { version: cancellableDetail.body.version } },
  );

  const otherOwner = await account("Other Company");
  const otherOrg = await request("/api/organizations", 201, {
    cookie: otherOwner.cookie,
    data: {
      name: "Other Company",
      businessType: "Operator",
      country: "NG",
      currency: "NGN",
    },
  });
  await request(
    orgRoute(otherOrg.body.id, `cleaning-jobs/${created.body.id}`),
    404,
    { cookie: otherOwner.cookie },
  );
});
