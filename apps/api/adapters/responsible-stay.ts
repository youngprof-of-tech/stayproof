import type {
  ResponsibleStayParticipationInput,
  ResponsibleStayProgramInput,
  ResponsibleStayReadingInput,
  ResponsibleStayReviewInput,
} from "../responsible-stay";

export type ResponsibleStayAccess = {
  organizationId: string;
  userId: string;
  role: "owner" | "admin" | "manager";
  locationIds: string[] | null;
};

const now = () => new Date().toISOString();
const permits = (access: ResponsibleStayAccess, locationId: string) =>
  access.locationIds === null || access.locationIds.includes(locationId);
const canConfigure = (access: ResponsibleStayAccess) =>
  access.role === "owner" || access.role === "admin";
const appliesAt = (
  effectiveFrom: unknown,
  effectiveUntil: unknown,
  value: unknown,
) => {
  const instant = Date.parse(String(value ?? ""));
  const start = Date.parse(String(effectiveFrom ?? ""));
  const end = effectiveUntil ? Date.parse(String(effectiveUntil)) : Infinity;
  return Number.isFinite(instant) && instant >= start && instant < end;
};
const readingInWh = (value: unknown, unit: unknown) =>
  Number(value) * (unit === "kWh" ? 1000 : 1);

async function fingerprint(value: unknown) {
  const bytes = new TextEncoder().encode(JSON.stringify(value));
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)]
    .map((item) => item.toString(16).padStart(2, "0"))
    .join("");
}

