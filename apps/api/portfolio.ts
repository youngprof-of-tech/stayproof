import { z } from "zod";
import type { Role } from "./organizations";

export const lifecycle = z.enum(["active", "archived"]);
const text = z.string().trim().min(1).max(120);
const optionalText = z.string().trim().max(500).optional();
const parent = z.string().uuid();

export const locationInput = z.strictObject({
  name: text,
  description: optionalText,
  addressLine1: z.string().trim().max(180).optional(),
  addressLine2: z.string().trim().max(180).optional(),
  city: z.string().trim().max(100).optional(),
  state: z.string().trim().max(100).optional(),
  country: z
    .string()
    .regex(/^[A-Z]{2}$/)
    .default("NG"),
  timezone: z.string().trim().min(3).max(80).default("Africa/Lagos"),
});
export const buildingInput = z.strictObject({
  locationId: parent,
  name: text,
  description: optionalText,
});
export const unitInput = z
  .strictObject({
    locationId: parent,
    buildingId: parent.nullable().optional(),
    name: text,
    description: optionalText,
    apartmentType: z.enum([
      "studio",
      "one_bedroom",
      "two_bedrooms",
      "three_bedrooms",
      "four_plus_bedrooms",
      "custom",
    ]),
    customType: z.string().trim().max(80).optional(),
    bedroomCount: z.number().int().min(0).max(100),
    bathroomCount: z.number().min(0).max(100),
  })
  .superRefine((value, context) => {
    if (value.apartmentType === "custom" && !value.customType)
      context.addIssue({
        code: "custom",
        path: ["customType"],
        message: "Custom type is required.",
      });
  });
export const roomInput = z.strictObject({
  unitId: parent,
  name: text,
  description: optionalText,
  zoneType: z.string().trim().max(80).optional(),
});
export const sharedAreaInput = z.strictObject({
  locationId: parent,
  buildingId: parent.nullable().optional(),
  name: text,
  description: optionalText,
  areaType: z.string().trim().max(80).optional(),
});
export const updateInput = z.strictObject({
  name: text,
  description: optionalText,
  status: lifecycle,
});
export const locationAssignmentInput = z.strictObject({
  userId: z.string().uuid(),
  locationId: z.string().uuid(),
});

export type LocationInput = z.infer<typeof locationInput>;
export type BuildingInput = z.infer<typeof buildingInput>;
export type UnitInput = z.infer<typeof unitInput>;
export type RoomInput = z.infer<typeof roomInput>;
export type SharedAreaInput = z.infer<typeof sharedAreaInput>;
export type PortfolioKind =
  "locations" | "buildings" | "units" | "rooms" | "shared-areas";
export type Scope = {
  organizationId: string;
  userId: string;
  role: Role;
  locationIds: string[] | null;
};

export interface PortfolioRepository {
  scope(userId: string, organizationId: string): Promise<Scope | null>;
  list(scope: Scope, cursor: string | null, limit: number): Promise<unknown[]>;
  hierarchy(scope: Scope, locationId: string): Promise<unknown | null>;
  unit(scope: Scope, unitId: string): Promise<unknown | null>;
  create(
    scope: Scope,
    kind: PortfolioKind,
    input: unknown,
    idempotencyKey: string,
  ): Promise<{ id: string; replayed: boolean }>;
  update(
    scope: Scope,
    kind: PortfolioKind,
    id: string,
    input: z.infer<typeof updateInput>,
  ): Promise<boolean>;
  assignLocation(
    scope: Scope,
    userId: string,
    locationId: string,
  ): Promise<boolean>;
}

export function canManage(scope: Scope) {
  return (
    scope.role === "owner" || scope.role === "admin" || scope.role === "manager"
  );
}

export function locationAllowed(scope: Scope, locationId: string) {
  return scope.locationIds === null || scope.locationIds.includes(locationId);
}
