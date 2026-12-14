import type {
  AssignmentInput,
  CleanerInput,
  ItemUpdateInput,
  JobInput,
  ReviewInput,
  TemplateInput,
} from "../cleaning";

type Role = "owner" | "admin" | "manager" | "cleaner" | "security";
type Access = {
  organizationId: string;
  userId: string;
  role: Role;
  locationIds: string[] | null;
};
type Row = Record<string, string | number | null>;

const manager = (access: Access) =>
  ["owner", "admin", "manager"].includes(access.role);

export function d1Cleaning(db: D1Database) {
  async function access(userId: string, organizationId: string) {
    const member = await db
      .prepare(
        "SELECT m.role, ms.scope FROM memberships m LEFT JOIN membership_scopes ms ON ms.organization_id=m.organization_id AND ms.user_id=m.user_id LEFT JOIN cleaner_profiles cp ON cp.organization_id=m.organization_id AND cp.user_id=m.user_id WHERE m.organization_id=? AND m.user_id=? AND (m.role<>'cleaner' OR cp.active=1)",
      )
      .bind(organizationId, userId)
      .first<{ role: Role; scope: string | null }>();
    if (
      !member ||
      !["owner", "admin", "manager", "cleaner"].includes(member.role)
    )
      return null;
    if (member.role !== "manager" || member.scope === "company")
      return {
        organizationId,
        userId,
        role: member.role,
        locationIds: null,
      } satisfies Access;
    const rows = await db
      .prepare(
        "SELECT location_id AS id FROM location_assignments WHERE organization_id=? AND user_id=?",
      )
      .bind(organizationId, userId)
      .all<{ id: string }>();
    return {
      organizationId,
      userId,
      role: member.role,
      locationIds: rows.results.map((row) => row.id),
    } satisfies Access;
  }

  function locationClause(access: Access, alias = "j") {
    if (access.role === "cleaner")
      return {
        sql: ` AND ${alias}.assigned_cleaner_id=? AND EXISTS (SELECT 1 FROM cleaner_location_access cla WHERE cla.organization_id=${alias}.organization_id AND cla.user_id=? AND cla.location_id=${alias}.location_id AND cla.revoked_at IS NULL)`,
        values: [access.userId, access.userId],
      };
    if (access.locationIds === null) return { sql: "", values: [] as string[] };
    if (!access.locationIds.length)
      return { sql: " AND 0=1", values: [] as string[] };
    return {
      sql: ` AND ${alias}.location_id IN (${access.locationIds.map(() => "?").join(",")})`,
      values: access.locationIds,
    };
  }

  async function event(
    a: Access,
    jobId: string,
    type: string,
    from: string | null,
    to: string | null,
    detail?: unknown,
  ) {
    await db
      .prepare(
        "INSERT INTO cleaning_job_events VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
      )
      .bind(
        crypto.randomUUID(),
        a.organizationId,
        jobId,
        a.userId,
        type,
        from,
        to,
        detail ? JSON.stringify(detail) : null,
        new Date().toISOString(),
      )
      .run();
  }

  async function job(a: Access, jobId: string) {
    const allowed = locationClause(a);
    return db
      .prepare(
        `SELECT j.id, j.status, j.job_type AS jobType, j.scheduled_at AS scheduledAt, j.version, j.instructions,j.location_id AS locationId,
        j.assigned_cleaner_id, j.assigned_at AS assignedAt, j.started_at AS startedAt, j.submitted_at AS submittedAt,
        j.reviewer_id AS reviewerId, j.review_decision_at AS reviewDecisionAt,
        u.name AS unitName, l.name AS locationName, l.timezone, cu.name AS cleanerName, cu.email AS cleanerEmail, t.name AS templateName
        FROM cleaning_jobs j JOIN units u ON u.id=j.unit_id AND u.organization_id=j.organization_id
        JOIN locations l ON l.id=j.location_id AND l.organization_id=j.organization_id
        JOIN checklist_template_versions tv ON tv.id=j.template_version_id AND tv.organization_id=j.organization_id
        JOIN checklist_templates t ON t.id=tv.template_id AND t.organization_id=j.organization_id
        LEFT JOIN user cu ON cu.id=j.assigned_cleaner_id
        WHERE j.organization_id=? AND j.id=?${allowed.sql}`,
      )
      .bind(a.organizationId, jobId, ...allowed.values)
      .first<Row>();
  }

  return {
    access,
    async listCleaners(a: Access) {
      if (!manager(a)) return [];
      const filter = a.locationIds
        ? a.locationIds.length
          ? ` AND cla.location_id IN (${a.locationIds.map(() => "?").join(",")})`
          : " AND 0=1"
        : "";
      return (
        await db
          .prepare(
            `SELECT cp.user_id AS id,u.name,u.email,cc.name AS companyName,cp.active,GROUP_CONCAT(DISTINCT l.name) AS scope,GROUP_CONCAT(DISTINCT cla.location_id) AS locationIds FROM cleaner_profiles cp JOIN user u ON u.id=cp.user_id LEFT JOIN cleaning_companies cc ON cc.id=cp.cleaning_company_id JOIN cleaner_location_access cla ON cla.organization_id=cp.organization_id AND cla.user_id=cp.user_id AND cla.revoked_at IS NULL JOIN locations l ON l.organization_id=cla.organization_id AND l.id=cla.location_id WHERE cp.organization_id=?${filter} GROUP BY cp.user_id,u.name,u.email,cc.name,cp.active ORDER BY u.name`,
          )
          .bind(a.organizationId, ...(a.locationIds ?? []))
          .all<Row>()
      ).results;
    },
    async addCleaner(a: Access, input: CleanerInput) {
      if (!manager(a)) return null;
      const requestedLocations = [...new Set(input.locationIds)];
      const allowed = await db
        .prepare(
          `SELECT id FROM locations WHERE organization_id=? AND status='active' AND id IN (${requestedLocations.map(() => "?").join(",")})`,
        )
        .bind(a.organizationId, ...requestedLocations)
        .all<{ id: string }>();
      if (
        allowed.results.length !== requestedLocations.length ||
        (a.locationIds &&
          requestedLocations.some((id) => !a.locationIds!.includes(id)))
      )
        return null;
      const user = await db
        .prepare(
          "SELECT id, name FROM user WHERE lower(email)=lower(?) AND emailVerified=1",
        )
        .bind(input.email)
        .first<{ id: string; name: string }>();
      if (!user) return null;
      const now = new Date().toISOString();
      let companyId: string | null = null;
      if (input.companyName) {
        const existing = await db
          .prepare(
            "SELECT id FROM cleaning_companies WHERE organization_id=? AND name=?",
          )
          .bind(a.organizationId, input.companyName)
          .first<{ id: string }>();
        companyId = existing?.id ?? crypto.randomUUID();
        if (!existing)
          await db
            .prepare("INSERT INTO cleaning_companies VALUES (?, ?, ?, ?)")
            .bind(companyId, a.organizationId, input.companyName, now)
            .run();
      }
      const existingMember = await db
        .prepare(
          "SELECT role FROM memberships WHERE organization_id=? AND user_id=?",
        )
        .bind(a.organizationId, user.id)
        .first<{ role: Role }>();
      if (existingMember && existingMember.role !== "cleaner") return null;
      if (!existingMember)
        await db
          .prepare("INSERT INTO memberships VALUES (?, ?, 'cleaner', ?)")
          .bind(a.organizationId, user.id, now)
          .run();
      await db.batch([
        db
          .prepare(
            "INSERT INTO cleaner_profiles VALUES (?, ?, ?, 1, ?, ?, ?) ON CONFLICT(organization_id,user_id) DO UPDATE SET cleaning_company_id=excluded.cleaning_company_id, active=1, updated_at=excluded.updated_at",
          )
          .bind(a.organizationId, user.id, companyId, a.userId, now, now),
        db
          .prepare(
            "UPDATE cleaner_location_access SET revoked_by=?,revoked_at=? WHERE organization_id=? AND user_id=? AND revoked_at IS NULL",
          )
          .bind(a.userId, now, a.organizationId, user.id),
        ...requestedLocations.map((locationId) =>
          db
            .prepare(
              "INSERT INTO cleaner_location_access (organization_id,user_id,location_id,assigned_by,assigned_at) VALUES (?,?,?,?,?)",
            )
            .bind(a.organizationId, user.id, locationId, a.userId, now),
        ),
        db
          .prepare("INSERT INTO audit_events VALUES (?, ?, ?, ?, ?)")
          .bind(
            crypto.randomUUID(),
            a.organizationId,
            a.userId,
            "cleaner.assigned",
            now,
          ),
      ]);
      return { id: user.id, name: user.name };
    },
    async listTemplates(a: Access) {
      if (!manager(a)) return [];
      return (
        await db
          .prepare(
            "SELECT id, name, scope_type AS scopeType, room_type AS roomType, current_version AS currentVersion, status FROM checklist_templates WHERE organization_id=? AND status='active' ORDER BY name",
          )
          .bind(a.organizationId)
          .all<Row>()
      ).results;
    },
    async createTemplate(a: Access, input: TemplateInput) {
      if (!manager(a)) return null;
      const now = new Date().toISOString();
      const templateId = crypto.randomUUID();
      const versionId = crypto.randomUUID();
      const statements = [
        db
          .prepare(
            "INSERT INTO checklist_templates VALUES (?, ?, ?, ?, ?, 'active', 1, ?, ?, ?)",
          )
          .bind(
            templateId,
            a.organizationId,
            input.name,
            input.scopeType,
            input.roomType ?? null,
            a.userId,
            now,
            now,
          ),
        db
          .prepare(
            "INSERT INTO checklist_template_versions VALUES (?, ?, ?, 1, ?, ?)",
          )
          .bind(versionId, a.organizationId, templateId, a.userId, now),
        ...input.items.map((item, position) =>
          db
            .prepare(
              "INSERT INTO checklist_template_items (id,organization_id,template_version_id,position,stage,item_type,label,required,inventory_id,created_at,evidence_required) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
            )
            .bind(
              crypto.randomUUID(),
              a.organizationId,
              versionId,
              position,
              item.stage,
              item.itemType,
              item.label,
              item.required ? 1 : 0,
              item.inventoryId ?? null,
              now,
              item.evidenceRequired ? 1 : 0,
            ),
        ),
      ];
      await db.batch(statements);
      return { id: templateId, version: 1 };
    },
    async versionTemplate(a: Access, templateId: string, input: TemplateInput) {
      if (!manager(a)) return null;
      const template = await db
        .prepare(
          "SELECT current_version AS version FROM checklist_templates WHERE organization_id=? AND id=? AND status='active'",
        )
        .bind(a.organizationId, templateId)
        .first<{ version: number }>();
      if (!template) return null;
      const version = Number(template.version) + 1;
      const versionId = crypto.randomUUID();
      const now = new Date().toISOString();
      await db.batch([
        db
          .prepare(
            "INSERT INTO checklist_template_versions VALUES (?, ?, ?, ?, ?, ?)",
          )
          .bind(
            versionId,
            a.organizationId,
            templateId,
            version,
            a.userId,
            now,
          ),
        ...input.items.map((item, position) =>
          db
            .prepare(
              "INSERT INTO checklist_template_items (id,organization_id,template_version_id,position,stage,item_type,label,required,inventory_id,created_at,evidence_required) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
            )
            .bind(
              crypto.randomUUID(),
              a.organizationId,
              versionId,
              position,
              item.stage,
              item.itemType,
              item.label,
              item.required ? 1 : 0,
              item.inventoryId ?? null,
              now,
              item.evidenceRequired ? 1 : 0,
            ),
        ),
        db
          .prepare(
            "UPDATE checklist_templates SET name=?,scope_type=?,room_type=?,current_version=?,updated_at=? WHERE organization_id=? AND id=?",
          )
          .bind(
            input.name,
            input.scopeType,
            input.roomType ?? null,
            version,
            now,
            a.organizationId,
            templateId,
          ),
      ]);
      return { id: templateId, version };
    },
    async listJobs(a: Access) {
      const allowed = locationClause(a);
      return (
        await db
          .prepare(
            `SELECT j.id, j.status, j.job_type AS jobType, j.scheduled_at AS scheduledAt, j.version, u.name AS unitName, l.name AS locationName, l.timezone, cu.name AS cleanerName
        FROM cleaning_jobs j JOIN units u ON u.id=j.unit_id JOIN locations l ON l.id=j.location_id LEFT JOIN user cu ON cu.id=j.assigned_cleaner_id
        WHERE j.organization_id=?${allowed.sql} ORDER BY j.scheduled_at DESC, j.id DESC LIMIT 100`,
          )
          .bind(a.organizationId, ...allowed.values)
          .all<Row>()
      ).results;
    },
    async detail(a: Access, jobId: string) {
      const selected = await job(a, jobId);
      if (!selected) return null;
      const [items, submissions, reviews, events, evidence] = await Promise.all(
        [
          db
            .prepare(
              "SELECT id, position, stage, item_type AS itemType, label, required, evidence_required AS evidenceRequired, inventory_id AS inventoryId, completed, condition, exception_note AS exceptionNote FROM cleaning_job_items WHERE organization_id=? AND job_id=? ORDER BY position",
            )
            .bind(a.organizationId, jobId)
            .all<Row>(),
          db
            .prepare(
              "SELECT id, revision, submitted_by AS submittedBy, submitted_at AS submittedAt FROM cleaning_submissions WHERE organization_id=? AND job_id=? ORDER BY revision",
            )
            .bind(a.organizationId, jobId)
            .all<Row>(),
          db
            .prepare(
              "SELECT r.id, r.submission_id AS submissionId, r.decision, r.notes, r.created_at AS createdAt, u.name AS reviewerName FROM cleaning_reviews r JOIN user u ON u.id=r.reviewer_id WHERE r.organization_id=? AND r.job_id=? ORDER BY r.created_at",
            )
            .bind(a.organizationId, jobId)
            .all<Row>(),
          db
            .prepare(
              "SELECT event_type AS eventType, from_status AS fromStatus, to_status AS toStatus, created_at AS createdAt FROM cleaning_job_events WHERE organization_id=? AND job_id=? ORDER BY created_at,id",
            )
            .bind(a.organizationId, jobId)
            .all<Row>(),
          db
            .prepare(
              "SELECT e.id,e.job_item_id AS jobItemId,e.inventory_id AS inventoryId,e.stage,e.media_type AS mediaType,e.verified_byte_size AS byteSize,e.width,e.height,e.sha256_digest AS digest,e.processing_status AS processingStatus,e.server_received_at AS receivedAt,e.device_reported_capture_at AS deviceCapturedAt,e.capture_offset AS captureOffset,e.prior_evidence_id AS priorEvidenceId,e.correction_revision AS correctionRevision,u.name AS uploaderName FROM evidence_items e JOIN user u ON u.id=e.uploader_user_id WHERE e.organization_id=? AND e.cleaning_job_id=? ORDER BY e.server_received_at,e.id",
            )
            .bind(a.organizationId, jobId)
            .all<Row>(),
        ],
      );
      return {
        ...selected,
        items: items.results,
        submissions: submissions.results,
        reviews: reviews.results,
        events: events.results,
        evidence: evidence.results,
        actorRole: a.role,
      };
    },
    async createJob(a: Access, input: JobInput, key: string) {
      if (!manager(a)) return null;
      const prior = await db
        .prepare(
          "SELECT resource_id AS id FROM cleaning_idempotency WHERE organization_id=? AND actor_id=? AND operation='job.create' AND idempotency_key=?",
        )
        .bind(a.organizationId, a.userId, key)
        .first<{ id: string }>();
      if (prior) return { id: prior.id, replayed: true };
      const unit = await db
        .prepare(
          "SELECT id, location_id AS locationId FROM units WHERE organization_id=? AND id=? AND status='active'",
        )
        .bind(a.organizationId, input.unitId)
        .first<{ id: string; locationId: string }>();
      const template = await db
        .prepare(
          "SELECT tv.id, t.current_version FROM checklist_templates t JOIN checklist_template_versions tv ON tv.template_id=t.id AND tv.version=t.current_version WHERE t.organization_id=? AND t.id=? AND t.status='active'",
        )
        .bind(a.organizationId, input.templateId)
        .first<{ id: string }>();
      if (
        !unit ||
        !template ||
        (a.locationIds && !a.locationIds.includes(unit.locationId))
      )
        return null;
      if (input.assignedCleanerId) {
        const cleaner = await db
          .prepare(
            "SELECT 1 FROM cleaner_profiles cp JOIN cleaner_location_access cla ON cla.organization_id=cp.organization_id AND cla.user_id=cp.user_id AND cla.location_id=? AND cla.revoked_at IS NULL WHERE cp.organization_id=? AND cp.user_id=? AND cp.active=1",
          )
          .bind(unit.locationId, a.organizationId, input.assignedCleanerId)
          .first();
        if (!cleaner) return null;
      }
      const id = crypto.randomUUID();
      const now = new Date().toISOString();
      const status = input.assignedCleanerId ? "assigned" : "scheduled";
      await db.batch([
        db
          .prepare(
            "INSERT INTO cleaning_jobs (id,organization_id,location_id,unit_id,assigned_cleaner_id,template_version_id,job_type,scheduled_at,status,instructions,assigned_by,assigned_at,created_by,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
          )
          .bind(
            id,
            a.organizationId,
            unit.locationId,
            input.unitId,
            input.assignedCleanerId ?? null,
            template.id,
            input.jobType,
            input.scheduledAt,
            status,
            input.instructions ?? null,
            input.assignedCleanerId ? a.userId : null,
            input.assignedCleanerId ? now : null,
            a.userId,
            now,
            now,
          ),
        db
          .prepare(
            "INSERT INTO cleaning_job_items (id,organization_id,job_id,source_template_item_id,position,stage,item_type,label,required,inventory_id,evidence_required) SELECT lower(hex(randomblob(4)))||'-'||lower(hex(randomblob(2)))||'-4'||substr(lower(hex(randomblob(2))),2)||'-a'||substr(lower(hex(randomblob(2))),2)||'-'||lower(hex(randomblob(6))), organization_id, ?, id, position, stage, item_type, label, required, inventory_id, evidence_required FROM checklist_template_items WHERE organization_id=? AND template_version_id=?",
          )
          .bind(id, a.organizationId, template.id),
        db
          .prepare(
            "INSERT INTO cleaning_idempotency VALUES (?,?,'job.create',?,?,?)",
          )
          .bind(a.organizationId, a.userId, key, id, now),
        db
          .prepare("INSERT INTO cleaning_job_events VALUES (?,?,?,?,?,?,?,?,?)")
          .bind(
            crypto.randomUUID(),
            a.organizationId,
            id,
            a.userId,
            "job.created",
            null,
            status,
            null,
            now,
          ),
      ]);
      return { id, replayed: false };
    },
    async assign(a: Access, jobId: string, input: AssignmentInput) {
      if (!manager(a)) return false;
      const selected = await job(a, jobId);
      if (
        !selected ||
        Number(selected.version) !== input.version ||
        ["submitted", "reviewed", "closed", "cancelled"].includes(
          String(selected.status),
        )
      )
        return false;
      const cleaner = await db
        .prepare(
          "SELECT cp.cleaning_company_id AS companyId FROM cleaner_profiles cp JOIN cleaner_location_access cla ON cla.organization_id=cp.organization_id AND cla.user_id=cp.user_id AND cla.location_id=? AND cla.revoked_at IS NULL WHERE cp.organization_id=? AND cp.user_id=? AND cp.active=1",
        )
        .bind(String(selected.locationId), a.organizationId, input.cleanerId)
        .first<{ companyId: string | null }>();
      if (!cleaner) return false;
      const now = new Date().toISOString();
      const result = await db
        .prepare(
          "UPDATE cleaning_jobs SET assigned_cleaner_id=?,cleaning_company_id=?,assigned_by=?,assigned_at=?,status='assigned',version=version+1,updated_at=? WHERE organization_id=? AND id=? AND version=?",
        )
        .bind(
          input.cleanerId,
          cleaner.companyId,
          a.userId,
          now,
          now,
          a.organizationId,
          jobId,
          input.version,
        )
        .run();
      if (!result.meta.changes) return false;
      await event(
        a,
        jobId,
        "job.assigned",
        String(selected.status),
        "assigned",
        { cleanerId: input.cleanerId },
      );
      return true;
    },
    async start(a: Access, jobId: string, version: number) {
      if (a.role !== "cleaner") return false;
      const selected = await job(a, jobId);
      if (
        !selected ||
        Number(selected.version) !== version ||
        !["assigned", "correction_requested"].includes(String(selected.status))
      )
        return false;
      const now = new Date().toISOString();
      const result = await db
        .prepare(
          "UPDATE cleaning_jobs SET status='in_progress',started_at=COALESCE(started_at,?),version=version+1,updated_at=? WHERE organization_id=? AND id=? AND assigned_cleaner_id=? AND version=?",
        )
        .bind(now, now, a.organizationId, jobId, a.userId, version)
        .run();
      if (!result.meta.changes) return false;
      await event(
        a,
        jobId,
        "job.started",
        String(selected.status),
        "in_progress",
      );
      return true;
    },
    async updateItem(
      a: Access,
      jobId: string,
      itemId: string,
      input: ItemUpdateInput,
    ) {
      if (a.role !== "cleaner") return false;
      const selected = await job(a, jobId);
      if (
        !selected ||
        String(selected.status) !== "in_progress" ||
        Number(selected.version) !== input.version
      )
        return false;
      const now = new Date().toISOString();
      const result = await db
        .prepare(
          "UPDATE cleaning_job_items SET completed=?,condition=?,exception_note=?,updated_by=?,updated_at=? WHERE organization_id=? AND job_id=? AND id=?",
        )
        .bind(
          input.completed ? 1 : 0,
          input.condition ?? null,
          input.exceptionNote ?? null,
          a.userId,
          now,
          a.organizationId,
          jobId,
          itemId,
        )
        .run();
      if (!result.meta.changes) return false;
      await db
        .prepare(
          "UPDATE cleaning_jobs SET version=version+1,updated_at=? WHERE organization_id=? AND id=? AND version=?",
        )
        .bind(now, a.organizationId, jobId, input.version)
        .run();
      return true;
    },
    async submit(a: Access, jobId: string, version: number, key: string) {
      if (a.role !== "cleaner") return null;
      const prior = await db
        .prepare(
          "SELECT id FROM cleaning_submissions WHERE organization_id=? AND submitted_by=? AND idempotency_key=?",
        )
        .bind(a.organizationId, a.userId, key)
        .first<{ id: string }>();
      if (prior) return { id: prior.id, replayed: true };
      const selected = await job(a, jobId);
      if (
        !selected ||
        String(selected.status) !== "in_progress" ||
        Number(selected.version) !== version
      )
        return null;
      const items = (
        await db
          .prepare(
            "SELECT id,label,stage,required,evidence_required AS evidenceRequired,completed,condition,exception_note AS exceptionNote,inventory_id AS inventoryId FROM cleaning_job_items WHERE organization_id=? AND job_id=? ORDER BY position",
          )
          .bind(a.organizationId, jobId)
          .all<Row>()
      ).results;
      if (
        items.some(
          (item) => Number(item.required) === 1 && Number(item.completed) !== 1,
        )
      )
        return null;
      const missingEvidence = await db
        .prepare(
          "SELECT COUNT(*) AS total FROM cleaning_job_items ji WHERE ji.organization_id=? AND ji.job_id=? AND ji.evidence_required=1 AND ji.stage IN ('before','after') AND NOT EXISTS (SELECT 1 FROM evidence_items e WHERE e.organization_id=ji.organization_id AND e.cleaning_job_id=ji.job_id AND e.job_item_id=ji.id AND e.stage=ji.stage AND e.processing_status='ready')",
        )
        .bind(a.organizationId, jobId)
        .first<{ total: number }>();
      if (Number(missingEvidence?.total ?? 0) > 0) return null;
      const count = await db
        .prepare(
          "SELECT COUNT(*) AS total FROM cleaning_submissions WHERE organization_id=? AND job_id=?",
        )
        .bind(a.organizationId, jobId)
        .first<{ total: number }>();
      const id = crypto.randomUUID();
      const now = new Date().toISOString();
      const revision = Number(count?.total ?? 0) + 1;
      await db.batch([
        db
          .prepare("INSERT INTO cleaning_submissions VALUES (?,?,?,?,?,?,?,?)")
          .bind(
            id,
            a.organizationId,
            jobId,
            revision,
            a.userId,
            now,
            JSON.stringify(items),
            key,
          ),
        db
          .prepare(
            "UPDATE cleaning_jobs SET status='submitted',submitted_at=?,version=version+1,updated_at=? WHERE organization_id=? AND id=? AND version=?",
          )
          .bind(now, now, a.organizationId, jobId, version),
      ]);
      await event(a, jobId, "job.submitted", "in_progress", "submitted", {
        revision,
      });
      return { id, replayed: false };
    },
    async review(a: Access, jobId: string, input: ReviewInput) {
      if (!manager(a)) return false;
      const selected = await job(a, jobId);
      if (
        !selected ||
        String(selected.status) !== "submitted" ||
        Number(selected.version) !== input.version ||
        selected.assigned_cleaner_id === a.userId
      )
        return false;
      const submission = await db
        .prepare(
          "SELECT id FROM cleaning_submissions WHERE organization_id=? AND job_id=? ORDER BY revision DESC LIMIT 1",
        )
        .bind(a.organizationId, jobId)
        .first<{ id: string }>();
      if (!submission) return false;
      const now = new Date().toISOString();
      const next =
        input.decision === "approved" ? "reviewed" : "correction_requested";
      await db.batch([
        db
          .prepare("INSERT INTO cleaning_reviews VALUES (?,?,?,?,?,?,?,?)")
          .bind(
            crypto.randomUUID(),
            a.organizationId,
            jobId,
            submission.id,
            a.userId,
            input.decision,
            input.notes ?? null,
            now,
          ),
        db
          .prepare(
            "UPDATE cleaning_jobs SET status=?,reviewer_id=?,review_decision_at=?,version=version+1,updated_at=? WHERE organization_id=? AND id=? AND version=?",
          )
          .bind(
            next,
            a.userId,
            now,
            now,
            a.organizationId,
            jobId,
            input.version,
          ),
      ]);
      await event(a, jobId, `review.${input.decision}`, "submitted", next, {
        notes: input.notes ?? null,
      });
      return true;
    },
    async transition(
      a: Access,
      jobId: string,
      action: "cancel" | "close",
      version: number,
    ) {
      if (!manager(a)) return false;
      const selected = await job(a, jobId);
      if (!selected || Number(selected.version) !== version) return false;
      const current = String(selected.status);
      const allowed =
        action === "close"
          ? current === "reviewed"
          : !["submitted", "reviewed", "closed", "cancelled"].includes(current);
      if (!allowed) return false;
      const next = action === "close" ? "closed" : "cancelled";
      const now = new Date().toISOString();
      const result = await db
        .prepare(
          "UPDATE cleaning_jobs SET status=?,version=version+1,updated_at=? WHERE organization_id=? AND id=? AND version=?",
        )
        .bind(next, now, a.organizationId, jobId, version)
        .run();
      if (!result.meta.changes) return false;
      await event(a, jobId, `job.${action}`, current, next);
      return true;
    },
  };
}
