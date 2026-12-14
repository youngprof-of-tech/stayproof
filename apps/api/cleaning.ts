import { z } from "zod";

const id = z.string().uuid();
const note = z.string().trim().max(1000).optional();

export const cleanerInput = z.strictObject({
  email: z.string().trim().email().max(254),
  companyName: z.string().trim().min(1).max(120).optional(),
  locationIds: z.array(id).min(1).max(100),
});

export const templateInput = z.strictObject({
  name: z.string().trim().min(1).max(120),
  scopeType: z.enum(["apartment", "room_type"]),
  roomType: z.string().trim().max(80).optional(),
  items: z
    .array(
      z.strictObject({
        stage: z.enum(["before", "during", "after"]),
        itemType: z.enum([
          "cleaning_action",
          "condition_check",
          "inventory_check",
        ]),
        label: z.string().trim().min(1).max(180),
        required: z.boolean().default(true),
        evidenceRequired: z.boolean().default(false),
        inventoryId: id.optional(),
      }),
    )
    .min(1)
    .max(200),
});

export const jobInput = z.strictObject({
  unitId: id,
  templateId: id,
  assignedCleanerId: id.optional(),
  jobType: z.enum(["turnover", "routine", "deep_clean", "inspection_only"]),
  scheduledAt: z.string().datetime({ offset: true }),
  instructions: note,
});

export const assignmentInput = z.strictObject({
  cleanerId: id,
  version: z.number().int().positive(),
});

export const itemUpdateInput = z.strictObject({
  completed: z.boolean(),
  condition: z
    .enum(["good", "fair", "damaged", "missing", "not_applicable"])
    .optional(),
  exceptionNote: z.string().trim().max(1000).optional(),
  version: z.number().int().positive(),
});

export const versionInput = z.strictObject({
  version: z.number().int().positive(),
});

export const reviewInput = z.strictObject({
  decision: z.enum(["approved", "correction_requested"]),
  notes: z.string().trim().max(2000).optional(),
  version: z.number().int().positive(),
});

export type CleaningRole = "owner" | "admin" | "manager" | "cleaner";
export type CleanerInput = z.infer<typeof cleanerInput>;
export type TemplateInput = z.infer<typeof templateInput>;
export type JobInput = z.infer<typeof jobInput>;
export type AssignmentInput = z.infer<typeof assignmentInput>;
export type ItemUpdateInput = z.infer<typeof itemUpdateInput>;
export type ReviewInput = z.infer<typeof reviewInput>;
