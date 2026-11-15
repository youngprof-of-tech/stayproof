import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";

const origin = process.env.STAYPROOF_TEST_ORIGIN ?? "http://127.0.0.1:8788";
async function request(path, status, { data, cookie, method, key } = {}) {
  const response = await fetch(origin + path, {
    method: method ?? (data === undefined ? "GET" : "POST"),
    headers: {
      Origin: origin,
      ...(cookie && { Cookie: cookie }),
      ...(data && { "Content-Type": "application/json" }),
      ...(key && { "Idempotency-Key": key }),
    },
    body: data === undefined ? undefined : JSON.stringify(data),
  });
  const body = await response.json();
  assert.equal(response.status, status, `${path}: ${JSON.stringify(body)}`);
  return { body, cookie: response.headers.getSetCookie()[0]?.split(";")[0] };
}
async function owner() {
  const auth = await request("/api/auth/sign-up/email", 200, {
    data: {
      name: "Portfolio Owner",
      email: `${randomUUID()}@example.com`,
      password: randomUUID(),
    },
  });
  const organization = await request("/api/organizations", 201, {
    cookie: auth.cookie,
    data: {
      name: "Lekki Luxury Stays",
      businessType: "Shortlet Operator",
      country: "NG",
      currency: "NGN",
    },
  });
  return { cookie: auth.cookie, organizationId: organization.body.id };
}
async function managerAccount() {
  const auth = await request("/api/auth/sign-up/email", 200, {
    data: {
      name: "Location Manager",
      email: `${randomUUID()}@example.com`,
      password: randomUUID(),
    },
  });
  const session = await request("/api/auth/get-session", 200, {
    cookie: auth.cookie,
  });
  return { cookie: auth.cookie, userId: session.body.user.id };
}
function route(account, suffix = "") {
  return `/api/organizations/${account.organizationId}/portfolio${suffix}`;
}
async function create(account, kind, data, key = randomUUID(), status = 201) {
  return request(route(account, `/${kind}`), status, {
    cookie: account.cookie,
    data,
    key,
  });
}

test("owner manages a multi-location hierarchy with tenant and placement isolation", async () => {
  const account = await owner();
  const other = await owner();
  const lekki = await create(account, "locations", {
    name: "Lekki Phase 1",
    city: "Lagos",
    state: "Lagos",
    country: "NG",
    timezone: "Africa/Lagos",
  });
  const vi = await create(account, "locations", {
    name: "Victoria Island",
    country: "NG",
    timezone: "Africa/Lagos",
  });
  const building = await create(account, "buildings", {
    locationId: lekki.body.id,
    name: "Building A",
  });
  const apartment = {
    locationId: lekki.body.id,
    buildingId: building.body.id,
    name: "Flat 102",
    apartmentType: "two_bedrooms",
    bedroomCount: 2,
    bathroomCount: 2,
  };
  const first = await create(account, "units", apartment);
  await create(account, "units", {
    ...apartment,
    name: "Flat 103",
    apartmentType: "studio",
    bedroomCount: 0,
    bathroomCount: 1,
  });
  const standaloneKey = randomUUID();
  const standalone = await create(
    account,
    "units",
    {
      locationId: vi.body.id,
      buildingId: null,
      name: "VI Luxury Suite",
      apartmentType: "one_bedroom",
      bedroomCount: 1,
      bathroomCount: 1,
    },
    standaloneKey,
  );
  const replay = await create(
    account,
    "units",
    {
      locationId: vi.body.id,
      buildingId: null,
      name: "VI Luxury Suite",
      apartmentType: "one_bedroom",
      bedroomCount: 1,
      bathroomCount: 1,
    },
    standaloneKey,
    200,
  );
  assert.equal(replay.body.id, standalone.body.id);
  assert.equal(replay.body.replayed, true);
  await create(account, "rooms", {
    unitId: first.body.id,
    name: "Living Room",
    zoneType: "living_area",
  });
  await create(account, "shared-areas", {
    locationId: lekki.body.id,
    buildingId: building.body.id,
    name: "Shared corridor",
    areaType: "corridor",
  });
  const list = await request(route(account), 200, { cookie: account.cookie });
  assert.equal(list.body.items.length, 2);
  const detail = await request(
    route(account, `/hierarchy/${lekki.body.id}`),
    200,
    { cookie: account.cookie },
  );
  assert.equal(detail.body.units.length, 2);
  assert.equal(detail.body.sharedAreas.length, 1);
  const unit = await request(route(account, `/units/${first.body.id}`), 200, {
    cookie: account.cookie,
  });
  assert.equal(unit.body.rooms[0].name, "Living Room");
  await request(route(account, `/units/${first.body.id}`), 200, {
    cookie: account.cookie,
    method: "PATCH",
    data: {
      name: "Flat 102 Updated",
      description: "Two-bedroom apartment",
      status: "active",
    },
  });
  const updatedUnit = await request(
    route(account, `/units/${first.body.id}`),
    200,
    { cookie: account.cookie },
  );
  assert.equal(updatedUnit.body.name, "Flat 102 Updated");
  const manager = await managerAccount();
  await request(route(account, "/location-assignments"), 201, {
    cookie: account.cookie,
    data: { userId: manager.userId, locationId: lekki.body.id },
  });
  const managerScope = {
    cookie: manager.cookie,
    organizationId: account.organizationId,
  };
  const managerList = await request(route(managerScope), 200, {
    cookie: manager.cookie,
  });
  assert.deepEqual(
    managerList.body.items.map((item) => item.id),
    [lekki.body.id],
  );
  await request(route(managerScope, `/hierarchy/${vi.body.id}`), 404, {
    cookie: manager.cookie,
  });
  await create(
    managerScope,
    "units",
    {
      locationId: vi.body.id,
      buildingId: null,
      name: "Out of scope",
      apartmentType: "studio",
      bedroomCount: 0,
      bathroomCount: 1,
    },
    randomUUID(),
    400,
  );
  await request(route(other, `/hierarchy/${lekki.body.id}`), 404, {
    cookie: other.cookie,
  });
  await create(
    other,
    "buildings",
    { locationId: lekki.body.id, name: "Injected" },
    randomUUID(),
    400,
  );
  await create(
    account,
    "units",
    { ...apartment, locationId: vi.body.id, name: "Invalid placement" },
    randomUUID(),
    400,
  );
  await create(
    account,
    "units",
    { ...apartment, bedroomCount: -1 },
    randomUUID(),
    400,
  );
});
