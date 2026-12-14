import { z } from "zod";

export const reportTypes = [
  "guest_condition",
  "cleaning",
  "maintenance",
  "investigation",
] as const;

export type ReportType = (typeof reportTypes)[number];

export const reportGenerationInput = z.strictObject({
  reportType: z.enum(reportTypes),
  sourceId: z.string().uuid(),
  audience: z.enum(["manager", "owner_viewer"]).default("manager"),
  idempotencyKey: z.string().trim().min(12).max(120),
});

export const retentionPolicyInput = z.strictObject({
  category: z.enum([
    "cleaning",
    "guest_condition",
    "maintenance",
    "investigation",
    "generated_report",
    "retired_asset",
  ]),
  retentionDays: z.number().int().min(1).max(3650).nullable(),
});

export const preservationHoldInput = z.strictObject({
  resourceType: z.enum([
    "cleaning_evidence",
    "stay_evidence",
    "maintenance_evidence",
    "report",
  ]),
  resourceId: z.string().uuid(),
  reason: z.string().trim().min(8).max(500),
});

export const lifecycleRequestInput = z.strictObject({
  resourceType: z.enum([
    "cleaning_evidence",
    "stay_evidence",
    "maintenance_evidence",
    "report",
  ]),
  resourceId: z.string().uuid(),
  action: z.enum(["review", "restrict", "delete"]),
  reason: z.string().trim().min(8).max(500),
  idempotencyKey: z.string().trim().min(12).max(120),
});

export type ReportGenerationInput = z.infer<typeof reportGenerationInput>;
export type RetentionPolicyInput = z.infer<typeof retentionPolicyInput>;
export type PreservationHoldInput = z.infer<typeof preservationHoldInput>;
export type LifecycleRequestInput = z.infer<typeof lifecycleRequestInput>;
