import { z } from "zod";

const uuid = z.string().uuid();
export const qrGenerateInput = z.strictObject({
  inventoryId: uuid,
  idempotencyKey: z.string().trim().min(12).max(120),
});
export const qrLifecycleInput = z.strictObject({
  action: z.enum([
    "confirm_attachment",
    "mark_damaged",
    "mark_lost",
    "revoke",
    "retire",
    "replace",
  ]),
  idempotencyKey: z.string().trim().min(12).max(120),
});
export const qrLookupInput = z.strictObject({
  payload: z.string().trim().min(20).max(160),
  captureMethod: z
    .enum(["camera_capture", "manual_payload"])
    .default("manual_payload"),
  contextType: z
    .enum(["inventory", "cleaning_job", "stay_inspection", "maintenance_job"])
    .default("inventory"),
  contextId: uuid.optional(),
});
export const qrVerificationInput = z.strictObject({
  identificationProof: z.string().trim().min(20).max(160).optional(),
  labelId: uuid.optional(),
  inventoryId: uuid,
  method: z.enum(["qr_scan", "manual_reference", "manual_absence"]),
  contextType: z
    .enum(["inventory", "cleaning_job", "stay_inspection", "maintenance_job"])
    .default("inventory"),
  contextId: uuid.optional(),
  presence: z.enum([
    "present",
    "present_damaged",
    "present_faulty",
    "suspected_replacement",
    "missing",
    "unable_to_verify",
  ]),
  labelIntegrity: z
    .enum([
      "intact",
      "damaged",
      "missing",
      "suspected_replacement",
      "not_observed",
    ])
    .optional(),
  serialComparison: z
    .enum(["matched", "mismatched", "not_checked", "not_available"])
    .optional(),
  functionalResult: z.enum(["passed", "failed", "not_checked"]).optional(),
  conditionNote: z.string().trim().max(1000).optional(),
  deviceObservedAt: z.string().datetime().optional(),
  evidenceRefs: z
    .array(
      z.strictObject({
        type: z.enum(["cleaning", "stay", "maintenance"]),
        id: uuid,
      }),
    )
    .max(10)
    .default([]),
  idempotencyKey: z.string().trim().min(12).max(120),
});
export const qrRequirementInput = z.strictObject({
  serialComparisonRequired: z.boolean(),
  photographRequired: z.boolean(),
  functionalCheckRequired: z.boolean(),
});
export const qrReviewInput = z.strictObject({
  action: z.enum(["reviewed", "correction_required"]),
  note: z.string().trim().min(3).max(1000),
});

export type QrGenerateInput = z.infer<typeof qrGenerateInput>;
export type QrLifecycleInput = z.infer<typeof qrLifecycleInput>;
export type QrLookupInput = z.infer<typeof qrLookupInput>;
export type QrVerificationInput = z.infer<typeof qrVerificationInput>;
export type QrRequirementInput = z.infer<typeof qrRequirementInput>;
export type QrReviewInput = z.infer<typeof qrReviewInput>;
