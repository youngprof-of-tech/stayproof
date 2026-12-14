import type { PrivateStorage } from "../../../packages/application/ports";
import {
  inspectImage,
  MAX_ORIGINAL_BYTES,
  MAX_VARIANT_BYTES,
  sha256,
} from "../evidence.ts";

type Access = {
  organizationId: string;
  userId: string;
  role: "owner" | "admin" | "manager" | "cleaner" | "security";
  locationIds: string[] | null;
};
type Upload = {
  stage: "before" | "after";
  jobItemId?: string;
  deviceCapturedAt?: string;
  captureOffset?: string;
  priorEvidenceId?: string;
  original: File;
  thumbnail: File;
  display: File;
};

const managers = new Set(["owner", "admin", "manager"]);
export function canAccessEvidenceLocation(
  access: Pick<Access, "role" | "userId" | "locationIds">,
  job: { locationId: string; cleanerId: string | null },
) {
  if (access.role === "cleaner") return job.cleanerId === access.userId;
  if (!managers.has(access.role)) return false;
  return (
    access.role !== "manager" ||
    access.locationIds === null ||
    access.locationIds.includes(job.locationId)
  );
}
const objectKey = (kind: string) =>
  `${kind}/${crypto.randomUUID().replaceAll("-", "")}`;

