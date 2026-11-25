import { z } from "zod";

const id = z.string().uuid();
const note = z.string().trim().min(1).max(2000);
const date = z.string().datetime({ offset: true });

export const stayCreateInput = z
  .strictObject({
    unitId: id,
    expectedArrivalAt: date,
    expectedCheckoutAt: date,
    externalReference: z.string().trim().max(120).optional(),
    bookingSource: z.string().trim().max(80).optional(),
    notes: z.string().trim().max(2000).optional(),
  })
  .refine(
    (v) => Date.parse(v.expectedArrivalAt) < Date.parse(v.expectedCheckoutAt),
    {
      message: "Checkout must occur after arrival.",
    },
  );

export const stayTransitionInput = z.strictObject({
  version: z.number().int().positive(),
  status: z.enum(["checked_in", "checked_out", "completed", "cancelled"]),
});

export const observationInput = z.strictObject({
  phase: z.enum(["arrival", "checkout"]),
  source: z.enum(["staff_observed", "guest_reported"]),
  condition: z.enum([
    "good",
    "fair",
    "damaged",
    "missing",
    "faulty",
    "not_checked",
  ]),
  inventoryId: id.optional(),
  description: note,
  observedAt: date.optional(),
});

export const discrepancyInput = z.strictObject({
  observationId: id.optional(),
  earlierObservationId: id.optional(),
  laterObservationId: id.optional(),
  inventoryId: id.optional(),
  kind: z.enum([
    "missing_asset",
    "damage",
    "equipment_fault",
    "room_condition",
    "consumables",
    "cleaning",
    "shared_facility",
    "other",
  ]),
  earlierCondition: z.string().trim().max(100).optional(),
  laterCondition: z.string().trim().min(1).max(100),
  description: note,
});

export const investigationInput = z.strictObject({
  version: z.number().int().positive(),
  status: z.enum(["open", "under_review", "awaiting_information", "resolved"]),
  note: z.string().trim().max(2000).optional(),
  finding: z
    .enum([
      "confirmed_issue",
      "resolved_without_attribution",
      "insufficient_evidence",
      "inconclusive",
      "other",
    ])
    .optional(),
});

export const investigationNoteInput = z.strictObject({ note });
export const inspectionStartInput = z.strictObject({
  phase: z.enum(["pre_checkin", "post_checkout"]),
});
export const inspectionObservationInput = z.strictObject({
  inspectionItemId: id,
  condition: z.enum(["good", "damaged", "faulty", "missing", "not_checked"]),
  notes: z.string().trim().max(2000).optional(),
  version: z.number().int().positive(),
});
export const inspectionSubmitInput = z.strictObject({
  version: z.number().int().positive(),
});
export type StayCreate = z.infer<typeof stayCreateInput>;
export type StayTransition = z.infer<typeof stayTransitionInput>;
export type ObservationCreate = z.infer<typeof observationInput>;
export type DiscrepancyCreate = z.infer<typeof discrepancyInput>;
export type InvestigationChange = z.infer<typeof investigationInput>;
export type InspectionStart = z.infer<typeof inspectionStartInput>;
export type InspectionObservation = z.infer<typeof inspectionObservationInput>;
