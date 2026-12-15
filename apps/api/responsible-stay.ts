import { z } from "zod";

const id = z.string().uuid();
const text = z.string().trim().min(1).max(4000);
const date = z.string().datetime({ offset: true });

export const responsibleStayProgramInput = z.strictObject({
  enabled: z.boolean(),
  unitIds: z.array(id).max(250),
  eligibilityConditions: text,
  propertyCareRequirements: text,
  energyTargetValue: z.number().positive().max(1_000_000).nullable(),
  energyTargetUnit: z.enum(["kWh", "Wh"]).nullable(),
  rewardType: z.enum([
    "future_stay_discount",
    "complimentary_service",
    "external_cashback",
  ]),
  maximumRewardMinor: z.number().int().min(0).max(100_000_000),
  currency: z.string().regex(/^[A-Z]{3}$/),
  terms: text,
  effectiveFrom: date,
  effectiveUntil: date.nullable(),
  version: z.number().int().positive().optional(),
});

export const responsibleStayParticipationInput = z.strictObject({
  stayId: id,
  voluntaryAgreement: z.boolean(),
  informedAt: date,
});

export const responsibleStayReadingInput = z.strictObject({
  stage: z.enum(["opening", "closing"]),
  meterIdentity: z.string().trim().min(1).max(160),
  readingValue: z.number().nonnegative().max(1_000_000_000).nullable(),
  readingUnit: z.enum(["kWh", "Wh"]),
  capturedAt: date,
  reliability: z.enum([
    "reliable",
    "invalid",
    "missing",
    "disputed",
    "shared_meter",
    "outage_affected",
    "generator_affected",
  ]),
  note: z.string().trim().max(2000).optional(),
  evidenceId: id.nullable(),
});

export const responsibleStayReviewInput = z.strictObject({
  version: z.number().int().positive(),
  status: z.enum([
    "pending_review",
    "evidence_incomplete",
    "eligible",
    "not_eligible",
    "disputed",
    "approved_external_fulfilment",
    "externally_fulfilled",
  ]),
  reason: z.string().trim().min(1).max(2000),
  rewardType: z
    .enum([
      "future_stay_discount",
      "complimentary_service",
      "external_cashback",
    ])
    .nullable(),
  rewardAmountMinor: z.number().int().min(0).max(100_000_000).nullable(),
  externalReference: z.string().trim().max(240).nullable(),
});

export type ResponsibleStayProgramInput = z.infer<
  typeof responsibleStayProgramInput
>;
export type ResponsibleStayParticipationInput = z.infer<
  typeof responsibleStayParticipationInput
>;
export type ResponsibleStayReadingInput = z.infer<
  typeof responsibleStayReadingInput
>;
export type ResponsibleStayReviewInput = z.infer<
  typeof responsibleStayReviewInput
>;
