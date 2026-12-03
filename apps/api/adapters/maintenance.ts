import type { PrivateStorage } from "../../../packages/application/ports";
import { inspectImage, MAX_ORIGINAL_BYTES, sha256 } from "../evidence";
import type {
  MaintenanceAssignInput,
  MaintenanceJobInput,
  MaintenanceReviewInput,
  MaintenanceWorkerInput,
  MaintenanceWorkInput,
} from "../maintenance";

type Role = "owner" | "admin" | "manager" | "maintenance";
export type MaintenanceAccess = {
  organizationId: string;
  userId: string;
  role: Role;
  locationIds: string[] | null;
};
type Row = Record<string, string | number | null>;
const managers = new Set<Role>(["owner", "admin", "manager"]);

export function d1Maintenance(db: D1Database, storage: PrivateStorage) {
  async function access(userId: string, organizationId: string) {
    const member = await db
      .prepare(
        "SELECT m.role,ms.scope FROM memberships m LEFT JOIN membership_scopes ms ON ms.organization_id=m.organization_id AND ms.user_id=m.user_id WHERE m.organization_id=? AND m.user_id=?",
      )
      .bind(organizationId, userId)
      .first<{ role: string; scope: string | null }>();
    if (member && ["owner", "admin", "manager"].includes(member.role)) {
      if (member.role !== "manager" || member.scope === "company")
        return {
          organizationId,
          userId,
          role: member.role as Role,
          locationIds: null,
        } satisfies MaintenanceAccess;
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
      } satisfies MaintenanceAccess;
    }
    const worker = await db
      .prepare(
        "SELECT active FROM maintenance_workers WHERE organization_id=? AND user_id=?",
      )
      .bind(organizationId, userId)
      .first<{ active: number }>();
    if (!worker?.active) return null;
    const rows = await db
      .prepare(
        "SELECT location_id AS id FROM maintenance_worker_locations WHERE organization_id=? AND user_id=?",
      )
      .bind(organizationId, userId)
      .all<{ id: string }>();
    return {
      organizationId,
      userId,
      role: "maintenance",
      locationIds: rows.results.map((row) => row.id),
    } satisfies MaintenanceAccess;
  }

  function scope(a: MaintenanceAccess, alias = "j") {
    if (a.role === "maintenance")
      return { sql: ` AND ${alias}.assigned_worker_id=?`, values: [a.userId] };
    if (a.locationIds === null) return { sql: "", values: [] as string[] };
    if (!a.locationIds.length)
      return { sql: " AND 0=1", values: [] as string[] };
    return {
      sql: ` AND ${alias}.location_id IN (${a.locationIds.map(() => "?").join(",")})`,
      values: a.locationIds,
    };
  }
  async function event(
    a: MaintenanceAccess,
    jobId: string,
    action: string,
    from: string | null,
    to: string | null,
    detail?: unknown,
  ) {
    await db
      .prepare("INSERT INTO maintenance_job_events VALUES (?,?,?,?,?,?,?,?,?)")
      .bind(
        crypto.randomUUID(),
        a.organizationId,
        jobId,
        a.userId,
        action,
        from,
        to,
        detail ? JSON.stringify(detail) : null,
        new Date().toISOString(),
      )
      .run();
  }
  async function selected(a: MaintenanceAccess, jobId: string) {
    const allowed = scope(a);
    return db
      .prepare(
        `SELECT j.*,r.name AS inventoryName,r.kind AS inventoryKind,l.name AS locationName,u.name AS reporterName,w.display_name AS workerName FROM maintenance_jobs j JOIN inventory_records r ON r.organization_id=j.organization_id AND r.id=j.inventory_id JOIN locations l ON l.organization_id=j.organization_id AND l.id=j.location_id JOIN user u ON u.id=j.reported_by LEFT JOIN maintenance_workers w ON w.organization_id=j.organization_id AND w.user_id=j.assigned_worker_id WHERE j.organization_id=? AND j.id=?${allowed.sql}`,
      )
      .bind(a.organizationId, jobId, ...allowed.values)
      .first<Row>();
  }
  async function change(
    a: MaintenanceAccess,
    jobId: string,
    from: string[],
    to: string,
    version: number,
    sets = "",
    values: unknown[] = [],
  ) {
    const allowed = scope(a, "maintenance_jobs");
    const now = new Date().toISOString();
    const placeholders = from.map(() => "?").join(",");
    const result = await db
      .prepare(
        `UPDATE maintenance_jobs SET status=?,${sets} version=version+1,updated_at=? WHERE organization_id=? AND id=? AND version=? AND status IN (${placeholders})${allowed.sql}`,
      )
      .bind(
        to,
        ...values,
        now,
        a.organizationId,
        jobId,
        version,
        ...from,
        ...allowed.values,
      )
      .run();
    if (!result.meta.changes) return false;
    await event(a, jobId, `maintenance.${to}`, from.join("|"), to);
    return true;
  }

  return {
    access,
    async listWorkers(a: MaintenanceAccess) {
      if (!managers.has(a.role)) return [];
      return (
        await db
          .prepare(
            "SELECT w.user_id AS id,w.display_name AS name,u.email,GROUP_CONCAT(x.location_id) AS locationIds FROM maintenance_workers w JOIN user u ON u.id=w.user_id LEFT JOIN maintenance_worker_locations x ON x.organization_id=w.organization_id AND x.user_id=w.user_id WHERE w.organization_id=? AND w.active=1 GROUP BY w.user_id,w.display_name,u.email ORDER BY w.display_name",
          )
          .bind(a.organizationId)
          .all<Row>()
      ).results;
    },
    async addWorker(a: MaintenanceAccess, input: MaintenanceWorkerInput) {
      if (!managers.has(a.role)) return null;
      const user = await db
        .prepare(
          "SELECT id,name FROM user WHERE lower(email)=lower(?) AND emailVerified=1",
        )
        .bind(input.email)
        .first<{ id: string; name: string }>();
      if (!user) return null;
      const locationRows = await db
        .prepare(
          `SELECT id FROM locations WHERE organization_id=? AND status='active' AND id IN (${input.locationIds.map(() => "?").join(",")})`,
        )
        .bind(a.organizationId, ...input.locationIds)
        .all<{ id: string }>();
      if (
        locationRows.results.length !== new Set(input.locationIds).size ||
        (a.locationIds &&
          input.locationIds.some((id) => !a.locationIds!.includes(id)))
      )
        return null;
      const now = new Date().toISOString();
      await db.batch([
        db
          .prepare(
            "INSERT INTO maintenance_workers VALUES (?,?,?,1,?,?,?) ON CONFLICT(organization_id,user_id) DO UPDATE SET display_name=excluded.display_name,active=1,updated_at=excluded.updated_at",
          )
          .bind(a.organizationId, user.id, user.name, a.userId, now, now),
        db
          .prepare(
            "DELETE FROM maintenance_worker_locations WHERE organization_id=? AND user_id=?",
          )
          .bind(a.organizationId, user.id),
        ...input.locationIds.map((locationId) =>
          db
            .prepare(
              "INSERT INTO maintenance_worker_locations VALUES (?,?,?,?,?)",
            )
            .bind(a.organizationId, user.id, locationId, a.userId, now),
        ),
      ]);
      await db
        .prepare("INSERT INTO audit_events VALUES (?,?,?,?,?)")
        .bind(
          crypto.randomUUID(),
          a.organizationId,
          a.userId,
          "maintenance.worker_added",
          now,
        )
        .run();
      return { id: user.id, name: user.name };
    },
    async list(a: MaintenanceAccess) {
      const allowed = scope(a);
      return (
        await db
          .prepare(
            `SELECT j.id,j.status,j.priority,j.description,j.version,j.updated_at AS updatedAt,r.name AS inventoryName,r.kind AS inventoryKind,l.name AS locationName,w.display_name AS workerName FROM maintenance_jobs j JOIN inventory_records r ON r.organization_id=j.organization_id AND r.id=j.inventory_id JOIN locations l ON l.organization_id=j.organization_id AND l.id=j.location_id LEFT JOIN maintenance_workers w ON w.organization_id=j.organization_id AND w.user_id=j.assigned_worker_id WHERE j.organization_id=?${allowed.sql} ORDER BY CASE j.priority WHEN 'urgent' THEN 1 WHEN 'high' THEN 2 WHEN 'normal' THEN 3 ELSE 4 END,j.updated_at DESC LIMIT 100`,
          )
          .bind(a.organizationId, ...allowed.values)
          .all<Row>()
      ).results;
    },
    async detail(a: MaintenanceAccess, jobId: string) {
      const job = await selected(a, jobId);
      if (!job) return null;
      const [events, evidence] = await Promise.all([
        db
          .prepare(
            "SELECT e.action,e.from_status AS fromStatus,e.to_status AS toStatus,e.detail_json AS detail,e.created_at AS createdAt,u.name AS actorName FROM maintenance_job_events e JOIN user u ON u.id=e.actor_id WHERE e.organization_id=? AND e.job_id=? ORDER BY e.created_at,e.id",
          )
          .bind(a.organizationId, jobId)
          .all<Row>(),
        db
          .prepare(
            "SELECT e.id,e.kind,e.media_type AS mediaType,e.verified_byte_size AS byteSize,e.server_received_at AS receivedAt,u.name AS uploaderName FROM maintenance_evidence e JOIN user u ON u.id=e.uploader_user_id WHERE e.organization_id=? AND e.job_id=? ORDER BY e.server_received_at,e.id",
          )
          .bind(a.organizationId, jobId)
          .all<Row>(),
      ]);
      return {
        ...job,
        events: events.results,
        evidence: evidence.results,
        actorRole: a.role,
      };
    },
    async create(
      a: MaintenanceAccess,
      input: MaintenanceJobInput,
      key: string,
    ) {
      if (!managers.has(a.role)) return null;
      const prior = await db
        .prepare(
          "SELECT resource_id AS id FROM maintenance_idempotency WHERE organization_id=? AND actor_id=? AND operation='job.create' AND idempotency_key=?",
        )
        .bind(a.organizationId, a.userId, key)
        .first<{ id: string }>();
      if (prior) return { id: prior.id, replayed: true };
      const item = await db
        .prepare(
          "SELECT p.location_id AS locationId FROM inventory_records r JOIN inventory_placements p ON p.organization_id=r.organization_id AND p.inventory_id=r.id WHERE r.organization_id=? AND r.id=? AND r.status='active' AND r.kind IN ('asset','fixture','facility')",
        )
        .bind(a.organizationId, input.inventoryId)
        .first<{ locationId: string }>();
      if (!item || (a.locationIds && !a.locationIds.includes(item.locationId)))
        return null;
      const id = crypto.randomUUID(),
        now = new Date().toISOString();
      await db.batch([
        db
          .prepare(
            "INSERT INTO maintenance_jobs (id,organization_id,location_id,inventory_id,priority,description,status,reported_by,reported_at,version,updated_at) VALUES (?,?,?,?,?,?,'reported',?,?,1,?)",
          )
          .bind(
            id,
            a.organizationId,
            item.locationId,
            input.inventoryId,
            input.priority,
            input.description,
            a.userId,
            now,
            now,
          ),
        db
          .prepare(
            "INSERT INTO maintenance_idempotency VALUES (?,?,'job.create',?,?,?)",
          )
          .bind(a.organizationId, a.userId, key, id, now),
        db
          .prepare(
            "INSERT INTO maintenance_job_events VALUES (?,?,?,?, 'maintenance.reported',NULL,'reported',NULL,?)",
          )
          .bind(crypto.randomUUID(), a.organizationId, id, a.userId, now),
      ]);
      return { id, replayed: false };
    },
    async assign(
      a: MaintenanceAccess,
      jobId: string,
      input: MaintenanceAssignInput,
    ) {
      if (!managers.has(a.role)) return false;
      const job = await selected(a, jobId);
      if (!job) return false;
      const worker = await db
        .prepare(
          "SELECT 1 FROM maintenance_workers w JOIN maintenance_worker_locations x ON x.organization_id=w.organization_id AND x.user_id=w.user_id WHERE w.organization_id=? AND w.user_id=? AND w.active=1 AND x.location_id=?",
        )
        .bind(a.organizationId, input.workerId, job.location_id)
        .first();
      if (!worker) return false;
      return change(
        a,
        jobId,
        ["reported", "correction_required"],
        "assigned",
        input.version,
        "assigned_worker_id=?,assigned_by=?,assigned_at=?,",
        [input.workerId, a.userId, new Date().toISOString()],
      );
    },
    async start(a: MaintenanceAccess, jobId: string, version: number) {
      if (a.role !== "maintenance") return false;
      return change(
        a,
        jobId,
        ["assigned"],
        "in_progress",
        version,
        "started_at=?,",
        [new Date().toISOString()],
      );
    },
    async submit(
      a: MaintenanceAccess,
      jobId: string,
      input: MaintenanceWorkInput,
    ) {
      if (a.role !== "maintenance") return false;
      return change(
        a,
        jobId,
        ["in_progress", "correction_required"],
        "submitted",
        input.version,
        "work_performed=?,parts_replaced=?,cost_minor=?,currency=?,functional_test_result=?,completion_notes=?,submitted_at=?,",
        [
          input.workPerformed,
          input.partsReplaced ?? null,
          input.costMinor ?? null,
          input.costMinor !== undefined ? (input.currency ?? "NGN") : null,
          input.functionalTestResult,
          input.completionNotes ?? null,
          new Date().toISOString(),
        ],
      );
    },
    async review(
      a: MaintenanceAccess,
      jobId: string,
      input: MaintenanceReviewInput,
    ) {
      if (!managers.has(a.role)) return false;
      const job = await selected(a, jobId);
      if (!job || job.assigned_worker_id === a.userId) return false;
      return change(
        a,
        jobId,
        ["submitted"],
        input.decision,
        input.version,
        "reviewed_by=?,reviewed_at=?,review_notes=?,",
        [a.userId, new Date().toISOString(), input.notes],
      );
    },
    async close(a: MaintenanceAccess, jobId: string, version: number) {
      if (!managers.has(a.role)) return false;
      return change(a, jobId, ["verified"], "closed", version, "closed_at=?,", [
        new Date().toISOString(),
      ]);
    },
    async upload(
      a: MaintenanceAccess,
      jobId: string,
      kind: string,
      request: Request,
      key: string,
    ) {
      const job = await selected(a, jobId);
      if (!job) return null;
      const managerAllowed = managers.has(a.role) && kind === "report";
      const workerAllowed =
        a.role === "maintenance" &&
        ["before_repair", "repair", "receipt"].includes(kind) &&
        ["assigned", "in_progress", "correction_required"].includes(
          String(job.status),
        );
      if (!managerAllowed && !workerAllowed) return null;
      const prior = await db
        .prepare(
          "SELECT resource_id AS id FROM maintenance_idempotency WHERE organization_id=? AND actor_id=? AND operation='evidence.upload' AND idempotency_key=?",
        )
        .bind(a.organizationId, a.userId, key)
        .first<{ id: string }>();
      if (prior) return { id: prior.id, replayed: true };
      const buffer = await request.arrayBuffer();
      if (!buffer.byteLength || buffer.byteLength > MAX_ORIGINAL_BYTES)
        return null;
      const image = inspectImage(buffer);
      if (!image) return null;
      const id = crypto.randomUUID(),
        now = new Date().toISOString(),
        objectKey = `organizations/${a.organizationId}/maintenance/${jobId}/${id}/original`;
      await storage.put(objectKey, buffer, image.mediaType);
      try {
        await db.batch([
          db
            .prepare(
              "INSERT INTO maintenance_evidence VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
            )
            .bind(
              id,
              a.organizationId,
              jobId,
              job.inventory_id,
              kind,
              a.userId,
              objectKey,
              image.mediaType,
              buffer.byteLength,
              image.width,
              image.height,
              await sha256(buffer),
              now,
              request.headers.get("x-device-captured-at"),
              request.headers.get("x-capture-offset"),
            ),
          db
            .prepare(
              "INSERT INTO maintenance_idempotency VALUES (?,?,'evidence.upload',?,?,?)",
            )
            .bind(a.organizationId, a.userId, key, id, now),
          db
            .prepare(
              "INSERT INTO maintenance_job_events VALUES (?,?,?,?, 'maintenance.evidence_received',NULL,NULL,?,?)",
            )
            .bind(
              crypto.randomUUID(),
              a.organizationId,
              jobId,
              a.userId,
              JSON.stringify({ kind, evidenceId: id }),
              now,
            ),
        ]);
      } catch (error) {
        await storage.delete(objectKey);
        throw error;
      }
      return { id, replayed: false };
    },
    async deliver(a: MaintenanceAccess, jobId: string, evidenceId: string) {
      const job = await selected(a, jobId);
      if (!job) return null;
      const row = await db
        .prepare(
          "SELECT original_object_key AS objectKey FROM maintenance_evidence WHERE organization_id=? AND job_id=? AND id=?",
        )
        .bind(a.organizationId, jobId, evidenceId)
        .first<{ objectKey: string }>();
      return row ? storage.get(row.objectKey) : null;
    },
  };
}
