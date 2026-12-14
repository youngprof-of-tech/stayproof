import type {
  QrLifecycleInput,
  QrLookupInput,
  QrRequirementInput,
  QrReviewInput,
  QrVerificationInput,
} from "../qr";
import { sha256 } from "../evidence";

type Row = Record<string, string | number | boolean | null>;
export type QrAccess = {
  organizationId: string;
  userId: string;
  role:
    "owner" | "admin" | "manager" | "cleaner" | "maintenance" | "owner_viewer";
  locationIds: string[] | null;
  unitIds: string[] | null;
};
const currentStates = new Set([
  "pending_attachment",
  "active",
  "damaged",
  "lost",
]);

function encode(bytes: Uint8Array) {
  let value = "";
  for (const byte of bytes) value += String.fromCharCode(byte);
  return btoa(value)
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");
}
async function digest(payload: string) {
  return sha256(new TextEncoder().encode(payload).buffer);
}
function newPayload() {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return `SPQ1.${encode(bytes)}`;
}

export function d1Qr(db: D1Database) {
  const managerRoles = new Set(["owner", "admin", "manager"]);
  const canManage = (access: QrAccess) => managerRoles.has(access.role);
  const locationAllowed = (access: QrAccess, locationId: string) =>
    access.locationIds === null || access.locationIds.includes(locationId);
  async function access(
    userId: string,
    organizationId: string,
  ): Promise<QrAccess | null> {
    const member = await db
      .prepare(
        "SELECT m.role,ms.scope FROM memberships m LEFT JOIN membership_scopes ms ON ms.organization_id=m.organization_id AND ms.user_id=m.user_id WHERE m.organization_id=? AND m.user_id=?",
      )
      .bind(organizationId, userId)
      .first<{ role: string; scope: string | null }>();
    if (member) {
      const locationIds =
        member.role === "manager" && member.scope !== "company"
          ? (
              await db
                .prepare(
                  "SELECT location_id AS id FROM location_assignments WHERE organization_id=? AND user_id=? ORDER BY location_id LIMIT 101",
                )
                .bind(organizationId, userId)
                .all<{ id: string }>()
            ).results.map((row) => row.id)
          : null;
      return {
        organizationId,
        userId,
        role: member.role as QrAccess["role"],
        locationIds,
        unitIds: null,
      };
    }
    const cleaner = await db
      .prepare(
        "SELECT cla.location_id AS id FROM cleaner_profiles cp JOIN cleaner_location_access cla ON cla.organization_id=cp.organization_id AND cla.user_id=cp.user_id AND cla.revoked_at IS NULL WHERE cp.organization_id=? AND cp.user_id=? AND cp.active=1 ORDER BY cla.location_id LIMIT 101",
      )
      .bind(organizationId, userId)
      .all<{ id: string }>();
    if (cleaner.results.length)
      return {
        organizationId,
        userId,
        role: "cleaner",
        locationIds: cleaner.results.map((row) => row.id),
        unitIds: null,
      };
    const worker = await db
      .prepare(
        "SELECT x.location_id AS id FROM maintenance_workers w JOIN maintenance_worker_locations x ON x.organization_id=w.organization_id AND x.user_id=w.user_id WHERE w.organization_id=? AND w.user_id=? AND w.active=1 ORDER BY x.location_id LIMIT 101",
      )
      .bind(organizationId, userId)
      .all<{ id: string }>();
    if (worker.results.length)
      return {
        organizationId,
        userId,
        role: "maintenance",
        locationIds: worker.results.map((row) => row.id),
        unitIds: null,
      };
    const viewer = await db
      .prepare(
        "SELECT unit_id AS id FROM owner_viewer_grants WHERE organization_id=? AND viewer_user_id=? AND revoked_at IS NULL ORDER BY unit_id LIMIT 101",
      )
      .bind(organizationId, userId)
      .all<{ id: string }>();
    if (viewer.results.length)
      return {
        organizationId,
        userId,
        role: "owner_viewer",
        locationIds: [],
        unitIds: viewer.results.map((row) => row.id),
      };
    return null;
  }
  async function contextAllowed(
    a: QrAccess,
    row: Row,
    contextType: string,
    contextId?: string,
  ) {
    if (canManage(a)) return locationAllowed(a, String(row.locationId));
    if (a.role === "owner_viewer")
      return Boolean(row.unitId && a.unitIds?.includes(String(row.unitId)));
    if (!contextId || !locationAllowed(a, String(row.locationId))) return false;
    if (a.role === "cleaner" && contextType === "cleaning_job") {
      return Boolean(
        await db
          .prepare(
            "SELECT 1 FROM cleaning_jobs WHERE organization_id=? AND id=? AND assigned_cleaner_id=? AND location_id=? AND unit_id=? AND status NOT IN ('cancelled','closed') LIMIT 1",
          )
          .bind(
            a.organizationId,
            contextId,
            a.userId,
            row.locationId,
            row.unitId,
          )
          .first(),
      );
    }
    if (a.role === "maintenance" && contextType === "maintenance_job") {
      return Boolean(
        await db
          .prepare(
            "SELECT 1 FROM maintenance_jobs WHERE organization_id=? AND id=? AND assigned_worker_id=? AND location_id=? AND inventory_id=? AND status NOT IN ('closed','cancelled') LIMIT 1",
          )
          .bind(
            a.organizationId,
            contextId,
            a.userId,
            row.locationId,
            row.inventoryId ?? row.id,
          )
          .first(),
      );
    }
    return false;
  }
  async function asset(scope: QrAccess, inventoryId: string) {
    const row = await db
      .prepare(
        "SELECT r.id,r.name,r.kind,r.status,p.location_id AS locationId,p.unit_id AS unitId,p.room_id AS roomId,COALESCE(ad.internal_reference,substr(r.id,1,8)) AS assetReference,ad.brand,ad.model,ad.serial_number AS serialNumber FROM inventory_records r JOIN inventory_placements p ON p.organization_id=r.organization_id AND p.inventory_id=r.id LEFT JOIN inventory_asset_details ad ON ad.inventory_id=r.id WHERE r.organization_id=? AND r.id=?",
      )
      .bind(scope.organizationId, inventoryId)
      .first<Row>();
    return row;
  }
  async function replay(scope: QrAccess, key: string) {
    return db
      .prepare(
        "SELECT id,inventory_id AS inventoryId,status,short_reference AS shortReference FROM asset_qr_labels WHERE organization_id=? AND created_by=? AND idempotency_key=?",
      )
      .bind(scope.organizationId, scope.userId, key)
      .first<Row>();
  }
  return {
    access,
    async contextAssets(
      scope: QrAccess,
      contextType: "cleaning_job" | "stay_inspection" | "maintenance_job",
      contextId: string,
    ) {
      let rows: Row[] = [];
      if (contextType === "cleaning_job") {
        const context = await db
          .prepare(
            "SELECT location_id AS locationId,unit_id AS unitId FROM cleaning_jobs WHERE organization_id=? AND id=?",
          )
          .bind(scope.organizationId, contextId)
          .first<Row>();
        if (
          !context ||
          !(await contextAllowed(
            scope,
            { ...context, id: "" },
            contextType,
            contextId,
          ))
        )
          return null;
        rows = (
          await db
            .prepare(
              "SELECT r.id,r.name,r.kind,p.location_id AS locationId,p.unit_id AS unitId,q.status AS labelStatus,q.short_reference AS shortReference,COALESCE(v.serial_comparison_required,0) AS serialComparisonRequired,COALESCE(v.photograph_required,0) AS photographRequired,COALESCE(v.functional_check_required,0) AS functionalCheckRequired FROM inventory_records r JOIN inventory_placements p ON p.organization_id=r.organization_id AND p.inventory_id=r.id LEFT JOIN asset_qr_labels q ON q.organization_id=r.organization_id AND q.inventory_id=r.id AND q.status IN ('pending_attachment','active','damaged','lost') LEFT JOIN asset_verification_requirements v ON v.organization_id=r.organization_id AND v.inventory_id=r.id WHERE r.organization_id=? AND r.status='active' AND p.unit_id=? AND r.kind IN ('asset','fixture','facility') ORDER BY r.name LIMIT 100",
            )
            .bind(scope.organizationId, context.unitId)
            .all<Row>()
        ).results;
      } else if (contextType === "maintenance_job") {
        const row = await db
          .prepare(
            "SELECT r.id,r.name,r.kind,p.location_id AS locationId,p.unit_id AS unitId,q.status AS labelStatus,q.short_reference AS shortReference,COALESCE(v.serial_comparison_required,0) AS serialComparisonRequired,COALESCE(v.photograph_required,0) AS photographRequired,COALESCE(v.functional_check_required,0) AS functionalCheckRequired FROM maintenance_jobs j JOIN inventory_records r ON r.organization_id=j.organization_id AND r.id=j.inventory_id JOIN inventory_placements p ON p.organization_id=r.organization_id AND p.inventory_id=r.id LEFT JOIN asset_qr_labels q ON q.organization_id=r.organization_id AND q.inventory_id=r.id AND q.status IN ('pending_attachment','active','damaged','lost') LEFT JOIN asset_verification_requirements v ON v.organization_id=r.organization_id AND v.inventory_id=r.id WHERE j.organization_id=? AND j.id=?",
          )
          .bind(scope.organizationId, contextId)
          .first<Row>();
        if (!row || !(await contextAllowed(scope, row, contextType, contextId)))
          return null;
        rows = [row];
      } else {
        const context = await db
          .prepare(
            "SELECT s.location_id AS locationId,s.unit_id AS unitId FROM stay_inspections i JOIN guest_stays s ON s.organization_id=i.organization_id AND s.id=i.stay_id WHERE i.organization_id=? AND i.id=?",
          )
          .bind(scope.organizationId, contextId)
          .first<Row>();
        if (
          !context ||
          !canManage(scope) ||
          !locationAllowed(scope, String(context.locationId))
        )
          return null;
        rows = (
          await db
            .prepare(
              "SELECT r.id,r.name,r.kind,p.location_id AS locationId,p.unit_id AS unitId,q.status AS labelStatus,q.short_reference AS shortReference,COALESCE(v.serial_comparison_required,0) AS serialComparisonRequired,COALESCE(v.photograph_required,0) AS photographRequired,COALESCE(v.functional_check_required,0) AS functionalCheckRequired FROM inventory_records r JOIN inventory_placements p ON p.organization_id=r.organization_id AND p.inventory_id=r.id LEFT JOIN asset_qr_labels q ON q.organization_id=r.organization_id AND q.inventory_id=r.id AND q.status IN ('pending_attachment','active','damaged','lost') LEFT JOIN asset_verification_requirements v ON v.organization_id=r.organization_id AND v.inventory_id=r.id WHERE r.organization_id=? AND r.status='active' AND p.unit_id=? AND r.kind IN ('asset','fixture','facility') ORDER BY r.name LIMIT 100",
            )
            .bind(scope.organizationId, context.unitId)
            .all<Row>()
        ).results;
      }
      return rows;
    },
    async generate(scope: QrAccess, inventoryId: string, key: string) {
      if (!canManage(scope)) return { error: "forbidden" } as const;
      const previous = await replay(scope, key);
      if (previous)
        return { ...previous, replayed: true, printablePayload: null };
      const item = await asset(scope, inventoryId);
      if (
        !item ||
        !locationAllowed(scope, String(item.locationId)) ||
        item.status !== "active" ||
        ["condition", "consumable", "operational_check"].includes(
          String(item.kind),
        )
      )
        return { error: "scope" } as const;
      const current = await db
        .prepare(
          "SELECT id FROM asset_qr_labels WHERE organization_id=? AND inventory_id=? AND status IN ('pending_attachment','active','damaged','lost') LIMIT 1",
        )
        .bind(scope.organizationId, inventoryId)
        .first();
      if (current) return { error: "active_label" } as const;
      const payload = newPayload();
      const tokenDigest = await digest(payload);
      const id = crypto.randomUUID();
      const now = new Date().toISOString();
      const shortReference = `SP-${id.slice(0, 8).toUpperCase()}`;
      await db.batch([
        db
          .prepare(
            "INSERT INTO asset_qr_labels (id,organization_id,inventory_id,token_digest,short_reference,status,created_by,created_at,idempotency_key) VALUES (?,?,?,?,?,'pending_attachment',?,?,?)",
          )
          .bind(
            id,
            scope.organizationId,
            inventoryId,
            tokenDigest,
            shortReference,
            scope.userId,
            now,
            key,
          ),
        db
          .prepare(
            "INSERT INTO asset_qr_label_events VALUES (?,?,?,?, 'generated',NULL,'pending_attachment',NULL,?)",
          )
          .bind(
            crypto.randomUUID(),
            scope.organizationId,
            id,
            scope.userId,
            now,
          ),
      ]);
      return {
        id,
        inventoryId,
        shortReference,
        status: "pending_attachment",
        printablePayload: payload,
        replayed: false,
      };
    },
    async list(scope: QrAccess, inventoryId: string) {
      const item = await asset(scope, inventoryId);
      if (!item || !(await contextAllowed(scope, item, "inventory")))
        return null;
      const [labels, history, requirements] = await Promise.all([
        db
          .prepare(
            "SELECT id,short_reference AS shortReference,status,created_at AS createdAt,attached_at AS attachedAt,ended_at AS endedAt,replaced_by_label_id AS replacedByLabelId FROM asset_qr_labels WHERE organization_id=? AND inventory_id=? ORDER BY created_at DESC,id DESC LIMIT 50",
          )
          .bind(scope.organizationId, inventoryId)
          .all(),
        db
          .prepare(
            "SELECT v.id,v.method,v.context_type AS contextType,v.context_id AS contextId,v.presence,v.label_integrity AS labelIntegrity,v.serial_comparison AS serialComparison,v.functional_result AS functionalResult,v.condition_note AS conditionNote,v.device_observed_at AS deviceObservedAt,v.server_received_at AS serverReceivedAt,v.review_status AS reviewStatus,u.name AS actorName FROM asset_verification_events v JOIN user u ON u.id=v.actor_id WHERE v.organization_id=? AND v.inventory_id=? ORDER BY v.server_received_at DESC,v.id DESC LIMIT 100",
          )
          .bind(scope.organizationId, inventoryId)
          .all(),
        db
          .prepare(
            "SELECT serial_comparison_required AS serialComparisonRequired,photograph_required AS photographRequired,functional_check_required AS functionalCheckRequired,updated_at AS updatedAt FROM asset_verification_requirements WHERE organization_id=? AND inventory_id=?",
          )
          .bind(scope.organizationId, inventoryId)
          .first<Row>(),
      ]);
      return {
        requirements: requirements ?? {
          serialComparisonRequired: false,
          photographRequired: false,
          functionalCheckRequired: false,
        },
        labels:
          scope.role === "owner_viewer"
            ? (labels.results as Row[]).map((row) => ({
                id: row.id,
                shortReference: row.shortReference,
                status: row.status,
                createdAt: row.createdAt,
                attachedAt: row.attachedAt,
                endedAt: row.endedAt,
              }))
            : labels.results,
        verifications: (history.results as Row[]).map((row) =>
          scope.role === "owner_viewer"
            ? {
                id: row.id,
                method: row.method,
                presence: row.presence,
                labelIntegrity: row.labelIntegrity,
                serialComparison: row.serialComparison,
                serverReceivedAt: row.serverReceivedAt,
                reviewStatus: row.reviewStatus,
              }
            : row,
        ),
      };
    },
    async setRequirements(
      scope: QrAccess,
      inventoryId: string,
      input: QrRequirementInput,
    ) {
      if (!canManage(scope)) return false;
      const item = await asset(scope, inventoryId);
      if (!item || !locationAllowed(scope, String(item.locationId)))
        return false;
      await db
        .prepare(
          "INSERT INTO asset_verification_requirements (organization_id,inventory_id,serial_comparison_required,photograph_required,functional_check_required,updated_by,updated_at) VALUES (?,?,?,?,?,?,?) ON CONFLICT(organization_id,inventory_id) DO UPDATE SET serial_comparison_required=excluded.serial_comparison_required,photograph_required=excluded.photograph_required,functional_check_required=excluded.functional_check_required,updated_by=excluded.updated_by,updated_at=excluded.updated_at",
        )
        .bind(
          scope.organizationId,
          inventoryId,
          input.serialComparisonRequired ? 1 : 0,
          input.photographRequired ? 1 : 0,
          input.functionalCheckRequired ? 1 : 0,
          scope.userId,
          new Date().toISOString(),
        )
        .run();
      return true;
    },
    async review(
      scope: QrAccess,
      verificationId: string,
      input: QrReviewInput,
    ) {
      if (!canManage(scope)) return false;
      const row = await db
        .prepare(
          "SELECT v.review_status AS reviewStatus,p.location_id AS locationId FROM asset_verification_events v JOIN inventory_placements p ON p.organization_id=v.organization_id AND p.inventory_id=v.inventory_id WHERE v.organization_id=? AND v.id=?",
        )
        .bind(scope.organizationId, verificationId)
        .first<Row>();
      if (!row || !locationAllowed(scope, String(row.locationId))) return false;
      const now = new Date().toISOString();
      const result = await db
        .prepare(
          "UPDATE asset_verification_events SET review_status=? WHERE organization_id=? AND id=? AND review_status=?",
        )
        .bind(
          input.action,
          scope.organizationId,
          verificationId,
          row.reviewStatus,
        )
        .run();
      if (!result.meta.changes) return false;
      await db
        .prepare(
          "INSERT INTO asset_verification_review_events VALUES (?,?,?,?,?,?,?)",
        )
        .bind(
          crypto.randomUUID(),
          scope.organizationId,
          verificationId,
          scope.userId,
          input.action,
          input.note,
          now,
        )
        .run();
      return true;
    },
    async lifecycle(scope: QrAccess, labelId: string, input: QrLifecycleInput) {
      if (!canManage(scope)) return { error: "forbidden" } as const;
      if (input.action === "replace") {
        const prior = await replay(scope, input.idempotencyKey);
        if (prior) return { ...prior, replayed: true, printablePayload: null };
      }
      const label = await db
        .prepare(
          "SELECT q.*,p.location_id AS locationId FROM asset_qr_labels q JOIN inventory_placements p ON p.organization_id=q.organization_id AND p.inventory_id=q.inventory_id WHERE q.organization_id=? AND q.id=?",
        )
        .bind(scope.organizationId, labelId)
        .first<Row>();
      if (!label || !locationAllowed(scope, String(label.locationId)))
        return { error: "scope" } as const;
      const transitions: Record<string, [string[], string]> = {
        confirm_attachment: [["pending_attachment"], "active"],
        mark_damaged: [["active"], "damaged"],
        mark_lost: [["active", "damaged"], "lost"],
        revoke: [
          ["pending_attachment", "active", "damaged", "lost"],
          "revoked",
        ],
        retire: [
          ["pending_attachment", "active", "damaged", "lost"],
          "retired",
        ],
        replace: [
          ["pending_attachment", "active", "damaged", "lost"],
          "replaced",
        ],
      };
      const [allowed, next] = transitions[input.action];
      if (!allowed.includes(String(label.status)))
        return { error: "state" } as const;
      const now = new Date().toISOString();
      if (input.action !== "replace") {
        const attached = input.action === "confirm_attachment";
        await db.batch([
          db
            .prepare(
              `UPDATE asset_qr_labels SET status=?,attached_by=CASE WHEN ? THEN ? ELSE attached_by END,attached_at=CASE WHEN ? THEN ? ELSE attached_at END,ended_by=CASE WHEN ? THEN NULL ELSE ? END,ended_at=CASE WHEN ? THEN NULL ELSE ? END WHERE organization_id=? AND id=? AND status=?`,
            )
            .bind(
              next,
              attached ? 1 : 0,
              scope.userId,
              attached ? 1 : 0,
              now,
              attached ? 1 : 0,
              scope.userId,
              attached ? 1 : 0,
              now,
              scope.organizationId,
              labelId,
              label.status,
            ),
          db
            .prepare(
              "INSERT INTO asset_qr_label_events VALUES (?,?,?,?,?,?,?,?,?)",
            )
            .bind(
              crypto.randomUUID(),
              scope.organizationId,
              labelId,
              scope.userId,
              input.action,
              label.status,
              next,
              null,
              now,
            ),
        ]);
        return { id: labelId, status: next };
      }
      const payload = newPayload();
      const replacementId = crypto.randomUUID();
      const shortReference = `SP-${replacementId.slice(0, 8).toUpperCase()}`;
      try {
        await db.batch([
          db
            .prepare(
              "UPDATE asset_qr_labels SET status='replaced',ended_by=?,ended_at=?,replaced_by_label_id=? WHERE organization_id=? AND id=? AND status=?",
            )
            .bind(
              scope.userId,
              now,
              replacementId,
              scope.organizationId,
              labelId,
              label.status,
            ),
          db
            .prepare(
              "INSERT INTO asset_qr_labels (id,organization_id,inventory_id,token_digest,short_reference,status,created_by,created_at,idempotency_key) VALUES (?,?,?,?,?,'pending_attachment',?,?,?)",
            )
            .bind(
              replacementId,
              scope.organizationId,
              label.inventory_id,
              await digest(payload),
              shortReference,
              scope.userId,
              now,
              input.idempotencyKey,
            ),
          db
            .prepare(
              "INSERT INTO asset_qr_label_events VALUES (?,?,?,?,?,?,?,?,?)",
            )
            .bind(
              crypto.randomUUID(),
              scope.organizationId,
              labelId,
              scope.userId,
              "replaced",
              label.status,
              "replaced",
              JSON.stringify({ replacementId }),
              now,
            ),
          db
            .prepare(
              "INSERT INTO asset_qr_label_events VALUES (?,?,?,?, 'generated',NULL,'pending_attachment',?,?)",
            )
            .bind(
              crypto.randomUUID(),
              scope.organizationId,
              replacementId,
              scope.userId,
              JSON.stringify({ replacedLabelId: labelId }),
              now,
            ),
        ]);
      } catch {
        const prior = await replay(scope, input.idempotencyKey);
        if (prior) return { ...prior, replayed: true, printablePayload: null };
        return { error: "state" } as const;
      }
      return {
        id: replacementId,
        status: "pending_attachment",
        shortReference,
        printablePayload: payload,
      };
    },
    async lookup(scope: QrAccess, input: QrLookupInput) {
      if (scope.role === "owner_viewer" || !input.payload.startsWith("SPQ1."))
        return null;
      const now = new Date();
      const windowStartedAt = new Date(
        Math.floor(now.getTime() / 60_000) * 60_000,
      ).toISOString();
      await db
        .prepare(
          "INSERT INTO qr_lookup_windows (organization_id,actor_id,window_started_at,attempt_count,updated_at) VALUES (?,?,?,1,?) ON CONFLICT(organization_id,actor_id,window_started_at) DO UPDATE SET attempt_count=MIN(60,attempt_count+1),updated_at=excluded.updated_at",
        )
        .bind(
          scope.organizationId,
          scope.userId,
          windowStartedAt,
          now.toISOString(),
        )
        .run();
      const attempts = await db
        .prepare(
          "SELECT attempt_count AS value FROM qr_lookup_windows WHERE organization_id=? AND actor_id=? AND window_started_at=?",
        )
        .bind(scope.organizationId, scope.userId, windowStartedAt)
        .first<{ value: number }>();
      if (Number(attempts?.value ?? 0) > 30)
        return { rateLimited: true } as Row;
      const label = await db
        .prepare(
          "SELECT q.id AS labelId,q.inventory_id AS inventoryId,q.short_reference AS shortReference,q.status AS labelStatus,r.name,r.kind,p.location_id AS locationId,p.unit_id AS unitId,COALESCE(ad.internal_reference,substr(r.id,1,8)) AS assetReference,ad.brand,ad.model,CASE WHEN ad.serial_number IS NULL THEN NULL ELSE 'registered' END AS serialNumberStatus FROM asset_qr_labels q JOIN inventory_records r ON r.organization_id=q.organization_id AND r.id=q.inventory_id JOIN inventory_placements p ON p.organization_id=r.organization_id AND p.inventory_id=r.id LEFT JOIN inventory_asset_details ad ON ad.inventory_id=r.id WHERE q.organization_id=? AND q.token_digest=?",
        )
        .bind(scope.organizationId, await digest(input.payload))
        .first<Row>();
      if (
        !label ||
        !(await contextAllowed(
          scope,
          label,
          input.contextType,
          input.contextId,
        )) ||
        !currentStates.has(String(label.labelStatus))
      )
        return null;
      return label;
    },
    async verify(scope: QrAccess, input: QrVerificationInput) {
      const item = await asset(scope, input.inventoryId);
      if (
        !item ||
        scope.role === "owner_viewer" ||
        !(await contextAllowed(scope, item, input.contextType, input.contextId))
      )
        return { error: "scope" } as const;
      if (input.method === "manual_absence" && input.presence !== "missing")
        return { error: "input" } as const;
      if (input.method === "qr_scan" && !input.labelId)
        return { error: "input" } as const;
      if (input.labelId) {
        const label = await db
          .prepare(
            "SELECT inventory_id AS inventoryId,status FROM asset_qr_labels WHERE organization_id=? AND id=?",
          )
          .bind(scope.organizationId, input.labelId)
          .first<Row>();
        if (
          !label ||
          label.inventoryId !== input.inventoryId ||
          !currentStates.has(String(label.status))
        )
          return { error: "label" } as const;
      }
      const replay = await db
        .prepare(
          "SELECT id FROM asset_verification_events WHERE organization_id=? AND actor_id=? AND idempotency_key=?",
        )
        .bind(scope.organizationId, scope.userId, input.idempotencyKey)
        .first<{ id: string }>();
      if (replay) return { id: replay.id, replayed: true };
      const id = crypto.randomUUID();
      const now = new Date().toISOString();
      const reviewRequired =
        input.presence !== "present" ||
        input.serialComparison === "mismatched" ||
        ["damaged", "missing", "suspected_replacement"].includes(
          input.labelIntegrity ?? "",
        );
      for (const evidence of input.evidenceRefs) {
        const allowedEvidence =
          evidence.type === "cleaning" && input.contextType === "cleaning_job"
            ? await db
                .prepare(
                  "SELECT 1 FROM evidence_items WHERE organization_id=? AND id=? AND cleaning_job_id=? LIMIT 1",
                )
                .bind(scope.organizationId, evidence.id, input.contextId)
                .first()
            : evidence.type === "stay" &&
                input.contextType === "stay_inspection"
              ? await db
                  .prepare(
                    "SELECT 1 FROM stay_inspection_evidence WHERE organization_id=? AND id=? AND inspection_id=? LIMIT 1",
                  )
                  .bind(scope.organizationId, evidence.id, input.contextId)
                  .first()
              : evidence.type === "maintenance" &&
                  input.contextType === "maintenance_job"
                ? await db
                    .prepare(
                      "SELECT 1 FROM maintenance_evidence WHERE organization_id=? AND id=? AND job_id=? LIMIT 1",
                    )
                    .bind(scope.organizationId, evidence.id, input.contextId)
                    .first()
                : null;
        if (!allowedEvidence) return { error: "evidence" } as const;
      }
      const statements: D1PreparedStatement[] = [
        db
          .prepare(
            "INSERT INTO asset_verification_events (id,organization_id,inventory_id,label_id,actor_id,method,context_type,context_id,presence,label_integrity,serial_comparison,functional_result,condition_note,device_observed_at,server_received_at,review_status,idempotency_key) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
          )
          .bind(
            id,
            scope.organizationId,
            input.inventoryId,
            input.labelId ?? null,
            scope.userId,
            input.method,
            input.contextType,
            input.contextId ?? null,
            input.presence,
            input.labelIntegrity ?? null,
            input.serialComparison ?? null,
            input.functionalResult ?? null,
            input.conditionNote ?? null,
            input.deviceObservedAt ?? null,
            now,
            reviewRequired ? "review_required" : "recorded",
            input.idempotencyKey,
          ),
        ...input.evidenceRefs.map((evidence) =>
          db
            .prepare(
              "INSERT INTO asset_verification_evidence VALUES (?,?,?,?,?,?)",
            )
            .bind(
              scope.organizationId,
              id,
              evidence.type,
              evidence.id,
              scope.userId,
              now,
            ),
        ),
      ];
      await db.batch(statements);
      return {
        id,
        replayed: false,
        reviewStatus: reviewRequired ? "review_required" : "recorded",
        serverReceivedAt: now,
      };
    },
  };
}
