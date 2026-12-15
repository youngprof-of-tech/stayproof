import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import type { PrivateStorage } from "../../../packages/application/ports";
import type {
  LifecycleRequestInput,
  PreservationHoldInput,
  ReportGenerationInput,
  ReportType,
  RetentionPolicyInput,
} from "../reports";
import { sha256 } from "../evidence";

type Access = {
  organizationId: string;
  userId: string;
  role: "owner" | "admin" | "manager" | "owner_viewer";
  locationIds: string[] | null;
  unitIds: string[] | null;
};
type Row = Record<string, string | number | null>;
type Source = {
  locationId: string;
  unitId: string | null;
  title: string;
  manifest: Record<string, unknown>;
  images: { key: string; mediaType: string; label: string }[];
};

const reportLabels: Record<ReportType, string> = {
  guest_condition: "Guest condition verification report",
  cleaning: "Cleaning accountability report",
  maintenance: "Maintenance and repair report",
  investigation: "Discrepancy and investigation report",
};
const managers = new Set(["owner", "admin", "manager"]);
function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value && typeof value === "object")
    return `{${Object.entries(value as Record<string, unknown>)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, item]) => `${JSON.stringify(key)}:${canonical(item)}`)
      .join(",")}}`;
  return JSON.stringify(value);
}

function permitted(a: Access, locationId: string, unitId: string | null) {
  if (a.role === "owner_viewer")
    return Boolean(unitId && a.unitIds?.includes(unitId));
  return a.locationIds === null || a.locationIds.includes(locationId);
}

function safeLines(value: unknown, prefix = ""): string[] {
  if (value === null || value === undefined || value === "") return [];
  if (Array.isArray(value))
    return value.flatMap((item, index) =>
      safeLines(item, `${prefix}${index + 1}. `),
    );
  if (typeof value === "object")
    return Object.entries(value as Record<string, unknown>).flatMap(
      ([key, item]) => safeLines(item, `${prefix}${key}: `),
    );
  return [`${prefix}${String(value)}`];
}

function publicEvidence(row: Row) {
  const copy = { ...row };
  delete copy.objectKey;
  return copy;
}

function ownerProjection(type: ReportType, source: Source): Source {
  const snapshot = source.manifest as Record<string, unknown>;
  const pickRows = (key: string, allowed: string[]) =>
    Array.isArray(snapshot[key])
      ? (snapshot[key] as Row[]).map((row) =>
          Object.fromEntries(
            allowed
              .filter((field) => field in row)
              .map((field) => [field, row[field]]),
          ),
        )
      : [];
  const manifest =
    type === "cleaning"
      ? {
          checklist: pickRows("checklist", [
            "label",
            "stage",
            "itemType",
            "completed",
            "condition",
            "updatedAt",
          ]),
          evidence: pickRows("evidence", [
            "id",
            "stage",
            "serverReceivedAt",
            "deviceCapturedAt",
          ]),
          qrVerifications: pickRows("qrVerifications", [
            "assetName",
            "labelReference",
            "method",
            "identificationMethod",
            "presence",
            "labelIntegrity",
            "serialComparison",
            "serverReceivedAt",
            "reviewStatus",
            "completionStatus",
          ]),
          disclosure:
            "Internal notes, worker details and operational history are excluded from this owner-facing snapshot.",
        }
      : {
          inspections: pickRows("inspections", [
            "phase",
            "status",
            "startedAt",
            "submittedAt",
          ]),
          observations: pickRows("observations", [
            "phase",
            "source",
            "condition",
            "deviceObservedAt",
            "serverRecordedAt",
            "assetName",
          ]),
          discrepancies: pickRows("discrepancies", [
            "kind",
            "status",
            "earlierCondition",
            "laterCondition",
            "finding",
            "createdAt",
            "resolvedAt",
          ]),
          evidence: pickRows("evidence", [
            "id",
            "phase",
            "serverReceivedAt",
            "deviceCapturedAt",
          ]),
          qrVerifications: pickRows("qrVerifications", [
            "assetName",
            "labelReference",
            "method",
            "identificationMethod",
            "presence",
            "labelIntegrity",
            "serialComparison",
            "serverReceivedAt",
            "reviewStatus",
            "completionStatus",
          ]),
          disclosure:
            "Guest identity, internal notes, worker details and investigation notes are excluded from this owner-facing snapshot.",
        };
  return { ...source, manifest };
}

