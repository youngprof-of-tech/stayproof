import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { spawnSync } from "node:child_process";
import { test } from "node:test";
import {
  apiRequest as request,
  capturedEmail,
  origin,
  signupAndVerify,
} from "./auth.fixture.mjs";

async function account(name, email = `${randomUUID()}@example.com`) {
  const password = `Invite!${randomUUID()}a9`;
  const auth = await signupAndVerify({ name, email, password });
  const session = await request("/api/auth/get-session", 200, {
    cookie: auth.cookie,
  });
  return { cookie: auth.cookie, email, password, userId: session.body.user.id };
}

const route = (organizationId, suffix = "") =>
  `/api/organizations/${organizationId}/team-invitations${suffix}`;

function postRaw(path, cookie, data = {}) {
  return fetch(`${origin}${path}`, {
    method: "POST",
    headers: {
      Origin: origin,
      Cookie: cookie,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(data),
  });
}

async function setup(owner, name) {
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
  const location = await request(
    `/api/organizations/${organizationId}/portfolio/locations`,
    201,
    {
      cookie: owner.cookie,
      key: randomUUID(),
      data: {
        name: `${name} Location`,
        country: "NG",
        timezone: "Africa/Lagos",
      },
    },
  );
  const unit = await request(
    `/api/organizations/${organizationId}/portfolio/units`,
    201,
    {
      cookie: owner.cookie,
      key: randomUUID(),
      data: {
        locationId: location.body.id,
        buildingId: null,
        name: `${name} Apartment`,
        apartmentType: "studio",
        bedroomCount: 1,
        bathroomCount: 1,
      },
    },
  );
  return { organizationId, locationId: location.body.id, unitId: unit.body.id };
}

async function invite(owner, setup, email, role) {
  return request(route(setup.organizationId), 201, {
    cookie: owner.cookie,
    data: {
      email,
      role,
      locationIds: role === "owner_viewer" ? [] : [setup.locationId],
      unitIds: role === "owner_viewer" ? [setup.unitId] : [],
    },
  });
}

async function token(email) {
  const url = new URL(await capturedEmail(email, "team-invitation"));
  const value = url.searchParams.get("invitation");
  assert.ok(value && value.length >= 40);
  return value;
}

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

test("secure invitation lifecycle provisions existing role models and rejects misuse", async () => {
  const owner = await account("Invitation Owner");
  const setupA = await setup(owner, "Invitation A");
  const setupB = await setup(owner, "Invitation B");

  const configuration = await request(route(setupA.organizationId), 200, {
    cookie: owner.cookie,
  });
  assert.equal(configuration.body.configuration.deliveryEnabled, true);
  assert.equal(
    configuration.body.configuration.locationManagerRoleDeferred,
    true,
  );

  // A location manager cannot create or manage invitations outside assignment.
  const secondLocation = await request(
    `/api/organizations/${setupA.organizationId}/portfolio/locations`,
    201,
    {
      cookie: owner.cookie,
      key: randomUUID(),
      data: {
        name: "Invitation A second location",
        country: "NG",
        timezone: "Africa/Lagos",
      },
    },
  );
  const locationManager = await account("Scoped Location Manager");
  const now = new Date().toISOString();
  localSql(
    `INSERT INTO memberships VALUES ('${setupA.organizationId}','${locationManager.userId}','manager','${now}'); INSERT INTO membership_scopes VALUES ('${setupA.organizationId}','${locationManager.userId}','location','${now}','${now}'); INSERT INTO location_assignments VALUES ('${setupA.organizationId}','${setupA.locationId}','${locationManager.userId}','${now}')`,
  );
  const outside = await request(route(setupA.organizationId), 201, {
    cookie: owner.cookie,
    data: {
      email: `${randomUUID()}@example.com`,
      role: "maintenance",
      locationIds: [secondLocation.body.id],
      unitIds: [],
    },
  });
  const scopedList = await request(route(setupA.organizationId), 200, {
    cookie: locationManager.cookie,
  });
  assert.ok(
    !scopedList.body.invitations.some((item) => item.id === outside.body.id),
  );
  await request(
    route(setupA.organizationId, `/${outside.body.id}/revoke`),
    404,
    { cookie: locationManager.cookie, data: {} },
  );
  await request(
    route(setupA.organizationId, `/${outside.body.id}/history`),
    404,
    { cookie: locationManager.cookie },
  );
  await request(route(setupA.organizationId), 409, {
    cookie: locationManager.cookie,
    data: {
      email: `${randomUUID()}@example.com`,
      role: "maintenance",
      locationIds: [secondLocation.body.id],
      unitIds: [],
    },
  });

  // New cleaner: invite first, create the exact account, then accept.
  const cleanerEmail = `${randomUUID()}@example.com`;
  await invite(owner, setupA, cleanerEmail, "cleaner");
  const cleanerToken = await token(cleanerEmail);
  const preview = await request(
    `/api/team-invitations/preview?token=${encodeURIComponent(cleanerToken)}`,
    200,
  );
  assert.equal(preview.body.organizationName, "Invitation A");
  assert.equal(preview.body.role, "cleaner");
  assert.ok(!JSON.stringify(preview.body).includes(cleanerEmail));

  const wrongUser = await account("Wrong Recipient");
  await request("/api/team-invitations/accept", 403, {
    cookie: wrongUser.cookie,
    data: { token: cleanerToken },
  });
  const cleaner = await account("Invited Cleaner", cleanerEmail);
  const [first, concurrent] = await Promise.all([
    fetch(`${origin}/api/team-invitations/accept`, {
      method: "POST",
      headers: {
        Origin: origin,
        Cookie: cleaner.cookie,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ token: cleanerToken }),
    }),
    fetch(`${origin}/api/team-invitations/accept`, {
      method: "POST",
      headers: {
        Origin: origin,
        Cookie: cleaner.cookie,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ token: cleanerToken }),
    }),
  ]);
  assert.deepEqual([first.status, concurrent.status].sort(), [200, 400]);
  const cleanerOrganizations = await request("/api/organizations", 200, {
    cookie: cleaner.cookie,
  });
  assert.equal(
    cleanerOrganizations.body.find((item) => item.id === setupA.organizationId)
      .role,
    "cleaner",
  );
  let team = await request(route(setupA.organizationId), 200, {
    cookie: owner.cookie,
  });
  let cleanerMember = team.body.team.find(
    (item) => item.id === cleaner.userId && item.role === "cleaner",
  );
  assert.deepEqual(cleanerMember.locationIds, [setupA.locationId]);
  await request(
    `/api/organizations/${setupA.organizationId}/team-members/${cleaner.userId}/access`,
    200,
    {
      cookie: owner.cookie,
      data: {
        role: "cleaner",
        locationIds: [secondLocation.body.id],
        unitIds: [],
      },
    },
  );
  const managerTeam = await request(route(setupA.organizationId), 200, {
    cookie: locationManager.cookie,
  });
  assert.ok(!managerTeam.body.team.some((item) => item.id === cleaner.userId));
  await request(
    `/api/organizations/${setupA.organizationId}/team-members/${cleaner.userId}/deactivate`,
    404,
    { cookie: locationManager.cookie, data: { role: "cleaner" } },
  );
  await request(
    `/api/organizations/${setupA.organizationId}/team-members/${cleaner.userId}/access`,
    200,
    {
      cookie: owner.cookie,
      data: {
        role: "cleaner",
        locationIds: [setupA.locationId],
        unitIds: [],
      },
    },
  );
  team = await request(route(setupA.organizationId), 200, {
    cookie: owner.cookie,
  });
  cleanerMember = team.body.team.find((item) => item.id === cleaner.userId);
  assert.deepEqual(cleanerMember.locationIds, [setupA.locationId]);
  await request(route(setupA.organizationId), 404, {
    cookie: cleaner.cookie,
    data: {
      email: `${randomUUID()}@example.com`,
      role: "cleaner",
      locationIds: [setupA.locationId],
      unitIds: [],
    },
  });

  await request(
    `/api/organizations/${setupA.organizationId}/team-members/${cleaner.userId}/deactivate`,
    200,
    { cookie: owner.cookie, data: { role: "cleaner" } },
  );
  await request(
    `/api/organizations/${setupA.organizationId}/cleaning-jobs`,
    404,
    { cookie: cleaner.cookie },
  );

  // Retired scope is revalidated inside the acceptance guard and provisions nothing.
  const retired = await account("Retired Scope Recipient");
  const retiredInvite = await invite(
    owner,
    setupA,
    retired.email,
    "maintenance",
  );
  const retiredToken = await token(retired.email);
  localSql(
    `UPDATE locations SET status='archived' WHERE organization_id='${setupA.organizationId}' AND id='${setupA.locationId}'`,
  );
  await request("/api/team-invitations/accept", 400, {
    cookie: retired.cookie,
    data: { token: retiredToken },
  });
  const afterFailedProvisioning = await request("/api/organizations", 200, {
    cookie: retired.cookie,
  });
  assert.ok(
    !afterFailedProvisioning.body.some(
      (item) => item.id === setupA.organizationId,
    ),
  );
  localSql(
    `UPDATE locations SET status='active' WHERE organization_id='${setupA.organizationId}' AND id='${setupA.locationId}'; UPDATE team_invitations SET status='revoked',revoked_by='${owner.userId}',revoked_at='${new Date().toISOString()}' WHERE id='${retiredInvite.body.id}'`,
  );

  // Existing verified maintenance account receives only the approved location.
  const technician = await account("Invited Technician");
  await invite(owner, setupA, technician.email, "maintenance");
  const technicianToken = await token(technician.email);
  await request("/api/team-invitations/accept", 200, {
    cookie: technician.cookie,
    data: { token: technicianToken },
  });
  const workers = await request(
    `/api/organizations/${setupA.organizationId}/maintenance-workers`,
    200,
    { cookie: owner.cookie },
  );
  assert.equal(
    workers.body.find((item) => item.id === technician.userId).locationIds,
    setupA.locationId,
  );

  // Owner Viewer acceptance reuses unit grants and remains mutation-denied.
  const viewer = await account("Invited Owner Viewer");
  await invite(owner, setupA, viewer.email, "owner_viewer");
  await request("/api/team-invitations/accept", 200, {
    cookie: viewer.cookie,
    data: { token: await token(viewer.email) },
  });
  const viewerOrganizations = await request("/api/organizations", 200, {
    cookie: viewer.cookie,
  });
  assert.equal(
    viewerOrganizations.body.find((item) => item.id === setupA.organizationId)
      .role,
    "owner_viewer",
  );
  await request(route(setupA.organizationId), 404, {
    cookie: viewer.cookie,
    data: {
      email: `${randomUUID()}@example.com`,
      role: "cleaner",
      locationIds: [setupA.locationId],
      unitIds: [],
    },
  });

  // Duplicate, invalid-role and cross-organization scope attempts fail.
  const duplicateEmail = `${randomUUID()}@example.com`;
  await invite(owner, setupA, duplicateEmail, "cleaner");
  await request(route(setupA.organizationId), 409, {
    cookie: owner.cookie,
    data: {
      email: duplicateEmail,
      role: "maintenance",
      locationIds: [setupA.locationId],
      unitIds: [],
    },
  });
  await request(route(setupA.organizationId), 400, {
    cookie: owner.cookie,
    data: {
      email: `${randomUUID()}@example.com`,
      role: "owner",
      locationIds: [setupA.locationId],
      unitIds: [],
    },
  });
  await request(route(setupA.organizationId), 409, {
    cookie: owner.cookie,
    data: {
      email: `${randomUUID()}@example.com`,
      role: "maintenance",
      locationIds: [setupB.locationId],
      unitIds: [],
    },
  });

  // Resend rotates the token; revoke prevents subsequent acceptance.
  const revoked = await account("Revoked Recipient");
  const created = await invite(owner, setupA, revoked.email, "cleaner");
  const originalToken = await token(revoked.email);
  await request(
    route(setupA.organizationId, `/${created.body.id}/resend`),
    200,
    {
      cookie: owner.cookie,
      data: {},
    },
  );
  const rotatedToken = await token(revoked.email);
  assert.notEqual(originalToken, rotatedToken);
  await request(
    `/api/team-invitations/preview?token=${encodeURIComponent(originalToken)}`,
    404,
  );
  await request(
    route(setupA.organizationId, `/${created.body.id}/revoke`),
    200,
    {
      cookie: owner.cookie,
      data: {},
    },
  );
  await request("/api/team-invitations/accept", 400, {
    cookie: revoked.cookie,
    data: { token: rotatedToken },
  });
  const activity = await request(
    route(setupA.organizationId, `/${created.body.id}/history`),
    200,
    { cookie: owner.cookie },
  );
  assert.deepEqual(
    activity.body.map((item) => item.action),
    ["created", "delivery_succeeded", "resent", "revoked"],
  );

  // Concurrent resend requests rotate exactly once and preserve one usable token.
  const doubleResend = await account("Concurrent Resend Recipient");
  const doubleResendInvite = await invite(
    owner,
    setupA,
    doubleResend.email,
    "cleaner",
  );
  const preResendToken = await token(doubleResend.email);
  const resendPath = route(
    setupA.organizationId,
    `/${doubleResendInvite.body.id}/resend`,
  );
  const resendResults = await Promise.all([
    postRaw(resendPath, owner.cookie),
    postRaw(resendPath, owner.cookie),
  ]);
  assert.deepEqual(
    resendResults.map((response) => response.status).sort(),
    [200, 400],
  );
  const postResendToken = await token(doubleResend.email);
  assert.notEqual(preResendToken, postResendToken);
  await request(
    `/api/team-invitations/preview?token=${encodeURIComponent(preResendToken)}`,
    404,
  );
  await request(
    `/api/team-invitations/preview?token=${encodeURIComponent(postResendToken)}`,
    200,
  );
  const resendActivity = await request(
    route(setupA.organizationId, `/${doubleResendInvite.body.id}/history`),
    200,
    { cookie: owner.cookie },
  );
  assert.equal(
    resendActivity.body.filter((item) => item.action === "resent").length,
    1,
  );

  // Acceptance and resend race on one token: exactly one transition wins.
  const acceptResend = await account("Acceptance Resend Recipient");
  const acceptResendInvite = await invite(
    owner,
    setupA,
    acceptResend.email,
    "cleaner",
  );
  const acceptResendToken = await token(acceptResend.email);
  const acceptResendResults = await Promise.all([
    postRaw("/api/team-invitations/accept", acceptResend.cookie, {
      token: acceptResendToken,
    }),
    postRaw(
      route(setupA.organizationId, `/${acceptResendInvite.body.id}/resend`),
      owner.cookie,
    ),
  ]);
  assert.deepEqual(
    acceptResendResults.map((response) => response.status).sort(),
    [200, 400],
  );
  const acceptanceWon = acceptResendResults[0].status === 200;
  const acceptResendOrganizations = await request("/api/organizations", 200, {
    cookie: acceptResend.cookie,
  });
  assert.equal(
    acceptResendOrganizations.body.some(
      (item) => item.id === setupA.organizationId,
    ),
    acceptanceWon,
  );

  // Acceptance and revocation race: no request can both revoke and provision.
  const acceptRevoke = await account("Acceptance Revocation Recipient");
  const acceptRevokeInvite = await invite(
    owner,
    setupA,
    acceptRevoke.email,
    "cleaner",
  );
  const acceptRevokeToken = await token(acceptRevoke.email);
  const acceptRevokeResults = await Promise.all([
    postRaw("/api/team-invitations/accept", acceptRevoke.cookie, {
      token: acceptRevokeToken,
    }),
    postRaw(
      route(setupA.organizationId, `/${acceptRevokeInvite.body.id}/revoke`),
      owner.cookie,
    ),
  ]);
  const acceptRevokeStatuses = acceptRevokeResults.map(
    (response) => response.status,
  );
  assert.equal(
    acceptRevokeStatuses.filter((status) => status === 200).length,
    1,
  );
  assert.ok(
    acceptRevokeStatuses.some((status) => status === 400 || status === 404),
  );
  const revocationAcceptanceWon = acceptRevokeResults[0].status === 200;
  const acceptRevokeOrganizations = await request("/api/organizations", 200, {
    cookie: acceptRevoke.cookie,
  });
  assert.equal(
    acceptRevokeOrganizations.body.some(
      (item) => item.id === setupA.organizationId,
    ),
    revocationAcceptanceWon,
  );

  // Expiry and email verification are enforced by the Worker against D1 state.
  const expired = await account("Expired Recipient");
  const expiredInvite = await invite(owner, setupA, expired.email, "cleaner");
  const expiredToken = await token(expired.email);
  localSql(
    `UPDATE team_invitations SET expires_at='2000-01-01T00:00:00.000Z' WHERE id='${expiredInvite.body.id}'`,
  );
  await request("/api/team-invitations/accept", 400, {
    cookie: expired.cookie,
    data: { token: expiredToken },
  });

  const unverified = await account("Unverified Recipient");
  await invite(owner, setupA, unverified.email, "cleaner");
  const unverifiedToken = await token(unverified.email);
  localSql(`UPDATE user SET emailVerified=0 WHERE id='${unverified.userId}'`);
  await request("/api/team-invitations/accept", 403, {
    cookie: unverified.cookie,
    data: { token: unverifiedToken },
  });
  localSql(`UPDATE user SET emailVerified=1 WHERE id='${unverified.userId}'`);
});
