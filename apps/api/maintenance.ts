import { z } from "zod";

const id = z.string().uuid();
const note = z.string().trim().min(1).max(4000);

export const maintenanceWorkerInput = z.strictObject({
  email: z.string().trim().email().max(254),
  locationIds: z.array(id).min(1).max(100),
});
export const maintenanceJobInput = z.strictObject({
  inventoryId: id,
  priority: z.enum(["low", "normal", "high", "urgent"]),
  description: note,
});
export const maintenanceAssignInput = z.strictObject({
  workerId: id,
  version: z.number().int().positive(),
});
export const maintenanceWorkInput = z.strictObject({
  workPerformed: note,
  partsReplaced: z.string().trim().max(2000).optional(),
  costMinor: z.number().int().nonnegative().max(1_000_000_000).optional(),
  currency: z
    .string()
    .regex(/^[A-Z]{3}$/)
    .optional(),
  functionalTestResult: z.enum(["passed", "failed", "not_tested"]),
  completionNotes: z.string().trim().max(4000).optional(),
  version: z.number().int().positive(),
});
export const maintenanceReviewInput = z.strictObject({
  decision: z.enum(["verified", "correction_required"]),
  notes: z.string().trim().min(1).max(4000),
  version: z.number().int().positive(),
});
export const maintenanceVersionInput = z.strictObject({
  version: z.number().int().positive(),
});

export type MaintenanceWorkerInput = z.infer<typeof maintenanceWorkerInput>;
export type MaintenanceJobInput = z.infer<typeof maintenanceJobInput>;
export type MaintenanceAssignInput = z.infer<typeof maintenanceAssignInput>;
export type MaintenanceWorkInput = z.infer<typeof maintenanceWorkInput>;
export type MaintenanceReviewInput = z.infer<typeof maintenanceReviewInput>;
