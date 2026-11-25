import type {
  StayCreate,
  StayTransition,
  ObservationCreate,
  DiscrepancyCreate,
  InvestigationChange,
} from "../stays";

export type StayAccess = {
  organizationId: string;
  userId: string;
  role: "owner" | "admin" | "manager";
  locationIds: string[] | null;
};

function permits(a: StayAccess, locationId: string) {
  return a.locationIds === null || a.locationIds.includes(locationId);
}

export function d1Stays(db: D1Database) {
  const now = () => new Date().toISOString();
  async function access(
    userId: string,
    organizationId: string,
  ): Promise<StayAccess | null> {
    const member = await db
      .prepare(
        "SELECT m.role, ms.scope FROM memberships m LEFT JOIN membership_scopes ms ON ms.organization_id=m.organization_id AND ms.user_id=m.user_id WHERE m.organization_id=? AND m.user_id=?",
      )
      .bind(organizationId, userId)
      .first<{ role: string; scope: string | null }>();
    if (!member || !["owner", "admin", "manager"].includes(member.role))
      return null;
    if (member.role !== "manager" || member.scope !== "location") {
      if (member.role === "manager" && member.scope !== "company") return null;
      return {
        organizationId,
        userId,
        role: member.role as StayAccess["role"],
        locationIds: null,
      };
    }
    const result = await db
      .prepare(
        "SELECT location_id AS id FROM location_assignments WHERE organization_id=? AND user_id=?",
      )
      .bind(organizationId, userId)
      .all<{ id: string }>();
    return {
      organizationId,
      userId,
      role: "manager",
      locationIds: result.results.map((r) => r.id),
    };
  }

  async function stay(a: StayAccess, id: string) {
    const row = await db
      .prepare(
        "SELECT s.*, u.name AS unitName, l.name AS locationName, l.timezone FROM guest_stays s JOIN units u ON u.organization_id=s.organization_id AND u.id=s.unit_id JOIN locations l ON l.organization_id=s.organization_id AND l.id=s.location_id WHERE s.organization_id=? AND s.id=?",
      )
      .bind(a.organizationId, id)
      .first<Record<string, unknown> & { location_id: string }>();
    return row && permits(a, row.location_id) ? row : null;
  }

  const parent = async (a: StayAccess, stayId: string) => stay(a, stayId);

  return {
    access,
    async list(a: StayAccess) {
      const result = await db
        .prepare(
          "SELECT s.id,s.location_id AS locationId,s.unit_id AS unitId,s.expected_arrival_at AS expectedArrivalAt,s.expected_checkout_at AS expectedCheckoutAt,s.status,s.version,s.baseline_job_id AS baselineJobId,u.name AS unitName,l.name AS locationName,l.timezone FROM guest_stays s JOIN units u ON u.organization_id=s.organization_id AND u.id=s.unit_id JOIN locations l ON l.organization_id=s.organization_id AND l.id=s.location_id WHERE s.organization_id=? ORDER BY s.expected_arrival_at DESC LIMIT 100",
        )
        .bind(a.organizationId)
        .all<Record<string, unknown> & { locationId: string }>();
      return result.results.filter((r) => permits(a, r.locationId));
    },
    async detail(a: StayAccess, id: string) {
      const target = await stay(a, id);
      if (!target) return null;
      const [observations, discrepancies, events] = await Promise.all([
        db
          .prepare(
            "SELECT o.id,o.phase,o.source,o.condition,o.inventory_id AS inventoryId,i.name AS inventoryName,o.description,o.observed_at AS observedAt,o.recorded_by AS recordedBy,o.server_recorded_at AS serverRecordedAt FROM stay_condition_observations o LEFT JOIN inventory_records i ON i.organization_id=o.organization_id AND i.id=o.inventory_id WHERE o.organization_id=? AND o.stay_id=? ORDER BY o.server_recorded_at,o.id",
          )
          .bind(a.organizationId, id)
          .all(),
        db
          .prepare(
            "SELECT id,kind,status,version,description,earlier_condition AS earlierCondition,later_condition AS laterCondition,finding,resolution_notes AS resolutionNotes,inventory_id AS inventoryId,observation_id AS observationId FROM condition_discrepancies WHERE organization_id=? AND stay_id=? ORDER BY created_at DESC",
          )
          .bind(a.organizationId, id)
          .all(),
        db
          .prepare(
            "SELECT e.action,e.from_status AS fromStatus,e.to_status AS toStatus,e.detail,e.created_at AS createdAt,u.name AS actorName FROM guest_stay_events e JOIN user u ON u.id=e.actor_id WHERE e.organization_id=? AND e.stay_id=? ORDER BY e.created_at,e.id",
          )
          .bind(a.organizationId, id)
          .all(),
      ]);
      const baselineEvidence = target.baseline_job_id
        ? await db
            .prepare(
              "SELECT e.id,e.stage,e.job_item_id AS jobItemId,j.label AS itemLabel,e.server_received_at AS serverReceivedAt FROM evidence_items e LEFT JOIN cleaning_job_items j ON j.organization_id=e.organization_id AND j.id=e.job_item_id WHERE e.organization_id=? AND e.cleaning_job_id=? ORDER BY e.stage,e.server_received_at LIMIT 100",
            )
            .bind(a.organizationId, target.baseline_job_id)
            .all()
        : { results: [] };
      return {
        ...target,
        baselineEvidence: baselineEvidence.results,
        observations: observations.results,
        discrepancies: discrepancies.results,
        events: events.results,
      };
    },
    async inventory(a: StayAccess, id: string) {
      const target = await stay(a, id);
      if (!target) return null;
      const items = await db
        .prepare(
          "SELECT DISTINCT i.id,i.name,i.kind,i.category FROM inventory_records i WHERE i.organization_id=? AND i.status='active' AND (EXISTS (SELECT 1 FROM inventory_placements p WHERE p.organization_id=i.organization_id AND p.inventory_id=i.id AND p.location_id=? AND (p.unit_id=? OR p.room_id IN (SELECT r.id FROM rooms r WHERE r.organization_id=? AND r.unit_id=?))) OR EXISTS (SELECT 1 FROM facility_service_links f WHERE f.organization_id=i.organization_id AND f.facility_id=i.id AND f.location_id=? AND f.unit_id=?)) ORDER BY i.name LIMIT 200",
        )
        .bind(
          a.organizationId,
          target.location_id,
          target.unit_id,
          a.organizationId,
          target.unit_id,
          target.location_id,
          target.unit_id,
        )
        .all();
      return items.results;
    },
    async create(a: StayAccess, input: StayCreate, key: string) {
      const replay = await db
        .prepare(
          "SELECT resource_id AS id FROM stay_idempotency WHERE organization_id=? AND actor_id=? AND operation='stay.create' AND idempotency_key=?",
        )
        .bind(a.organizationId, a.userId, key)
        .first<{ id: string }>();
      if (replay) return { id: replay.id, replayed: true };
      const unit = await db
        .prepare(
          "SELECT id,location_id AS locationId FROM units WHERE organization_id=? AND id=? AND status='active'",
        )
        .bind(a.organizationId, input.unitId)
        .first<{ id: string; locationId: string }>();
      if (!unit || !permits(a, unit.locationId)) return { error: "scope" };
      // Half-open windows prevent back-to-back stays from being treated as overlapping.
      const conflict = await db
        .prepare(
          "SELECT id FROM guest_stays WHERE organization_id=? AND unit_id=? AND status <> 'cancelled' AND expected_arrival_at < ? AND expected_checkout_at > ? LIMIT 1",
        )
        .bind(
          a.organizationId,
          unit.id,
          input.expectedCheckoutAt,
          input.expectedArrivalAt,
        )
        .first();
      if (conflict) return { error: "overlap" };
      // Only a latest approved cleaning review for this exact unit can establish a baseline.
      const baseline = await db
        .prepare(
          "SELECT j.id FROM cleaning_jobs j JOIN cleaning_reviews r ON r.organization_id=j.organization_id AND r.job_id=j.id WHERE j.organization_id=? AND j.unit_id=? AND r.decision='approved' AND j.status IN ('reviewed','closed') AND r.created_at <= ? ORDER BY r.created_at DESC LIMIT 1",
        )
        .bind(a.organizationId, unit.id, input.expectedArrivalAt)
        .first<{ id: string }>();
      const id = crypto.randomUUID(),
        time = now();
      await db.batch([
        db
          .prepare(
            "INSERT INTO guest_stays (id,organization_id,location_id,unit_id,expected_arrival_at,expected_checkout_at,external_reference,booking_source,notes,baseline_job_id,created_by,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)",
          )
          .bind(
            id,
            a.organizationId,
            unit.locationId,
            unit.id,
            input.expectedArrivalAt,
            input.expectedCheckoutAt,
            input.externalReference ?? null,
            input.bookingSource ?? null,
            input.notes ?? null,
            baseline?.id ?? null,
            a.userId,
            time,
            time,
          ),
        db
          .prepare(
            "INSERT INTO stay_idempotency VALUES (?,?,'stay.create',?,?,?)",
          )
          .bind(a.organizationId, a.userId, key, id, time),
        db
          .prepare(
            "INSERT INTO guest_stay_events (id,organization_id,stay_id,actor_id,action,to_status,created_at) VALUES (?,?,?,?,'created','scheduled',?)",
          )
          .bind(crypto.randomUUID(), a.organizationId, id, a.userId, time),
      ]);
      return { id, replayed: false, baselineJobId: baseline?.id ?? null };
    },
    async transition(a: StayAccess, id: string, input: StayTransition) {
      const previous = await stay(a, id);
      if (!previous) return { error: "scope" };
      const old = String(previous.status);
      const allowed: Record<string, string[]> = {
        scheduled: ["checked_in", "cancelled"],
        checked_in: ["checked_out"],
        checked_out: ["completed"],
      };
      if (!(allowed[old] ?? []).includes(input.status))
        return { error: "transition" };
      const time = now(),
        actual =
          input.status === "checked_in"
            ? "actual_arrival_at"
            : input.status === "checked_out"
              ? "actual_checkout_at"
              : null;
      const update = await db
        .prepare(
          `UPDATE guest_stays SET status=?,version=version+1,updated_at=?${actual ? ", " + actual + "=?" : ""} WHERE organization_id=? AND id=? AND version=? AND status=?`,
        )
        .bind(
          ...(actual
            ? [
                input.status,
                time,
                time,
                a.organizationId,
                id,
                input.version,
                old,
              ]
            : [input.status, time, a.organizationId, id, input.version, old]),
        )
        .run();
      if (!update.meta.changes) return { error: "conflict" };
      await db
        .prepare(
          "INSERT INTO guest_stay_events (id,organization_id,stay_id,actor_id,action,from_status,to_status,created_at) VALUES (?,?,?,?,'transition',?,?,?)",
        )
        .bind(
          crypto.randomUUID(),
          a.organizationId,
          id,
          a.userId,
          old,
          input.status,
          time,
        )
        .run();
      return { updated: true };
    },
    async observe(a: StayAccess, stayId: string, input: ObservationCreate) {
      const target = await parent(a, stayId);
      if (!target) return { error: "scope" };
      const state = String(target.status);
      if (input.phase === "arrival" && state !== "checked_in")
        return { error: "state" };
      if (input.phase === "checkout" && state !== "checked_out")
        return { error: "state" };
      if (input.inventoryId) {
        const valid = await db
          .prepare(
            "SELECT 1 FROM inventory_records i JOIN inventory_placements p ON p.organization_id=i.organization_id AND p.inventory_id=i.id WHERE i.organization_id=? AND i.id=? AND i.status='active' AND p.location_id=? AND (p.unit_id=? OR (p.room_id IS NOT NULL AND EXISTS (SELECT 1 FROM rooms r WHERE r.organization_id=p.organization_id AND r.id=p.room_id AND r.unit_id=?)))",
          )
          .bind(
            a.organizationId,
            input.inventoryId,
            target.location_id,
            target.unit_id,
            target.unit_id,
          )
          .first();
        if (!valid) return { error: "inventory" };
      }
      const id = crypto.randomUUID(),
        time = now();
      await db.batch([
        db
          .prepare(
            "INSERT INTO stay_condition_observations (id,organization_id,stay_id,inventory_id,phase,source,condition,description,observed_at,recorded_by,server_recorded_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)",
          )
          .bind(
            id,
            a.organizationId,
            stayId,
            input.inventoryId ?? null,
            input.phase,
            input.source,
            input.condition,
            input.description,
            input.observedAt ?? null,
            a.userId,
            time,
          ),
        db
          .prepare(
            "INSERT INTO guest_stay_events (id,organization_id,stay_id,actor_id,action,detail,created_at) VALUES (?,?,?,?,'observation_recorded',?,?)",
          )
          .bind(
            crypto.randomUUID(),
            a.organizationId,
            stayId,
            a.userId,
            input.phase,
            time,
          ),
      ]);
      return { id };
    },
    async openDiscrepancy(
      a: StayAccess,
      stayId: string,
      input: DiscrepancyCreate,
    ) {
      const target = await parent(a, stayId);
      if (!target) return { error: "scope" };
      if (!["checked_out", "completed"].includes(String(target.status)))
        return { error: "state" };
      if (input.observationId) {
        const linked = await db
          .prepare(
            "SELECT inventory_id AS inventoryId FROM stay_condition_observations WHERE organization_id=? AND stay_id=? AND id=?",
          )
          .bind(a.organizationId, stayId, input.observationId)
          .first<{ inventoryId: string | null }>();
        if (
          !linked ||
          (input.inventoryId && linked.inventoryId !== input.inventoryId)
        )
          return { error: "observation" };
      }
      if (input.inventoryId) {
        const inScope = await db
          .prepare(
            "SELECT 1 FROM inventory_placements WHERE organization_id=? AND inventory_id=? AND location_id=? AND (unit_id=? OR room_id IN (SELECT id FROM rooms WHERE organization_id=? AND unit_id=?))",
          )
          .bind(
            a.organizationId,
            input.inventoryId,
            target.location_id,
            target.unit_id,
            a.organizationId,
            target.unit_id,
          )
          .first();
        if (!inScope) return { error: "inventory" };
      }
      const id = crypto.randomUUID(),
        time = now();
      await db.batch([
        db
          .prepare(
            "INSERT INTO condition_discrepancies (id,organization_id,stay_id,inventory_id,observation_id,kind,earlier_condition,later_condition,description,created_by,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",
          )
          .bind(
            id,
            a.organizationId,
            stayId,
            input.inventoryId ?? null,
            input.observationId ?? null,
            input.kind,
            input.earlierCondition ?? null,
            input.laterCondition,
            input.description,
            a.userId,
            time,
            time,
          ),
        db
          .prepare(
            "INSERT INTO discrepancy_events (id,organization_id,discrepancy_id,actor_id,action,to_status,created_at) VALUES (?,?,?,?,'opened','open',?)",
          )
          .bind(crypto.randomUUID(), a.organizationId, id, a.userId, time),
      ]);
      return { id };
    },
    async discrepancy(a: StayAccess, stayId: string, id: string) {
      if (!(await parent(a, stayId))) return null;
      const item = await db
        .prepare(
          "SELECT * FROM condition_discrepancies WHERE organization_id=? AND stay_id=? AND id=?",
        )
        .bind(a.organizationId, stayId, id)
        .first();
      if (!item) return null;
      const events = await db
        .prepare(
          "SELECT e.action,e.note,e.from_status AS fromStatus,e.to_status AS toStatus,e.created_at AS createdAt,u.name AS actorName FROM discrepancy_events e JOIN user u ON u.id=e.actor_id WHERE e.organization_id=? AND e.discrepancy_id=? ORDER BY e.created_at,e.id",
        )
        .bind(a.organizationId, id)
        .all();
      return { ...item, events: events.results };
    },
    async investigate(
      a: StayAccess,
      stayId: string,
      id: string,
      input: InvestigationChange,
    ) {
      const target = (await this.discrepancy(a, stayId, id)) as {
        status: string;
        version: number;
      } | null;
      if (!target) return { error: "scope" };
      const allowed: Record<string, string[]> = {
        open: ["under_review", "awaiting_information", "resolved"],
        under_review: ["awaiting_information", "resolved"],
        awaiting_information: ["under_review", "resolved"],
        resolved: ["open"],
      };
      if (!(allowed[target.status] ?? []).includes(input.status))
        return { error: "state" };
      if (
        input.status === "resolved" &&
        (!input.finding || !input.note?.trim())
      )
        return { error: "finding_required" };
      if (input.status !== "resolved" && input.finding)
        return { error: "finding_not_allowed" };
      const time = now();
      const result = await db
        .prepare(
          "UPDATE condition_discrepancies SET status=?,finding=?,resolution_notes=?,version=version+1,updated_at=?,resolved_at=? WHERE organization_id=? AND stay_id=? AND id=? AND status=? AND version=?",
        )
        .bind(
          input.status,
          input.status === "resolved" ? input.finding : null,
          input.status === "resolved" ? (input.note ?? null) : null,
          time,
          input.status === "resolved" ? time : null,
          a.organizationId,
          stayId,
          id,
          target.status,
          input.version,
        )
        .run();
      if (!result.meta.changes) return { error: "conflict" };
      await db
        .prepare(
          "INSERT INTO discrepancy_events (id,organization_id,discrepancy_id,actor_id,action,note,from_status,to_status,created_at) VALUES (?,?,?,?,?,?,?,?,?)",
        )
        .bind(
          crypto.randomUUID(),
          a.organizationId,
          id,
          a.userId,
          input.status === "resolved"
            ? "resolved"
            : input.status === "open"
              ? "reopened"
              : "status_changed",
          input.note ?? null,
          target.status,
          input.status,
          time,
        )
        .run();
      return { updated: true };
    },
    async addNote(a: StayAccess, stayId: string, id: string, note: string) {
      if (!(await this.discrepancy(a, stayId, id))) return null;
      const time = now();
      await db
        .prepare(
          "INSERT INTO discrepancy_events (id,organization_id,discrepancy_id,actor_id,action,note,created_at) VALUES (?,?,?,?,'note',?,?)",
        )
        .bind(crypto.randomUUID(), a.organizationId, id, a.userId, note, time)
        .run();
      return { updated: true };
    },
  };
}
