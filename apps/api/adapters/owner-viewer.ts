import type { PrivateStorage } from "../../../packages/application/ports";
import type {
  OwnerViewerAccess,
  OwnerViewerGrantInput,
  OwnerViewerManagerAccess,
} from "../owner-viewer";

type Row = Record<string, string | number | null>;

function placeholders(values: readonly unknown[]) {
  return values.map(() => "?").join(",");
}

export function d1OwnerViewer(db: D1Database, storage: PrivateStorage) {
  async function viewerAccess(
    userId: string,
    organizationId: string,
  ): Promise<OwnerViewerAccess | null> {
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
      unitIds: grants.results.map((row) => row.id),
    };
  }

  async function managerAccess(
    userId: string,
    organizationId: string,
  ): Promise<OwnerViewerManagerAccess | null> {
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
        role: member.role as OwnerViewerManagerAccess["role"],
        locationIds: null,
      };
    if (member.scope !== "location") return null;
    const rows = await db
      .prepare(
        "SELECT location_id AS id FROM location_assignments WHERE organization_id=? AND user_id=? ORDER BY location_id",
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

  function unitScope(access: OwnerViewerAccess, alias = "u") {
    return {
      sql: `${alias}.id IN (${placeholders(access.unitIds)})`,
      values: access.unitIds,
    };
  }

  async function authorizedUnit(access: OwnerViewerAccess, unitId: string) {
    if (!access.unitIds.includes(unitId)) return null;
    return db
      .prepare(
        "SELECT u.id,u.name,u.description,u.apartment_type AS apartmentType,u.bedroom_count AS bedroomCount,u.bathroom_count AS bathroomCount,u.status,l.id AS locationId,l.name AS locationName,l.city,l.state,l.timezone,b.name AS buildingName FROM units u JOIN locations l ON l.organization_id=u.organization_id AND l.id=u.location_id LEFT JOIN buildings b ON b.organization_id=u.organization_id AND b.id=u.building_id WHERE u.organization_id=? AND u.id=?",
      )
      .bind(access.organizationId, unitId)
      .first<Row>();
  }

  return {
    viewerAccess,
    managerAccess,

    async listManageableUnits(access: OwnerViewerManagerAccess) {
      const location = access.locationIds;
      const clause =
        location === null
          ? ""
          : location.length
            ? ` AND u.location_id IN (${placeholders(location)})`
            : " AND 0=1";
      return (
        await db
          .prepare(
            `SELECT u.id,u.name,l.id AS locationId,l.name AS locationName,b.name AS buildingName FROM units u JOIN locations l ON l.organization_id=u.organization_id AND l.id=u.location_id LEFT JOIN buildings b ON b.organization_id=u.organization_id AND b.id=u.building_id WHERE u.organization_id=? AND u.status='active'${clause} ORDER BY l.name,u.name LIMIT 200`,
          )
          .bind(access.organizationId, ...(location ?? []))
          .all<Row>()
      ).results;
    },

    async listGrants(access: OwnerViewerManagerAccess) {
      const location = access.locationIds;
      const clause =
        location === null
          ? ""
          : location.length
            ? ` AND u.location_id IN (${placeholders(location)})`
            : " AND 0=1";
      return (
        await db
          .prepare(
            `SELECT g.id,g.viewer_user_id AS viewerUserId,v.name AS viewerName,v.email,u.id AS unitId,u.name AS unitName,l.name AS locationName,g.granted_at AS grantedAt,gb.name AS grantedByName FROM owner_viewer_grants g JOIN user v ON v.id=g.viewer_user_id JOIN user gb ON gb.id=g.granted_by JOIN units u ON u.organization_id=g.organization_id AND u.id=g.unit_id JOIN locations l ON l.organization_id=u.organization_id AND l.id=u.location_id WHERE g.organization_id=? AND g.revoked_at IS NULL${clause} ORDER BY v.name,l.name,u.name LIMIT 300`,
          )
          .bind(access.organizationId, ...(location ?? []))
          .all<Row>()
      ).results;
    },

    async grant(
      access: OwnerViewerManagerAccess,
      input: OwnerViewerGrantInput,
    ) {
      const unitIds = [...new Set(input.unitIds)];
      const viewer = await db
        .prepare(
          "SELECT u.id,u.name FROM user u WHERE lower(u.email)=lower(?) AND u.emailVerified=1 AND NOT EXISTS (SELECT 1 FROM memberships m WHERE m.organization_id=? AND m.user_id=u.id) AND NOT EXISTS (SELECT 1 FROM maintenance_workers w WHERE w.organization_id=? AND w.user_id=u.id AND w.active=1)",
        )
        .bind(input.email, access.organizationId, access.organizationId)
        .first<{ id: string; name: string }>();
      if (!viewer || viewer.id === access.userId) return null;
      const locations = access.locationIds;
      const clause =
        locations === null
          ? ""
          : locations.length
            ? ` AND location_id IN (${placeholders(locations)})`
            : " AND 0=1";
      const units = await db
        .prepare(
          `SELECT id FROM units WHERE organization_id=? AND status='active' AND id IN (${placeholders(unitIds)})${clause}`,
        )
        .bind(access.organizationId, ...unitIds, ...(locations ?? []))
        .all<{ id: string }>();
      if (units.results.length !== unitIds.length) return null;
      const active = await db
        .prepare(
          `SELECT unit_id AS id FROM owner_viewer_grants WHERE organization_id=? AND viewer_user_id=? AND revoked_at IS NULL AND unit_id IN (${placeholders(unitIds)})`,
        )
        .bind(access.organizationId, viewer.id, ...unitIds)
        .all<{ id: string }>();
      if (active.results.length) return null;
      const now = new Date().toISOString();
      const ids = unitIds.map(() => crypto.randomUUID());
      await db.batch(
        ids.flatMap((id, index) => [
          db
            .prepare(
              "INSERT INTO owner_viewer_grants (id,organization_id,viewer_user_id,unit_id,granted_by,granted_at) VALUES (?,?,?,?,?,?)",
            )
            .bind(
              id,
              access.organizationId,
              viewer.id,
              unitIds[index],
              access.userId,
              now,
            ),
          db
            .prepare(
              "INSERT INTO owner_viewer_grant_events VALUES (?,?,?,?, 'granted',?)",
            )
            .bind(
              crypto.randomUUID(),
              access.organizationId,
              id,
              access.userId,
              now,
            ),
        ]),
      );
      return { viewerId: viewer.id, viewerName: viewer.name, grantIds: ids };
    },

    async revoke(access: OwnerViewerManagerAccess, grantId: string) {
      const row = await db
        .prepare(
          "SELECT g.id,u.location_id AS locationId FROM owner_viewer_grants g JOIN units u ON u.organization_id=g.organization_id AND u.id=g.unit_id WHERE g.organization_id=? AND g.id=? AND g.revoked_at IS NULL",
        )
        .bind(access.organizationId, grantId)
        .first<{ id: string; locationId: string }>();
      if (
        !row ||
        (access.locationIds !== null &&
          !access.locationIds.includes(row.locationId))
      )
        return false;
      const now = new Date().toISOString();
      const update = await db
        .prepare(
          "UPDATE owner_viewer_grants SET revoked_by=?,revoked_at=? WHERE organization_id=? AND id=? AND revoked_at IS NULL",
        )
        .bind(access.userId, now, access.organizationId, grantId)
        .run();
      if (!update.meta.changes) return false;
      await db
        .prepare(
          "INSERT INTO owner_viewer_grant_events VALUES (?,?,?,?, 'revoked',?)",
        )
        .bind(
          crypto.randomUUID(),
          access.organizationId,
          grantId,
          access.userId,
          now,
        )
        .run();
      return true;
    },

    async dashboard(access: OwnerViewerAccess) {
      const units = unitScope(access);
      const ids = access.unitIds;
      const inventoryPredicate = `(p.unit_id IN (${placeholders(ids)}) OR p.room_id IN (SELECT id FROM rooms WHERE organization_id=? AND unit_id IN (${placeholders(ids)})) OR (r.kind='facility' AND EXISTS (SELECT 1 FROM facility_service_links f LEFT JOIN units su ON su.organization_id=f.organization_id AND su.id IN (${placeholders(ids)}) WHERE f.organization_id=r.organization_id AND f.facility_id=r.id AND (f.unit_id=su.id OR (f.building_id IS NOT NULL AND f.building_id=su.building_id)))))`;
      const [
        properties,
        inventory,
        cleaning,
        latestCleaning,
        stays,
        discrepancies,
        maintenance,
        activity,
      ] = await Promise.all([
        db
          .prepare(
            `SELECT u.id,u.name,l.name AS locationName,l.city,l.state,b.name AS buildingName FROM units u JOIN locations l ON l.organization_id=u.organization_id AND l.id=u.location_id LEFT JOIN buildings b ON b.organization_id=u.organization_id AND b.id=u.building_id WHERE u.organization_id=? AND ${units.sql} ORDER BY l.name,u.name LIMIT 100`,
          )
          .bind(access.organizationId, ...units.values)
          .all<Row>(),
        db
          .prepare(
            `SELECT COUNT(DISTINCT r.id) AS count FROM inventory_records r JOIN inventory_placements p ON p.organization_id=r.organization_id AND p.inventory_id=r.id WHERE r.organization_id=? AND r.status='active' AND ${inventoryPredicate}`,
          )
          .bind(
            access.organizationId,
            ...ids,
            access.organizationId,
            ...ids,
            ...ids,
          )
          .first<{ count: number }>(),
        db
          .prepare(
            `SELECT SUM(CASE WHEN status IN ('scheduled','assigned','in_progress','submitted','correction_requested') THEN 1 ELSE 0 END) AS active,SUM(CASE WHEN status='submitted' THEN 1 ELSE 0 END) AS awaitingApproval FROM cleaning_jobs WHERE organization_id=? AND unit_id IN (${placeholders(ids)})`,
          )
          .bind(access.organizationId, ...ids)
          .first<Row>(),
        db
          .prepare(
            `SELECT j.id,j.unit_id AS unitId,u.name AS unitName,j.status,j.review_decision_at AS completedAt FROM cleaning_jobs j JOIN units u ON u.organization_id=j.organization_id AND u.id=j.unit_id WHERE j.organization_id=? AND j.unit_id IN (${placeholders(ids)}) AND j.status IN ('reviewed','closed') ORDER BY COALESCE(j.review_decision_at,j.updated_at) DESC LIMIT 1`,
          )
          .bind(access.organizationId, ...ids)
          .first<Row>(),
        db
          .prepare(
            `SELECT SUM(CASE WHEN s.status='scheduled' AND NOT EXISTS (SELECT 1 FROM stay_inspections i WHERE i.organization_id=s.organization_id AND i.stay_id=s.id AND i.phase='pre_checkin' AND i.status='submitted') THEN 1 ELSE 0 END) AS pendingPre,SUM(CASE WHEN s.status='checked_out' AND NOT EXISTS (SELECT 1 FROM stay_inspections i WHERE i.organization_id=s.organization_id AND i.stay_id=s.id AND i.phase='post_checkout' AND i.status='submitted') THEN 1 ELSE 0 END) AS pendingPost FROM guest_stays s WHERE s.organization_id=? AND s.unit_id IN (${placeholders(ids)})`,
          )
          .bind(access.organizationId, ...ids)
          .first<Row>(),
        db
          .prepare(
            `SELECT SUM(CASE WHEN d.status<>'resolved' THEN 1 ELSE 0 END) AS open,SUM(CASE WHEN d.status='resolved' THEN 1 ELSE 0 END) AS resolved FROM condition_discrepancies d JOIN guest_stays s ON s.organization_id=d.organization_id AND s.id=d.stay_id WHERE d.organization_id=? AND s.unit_id IN (${placeholders(ids)})`,
          )
          .bind(access.organizationId, ...ids)
          .first<Row>(),
        db
          .prepare(
            `SELECT SUM(CASE WHEN j.status IN ('reported','assigned','in_progress','correction_required') THEN 1 ELSE 0 END) AS open,SUM(CASE WHEN j.status='submitted' THEN 1 ELSE 0 END) AS awaitingVerification FROM maintenance_jobs j WHERE j.organization_id=? AND (j.inventory_id IN (SELECT p.inventory_id FROM inventory_placements p WHERE p.organization_id=j.organization_id AND (p.unit_id IN (${placeholders(ids)}) OR p.room_id IN (SELECT id FROM rooms WHERE organization_id=j.organization_id AND unit_id IN (${placeholders(ids)})))) OR j.inventory_id IN (SELECT f.facility_id FROM facility_service_links f LEFT JOIN units su ON su.organization_id=f.organization_id AND su.id IN (${placeholders(ids)}) WHERE f.organization_id=j.organization_id AND (f.unit_id=su.id OR (f.building_id IS NOT NULL AND f.building_id=su.building_id))))`,
          )
          .bind(access.organizationId, ...ids, ...ids, ...ids)
          .first<Row>(),
        db
          .prepare(
            `SELECT * FROM (SELECT e.event_type AS action,e.created_at AS occurredAt,u.name AS unitName,'cleaning' AS category FROM cleaning_job_events e JOIN cleaning_jobs j ON j.organization_id=e.organization_id AND j.id=e.job_id JOIN units u ON u.organization_id=j.organization_id AND u.id=j.unit_id WHERE e.organization_id=? AND j.unit_id IN (${placeholders(ids)}) UNION ALL SELECT e.action,e.created_at,u.name,'inspection' FROM stay_inspection_events e JOIN stay_inspections i ON i.organization_id=e.organization_id AND i.id=e.inspection_id JOIN units u ON u.organization_id=i.organization_id AND u.id=i.unit_id WHERE e.organization_id=? AND i.unit_id IN (${placeholders(ids)}) UNION ALL SELECT e.action,e.created_at,COALESCE(u.name,r.name),'maintenance' FROM maintenance_job_events e JOIN maintenance_jobs j ON j.organization_id=e.organization_id AND j.id=e.job_id JOIN inventory_records r ON r.organization_id=j.organization_id AND r.id=j.inventory_id LEFT JOIN inventory_placements p ON p.organization_id=r.organization_id AND p.inventory_id=r.id LEFT JOIN units u ON u.organization_id=p.organization_id AND u.id=p.unit_id WHERE e.organization_id=? AND (p.unit_id IN (${placeholders(ids)}) OR p.room_id IN (SELECT id FROM rooms WHERE organization_id=? AND unit_id IN (${placeholders(ids)}))) ) ORDER BY occurredAt DESC LIMIT 30`,
          )
          .bind(
            access.organizationId,
            ...ids,
            access.organizationId,
            ...ids,
            access.organizationId,
            ...ids,
            access.organizationId,
            ...ids,
          )
          .all<Row>(),
      ]);
      return {
        generatedAt: new Date().toISOString(),
        counts: {
          accessibleApartments: properties.results.length,
          inventoryRecords: Number(inventory?.count ?? 0),
          cleaningActive: Number(cleaning?.active ?? 0),
          cleaningAwaitingApproval: Number(cleaning?.awaitingApproval ?? 0),
          pendingGuestInspections:
            Number(stays?.pendingPre ?? 0) + Number(stays?.pendingPost ?? 0),
          openDiscrepancies: Number(discrepancies?.open ?? 0),
          outstandingMaintenance: Number(maintenance?.open ?? 0),
          repairsAwaitingVerification: Number(
            maintenance?.awaitingVerification ?? 0,
          ),
        },
        latestCompletedCleaning: latestCleaning ?? null,
        properties: properties.results,
        recentActivity: activity.results,
      };
    },

    async unit(access: OwnerViewerAccess, unitId: string) {
      const unit = await authorizedUnit(access, unitId);
      if (!unit) return null;
      const [
        inventory,
        cleaning,
        stays,
        discrepancies,
        maintenance,
        cleaningEvidence,
        stayEvidence,
      ] = await Promise.all([
        db
          .prepare(
            "SELECT DISTINCT r.id,r.kind,r.name,r.category,r.description,r.status,p.placement_note AS placementNote,COALESCE((SELECT o.condition FROM stay_inspection_observations o JOIN stay_inspection_items i ON i.organization_id=o.organization_id AND i.id=o.inspection_item_id JOIN stay_inspections si ON si.organization_id=i.organization_id AND si.id=i.inspection_id WHERE o.organization_id=r.organization_id AND i.inventory_id=r.id AND o.is_current=1 AND si.status='submitted' ORDER BY o.server_recorded_at DESC LIMIT 1),a.initial_condition,f.expected_condition,c.expected_condition) AS recordedCondition FROM inventory_records r LEFT JOIN inventory_placements p ON p.organization_id=r.organization_id AND p.inventory_id=r.id LEFT JOIN rooms rm ON rm.organization_id=p.organization_id AND rm.id=p.room_id LEFT JOIN inventory_asset_details a ON a.inventory_id=r.id LEFT JOIN inventory_fixture_details f ON f.inventory_id=r.id LEFT JOIN inventory_condition_details c ON c.inventory_id=r.id WHERE r.organization_id=? AND r.status<>'retired' AND (p.unit_id=? OR rm.unit_id=? OR (r.kind='facility' AND EXISTS (SELECT 1 FROM facility_service_links x LEFT JOIN units u ON u.organization_id=x.organization_id AND u.id=? WHERE x.organization_id=r.organization_id AND x.facility_id=r.id AND (x.unit_id=u.id OR (x.building_id IS NOT NULL AND x.building_id=u.building_id))))) ORDER BY r.kind,r.name LIMIT 300",
          )
          .bind(access.organizationId, unitId, unitId, unitId)
          .all<Row>(),
        db
          .prepare(
            "SELECT id,status,job_type AS jobType,scheduled_at AS scheduledAt,started_at AS startedAt,submitted_at AS submittedAt,review_decision_at AS reviewedAt FROM cleaning_jobs WHERE organization_id=? AND unit_id=? ORDER BY scheduled_at DESC LIMIT 50",
          )
          .bind(access.organizationId, unitId)
          .all<Row>(),
        db
          .prepare(
            "SELECT s.id,s.status,s.expected_arrival_at AS expectedArrivalAt,s.expected_checkout_at AS expectedCheckoutAt,pre.status AS preCheckinStatus,post.status AS postCheckoutStatus FROM guest_stays s LEFT JOIN stay_inspections pre ON pre.organization_id=s.organization_id AND pre.stay_id=s.id AND pre.phase='pre_checkin' LEFT JOIN stay_inspections post ON post.organization_id=s.organization_id AND post.stay_id=s.id AND post.phase='post_checkout' WHERE s.organization_id=? AND s.unit_id=? ORDER BY s.expected_arrival_at DESC LIMIT 50",
          )
          .bind(access.organizationId, unitId)
          .all<Row>(),
        db
          .prepare(
            "SELECT d.id,d.kind,d.earlier_condition AS earlierCondition,d.later_condition AS laterCondition,d.description,d.status,d.finding,d.created_at AS createdAt,d.resolved_at AS resolvedAt FROM condition_discrepancies d JOIN guest_stays s ON s.organization_id=d.organization_id AND s.id=d.stay_id WHERE d.organization_id=? AND s.unit_id=? ORDER BY d.updated_at DESC LIMIT 100",
          )
          .bind(access.organizationId, unitId)
          .all<Row>(),
        db
          .prepare(
            "SELECT DISTINCT j.id,j.status,j.priority,j.description,j.work_performed AS workPerformed,j.parts_replaced AS partsReplaced,j.functional_test_result AS functionalTestResult,j.completion_notes AS completionNotes,j.reported_at AS reportedAt,j.submitted_at AS submittedAt,j.reviewed_at AS reviewedAt,j.closed_at AS closedAt,r.id AS inventoryId,r.name AS inventoryName,r.kind AS inventoryKind FROM maintenance_jobs j JOIN inventory_records r ON r.organization_id=j.organization_id AND r.id=j.inventory_id LEFT JOIN inventory_placements p ON p.organization_id=r.organization_id AND p.inventory_id=r.id LEFT JOIN rooms rm ON rm.organization_id=p.organization_id AND rm.id=p.room_id WHERE j.organization_id=? AND (p.unit_id=? OR rm.unit_id=? OR (r.kind='facility' AND EXISTS (SELECT 1 FROM facility_service_links x LEFT JOIN units u ON u.organization_id=x.organization_id AND u.id=? WHERE x.organization_id=r.organization_id AND x.facility_id=r.id AND (x.unit_id=u.id OR (x.building_id IS NOT NULL AND x.building_id=u.building_id))))) ORDER BY j.reported_at DESC LIMIT 100",
          )
          .bind(access.organizationId, unitId, unitId, unitId)
          .all<Row>(),
        db
          .prepare(
            "SELECT e.id,e.cleaning_job_id AS parentId,e.stage,e.server_received_at AS receivedAt,'cleaning' AS source FROM evidence_items e JOIN cleaning_jobs j ON j.organization_id=e.organization_id AND j.id=e.cleaning_job_id WHERE e.organization_id=? AND e.unit_id=? AND e.processing_status='ready' AND j.status IN ('reviewed','closed') AND EXISTS (SELECT 1 FROM evidence_variants v WHERE v.organization_id=e.organization_id AND v.evidence_id=e.id AND v.variant='thumbnail') ORDER BY e.server_received_at DESC LIMIT 50",
          )
          .bind(access.organizationId, unitId)
          .all<Row>(),
        db
          .prepare(
            "SELECT e.id,i.id AS parentId,i.phase AS stage,e.server_received_at AS receivedAt,'stay' AS source FROM stay_inspection_evidence e JOIN stay_inspections i ON i.organization_id=e.organization_id AND i.id=e.inspection_id WHERE e.organization_id=? AND i.unit_id=? AND i.status='submitted' AND EXISTS (SELECT 1 FROM stay_inspection_evidence_variants v WHERE v.organization_id=e.organization_id AND v.evidence_id=e.id AND v.variant='thumbnail') ORDER BY e.server_received_at DESC LIMIT 50",
          )
          .bind(access.organizationId, unitId)
          .all<Row>(),
      ]);
      return {
        unit,
        inventory: inventory.results,
        cleaning: cleaning.results,
        stays: stays.results,
        discrepancies: discrepancies.results,
        maintenance: maintenance.results,
        evidence: [...cleaningEvidence.results, ...stayEvidence.results]
          .sort((a, b) =>
            String(b.receivedAt).localeCompare(String(a.receivedAt)),
          )
          .slice(0, 50),
      };
    },

    async evidence(
      access: OwnerViewerAccess,
      source: "cleaning" | "stay",
      evidenceId: string,
      variant: "thumbnail" | "display",
    ) {
      let record: { objectKey: string } | null = null;
      if (source === "cleaning") {
        record = await db
          .prepare(
            `SELECT v.private_object_key AS objectKey FROM evidence_items e JOIN evidence_variants v ON v.organization_id=e.organization_id AND v.evidence_id=e.id JOIN cleaning_jobs j ON j.organization_id=e.organization_id AND j.id=e.cleaning_job_id WHERE e.organization_id=? AND e.id=? AND v.variant=? AND j.status IN ('reviewed','closed') AND e.unit_id IN (${placeholders(access.unitIds)})`,
          )
          .bind(access.organizationId, evidenceId, variant, ...access.unitIds)
          .first<{ objectKey: string }>();
      } else {
        record = await db
          .prepare(
            `SELECT v.private_object_key AS objectKey FROM stay_inspection_evidence e JOIN stay_inspection_evidence_variants v ON v.organization_id=e.organization_id AND v.evidence_id=e.id JOIN stay_inspections i ON i.organization_id=e.organization_id AND i.id=e.inspection_id WHERE e.organization_id=? AND e.id=? AND v.variant=? AND i.status='submitted' AND i.unit_id IN (${placeholders(access.unitIds)})`,
          )
          .bind(access.organizationId, evidenceId, variant, ...access.unitIds)
          .first<{ objectKey: string }>();
      }
      if (!record) return null;
      return storage.get(record.objectKey);
    },
  };
}