export function d1ResponsibleStay(db: D1Database) {
  async function access(
    userId: string,
    organizationId: string,
  ): Promise<ResponsibleStayAccess | null> {
    const member = await db
      .prepare(
        "SELECT m.role,ms.scope FROM memberships m LEFT JOIN membership_scopes ms ON ms.organization_id=m.organization_id AND ms.user_id=m.user_id WHERE m.organization_id=? AND m.user_id=?",
      )
      .bind(organizationId, userId)
      .first<{ role: string; scope: string | null }>();
    if (!member || !["owner", "admin", "manager"].includes(member.role))
      return null;
    if (member.role !== "manager" || member.scope === "company")
      return {
        organizationId,
        userId,
        role: member.role as ResponsibleStayAccess["role"],
        locationIds: null,
      };
    if (member.scope !== "location") return null;
    const rows = await db
      .prepare(
        "SELECT location_id AS id FROM location_assignments WHERE organization_id=? AND user_id=?",
      )
      .bind(organizationId, userId)
      .all<{ id: string }>();
    return {
      organizationId,
      userId,
      role: "manager",
      locationIds: rows.results.map((row) => row.id),
    };
  }

  async function program(access: ResponsibleStayAccess) {
    return db
      .prepare(
        "SELECT p.id,p.enabled,p.version,p.updated_at AS updatedAt,r.id AS ruleVersionId,r.version_number AS ruleVersion,r.eligibility_conditions AS eligibilityConditions,r.property_care_requirements AS propertyCareRequirements,r.energy_target_value AS energyTargetValue,r.energy_target_unit AS energyTargetUnit,r.reward_type AS rewardType,r.maximum_reward_minor AS maximumRewardMinor,r.currency,r.terms,r.effective_from AS effectiveFrom,r.effective_until AS effectiveUntil FROM responsible_stay_programs p LEFT JOIN responsible_stay_rule_versions r ON r.organization_id=p.organization_id AND r.program_id=p.id AND r.version_number=(SELECT MAX(rv.version_number) FROM responsible_stay_rule_versions rv WHERE rv.organization_id=p.organization_id AND rv.program_id=p.id) WHERE p.organization_id=?",
      )
      .bind(access.organizationId)
      .first<Record<string, unknown>>();
  }

  async function scopedStay(access: ResponsibleStayAccess, stayId: string) {
    const row = await db
      .prepare(
        "SELECT s.id,s.location_id AS locationId,s.unit_id AS unitId,s.status,u.name AS unitName,l.name AS locationName FROM guest_stays s JOIN units u ON u.organization_id=s.organization_id AND u.id=s.unit_id JOIN locations l ON l.organization_id=s.organization_id AND l.id=s.location_id WHERE s.organization_id=? AND s.id=?",
      )
      .bind(access.organizationId, stayId)
      .first<
        Record<string, unknown> & { locationId: string; unitId: string }
      >();
    return row && permits(access, row.locationId) ? row : null;
  }

  async function participation(
    access: ResponsibleStayAccess,
    participationId: string,
  ) {
    const row = await db
      .prepare(
        "SELECT p.*,s.location_id AS locationId,s.unit_id AS unitId,s.status AS stayStatus,u.name AS unitName,l.name AS locationName,r.eligibility_conditions AS eligibilityConditions,r.property_care_requirements AS propertyCareRequirements,r.energy_target_value AS energyTargetValue,r.energy_target_unit AS energyTargetUnit,r.reward_type AS rewardType,r.maximum_reward_minor AS maximumRewardMinor,r.currency,r.terms,r.effective_from AS effectiveFrom,r.effective_until AS effectiveUntil FROM responsible_stay_participations p JOIN guest_stays s ON s.organization_id=p.organization_id AND s.id=p.stay_id JOIN units u ON u.organization_id=s.organization_id AND u.id=s.unit_id JOIN locations l ON l.organization_id=s.organization_id AND l.id=s.location_id JOIN responsible_stay_rule_versions r ON r.organization_id=p.organization_id AND r.id=p.rule_version_id WHERE p.organization_id=? AND p.id=?",
      )
      .bind(access.organizationId, participationId)
      .first<
        Record<string, unknown> & { locationId: string; stay_id: string }
      >();
    return row && permits(access, row.locationId) ? row : null;
  }

  async function evidenceState(organizationId: string, stayId: string) {
    const [inspections, discrepancies, qr] = await Promise.all([
      db
        .prepare(
          "SELECT phase,status FROM stay_inspections WHERE organization_id=? AND stay_id=?",
        )
        .bind(organizationId, stayId)
        .all<{ phase: string; status: string }>(),
      db
        .prepare(
          "SELECT COUNT(*) AS count FROM condition_discrepancies WHERE organization_id=? AND stay_id=? AND status<>'resolved'",
        )
        .bind(organizationId, stayId)
        .first<{ count: number }>(),
      db
        .prepare(
          "SELECT COUNT(*) AS count FROM asset_verification_events WHERE organization_id=? AND context_type='stay_inspection' AND context_id IN (SELECT id FROM stay_inspections WHERE organization_id=? AND stay_id=?) AND (completion_status='incomplete' OR review_status IN ('review_required','correction_required') OR functional_result='failed')",
        )
        .bind(organizationId, organizationId, stayId)
        .first<{ count: number }>(),
    ]);
    const phases = new Map(
      inspections.results.map((row) => [row.phase, row.status]),
    );
    return {
      preCheckinSubmitted: phases.get("pre_checkin") === "submitted",
      postCheckoutSubmitted: phases.get("post_checkout") === "submitted",
      unresolvedDiscrepancies: Number(discrepancies?.count ?? 0),
      qrItemsRequiringReview: Number(qr?.count ?? 0),
    };
  }

  async function meterState(organizationId: string, participationId: string) {
    const readings = await db
      .prepare(
        "SELECT stage,meter_identity AS meterIdentity,reading_value AS readingValue,reading_unit AS readingUnit,captured_at AS capturedAt,reliability,evidence_id AS evidenceId FROM responsible_stay_meter_readings WHERE organization_id=? AND participation_id=? ORDER BY stage",
      )
      .bind(organizationId, participationId)
      .all<Record<string, unknown>>();
    const opening = readings.results.find((row) => row.stage === "opening");
    const closing = readings.results.find((row) => row.stage === "closing");
    const comparable =
      opening?.reliability === "reliable" &&
      closing?.reliability === "reliable" &&
      String(opening.meterIdentity).trim().toLocaleLowerCase() ===
        String(closing.meterIdentity).trim().toLocaleLowerCase() &&
      ["Wh", "kWh"].includes(String(opening.readingUnit)) &&
      ["Wh", "kWh"].includes(String(closing.readingUnit)) &&
      Date.parse(String(opening.capturedAt)) <=
        Date.parse(String(closing.capturedAt));
    const openingWh = comparable
      ? readingInWh(opening?.readingValue, opening?.readingUnit)
      : NaN;
    const closingWh = comparable
      ? readingInWh(closing?.readingValue, closing?.readingUnit)
      : NaN;
    return {
      readings: readings.results,
      consumptionWh:
        comparable && closingWh >= openingWh ? closingWh - openingWh : null,
    };
  }

  return {
    access,
    async dashboard(a: ResponsibleStayAccess) {
      const current = await program(a);
      const units = current
        ? await db
            .prepare(
              `SELECT u.id,u.name,l.name AS locationName,rsu.active FROM responsible_stay_units rsu JOIN units u ON u.organization_id=rsu.organization_id AND u.id=rsu.unit_id JOIN locations l ON l.organization_id=u.organization_id AND l.id=u.location_id WHERE rsu.organization_id=? AND rsu.program_id=? ${a.locationIds === null ? "" : `AND l.id IN (${a.locationIds.map(() => "?").join(",") || "NULL"})`} ORDER BY l.name,u.name`,
            )
            .bind(
              a.organizationId,
              String(current.id),
              ...(a.locationIds ?? []),
            )
            .all()
        : { results: [] };
      const availableUnits = await db
        .prepare(
          `SELECT u.id,u.name,l.name AS locationName FROM units u JOIN locations l ON l.organization_id=u.organization_id AND l.id=u.location_id WHERE u.organization_id=? AND u.status='active' ${a.locationIds === null ? "" : `AND l.id IN (${a.locationIds.map(() => "?").join(",") || "NULL"})`} ORDER BY l.name,u.name`,
        )
        .bind(a.organizationId, ...(a.locationIds ?? []))
        .all();
      const rows = await db
        .prepare(
          `SELECT p.id,p.stay_id AS stayId,p.status,p.version,p.voluntary_agreement AS voluntaryAgreement,p.updated_at AS updatedAt,s.location_id AS locationId,u.name AS unitName,l.name AS locationName,r.reward_type AS rewardType,r.maximum_reward_minor AS maximumRewardMinor,r.currency FROM responsible_stay_participations p JOIN guest_stays s ON s.organization_id=p.organization_id AND s.id=p.stay_id JOIN units u ON u.organization_id=s.organization_id AND u.id=s.unit_id JOIN locations l ON l.organization_id=s.organization_id AND l.id=s.location_id JOIN responsible_stay_rule_versions r ON r.organization_id=p.organization_id AND r.id=p.rule_version_id WHERE p.organization_id=? ${a.locationIds === null ? "" : `AND s.location_id IN (${a.locationIds.map(() => "?").join(",") || "NULL"})`} ORDER BY p.updated_at DESC LIMIT 200`,
        )
        .bind(a.organizationId, ...(a.locationIds ?? []))
        .all<Record<string, unknown>>();
      const totalRows = await db
        .prepare(
          `SELECT p.status,COUNT(*) AS count FROM responsible_stay_participations p JOIN guest_stays s ON s.organization_id=p.organization_id AND s.id=p.stay_id WHERE p.organization_id=? ${a.locationIds === null ? "" : `AND s.location_id IN (${a.locationIds.map(() => "?").join(",") || "NULL"})`} GROUP BY p.status`,
        )
        .bind(a.organizationId, ...(a.locationIds ?? []))
        .all<{ status: string; count: number }>();
      const availableStays = current
        ? await db
            .prepare(
              `SELECT s.id,s.status,u.name AS unitName,l.name AS locationName,s.expected_arrival_at AS expectedArrivalAt,s.expected_checkout_at AS expectedCheckoutAt FROM guest_stays s JOIN units u ON u.organization_id=s.organization_id AND u.id=s.unit_id JOIN locations l ON l.organization_id=s.organization_id AND l.id=s.location_id JOIN responsible_stay_units rsu ON rsu.organization_id=s.organization_id AND rsu.program_id=? AND rsu.unit_id=s.unit_id AND rsu.active=1 LEFT JOIN responsible_stay_participations p ON p.organization_id=s.organization_id AND p.stay_id=s.id WHERE s.organization_id=? AND s.status NOT IN ('completed','cancelled') AND p.id IS NULL ${a.locationIds === null ? "" : `AND s.location_id IN (${a.locationIds.map(() => "?").join(",") || "NULL"})`} ORDER BY s.expected_arrival_at LIMIT 100`,
            )
            .bind(current.id, a.organizationId, ...(a.locationIds ?? []))
            .all()
        : { results: [] };
      const counts: Record<string, number> = {};
      for (const row of totalRows.results)
        counts[row.status] = Number(row.count);
      return {
        canConfigure: canConfigure(a),
        program: current,
        units: units.results,
        availableUnits: availableUnits.results,
        availableStays: availableStays.results,
        participations: rows.results,
        counts: {
          participating: Object.values(counts).reduce(
            (total, count) => total + count,
            0,
          ),
          pendingReview:
            (counts.pending_review ?? 0) + (counts.evidence_incomplete ?? 0),
          approvedRewards:
            (counts.approved_external_fulfilment ?? 0) +
            (counts.externally_fulfilled ?? 0),
          externallyFulfilled: counts.externally_fulfilled ?? 0,
          disputed: counts.disputed ?? 0,
        },
      };
    },

    async configure(
      a: ResponsibleStayAccess,
      input: ResponsibleStayProgramInput,
    ) {
      if (!canConfigure(a)) return { error: "forbidden" } as const;
      if (input.energyTargetValue !== null && input.energyTargetUnit === null)
        return { error: "target" } as const;
      if (
        input.effectiveUntil &&
        Date.parse(input.effectiveUntil) <= Date.parse(input.effectiveFrom)
      )
        return { error: "dates" } as const;
      const selected = input.unitIds.length
        ? await db
            .prepare(
              `SELECT u.id,l.id AS locationId FROM units u JOIN locations l ON l.organization_id=u.organization_id AND l.id=u.location_id WHERE u.organization_id=? AND u.status='active' AND u.id IN (${input.unitIds.map(() => "?").join(",")})`,
            )
            .bind(a.organizationId, ...input.unitIds)
            .all<{ id: string; locationId: string }>()
        : { results: [] as { id: string; locationId: string }[] };
      if (
        selected.results.length !== new Set(input.unitIds).size ||
        selected.results.some((row) => !permits(a, row.locationId))
      )
        return { error: "scope" } as const;
      const existing = await program(a);
      if (existing && input.version !== Number(existing.version))
        return { error: "conflict" } as const;
      const programId = existing ? String(existing.id) : crypto.randomUUID();
      const ruleId = crypto.randomUUID();
      const time = now();
      const ruleVersion = existing ? Number(existing.ruleVersion ?? 0) + 1 : 1;
      const statements: D1PreparedStatement[] = [];
      if (existing) {
        statements.push(
          db
            .prepare(
              "UPDATE responsible_stay_programs SET enabled=?,updated_by=?,updated_at=?,version=version+1 WHERE organization_id=? AND id=? AND version=?",
            )
            .bind(
              input.enabled ? 1 : 0,
              a.userId,
              time,
              a.organizationId,
              programId,
              input.version,
            ),
          db
            .prepare(
              "UPDATE responsible_stay_units SET active=0,removed_by=?,removed_at=? WHERE organization_id=? AND program_id=? AND active=1",
            )
            .bind(a.userId, time, a.organizationId, programId),
        );
      } else {
        statements.push(
          db
            .prepare(
              "INSERT INTO responsible_stay_programs VALUES (?,?,?,?,?,?)",
            )
            .bind(
              programId,
              a.organizationId,
              input.enabled ? 1 : 0,
              a.userId,
              time,
              1,
            ),
        );
      }
      statements.push(
        db
          .prepare(
            "INSERT INTO responsible_stay_rule_versions VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
          )
          .bind(
            ruleId,
            a.organizationId,
            programId,
            ruleVersion,
            input.eligibilityConditions,
            input.propertyCareRequirements,
            input.energyTargetValue,
            input.energyTargetUnit,
            input.rewardType,
            input.maximumRewardMinor,
            input.currency,
            input.terms,
            input.effectiveFrom,
            input.effectiveUntil,
            a.userId,
            time,
          ),
        ...selected.results.map((unit) =>
          db
            .prepare(
              "INSERT INTO responsible_stay_units (organization_id,program_id,unit_id,active,added_by,added_at,removed_by,removed_at) VALUES (?,?,?,1,?,?,NULL,NULL) ON CONFLICT(organization_id,program_id,unit_id) DO UPDATE SET active=1,added_by=excluded.added_by,added_at=excluded.added_at,removed_by=NULL,removed_at=NULL",
            )
            .bind(a.organizationId, programId, unit.id, a.userId, time),
        ),
      );
      const results = await db.batch(statements);
      if (existing && !results[0].meta.changes)
        return { error: "conflict" } as const;
      return { id: programId, ruleVersionId: ruleId };
    },

    async enroll(
      a: ResponsibleStayAccess,
      input: ResponsibleStayParticipationInput,
      key: string,
    ) {
      const hash = await fingerprint(input);
      const replay = await db
        .prepare(
          "SELECT request_fingerprint AS fingerprint,resource_id AS id FROM responsible_stay_idempotency WHERE organization_id=? AND actor_id=? AND operation='participation.create' AND idempotency_key=?",
        )
        .bind(a.organizationId, a.userId, key)
        .first<{ fingerprint: string; id: string }>();
      if (replay) {
        if (replay.fingerprint !== hash)
          return { error: "idempotency" } as const;
        const authorized = await participation(a, replay.id);
        return authorized
          ? { id: replay.id, replayed: true }
          : ({ error: "scope" } as const);
      }
      const current = await program(a);
      if (!current || !Number(current.enabled))
        return { error: "disabled" } as const;
      if (!input.voluntaryAgreement) return { error: "agreement" } as const;
      const stay = await scopedStay(a, input.stayId);
      if (!stay || ["completed", "cancelled"].includes(String(stay.status)))
        return { error: "scope" } as const;
      const participatingUnit = await db
        .prepare(
          "SELECT 1 FROM responsible_stay_units WHERE organization_id=? AND program_id=? AND unit_id=? AND active=1",
        )
        .bind(a.organizationId, current.id, stay.unitId)
        .first();
      if (!participatingUnit) return { error: "unit" } as const;
      const applicableRule = await db
        .prepare(
          "SELECT id FROM responsible_stay_rule_versions WHERE organization_id=? AND program_id=? AND effective_from<=? AND (effective_until IS NULL OR effective_until>?) ORDER BY version_number DESC LIMIT 1",
        )
        .bind(a.organizationId, current.id, input.informedAt, input.informedAt)
        .first<{ id: string }>();
      if (!applicableRule) return { error: "dates" } as const;
      const id = crypto.randomUUID();
      const time = now();
      try {
        await db.batch([
          db
            .prepare(
              "INSERT INTO responsible_stay_participations VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)",
            )
            .bind(
              id,
              a.organizationId,
              current.id,
              input.stayId,
              applicableRule.id,
              input.informedAt,
              a.userId,
              input.voluntaryAgreement ? 1 : 0,
              input.voluntaryAgreement ? input.informedAt : null,
              "pending_review",
              1,
              time,
              time,
            ),
          db
            .prepare(
              "INSERT INTO responsible_stay_events VALUES (?,?,?,?,?,?,?)",
            )
            .bind(
              crypto.randomUUID(),
              a.organizationId,
              id,
              a.userId,
              "participation_recorded",
              JSON.stringify({ voluntaryAgreement: input.voluntaryAgreement }),
              time,
            ),
          db
            .prepare(
              "INSERT INTO responsible_stay_idempotency VALUES (?,?,?,?,?,?,?)",
            )
            .bind(
              a.organizationId,
              a.userId,
              "participation.create",
              key,
              hash,
              id,
              time,
            ),
        ]);
      } catch {
        return { error: "duplicate" } as const;
      }
      return { id, replayed: false };
    },

    async detail(a: ResponsibleStayAccess, id: string) {
      const target = await participation(a, id);
      if (!target) return null;
      const [meter, reviews, evidence, state] = await Promise.all([
        meterState(a.organizationId, id),
        db
          .prepare(
            "SELECT id,from_status AS fromStatus,to_status AS toStatus,reason,reward_type AS rewardType,reward_amount_minor AS rewardAmountMinor,external_reference AS externalReference,reviewed_at AS reviewedAt FROM responsible_stay_reviews WHERE organization_id=? AND participation_id=? ORDER BY reviewed_at,id",
          )
          .bind(a.organizationId, id)
          .all(),
        db
          .prepare(
            "SELECT e.id,e.server_received_at AS serverReceivedAt,i.phase FROM stay_inspection_evidence e JOIN stay_inspections i ON i.organization_id=e.organization_id AND i.id=e.inspection_id WHERE e.organization_id=? AND i.stay_id=? ORDER BY e.server_received_at DESC LIMIT 100",
          )
          .bind(a.organizationId, target.stay_id)
          .all(),
        evidenceState(a.organizationId, target.stay_id),
      ]);
      const consumption =
        meter.consumptionWh === null ? null : meter.consumptionWh / 1000;
      return {
        ...target,
        readings: meter.readings,
        reviews: reviews.results,
        evidence: evidence.results,
        evidenceState: state,
        consumption,
        consumptionStatus: consumption === null ? "undetermined" : "measured",
      };
    },

    async recordReading(
      a: ResponsibleStayAccess,
      participationId: string,
      input: ResponsibleStayReadingInput,
    ) {
      const target = await participation(a, participationId);
      if (!target) return { error: "scope" } as const;
      if (
        input.reliability === "reliable" &&
        (input.readingValue === null || !input.evidenceId)
      )
        return { error: "evidence" } as const;
      if (input.evidenceId) {
        const expectedPhase =
          input.stage === "opening" ? "pre_checkin" : "post_checkout";
        const allowed = await db
          .prepare(
            "SELECT 1 FROM stay_inspection_evidence e JOIN stay_inspections i ON i.organization_id=e.organization_id AND i.id=e.inspection_id WHERE e.organization_id=? AND e.id=? AND i.stay_id=? AND i.phase=?",
          )
          .bind(
            a.organizationId,
            input.evidenceId,
            target.stay_id,
            expectedPhase,
          )
          .first();
        if (!allowed) return { error: "evidence" } as const;
      }
      const id = crypto.randomUUID();
      const time = now();
      try {
        await db.batch([
          db
            .prepare(
              "INSERT INTO responsible_stay_meter_readings VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)",
            )
            .bind(
              id,
              a.organizationId,
              participationId,
              input.stage,
              input.meterIdentity,
              input.readingValue,
              input.readingUnit,
              input.capturedAt,
              a.userId,
              time,
              input.reliability,
              input.note ?? null,
              input.evidenceId,
            ),
          db
            .prepare(
              "INSERT INTO responsible_stay_events VALUES (?,?,?,?,?,?,?)",
            )
            .bind(
              crypto.randomUUID(),
              a.organizationId,
              participationId,
              a.userId,
              "meter_reading_recorded",
              JSON.stringify({
                stage: input.stage,
                reliability: input.reliability,
              }),
              time,
            ),
        ]);
      } catch {
        return { error: "duplicate" } as const;
      }
      return { id };
    },

    async review(
      a: ResponsibleStayAccess,
      participationId: string,
      input: ResponsibleStayReviewInput,
    ) {
      const target = await participation(a, participationId);
      if (!target || Number(target.version) !== input.version)
        return { error: "conflict" } as const;
      const from = String(target.status);
      const transitions: Record<string, string[]> = {
        pending_review: [
          "evidence_incomplete",
          "eligible",
          "not_eligible",
          "disputed",
        ],
        evidence_incomplete: [
          "pending_review",
          "eligible",
          "not_eligible",
          "disputed",
        ],
        eligible: ["disputed", "approved_external_fulfilment"],
        not_eligible: ["disputed", "pending_review"],
        disputed: [
          "pending_review",
          "evidence_incomplete",
          "eligible",
          "not_eligible",
        ],
        approved_external_fulfilment: ["externally_fulfilled", "disputed"],
        externally_fulfilled: [],
      };
      if (!transitions[from]?.includes(input.status))
        return { error: "transition" } as const;
      const state = await evidenceState(a.organizationId, target.stay_id);
      const participationValid =
        Number(target.voluntary_agreement) === 1 &&
        appliesAt(
          target.effectiveFrom,
          target.effectiveUntil,
          target.agreed_at,
        );
      if (
        [
          "eligible",
          "approved_external_fulfilment",
          "externally_fulfilled",
        ].includes(input.status) &&
        (!participationValid ||
          !state.preCheckinSubmitted ||
          !state.postCheckoutSubmitted ||
          state.unresolvedDiscrepancies > 0 ||
          state.qrItemsRequiringReview > 0)
      )
        return { error: "incomplete" } as const;
      const meter = await meterState(a.organizationId, participationId);
      if (
        [
          "eligible",
          "approved_external_fulfilment",
          "externally_fulfilled",
        ].includes(input.status) &&
        target.energyTargetValue !== null &&
        (meter.consumptionWh === null ||
          meter.consumptionWh >
            readingInWh(target.energyTargetValue, target.energyTargetUnit))
      )
        return { error: "incomplete" } as const;
      if (
        input.status === "approved_external_fulfilment" &&
        (input.rewardType !== target.rewardType ||
          input.rewardAmountMinor === null ||
          input.rewardAmountMinor > Number(target.maximumRewardMinor))
      )
        return { error: "reward" } as const;
      if (input.status === "externally_fulfilled" && !input.externalReference)
        return { error: "reference" } as const;
      if (input.status === "externally_fulfilled") {
        const approval = await db
          .prepare(
            "SELECT reward_type AS rewardType,reward_amount_minor AS rewardAmountMinor FROM responsible_stay_reviews WHERE organization_id=? AND participation_id=? AND to_status='approved_external_fulfilment' ORDER BY reviewed_at DESC,id DESC LIMIT 1",
          )
          .bind(a.organizationId, participationId)
          .first<{ rewardType: string; rewardAmountMinor: number }>();
        if (
          !approval ||
          input.rewardType !== approval.rewardType ||
          input.rewardAmountMinor !== Number(approval.rewardAmountMinor)
        )
          return { error: "reward" } as const;
      }
      const id = crypto.randomUUID();
      const time = now();
      try {
        const result = await db.batch([
          db
            .prepare(
              "INSERT INTO responsible_stay_reviews (id,organization_id,participation_id,from_status,to_status,reason,reward_type,reward_amount_minor,external_reference,reviewed_by,reviewed_at) SELECT ?,?,?,?,?,?,?,?,?,?,? WHERE EXISTS (SELECT 1 FROM responsible_stay_participations WHERE organization_id=? AND id=? AND version=? AND status=?)",
            )
            .bind(
              id,
              a.organizationId,
              participationId,
              from,
              input.status,
              input.reason,
              input.rewardType,
              input.rewardAmountMinor,
              input.externalReference,
              a.userId,
              time,
              a.organizationId,
              participationId,
              input.version,
              from,
            ),
          db
            .prepare(
              "INSERT INTO responsible_stay_events (id,organization_id,participation_id,actor_id,action,detail_json,created_at) SELECT ?,?,?,?,?,?,? WHERE EXISTS (SELECT 1 FROM responsible_stay_participations WHERE organization_id=? AND id=? AND version=? AND status=?)",
            )
            .bind(
              crypto.randomUUID(),
              a.organizationId,
              participationId,
              a.userId,
              "review_status_changed",
              JSON.stringify({ from, to: input.status }),
              time,
              a.organizationId,
              participationId,
              input.version,
              from,
            ),
          db
            .prepare(
              "UPDATE responsible_stay_participations SET status=?,version=version+1,updated_at=? WHERE organization_id=? AND id=? AND version=? AND status=?",
            )
            .bind(
              input.status,
              time,
              a.organizationId,
              participationId,
              input.version,
              from,
            ),
        ]);
        if (!result[2].meta.changes) return { error: "conflict" } as const;
      } catch {
        return { error: "duplicate" } as const;
      }
      return { id, status: input.status };
    },
  };
}
