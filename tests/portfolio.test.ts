import assert from "node:assert/strict";
import { test } from "node:test";
import {
  canManage,
  locationAllowed,
  locationInput,
  unitInput,
  type Scope,
} from "../apps/api/portfolio.ts";

const owner: Scope = {
  organizationId: "organization-a",
  userId: "owner-a",
  role: "owner",
  locationIds: null,
};
const locationManager: Scope = {
  organizationId: "organization-a",
  userId: "manager-a",
  role: "manager",
  locationIds: ["location-a"],
};

test("owners have company scope while location managers remain assignment scoped", () => {
  assert.equal(canManage(owner), true);
  assert.equal(locationAllowed(owner, "any-location"), true);
  assert.equal(canManage(locationManager), true);
  assert.equal(locationAllowed(locationManager, "location-a"), true);
  assert.equal(locationAllowed(locationManager, "location-b"), false);
});

test("property inputs reject injected fields and invalid apartment placement data", () => {
  assert.equal(
    locationInput.safeParse({
      name: "Lekki Phase 1",
      country: "NG",
      timezone: "Africa/Lagos",
      organizationId: "attacker-controlled",
    }).success,
    false,
  );
  assert.equal(
    unitInput.safeParse({
      locationId: crypto.randomUUID(),
      name: "Flat 102",
      apartmentType: "two_bedrooms",
      bedroomCount: -1,
      bathroomCount: 2,
    }).success,
    false,
  );
  assert.equal(
    unitInput.safeParse({
      locationId: crypto.randomUUID(),
      name: "Penthouse",
      apartmentType: "custom",
      bedroomCount: 4,
      bathroomCount: 4.5,
    }).success,
    false,
  );
});