async function renderPdf(
  reportId: string,
  type: ReportType,
  organizationName: string,
  actorName: string,
  generatedAt: string,
  reportVersion: number,
  source: Source,
  storage: PrivateStorage,
) {
  const pdf = await PDFDocument.create();
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const width = 595.28;
  const height = 841.89;
  const margin = 48;
  let page = pdf.addPage([width, height]);
  let y = height - margin;
  let pageNumber = 1;
  const footer = () => {
    page.drawText(`StayProof • ${reportId} • Page ${pageNumber}`, {
      x: margin,
      y: 24,
      size: 8,
      font: regular,
      color: rgb(0.32, 0.42, 0.4),
    });
  };
  const nextPage = () => {
    footer();
    page = pdf.addPage([width, height]);
    pageNumber += 1;
    y = height - margin;
  };
  const line = (text: string, size = 10, strong = false) => {
    const clean = Array.from(text)
      .map((character) => (character.charCodeAt(0) < 32 ? " " : character))
      .join("")
      .slice(0, 180);
    if (y < 58) nextPage();
    page.drawText(clean, {
      x: margin,
      y,
      size,
      font: strong ? bold : regular,
      color: rgb(0.06, 0.2, 0.19),
      maxWidth: width - margin * 2,
    });
    y -= size + 7;
  };
  line("StayProof", 18, true);
  line(reportLabels[type], 16, true);
  line(source.title, 12, true);
  y -= 4;
  line(`Organisation: ${organizationName}`);
  line(`Report reference: ${reportId}`);
  line(`Generated by: ${actorName}`);
  line(`Trusted server generation time: ${generatedAt}`);
  line(`Report version: ${reportVersion}`);
  line(
    "Interpretation: observations and review decisions are recorded facts; this report does not automatically attribute blame or prove legal liability.",
    9,
  );
  y -= 8;
  line("Snapshot record", 13, true);
  for (const text of safeLines(source.manifest)) line(text, 9);

  if (source.images.length) {
    nextPage();
    line("Authorized photographic evidence", 13, true);
    for (const image of source.images.slice(0, 12)) {
      if (y < 260) nextPage();
      line(image.label, 10, true);
      const object = await storage.get(image.key);
      if (!object) {
        line("Evidence unavailable at generation time.", 9);
        continue;
      }
      try {
        const bytes = await new Response(object.body).arrayBuffer();
        const embedded =
          image.mediaType === "image/png"
            ? await pdf.embedPng(bytes)
            : image.mediaType === "image/jpeg"
              ? await pdf.embedJpg(bytes)
              : null;
        if (!embedded) {
          line(
            "Optimized WebP evidence is referenced in the manifest but not embedded.",
            9,
          );
          continue;
        }
        const scaled = embedded.scaleToFit(width - margin * 2, 220);
        page.drawImage(embedded, {
          x: margin,
          y: y - scaled.height,
          width: scaled.width,
          height: scaled.height,
        });
        y -= scaled.height + 18;
      } catch {
        line(
          "Evidence could not be embedded; its immutable reference remains in the manifest.",
          9,
        );
      }
    }
  }
  footer();
  return pdf.save({ useObjectStreams: true });
}

