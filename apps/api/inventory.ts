import { z } from "zod";
import type { Scope } from "./portfolio";

export const inventoryKind = z.enum([
  "asset",
  "fixture",
  "condition",
  "consumable",
  "operational_check",
  "facility",
]);
const shortText = z.string().trim().min(1).max(120);
const optionalText = z.string().trim().max(500).optional();
const id = z.string().uuid();

export const placementInput = z
  .strictObject({
    locationId: id,
    type: z.enum(["location", "building", "unit", "room", "shared_area"]),
    targetId: id.optional(),
    note: z.string().trim().max(180).optional(),
  })
  .superRefine((value, context) => {
    if (value.type !== "location" && !value.targetId)
      context.addIssue({
        code: "custom",
        path: ["targetId"],
        message: "Placement is required.",
      });
    if (value.type === "location" && value.targetId)
      context.addIssue({
        code: "custom",
        path: ["targetId"],
        message: "Location placement has no target.",
      });
  });

const common = {
  name: shortText,
  category: shortText,
  description: optionalText,
  placement: placementInput,
};
export const inventoryCreateInput = z.discriminatedUnion("kind", [
  z.strictObject({
    ...common,
    kind: z.literal("asset"),
    brand: z.string().trim().max(100).optional(),
    model: z.string().trim().max(100).optional(),
    serialNumber: z.string().trim().max(160).optional(),
    internalReference: z.string().trim().max(100).optional(),
    quantity: z.number().int().min(1).max(10000).default(1),
    initialCondition: optionalText,
    acquisitionDate: z.string().date().optional(),
    replacementCostMinor: z.number().int().min(0).max(1_000_000_000).optional(),
    currency: z
      .string()
      .regex(/^[A-Z]{3}$/)
      .optional(),
  }),
  z.strictObject({
    ...common,
    kind: z.literal("fixture"),
    expectedCondition: optionalText,
    quantity: z.number().int().min(1).max(10000).default(1),
  }),
  z.strictObject({
    ...common,
    kind: z.literal("condition"),
    expectedCondition: z.string().trim().min(1).max(500),
  }),
  z.strictObject({
    ...common,
    kind: z.literal("consumable"),
    unitOfMeasure: shortText,
    expectedQuantity: z.number().min(0).max(1_000_000),
  }),
  z.strictObject({
    ...common,
    kind: z.literal("operational_check"),
    expectedState: z.string().trim().min(1).max(300),
    instructions: optionalText,
  }),
  z.strictObject({
    ...common,
    kind: z.literal("facility"),
    brand: z.string().trim().max(100).optional(),
    model: z.string().trim().max(100).optional(),
    serialNumber: z.string().trim().max(160).optional(),
    expectedCondition: optionalText,
  }),
]);

export const inventoryUpdateInput = z.strictObject({
  name: shortText,
  category: shortText,
  description: optionalText,
  status: z.enum(["active", "archived", "retired"]),
  version: z.number().int().positive(),
});

export const serviceLinkInput = z.strictObject({
  targetType: z.enum(["building", "unit", "shared_area"]),
  targetId: id,
});

export type InventoryCreateInput = z.infer<typeof inventoryCreateInput>;
export type InventoryUpdateInput = z.infer<typeof inventoryUpdateInput>;
export type ServiceLinkInput = z.infer<typeof serviceLinkInput>;

export interface InventoryRepository {
  list(
    scope: Scope,
    filters: {
      cursor: string | null;
      limit: number;
      kind?: string;
      locationId?: string;
      status?: string;
    },
  ): Promise<unknown[]>;
  detail(scope: Scope, id: string): Promise<unknown | null>;
  create(
    scope: Scope,
    input: InventoryCreateInput,
    idempotencyKey: string,
  ): Promise<{ id: string; replayed: boolean }>;
  update(
    scope: Scope,
    id: string,
    input: InventoryUpdateInput,
  ): Promise<boolean>;
  linkFacility(
    scope: Scope,
    facilityId: string,
    input: ServiceLinkInput,
    idempotencyKey: string,
  ): Promise<{ id: string; replayed: boolean }>;
}
