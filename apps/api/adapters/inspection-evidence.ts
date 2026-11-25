import type { PrivateStorage } from "../../../packages/application/ports";
import {
  inspectImage,
  MAX_ORIGINAL_BYTES,
  MAX_VARIANT_BYTES,
  sha256,
} from "../evidence";
import type { StayAccess } from "./stays";

type Upload = {
  observationId: string;
  deviceCapturedAt?: string;
  captureOffset?: string;
  original: File;
  thumbnail: File;
  display: File;
};
const objectKey = (kind: string) =>
  `stay-inspection/${kind}/${crypto.randomUUID().replaceAll("-", "")}`;

export function d1InspectionEvidence(db: D1Database, storage: PrivateStorage) {
  async function authorized(
    access: StayAccess,
    stayId: string,
    inspectionId: string,
  ) {
    const row = await db
      .prepare(
        "SELECT i.id,i.status,i.location_id AS locationId FROM stay_inspections i WHERE i.organization_id=? AND i.stay_id=? AND i.id=?",
      )
      .bind(access.organizationId, stayId, inspectionId)
      .first<{ id: string; status: string; locationId: string }>();
    if (!row) return null;
    if (
      access.role === "manager" &&
      access.locationIds !== null &&
      !access.locationIds.includes(row.locationId)
    )
      return null;
    return row;
  }
  return {
    async upload(
      access: StayAccess,
      stayId: string,
      inspectionId: string,
      input: Upload,
      key: string,
    ) {
      const replay = await db
        .prepare(
          "SELECT resource_id AS id FROM stay_inspection_idempotency WHERE organization_id=? AND actor_id=? AND operation='inspection.evidence' AND idempotency_key=?",
        )
        .bind(access.organizationId, access.userId, key)
        .first<{ id: string }>();
      if (replay) return { id: replay.id, replayed: true } as const;
      const inspection = await authorized(access, stayId, inspectionId);
      if (!inspection || inspection.status !== "draft")
        return { error: "closed" } as const;
      const observation = await db
        .prepare(
          "SELECT o.id,i.inventory_id AS inventoryId FROM stay_inspection_observations o JOIN stay_inspection_items i ON i.organization_id=o.organization_id AND i.id=o.inspection_item_id WHERE o.organization_id=? AND o.inspection_id=? AND o.id=? AND o.is_current=1",
        )
        .bind(access.organizationId, inspectionId, input.observationId)
        .first<{ id: string; inventoryId: string }>();
      if (!observation) return { error: "scope" } as const;
      const count = await db
        .prepare(
          "SELECT COUNT(*) AS total FROM stay_inspection_evidence WHERE organization_id=? AND observation_id=?",
        )
        .bind(access.organizationId, observation.id)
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
      const id = crypto.randomUUID();
      const keys = {
        original: objectKey("original"),
        thumbnail: objectKey("thumbnail"),
        display: objectKey("display"),
      };
      const digests = await Promise.all(buffers.map(sha256));
      const time = new Date().toISOString();
      try {
        await Promise.all([
          storage.put(keys.original, buffers[0], originalInfo.mediaType),
          storage.put(keys.thumbnail, buffers[1], thumbnailInfo.mediaType),
          storage.put(keys.display, buffers[2], displayInfo.mediaType),
        ]);
        await db.batch([
          db
            .prepare(
              "INSERT INTO stay_inspection_evidence VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
            )
            .bind(
              id,
              access.organizationId,
              inspectionId,
              observation.id,
              observation.inventoryId,
              access.userId,
              keys.original,
              originalInfo.mediaType,
              input.original.size,
              originalInfo.width,
              originalInfo.height,
              digests[0],
              time,
              input.deviceCapturedAt ?? null,
              input.captureOffset ?? null,
            ),
          ...(["thumbnail", "display"] as const).map((variant, index) => {
            const info = variant === "thumbnail" ? thumbnailInfo : displayInfo;
            const file =
              variant === "thumbnail" ? input.thumbnail : input.display;
            return db
              .prepare(
                "INSERT INTO stay_inspection_evidence_variants VALUES (?,?,?,?,?,?,?,?,?,?,?)",
              )
              .bind(
                crypto.randomUUID(),
                access.organizationId,
                id,
                variant,
                keys[variant],
                info.mediaType,
                file.size,
                info.width,
                info.height,
                digests[index + 1],
                time,
              );
          }),
          db
            .prepare(
              "INSERT INTO stay_inspection_idempotency VALUES (?,?,'inspection.evidence',?,?,?)",
            )
            .bind(access.organizationId, access.userId, key, id, time),
          db
            .prepare(
              "INSERT INTO stay_inspection_events VALUES (?,?,?,?,?,?,?)",
            )
            .bind(
              crypto.randomUUID(),
              access.organizationId,
              inspectionId,
              access.userId,
              "evidence.received",
              observation.id,
              time,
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
      access: StayAccess,
      stayId: string,
      inspectionId: string,
      evidenceId: string,
      variant: "thumbnail" | "display" | "original",
    ) {
      if (!(await authorized(access, stayId, inspectionId))) return null;
      const evidence = await db
        .prepare(
          "SELECT original_object_key AS originalKey FROM stay_inspection_evidence WHERE organization_id=? AND inspection_id=? AND id=?",
        )
        .bind(access.organizationId, inspectionId, evidenceId)
        .first<{ originalKey: string }>();
      if (!evidence) return null;
      let key = evidence.originalKey;
      if (variant !== "original") {
        const selected = await db
          .prepare(
            "SELECT private_object_key AS objectKey FROM stay_inspection_evidence_variants WHERE organization_id=? AND evidence_id=? AND variant=?",
          )
          .bind(access.organizationId, evidenceId, variant)
          .first<{ objectKey: string }>();
        if (!selected) return null;
        key = selected.objectKey;
      }
      return storage.get(key);
    },
  };
}
