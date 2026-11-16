import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { apiRequest as request, signupAndVerify } from "./auth.fixture.mjs";

async function account(name) {
  const email = `${randomUUID()}@example.com`;
  const auth = await signupAndVerify({
    name,
    email,
    password: `Inventory-${randomUUID()}`,
  });
  const session = await request("/api/auth/get-session", 200, {
    cookie: auth.cookie,
  });
  return { cookie: auth.cookie, userId: session.body.user.id };
}
function route(owner, suffix = "") {
  return `/api/organizations/${owner.organizationId}${suffix}`;
}
async function createPortfolio(owner, kind, data) {
  return request(route(owner, `/portfolio/${kind}`), 201, {
    cookie: owner.cookie,
    data,
    key: randomUUID(),
  });
}
async function createInventory(owner, data, key = randomUUID(), status = 201) {
  return request(route(owner, "/inventory"), status, {
    cookie: owner.cookie,
    data,
    key,
  });
}

test("six inventory kinds preserve placement, tenant scope and one shared facility identity", async () => {
  const owner = await account("Inventory Owner");
  const organization = await request("/api/organizations", 201, {
    cookie: owner.cookie,
    data: {
      name: "Lekki Luxury Stays",
      businessType: "Shortlet Operator",
      country: "NG",
      currency: "NGN",
    },
  });
  owner.organizationId = organization.body.id;
  const other = await account("Other Owner");
  const otherOrg = await request("/api/organizations", 201, {
    cookie: other.cookie,
    data: {
      name: "Other Stays",
      businessType: "Shortlet Operator",
      country: "NG",
      currency: "NGN",
    },
  });
  other.organizationId = otherOrg.body.id;

  const lekki = await createPortfolio(owner, "locations", {
    name: "Lekki Phase 1",
    country: "NG",
    timezone: "Africa/Lagos",
  });
  const vi = await createPortfolio(owner, "locations", {
    name: "Victoria Island",
    country: "NG",
    timezone: "Africa/Lagos",
  });
  const building = await createPortfolio(owner, "buildings", {
    locationId: lekki.body.id,
    name: "Building A",
  });
  const flat101 = await createPortfolio(owner, "units", {
    locationId: lekki.body.id,
    buildingId: building.body.id,
    name: "Flat 101",
    apartmentType: "two_bedrooms",
    bedroomCount: 2,
    bathroomCount: 2,
  });
  const flat102 = await createPortfolio(owner, "units", {
    locationId: lekki.body.id,
    buildingId: building.body.id,
    name: "Flat 102",
    apartmentType: "two_bedrooms",
    bedroomCount: 2,
    bathroomCount: 2,
  });
  const viFlat = await createPortfolio(owner, "units", {
    locationId: vi.body.id,
    buildingId: null,
    name: "VI Suite",
    apartmentType: "one_bedroom",
    bedroomCount: 1,
    bathroomCount: 1,
  });
  const room = await createPortfolio(owner, "rooms", {
    unitId: flat102.body.id,
    name: "Living Room",
    zoneType: "living_area",
  });
  const area = await createPortfolio(owner, "shared-areas", {
    locationId: lekki.body.id,
    buildingId: building.body.id,
    name: "Generator Area",
    areaType: "utility",
  });
  const otherLocation = await createPortfolio(other, "locations", {
    name: "Abuja",
    country: "NG",
    timezone: "Africa/Lagos",
  });

  const ps5Key = randomUUID();
  const ps5 = await createInventory(
    owner,
    {
      kind: "asset",
      name: "PlayStation 5",
      category: "Gaming",
      brand: "Sony",
      quantity: 1,
      initialCondition: "Working with one controller",
      placement: {
        locationId: lekki.body.id,
        type: "unit",
        targetId: flat102.body.id,
      },
    },
    ps5Key,
  );
  const replay = await createInventory(
    owner,
    {
      kind: "asset",
      name: "PlayStation 5",
      category: "Gaming",
      brand: "Sony",
      quantity: 1,
      initialCondition: "Working with one controller",
      placement: {
        locationId: lekki.body.id,
        type: "unit",
        targetId: flat102.body.id,
      },
    },
    ps5Key,
    200,
  );
  assert.equal(replay.body.id, ps5.body.id);
  assert.equal(replay.body.replayed, true);
  const mirror = await createInventory(owner, {
    kind: "fixture",
    name: "Wall mirror",
    category: "Bathroom fitting",
    quantity: 1,
    expectedCondition: "Securely mounted without cracks",
    placement: {
      locationId: lekki.body.id,
      type: "room",
      targetId: room.body.id,
    },
  });
  await createInventory(owner, {
    kind: "condition",
    name: "Living room walls",
    category: "Walls",
    expectedCondition: "Clean paint without new marks",
    placement: {
      locationId: lekki.body.id,
      type: "room",
      targetId: room.body.id,
    },
  });
  await createInventory(owner, {
    kind: "consumable",
    name: "Bottled water",
    category: "Guest amenity",
    unitOfMeasure: "bottles",
    expectedQuantity: 4,
    placement: {
      locationId: lekki.body.id,
      type: "unit",
      targetId: flat102.body.id,
    },
  });
  await createInventory(owner, {
    kind: "operational_check",
    name: "Wi-Fi working",
    category: "Connectivity",
    expectedState: "Connected and available to guests",
    placement: {
      locationId: lekki.body.id,
      type: "unit",
      targetId: flat102.body.id,
    },
  });
  const generator = await createInventory(owner, {
    kind: "facility",
    name: "Shared generator",
    category: "Power equipment",
    brand: "Mikano",
    expectedCondition: "Operational",
    placement: {
      locationId: lekki.body.id,
      type: "shared_area",
      targetId: area.body.id,
    },
  });

  for (const unit of [flat101.body.id, flat102.body.id])
    await request(
      route(owner, `/inventory/${generator.body.id}/service-links`),
      201,
      {
        cookie: owner.cookie,
        data: { targetType: "unit", targetId: unit },
        key: randomUUID(),
      },
    );
  const facility = await request(
    route(owner, `/inventory/${generator.body.id}`),
    200,
    { cookie: owner.cookie },
  );
  assert.equal(facility.body.id, generator.body.id);
  assert.deepEqual(
    facility.body.serviceLinks.map((link) => link.targetName).sort(),
    ["Flat 101", "Flat 102"],
  );
  assert.equal(
    (
      await request(route(owner, "/inventory?kind=facility"), 200, {
        cookie: owner.cookie,
      })
    ).body.items.length,
    1,
  );

  const before = await request(route(owner, `/inventory/${ps5.body.id}`), 200, {
    cookie: owner.cookie,
  });
  await request(route(owner, `/inventory/${ps5.body.id}`), 200, {
    cookie: owner.cookie,
    method: "PATCH",
    data: {
      name: "PS5 Console",
      category: "Gaming",
      description: "Primary lounge console",
      status: "active",
      version: before.body.version,
    },
  });
  const renamed = await request(
    route(owner, `/inventory/${ps5.body.id}`),
    200,
    { cookie: owner.cookie },
  );
  assert.equal(renamed.body.id, ps5.body.id);
  await request(route(owner, `/inventory/${mirror.body.id}`), 200, {
    cookie: owner.cookie,
    method: "PATCH",
    data: {
      name: "Wall mirror",
      category: "Bathroom fitting",
      description: "",
      status: "archived",
      version: 1,
    },
  });
  assert.equal(
    (
      await request(route(owner, "/inventory"), 200, { cookie: owner.cookie })
    ).body.items.some((item) => item.id === mirror.body.id),
    false,
  );

  await createInventory(
    owner,
    {
      kind: "asset",
      name: "Invalid quantity",
      category: "Test",
      quantity: 0,
      placement: {
        locationId: lekki.body.id,
        type: "unit",
        targetId: flat102.body.id,
      },
    },
    randomUUID(),
    400,
  );
  await createInventory(
    owner,
    {
      kind: "asset",
      name: "Cross tenant",
      category: "Test",
      quantity: 1,
      placement: { locationId: otherLocation.body.id, type: "location" },
    },
    randomUUID(),
    400,
  );
  await createInventory(
    owner,
    {
      kind: "fixture",
      name: "Mismatched room",
      category: "Test",
      quantity: 1,
      placement: {
        locationId: vi.body.id,
        type: "room",
        targetId: room.body.id,
      },
    },
    randomUUID(),
    400,
  );
  await request(
    route(owner, `/inventory/${generator.body.id}/service-links`),
    400,
    {
      cookie: owner.cookie,
      data: { targetType: "unit", targetId: viFlat.body.id },
      key: randomUUID(),
    },
  );

  const manager = await account("Location Manager");
  await request(route(owner, "/portfolio/location-assignments"), 201, {
    cookie: owner.cookie,
    data: { userId: manager.userId, locationId: lekki.body.id },
  });
  const managerScope = { ...manager, organizationId: owner.organizationId };
  await createInventory(managerScope, {
    kind: "fixture",
    name: "Door handle",
    category: "Door fitting",
    quantity: 1,
    placement: {
      locationId: lekki.body.id,
      type: "unit",
      targetId: flat101.body.id,
    },
  });
  await createInventory(
    managerScope,
    {
      kind: "asset",
      name: "Unauthorized TV",
      category: "Electronics",
      quantity: 1,
      placement: {
        locationId: vi.body.id,
        type: "unit",
        targetId: viFlat.body.id,
      },
    },
    randomUUID(),
    400,
  );
  assert.equal(
    (
      await request(route(managerScope, "/inventory"), 200, {
        cookie: manager.cookie,
      })
    ).body.items.every((item) => item.locationId === lekki.body.id),
    true,
  );
  await request(route(other, `/inventory/${ps5.body.id}`), 404, {
    cookie: other.cookie,
  });
});