export function d1Reports(db: D1Database, storage: PrivateStorage) {
  async function access(
    userId: string,
    organizationId: string,
  ): Promise<Access | null> {
    const member = await db
      .prepare(
        "SELECT m.role,ms.scope FROM memberships m LEFT JOIN membership_scopes ms ON ms.organization_id=m.organization_id AND ms.user_id=m.user_id WHERE m.organization_id=? AND m.user_id=?",
      )
      .bind(organizationId, userId)
      .first<{ role: string; scope: string | null }>();
    if (member && managers.has(member.role)) {
      if (member.role !== "manager" || member.scope === "company")
        return {
          organizationId,
          userId,
          role: member.role as Access["role"],
          locationIds: null,
          unitIds: null,
        };
      const locations = await db
        .prepare(
          "SELECT location_id AS id FROM location_assignments WHERE organization_id=? AND user_id=? ORDER BY location_id LIMIT 101",
        )
        .bind(organizationId, userId)
        .all<{ id: string }>();
      return {
        organizationId,
        userId,
        role: "manager",
        locationIds: locations.results.map((row) => row.id),
        unitIds: null,
      };
    }
    const grants = await db
      .prepare(
        "SELECT unit_id AS id FROM owner_viewer_grants WHERE organization_id=? AND viewer_user_id=? AND revoked_at IS NULL ORDER BY unit_id LIMIT 101",
      )
      .bind(organizationId, userId)
      .all<{ id: string }>();
    if (!grants.results.length || grants.results.length > 100) return null;
    return {
      organizationId,
      userId,
      role: "owner_viewer",
      locationIds: null,
      unitIds: grants.results.map((row) => row.id),
    };
  }

  async function source(
    a: Access,
    type: ReportType,
    sourceId: string,
  ): Promise<Source | null> {
    if (type === "cleaning") {
      const job = await db
        .prepare(
          "SELECT j.*,o.name AS organizationName,l.name AS locationName,u.name AS unitName,c.name AS cleanerName,r.name AS reviewedByName FROM cleaning_jobs j JOIN organizations o ON o.id=j.organization_id JOIN locations l ON l.organization_id=j.organization_id AND l.id=j.location_id JOIN units u ON u.organization_id=j.organization_id AND u.id=j.unit_id LEFT JOIN user c ON c.id=j.assigned_cleaner_id LEFT JOIN user r ON r.id=j.reviewer_id WHERE j.organization_id=? AND j.id=?",
        )
        .bind(a.organizationId, sourceId)
        .first<Row>();
      if (!job || !permitted(a, String(job.location_id), String(job.unit_id)))
        return null;
      const [items, events, evidence, verifications] = await Promise.all([
        db
          .prepare(
            "SELECT label,stage,item_type AS itemType,completed,condition,exception_note AS exceptionNote,updated_at AS updatedAt FROM cleaning_job_items WHERE organization_id=? AND job_id=? ORDER BY position LIMIT 200",
          )
          .bind(a.organizationId, sourceId)
          .all(),
        db
          .prepare(
            "SELECT event_type AS action,from_status AS fromStatus,to_status AS toStatus,detail_json AS detail,created_at AS createdAt FROM cleaning_job_events WHERE organization_id=? AND job_id=? ORDER BY created_at,id LIMIT 300",
          )
          .bind(a.organizationId, sourceId)
          .all(),
        db
          .prepare(
            "SELECT e.id,e.stage,e.server_received_at AS serverReceivedAt,e.device_reported_capture_at AS deviceCapturedAt,v.private_object_key AS objectKey,v.media_type AS mediaType FROM evidence_items e LEFT JOIN evidence_variants v ON v.organization_id=e.organization_id AND v.evidence_id=e.id AND v.variant='display' WHERE e.organization_id=? AND e.cleaning_job_id=? ORDER BY e.server_received_at LIMIT 100",
          )
          .bind(a.organizationId, sourceId)
          .all<Row>(),
        db
          .prepare(
            "SELECT v.id,r.name AS assetName,q.short_reference AS labelReference,v.method,v.identification_method AS identificationMethod,v.presence,v.label_integrity AS labelIntegrity,v.serial_comparison AS serialComparison,v.functional_result AS functionalResult,v.completion_status AS completionStatus,v.condition_note AS conditionNote,v.server_received_at AS serverReceivedAt,v.review_status AS reviewStatus,u.name AS actorName FROM asset_verification_events v JOIN cleaning_jobs j ON j.organization_id=v.organization_id AND j.id=v.context_id JOIN inventory_records r ON r.organization_id=v.organization_id AND r.id=v.inventory_id JOIN inventory_placements p ON p.organization_id=r.organization_id AND p.inventory_id=r.id AND p.unit_id=j.unit_id LEFT JOIN asset_qr_labels q ON q.organization_id=v.organization_id AND q.id=v.label_id JOIN user u ON u.id=v.actor_id WHERE v.organization_id=? AND v.context_type='cleaning_job' AND v.context_id=? ORDER BY v.server_received_at,v.id LIMIT 300",
          )
          .bind(a.organizationId, sourceId)
          .all<Row>(),
      ]);
      return {
        locationId: String(job.location_id),
        unitId: String(job.unit_id),
        title: `${job.locationName} • ${job.unitName}`,
        manifest: {
          job,
          checklist: items.results,
          history: events.results,
          evidence: evidence.results.map(publicEvidence),
          qrVerifications: verifications.results,
        },
        images: evidence.results
          .filter((row) => row.objectKey)
          .map((row) => ({
            key: String(row.objectKey),
            mediaType: String(row.mediaType),
            label: `${row.stage} evidence • server received ${row.serverReceivedAt}`,
          })),
      };
    }
    if (type === "maintenance") {
      const job = await db
        .prepare(
          "SELECT j.*,o.name AS organizationName,l.name AS locationName,r.name AS assetName,r.kind AS assetKind,reporter.name AS reporterName,w.display_name AS technicianName,reviewer.name AS reviewerName FROM maintenance_jobs j JOIN organizations o ON o.id=j.organization_id JOIN locations l ON l.organization_id=j.organization_id AND l.id=j.location_id JOIN inventory_records r ON r.organization_id=j.organization_id AND r.id=j.inventory_id JOIN user reporter ON reporter.id=j.reported_by LEFT JOIN maintenance_workers w ON w.organization_id=j.organization_id AND w.user_id=j.assigned_worker_id LEFT JOIN user reviewer ON reviewer.id=j.reviewed_by WHERE j.organization_id=? AND j.id=?",
        )
        .bind(a.organizationId, sourceId)
        .first<Row>();
      if (!job || !permitted(a, String(job.location_id), null)) return null;
      const [events, evidence, verifications] = await Promise.all([
        db
          .prepare(
            "SELECT action,from_status AS fromStatus,to_status AS toStatus,detail_json AS detail,created_at AS createdAt FROM maintenance_job_events WHERE organization_id=? AND job_id=? ORDER BY created_at,id LIMIT 300",
          )
          .bind(a.organizationId, sourceId)
          .all(),
        db
          .prepare(
            "SELECT id,kind,server_received_at AS serverReceivedAt,device_reported_capture_at AS deviceCapturedAt,original_object_key AS objectKey,media_type AS mediaType FROM maintenance_evidence WHERE organization_id=? AND job_id=? ORDER BY server_received_at,id LIMIT 100",
          )
          .bind(a.organizationId, sourceId)
          .all<Row>(),
        db
          .prepare(
            "SELECT v.id,r.name AS assetName,q.short_reference AS labelReference,v.method,v.identification_method AS identificationMethod,v.presence,v.label_integrity AS labelIntegrity,v.serial_comparison AS serialComparison,v.functional_result AS functionalResult,v.completion_status AS completionStatus,v.condition_note AS conditionNote,v.server_received_at AS serverReceivedAt,v.review_status AS reviewStatus,u.name AS actorName FROM asset_verification_events v JOIN maintenance_jobs j ON j.organization_id=v.organization_id AND j.id=v.context_id AND j.inventory_id=v.inventory_id JOIN inventory_records r ON r.organization_id=v.organization_id AND r.id=v.inventory_id LEFT JOIN asset_qr_labels q ON q.organization_id=v.organization_id AND q.id=v.label_id JOIN user u ON u.id=v.actor_id WHERE v.organization_id=? AND v.context_type='maintenance_job' AND v.context_id=? ORDER BY v.server_received_at,v.id LIMIT 300",
          )
          .bind(a.organizationId, sourceId)
          .all<Row>(),
      ]);
      return {
        locationId: String(job.location_id),
        unitId: null,
        title: `${job.locationName} • ${job.assetName}`,
        manifest: {
          job,
          history: events.results,
          evidence: evidence.results.map(publicEvidence),
          qrVerifications: verifications.results,
        },
        images: evidence.results.map((row) => ({
          key: String(row.objectKey),
          mediaType: String(row.mediaType),
          label: `${row.kind} • server received ${row.serverReceivedAt}`,
        })),
      };
    }
    const stay = await db
      .prepare(
        "SELECT s.*,o.name AS organizationName,l.name AS locationName,u.name AS unitName,creator.name AS createdByName FROM guest_stays s JOIN organizations o ON o.id=s.organization_id JOIN locations l ON l.organization_id=s.organization_id AND l.id=s.location_id JOIN units u ON u.organization_id=s.organization_id AND u.id=s.unit_id JOIN user creator ON creator.id=s.created_by WHERE s.organization_id=? AND s.id=?",
      )
      .bind(a.organizationId, sourceId)
      .first<Row>();
    if (!stay || !permitted(a, String(stay.location_id), String(stay.unit_id)))
      return null;
    const [
      inspections,
      observations,
      discrepancies,
      discrepancyEvents,
      evidence,
      verifications,
    ] = await Promise.all([
      db
        .prepare(
          "SELECT phase,status,started_at AS startedAt,submitted_at AS submittedAt FROM stay_inspections WHERE organization_id=? AND stay_id=? ORDER BY started_at LIMIT 10",
        )
        .bind(a.organizationId, sourceId)
        .all(),
      db
        .prepare(
          "SELECT o.phase,o.source,o.condition,o.description,o.observed_at AS deviceObservedAt,o.server_recorded_at AS serverRecordedAt,r.name AS assetName FROM stay_condition_observations o LEFT JOIN inventory_records r ON r.organization_id=o.organization_id AND r.id=o.inventory_id WHERE o.organization_id=? AND o.stay_id=? ORDER BY o.server_recorded_at LIMIT 300",
        )
        .bind(a.organizationId, sourceId)
        .all(),
      db
        .prepare(
          "SELECT id,kind,status,description,earlier_condition AS earlierCondition,later_condition AS laterCondition,finding,resolution_notes AS resolutionNotes,created_at AS createdAt,resolved_at AS resolvedAt FROM condition_discrepancies WHERE organization_id=? AND stay_id=? ORDER BY created_at LIMIT 200",
        )
        .bind(a.organizationId, sourceId)
        .all<Row>(),
      db
        .prepare(
          "SELECT e.action,e.note,e.from_status AS fromStatus,e.to_status AS toStatus,e.created_at AS createdAt,u.name AS actorName FROM discrepancy_events e JOIN condition_discrepancies d ON d.organization_id=e.organization_id AND d.id=e.discrepancy_id JOIN user u ON u.id=e.actor_id WHERE d.organization_id=? AND d.stay_id=? ORDER BY e.created_at,e.id LIMIT 300",
        )
        .bind(a.organizationId, sourceId)
        .all(),
      db
        .prepare(
          "SELECT e.id,i.phase,e.server_received_at AS serverReceivedAt,e.device_reported_capture_at AS deviceCapturedAt,v.private_object_key AS objectKey,v.media_type AS mediaType FROM stay_inspection_evidence e JOIN stay_inspections i ON i.organization_id=e.organization_id AND i.id=e.inspection_id LEFT JOIN stay_inspection_evidence_variants v ON v.organization_id=e.organization_id AND v.evidence_id=e.id AND v.variant='display' WHERE i.organization_id=? AND i.stay_id=? ORDER BY e.server_received_at LIMIT 100",
        )
        .bind(a.organizationId, sourceId)
        .all<Row>(),
      db
        .prepare(
          "SELECT v.id,r.name AS assetName,q.short_reference AS labelReference,v.method,v.identification_method AS identificationMethod,v.context_id AS inspectionId,v.presence,v.label_integrity AS labelIntegrity,v.serial_comparison AS serialComparison,v.functional_result AS functionalResult,v.completion_status AS completionStatus,v.condition_note AS conditionNote,v.server_received_at AS serverReceivedAt,v.review_status AS reviewStatus,u.name AS actorName FROM asset_verification_events v JOIN stay_inspections i ON i.organization_id=v.organization_id AND i.id=v.context_id JOIN guest_stays s ON s.organization_id=i.organization_id AND s.id=i.stay_id JOIN inventory_records r ON r.organization_id=v.organization_id AND r.id=v.inventory_id JOIN inventory_placements p ON p.organization_id=r.organization_id AND p.inventory_id=r.id AND p.unit_id=s.unit_id LEFT JOIN asset_qr_labels q ON q.organization_id=v.organization_id AND q.id=v.label_id JOIN user u ON u.id=v.actor_id WHERE v.organization_id=? AND v.context_type='stay_inspection' AND i.stay_id=? ORDER BY v.server_received_at,v.id LIMIT 300",
        )
        .bind(a.organizationId, sourceId)
        .all<Row>(),
    ]);
    const manifest = {
      stay,
      inspections: inspections.results,
      observations: observations.results,
      discrepancies: discrepancies.results,
      investigationHistory: discrepancyEvents.results,
      evidence: (evidence.results as Row[]).map(publicEvidence),
      qrVerifications: verifications.results,
      interpretation:
        "Observations, allegations, reviewed findings and inconclusive outcomes remain distinct. No responsibility is inferred automatically.",
    };
    return {
      locationId: String(stay.location_id),
      unitId: String(stay.unit_id),
      title: `${stay.locationName} • ${stay.unitName}`,
      manifest,
      images: evidence.results
        .filter((row) => row.objectKey)
        .map((row) => ({
          key: String(row.objectKey),
          mediaType: String(row.mediaType),
          label: `${row.phase} • server received ${row.serverReceivedAt}`,
        })),
    };
  }

  async function snapshot(a: Access, reportId: string) {
    const row = await db
      .prepare(
        "SELECT * FROM report_snapshots WHERE organization_id=? AND id=?",
      )
      .bind(a.organizationId, reportId)
      .first<Row>();
    return row &&
      permitted(
        a,
        String(row.location_id),
        row.unit_id ? String(row.unit_id) : null,
      ) &&
      (a.role !== "owner_viewer" || row.audience === "owner_viewer")
      ? row
      : null;
  }

  return {
    access,
    async list(a: Access) {
      const [rows, cleaning, stays, maintenance] = await Promise.all([
        db
          .prepare(
            "SELECT id,report_type AS reportType,source_id AS sourceId,location_id AS locationId,unit_id AS unitId,generated_at AS generatedAt,report_version AS reportVersion,manifest_sha256 AS manifestSha256,pdf_sha256 AS pdfSha256,pdf_byte_size AS pdfByteSize,status,expires_at AS expiresAt,audience FROM report_snapshots WHERE organization_id=? ORDER BY generated_at DESC LIMIT 100",
          )
          .bind(a.organizationId)
          .all<Row>(),
        db
          .prepare(
            "SELECT j.id,j.location_id AS locationId,j.unit_id AS unitId,l.name AS locationName,u.name AS unitName,j.status FROM cleaning_jobs j JOIN locations l ON l.organization_id=j.organization_id AND l.id=j.location_id JOIN units u ON u.organization_id=j.organization_id AND u.id=j.unit_id WHERE j.organization_id=? ORDER BY j.created_at DESC LIMIT 100",
          )
          .bind(a.organizationId)
          .all<Row>(),
        db
          .prepare(
            "SELECT s.id,s.location_id AS locationId,s.unit_id AS unitId,l.name AS locationName,u.name AS unitName,s.status FROM guest_stays s JOIN locations l ON l.organization_id=s.organization_id AND l.id=s.location_id JOIN units u ON u.organization_id=s.organization_id AND u.id=s.unit_id WHERE s.organization_id=? ORDER BY s.created_at DESC LIMIT 100",
          )
          .bind(a.organizationId)
          .all<Row>(),
        db
          .prepare(
            "SELECT j.id,j.location_id AS locationId,NULL AS unitId,l.name AS locationName,r.name AS unitName,j.status FROM maintenance_jobs j JOIN locations l ON l.organization_id=j.organization_id AND l.id=j.location_id JOIN inventory_records r ON r.organization_id=j.organization_id AND r.id=j.inventory_id WHERE j.organization_id=? ORDER BY j.reported_at DESC LIMIT 100",
          )
          .bind(a.organizationId)
          .all<Row>(),
      ]);
      const allowed = (row: Row) =>
        permitted(
          a,
          String(row.locationId),
          row.unitId ? String(row.unitId) : null,
        );
      return {
        reports: rows.results.filter(
          (row) =>
            allowed(row) &&
            (a.role !== "owner_viewer" || row.audience === "owner_viewer"),
        ),
        sources: [
          ...cleaning.results
            .filter(allowed)
            .map((row) => ({ ...row, reportType: "cleaning" })),
          ...stays.results.filter(allowed).flatMap((row) => [
            { ...row, reportType: "guest_condition" },
            { ...row, reportType: "investigation" },
          ]),
          ...(a.role === "owner_viewer"
            ? []
            : maintenance.results
                .filter(allowed)
                .map((row) => ({ ...row, reportType: "maintenance" }))),
        ],
      };
    },
    async generate(a: Access, input: ReportGenerationInput) {
      if (!managers.has(a.role)) return { error: "forbidden" } as const;
      if (
        input.audience === "owner_viewer" &&
        input.reportType === "maintenance"
      )
        return { error: "scope" } as const;
      const resolved = await source(a, input.reportType, input.sourceId);
      if (!resolved) return { error: "scope" } as const;
      const replay = await db
        .prepare(
          "SELECT id,report_type AS reportType,source_id AS sourceId,audience FROM report_snapshots WHERE organization_id=? AND generated_by=? AND idempotency_key=?",
        )
        .bind(a.organizationId, a.userId, input.idempotencyKey)
        .first<{
          id: string;
          reportType: string;
          sourceId: string;
          audience: string;
        }>();
      if (replay) {
        if (
          replay.reportType !== input.reportType ||
          replay.sourceId !== input.sourceId ||
          replay.audience !== input.audience
        )
          return { error: "conflict" } as const;
        return { id: replay.id, replayed: true } as const;
      }
      const target =
        input.audience === "owner_viewer"
          ? ownerProjection(input.reportType, resolved)
          : resolved;
      const count = await db
        .prepare(
          "SELECT COUNT(*) AS total FROM report_snapshots WHERE organization_id=? AND generated_by=? AND generated_at>=?",
        )
        .bind(
          a.organizationId,
          a.userId,
          new Date(Date.now() - 3_600_000).toISOString(),
        )
        .first<{ total: number }>();
      if (Number(count?.total ?? 0) >= 20) return { error: "limit" } as const;
      const [organization, actor] = await Promise.all([
        db
          .prepare("SELECT name FROM organizations WHERE id=?")
          .bind(a.organizationId)
          .first<{ name: string }>(),
        db
          .prepare("SELECT name FROM user WHERE id=?")
          .bind(a.userId)
          .first<{ name: string }>(),
      ]);
      if (!organization || !actor) return { error: "scope" } as const;
      const id = crypto.randomUUID();
      const generatedAt = new Date().toISOString();
      const priorVersion = await db
        .prepare(
          "SELECT COALESCE(MAX(report_version),0) AS value FROM report_snapshots WHERE organization_id=? AND report_type=? AND source_id=? AND audience=?",
        )
        .bind(
          a.organizationId,
          input.reportType,
          input.sourceId,
          input.audience,
        )
        .first<{ value: number }>();
      const reportVersion = Number(priorVersion?.value ?? 0) + 1;
      const manifest = canonical({
        reportId: id,
        reportType: input.reportType,
        organizationId: a.organizationId,
        sourceId: input.sourceId,
        generatedBy: { id: a.userId, name: actor.name },
        generatedAt,
        reportVersion,
        audience: input.audience,
        scope: { locationId: target.locationId, unitId: target.unitId },
        snapshot: target.manifest,
      });
      const manifestDigest = await sha256(
        new TextEncoder().encode(manifest).buffer,
      );
      const pdf = await renderPdf(
        id,
        input.reportType,
        organization.name,
        actor.name,
        generatedAt,
        reportVersion,
        target,
        storage,
      );
      if (pdf.byteLength > 10 * 1024 * 1024) return { error: "size" } as const;
      const pdfDigest = await sha256(pdf.buffer as ArrayBuffer);
      const objectKey = `reports/${a.organizationId}/${id}.pdf`;
      await storage.put(
        objectKey,
        pdf.buffer as ArrayBuffer,
        "application/pdf",
      );
      try {
        await db.batch([
          db
            .prepare(
              "INSERT INTO report_snapshots (id,organization_id,report_type,source_id,location_id,unit_id,generated_by,generated_at,report_version,manifest_json,manifest_sha256,pdf_object_key,pdf_sha256,pdf_byte_size,status,idempotency_key,audience) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,'ready',?,?)",
            )
            .bind(
              id,
              a.organizationId,
              input.reportType,
              input.sourceId,
              target.locationId,
              target.unitId,
              a.userId,
              generatedAt,
              reportVersion,
              manifest,
              manifestDigest,
              objectKey,
              pdfDigest,
              pdf.byteLength,
              input.idempotencyKey,
              input.audience,
            ),
          db
            .prepare(
              "INSERT INTO report_access_events VALUES (?,?,?,?, 'generated',?,NULL)",
            )
            .bind(
              crypto.randomUUID(),
              a.organizationId,
              id,
              a.userId,
              generatedAt,
            ),
        ]);
      } catch (error) {
        await storage.delete(objectKey);
        throw error;
      }
      return { id, replayed: false, digest: pdfDigest } as const;
    },
    async manifest(a: Access, reportId: string) {
      const row = await snapshot(a, reportId);
      if (
        !row ||
        row.status !== "ready" ||
        (row.expires_at && String(row.expires_at) <= new Date().toISOString())
      )
        return null;
      await db
        .prepare(
          "INSERT INTO report_access_events VALUES (?,?,?,?, 'viewed',?,NULL)",
        )
        .bind(
          crypto.randomUUID(),
          a.organizationId,
          reportId,
          a.userId,
          new Date().toISOString(),
        )
        .run();
      return {
        id: row.id,
        reportType: row.report_type,
        generatedAt: row.generated_at,
        reportVersion: row.report_version,
        manifestSha256: row.manifest_sha256,
        pdfSha256: row.pdf_sha256,
        manifest: JSON.parse(String(row.manifest_json)),
      };
    },
    async download(a: Access, reportId: string) {
      const row = await snapshot(a, reportId);
      if (
        !row ||
        row.status !== "ready" ||
        (row.expires_at && String(row.expires_at) <= new Date().toISOString())
      )
        return null;
      const object = await storage.get(String(row.pdf_object_key));
      if (!object) return null;
      await db
        .prepare(
          "INSERT INTO report_access_events VALUES (?,?,?,?, 'downloaded',?,NULL)",
        )
        .bind(
          crypto.randomUUID(),
          a.organizationId,
          reportId,
          a.userId,
          new Date().toISOString(),
        )
        .run();
      return object;
    },
    async policies(a: Access) {
      if (!managers.has(a.role)) return null;
      const [policies, holds, requests] = await Promise.all([
        db
          .prepare(
            "SELECT category,retention_days AS retentionDays,automatic_deletion_enabled AS automaticDeletionEnabled,updated_at AS updatedAt FROM evidence_retention_policies WHERE organization_id=? ORDER BY category",
          )
          .bind(a.organizationId)
          .all(),
        db
          .prepare(
            "SELECT id,resource_type AS resourceType,resource_id AS resourceId,reason,placed_at AS placedAt,released_at AS releasedAt FROM evidence_preservation_holds WHERE organization_id=? ORDER BY placed_at DESC LIMIT 100",
          )
          .bind(a.organizationId)
          .all(),
        db
          .prepare(
            "SELECT id,resource_type AS resourceType,resource_id AS resourceId,action,reason,status,requested_at AS requestedAt FROM evidence_lifecycle_requests WHERE organization_id=? ORDER BY requested_at DESC LIMIT 100",
          )
          .bind(a.organizationId)
          .all(),
      ]);
      return {
        automaticDeletionEnabled: false,
        policies: policies.results,
        holds: holds.results,
        requests: requests.results,
      };
    },
    async setPolicy(a: Access, input: RetentionPolicyInput) {
      if (!managers.has(a.role)) return false;
      const now = new Date().toISOString();
      await db
        .prepare(
          "INSERT INTO evidence_retention_policies (id,organization_id,category,retention_days,automatic_deletion_enabled,updated_by,updated_at) VALUES (?,?,?,?,0,?,?) ON CONFLICT(organization_id,category) DO UPDATE SET retention_days=excluded.retention_days,automatic_deletion_enabled=0,updated_by=excluded.updated_by,updated_at=excluded.updated_at",
        )
        .bind(
          crypto.randomUUID(),
          a.organizationId,
          input.category,
          input.retentionDays,
          a.userId,
          now,
        )
        .run();
      return true;
    },
    async hold(a: Access, input: PreservationHoldInput) {
      if (!managers.has(a.role)) return null;
      const id = crypto.randomUUID();
      await db
        .prepare(
          "INSERT INTO evidence_preservation_holds (id,organization_id,resource_type,resource_id,reason,placed_by,placed_at) VALUES (?,?,?,?,?,?,?)",
        )
        .bind(
          id,
          a.organizationId,
          input.resourceType,
          input.resourceId,
          input.reason,
          a.userId,
          new Date().toISOString(),
        )
        .run();
      return id;
    },
    async requestLifecycle(a: Access, input: LifecycleRequestInput) {
      if (!managers.has(a.role)) return null;
      const replay = await db
        .prepare(
          "SELECT id FROM evidence_lifecycle_requests WHERE organization_id=? AND requested_by=? AND idempotency_key=?",
        )
        .bind(a.organizationId, a.userId, input.idempotencyKey)
        .first<{ id: string }>();
      if (replay) return { id: replay.id, replayed: true };
      const activeHold = await db
        .prepare(
          "SELECT 1 FROM evidence_preservation_holds WHERE organization_id=? AND resource_type=? AND resource_id=? AND released_at IS NULL LIMIT 1",
        )
        .bind(a.organizationId, input.resourceType, input.resourceId)
        .first();
      const id = crypto.randomUUID();
      const now = new Date().toISOString();
      const status = activeHold ? "held" : "pending_review";
      await db.batch([
        db
          .prepare(
            "INSERT INTO evidence_lifecycle_requests (id,organization_id,resource_type,resource_id,action,reason,status,requested_by,requested_at,idempotency_key) VALUES (?,?,?,?,?,?,?,?,?,?)",
          )
          .bind(
            id,
            a.organizationId,
            input.resourceType,
            input.resourceId,
            input.action,
            input.reason,
            status,
            a.userId,
            now,
            input.idempotencyKey,
          ),
        db
          .prepare(
            "INSERT INTO evidence_lifecycle_events VALUES (?,?,?,?, 'requested',?,?)",
          )
          .bind(
            crypto.randomUUID(),
            a.organizationId,
            id,
            a.userId,
            JSON.stringify({ action: input.action, status }),
            now,
          ),
      ]);
      return { id, replayed: false, status };
    },
  };
}