export function d1Evidence(db: D1Database, storage: PrivateStorage) {
  async function authorizedJob(a: Access, jobId: string) {
    const row = await db
      .prepare(
        "SELECT id,location_id AS locationId,unit_id AS unitId,status,assigned_cleaner_id AS cleanerId FROM cleaning_jobs WHERE organization_id=? AND id=?",
      )
      .bind(a.organizationId, jobId)
      .first<{
        id: string;
        locationId: string;
        unitId: string;
        status: string;
        cleanerId: string | null;
      }>();
    if (!row) return null;
    if (!canAccessEvidenceLocation(a, row)) return null;
    if (a.role === "cleaner") {
      const activeScope = await db
        .prepare(
          "SELECT 1 AS allowed FROM cleaner_profiles cp JOIN cleaner_location_access cla ON cla.organization_id=cp.organization_id AND cla.user_id=cp.user_id WHERE cp.organization_id=? AND cp.user_id=? AND cp.active=1 AND cla.location_id=? AND cla.revoked_at IS NULL LIMIT 1",
        )
        .bind(a.organizationId, a.userId, row.locationId)
        .first<{ allowed: number }>();
      if (!activeScope) return null;
    }
    return row;
  }

  async function evidence(a: Access, jobId: string, evidenceId: string) {
    if (!(await authorizedJob(a, jobId))) return null;
    return db
      .prepare(
        "SELECT id,original_object_key AS originalKey FROM evidence_items WHERE organization_id=? AND cleaning_job_id=? AND id=?",
      )
      .bind(a.organizationId, jobId, evidenceId)
      .first<{ id: string; originalKey: string }>();
  }

  return {
    async upload(a: Access, jobId: string, input: Upload, key: string) {
      if (a.role !== "cleaner") return { error: "forbidden" } as const;
      let job = await authorizedJob(a, jobId);
      if (!job) return { error: "scope" } as const;
      const replay = await db
        .prepare(
          "SELECT ei.evidence_id AS id FROM evidence_idempotency ei JOIN evidence_items e ON e.organization_id=ei.organization_id AND e.id=ei.evidence_id WHERE ei.organization_id=? AND ei.actor_id=? AND ei.idempotency_key=? AND e.cleaning_job_id=?",
        )
        .bind(a.organizationId, a.userId, key, jobId)
        .first<{ id: string }>();
      if (replay) return { id: replay.id, replayed: true } as const;
      if (job.status !== "in_progress") return { error: "closed" } as const;
      let item: { id: string; inventoryId: string | null } | null = null;
      if (input.jobItemId) {
        item = await db
          .prepare(
            "SELECT id,inventory_id AS inventoryId FROM cleaning_job_items WHERE organization_id=? AND job_id=? AND id=?",
          )
          .bind(a.organizationId, jobId, input.jobItemId)
          .first<{ id: string; inventoryId: string | null }>();
        if (!item) return { error: "scope" } as const;
      }
      const count = await db
        .prepare(
          "SELECT COUNT(*) AS total FROM evidence_items WHERE organization_id=? AND cleaning_job_id=? AND stage=? AND ((job_item_id IS NULL AND ? IS NULL) OR job_item_id=?)",
        )
        .bind(
          a.organizationId,
          jobId,
          input.stage,
          input.jobItemId ?? null,
          input.jobItemId ?? null,
        )
        .first<{ total: number }>();
      if (Number(count?.total ?? 0) >= 10) return { error: "limit" } as const;
      const files = [input.original, input.thumbnail, input.display];
      if (
        input.original.size > MAX_ORIGINAL_BYTES ||
        input.thumbnail.size > MAX_VARIANT_BYTES ||
        input.display.size > MAX_VARIANT_BYTES
      )
        return { error: "size" } as const;
      const buffers = await Promise.all(
        files.map((file) => file.arrayBuffer()),
      );
      const information = buffers.map(inspectImage);
      if (information.some((value) => !value))
        return { error: "type" } as const;
      const [originalInfo, thumbnailInfo, displayInfo] =
        information as NonNullable<ReturnType<typeof inspectImage>>[];
      if (
        thumbnailInfo.width > 640 ||
        thumbnailInfo.height > 640 ||
        displayInfo.width > 2000 ||
        displayInfo.height > 2000
      )
        return { error: "variant" } as const;
      if (
        input.deviceCapturedAt &&
        !Number.isFinite(Date.parse(input.deviceCapturedAt))
      )
        return { error: "timestamp" } as const;
      let correctionRevision = 1;
      if (input.priorEvidenceId) {
        const prior = await db
          .prepare(
            "SELECT correction_revision AS revision FROM evidence_items WHERE organization_id=? AND cleaning_job_id=? AND id=? AND stage=? AND ((job_item_id IS NULL AND ? IS NULL) OR job_item_id=?)",
          )
          .bind(
            a.organizationId,
            jobId,
            input.priorEvidenceId,
            input.stage,
            input.jobItemId ?? null,
            input.jobItemId ?? null,
          )
          .first<{ revision: number }>();
        if (!prior) return { error: "scope" } as const;
        correctionRevision = Number(prior.revision) + 1;
      }
      const id = crypto.randomUUID();
      const keys = {
        original: objectKey("original"),
        thumbnail: objectKey("thumbnail"),
        display: objectKey("display"),
      };
      const digests = await Promise.all(buffers.map(sha256));
      const now = new Date().toISOString();
      job = await authorizedJob(a, jobId);
      if (!job) return { error: "scope" } as const;
      if (job.status !== "in_progress") return { error: "closed" } as const;
      try {
        await Promise.all([
          storage.put(keys.original, buffers[0], originalInfo.mediaType),
          storage.put(keys.thumbnail, buffers[1], thumbnailInfo.mediaType),
          storage.put(keys.display, buffers[2], displayInfo.mediaType),
        ]);
        await db.batch([
          db
            .prepare(
              "INSERT INTO evidence_items SELECT ?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,? WHERE EXISTS (SELECT 1 FROM cleaner_profiles cp JOIN cleaner_location_access cla ON cla.organization_id=cp.organization_id AND cla.user_id=cp.user_id WHERE cp.organization_id=? AND cp.user_id=? AND cp.active=1 AND cla.location_id=? AND cla.revoked_at IS NULL)",
            )
            .bind(
              id,
              a.organizationId,
              job.locationId,
              job.unitId,
              jobId,
              item?.id ?? null,
              item?.inventoryId ?? null,
              input.stage,
              a.userId,
              keys.original,
              originalInfo.mediaType,
              input.original.size,
              originalInfo.width,
              originalInfo.height,
              digests[0],
              "ready",
              now,
              input.deviceCapturedAt ?? null,
              input.captureOffset ?? null,
              input.priorEvidenceId ?? null,
              correctionRevision,
              a.organizationId,
              a.userId,
              job.locationId,
            ),
          ...(["thumbnail", "display"] as const).map((variant, index) => {
            const info = variant === "thumbnail" ? thumbnailInfo : displayInfo;
            const file =
              variant === "thumbnail" ? input.thumbnail : input.display;
            return db
              .prepare(
                "INSERT INTO evidence_variants VALUES (?,?,?,?,?,?,?,?,?,?,?)",
              )
              .bind(
                crypto.randomUUID(),
                a.organizationId,
                id,
                variant,
                keys[variant],
                info.mediaType,
                file.size,
                info.width,
                info.height,
                digests[index + 1],
                now,
              );
          }),
          db
            .prepare("INSERT INTO evidence_idempotency VALUES (?,?,?,?,?)")
            .bind(a.organizationId, a.userId, key, id, now),
          db
            .prepare("INSERT INTO evidence_audit_events VALUES (?,?,?,?,?,?,?)")
            .bind(
              crypto.randomUUID(),
              a.organizationId,
              id,
              a.userId,
              "evidence.received",
              JSON.stringify({
                stage: input.stage,
                jobItemId: item?.id ?? null,
              }),
              now,
            ),
        ]);
      } catch (error) {
        await Promise.all(
          Object.values(keys).map((value) => storage.delete(value)),
        );
        throw error;
      }
      return { id, replayed: false } as const;
    },
    async deliver(
      a: Access,
      jobId: string,
      evidenceId: string,
      variant: "thumbnail" | "display" | "original",
    ) {
      const record = await evidence(a, jobId, evidenceId);
      if (!record || (variant === "original" && !managers.has(a.role)))
        return null;
      let key = record.originalKey;
      if (variant !== "original") {
        const selected = await db
          .prepare(
            "SELECT private_object_key AS objectKey FROM evidence_variants WHERE organization_id=? AND evidence_id=? AND variant=?",
          )
          .bind(a.organizationId, evidenceId, variant)
          .first<{ objectKey: string }>();
        if (!selected) return null;
        key = selected.objectKey;
      }
      const object = await storage.get(key);
      if (!object) return null;
      await db
        .prepare("INSERT INTO evidence_audit_events VALUES (?,?,?,?,?,?,?)")
        .bind(
          crypto.randomUUID(),
          a.organizationId,
          evidenceId,
          a.userId,
          `evidence.viewed.${variant}`,
          null,
          new Date().toISOString(),
        )
        .run();
      return object;
    },
  };
}
