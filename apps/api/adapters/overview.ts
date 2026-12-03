import type {
  OperationalOverviewRepository,
  OverviewAccess,
  OverviewAction,
  OverviewFilter,
  OverviewLocation,
} from "../overview";

type CountRow = {
  activeApartments: number;
  inventoryRecords: number;
  cleaningAwaitingApproval: number;
  cleaningCorrections: number;
  preCheckinInspections: number;
  postCheckoutInspections: number;
  openDiscrepancies: number;
  maintenanceOpen: number;
  maintenanceAwaitingVerification: number;
};

type ActionRow = Omit<OverviewAction, "kind" | "priority" | "target"> & {
  kind: OverviewAction["kind"];
  priority: number;
  target: OverviewAction["target"];
};

function scopeClause(
  access: OverviewAccess,
  filter: OverviewFilter,
  alias: string,
) {
  const permitted = filter.locationId
    ? [filter.locationId]
    : access.locationIds;
  if (permitted === null) return { sql: "", values: [] as string[] };
  if (!permitted.length) return { sql: " AND 0=1", values: [] as string[] };
  return {
    sql: ` AND ${alias}.location_id IN (${permitted.map(() => "?").join(",")})`,
    values: permitted,
  };
}

export function d1OperationalOverview(
  db: D1Database,
): OperationalOverviewRepository {
  return {
    async access(userId, organizationId) {
      const member = await db
        .prepare(
          "SELECT m.role, ms.scope FROM memberships m LEFT JOIN membership_scopes ms ON ms.organization_id=m.organization_id AND ms.user_id=m.user_id WHERE m.organization_id=? AND m.user_id=?",
        )
        .bind(organizationId, userId)
        .first<{ role: string; scope: string | null }>();
      if (!member || !["owner", "admin", "manager"].includes(member.role))
        return null;
      if (member.role !== "manager" || member.scope === "company")
        return {
          organizationId,
          userId,
          role: member.role as OverviewAccess["role"],
          locationIds: null,
        };
      if (member.scope !== "location") return null;
      const assigned = await db
        .prepare(
          "SELECT location_id AS id FROM location_assignments WHERE organization_id=? AND user_id=? ORDER BY location_id",
        )
        .bind(organizationId, userId)
        .all<{ id: string }>();
      return {
        organizationId,
        userId,
        role: "manager",
        locationIds: assigned.results.map((row) => row.id),
      };
    },

    async load(access, filter) {
      if (
        filter.locationId &&
        access.locationIds !== null &&
        !access.locationIds.includes(filter.locationId)
      )
        return null;

      const permittedLocations = filter.locationId
        ? [filter.locationId]
        : access.locationIds;
      const locationScope =
        permittedLocations === null
          ? { sql: "", values: [] as string[] }
          : permittedLocations.length
            ? {
                sql: ` AND l.id IN (${permittedLocations.map(() => "?").join(",")})`,
                values: permittedLocations,
              }
            : { sql: " AND 0=1", values: [] as string[] };
      const unitScope = scopeClause(access, filter, "u");
      const inventoryScope = scopeClause(access, filter, "p");
      const cleaningScope = scopeClause(access, filter, "j");
      const stayScope = scopeClause(access, filter, "s");
      const discrepancyScope = scopeClause(access, filter, "s");
      const maintenanceScope = scopeClause(access, filter, "j");

      const [
        locations,
        apartments,
        inventory,
        cleaning,
        stays,
        discrepancies,
        maintenance,
      ] = await Promise.all([
        db
          .prepare(
            `SELECT l.id,l.name FROM locations l WHERE l.organization_id=? AND l.status='active'${locationScope.sql} ORDER BY l.name LIMIT 100`,
          )
          .bind(access.organizationId, ...locationScope.values)
          .all<OverviewLocation>(),
        db
          .prepare(
            `SELECT COUNT(*) AS count FROM units u WHERE u.organization_id=? AND u.status='active'${unitScope.sql}`,
          )
          .bind(access.organizationId, ...unitScope.values)
          .first<{ count: number }>(),
        db
          .prepare(
            `SELECT COUNT(DISTINCT r.id) AS count FROM inventory_records r JOIN inventory_placements p ON p.organization_id=r.organization_id AND p.inventory_id=r.id WHERE r.organization_id=? AND r.status='active'${inventoryScope.sql}`,
          )
          .bind(access.organizationId, ...inventoryScope.values)
          .first<{ count: number }>(),
        db
          .prepare(
            `SELECT SUM(CASE WHEN j.status='submitted' THEN 1 ELSE 0 END) AS awaiting, SUM(CASE WHEN j.status='correction_requested' THEN 1 ELSE 0 END) AS corrections FROM cleaning_jobs j WHERE j.organization_id=?${cleaningScope.sql}`,
          )
          .bind(access.organizationId, ...cleaningScope.values)
          .first<{ awaiting: number | null; corrections: number | null }>(),
        db
          .prepare(
            `SELECT SUM(CASE WHEN s.status='scheduled' AND NOT EXISTS (SELECT 1 FROM stay_inspections i WHERE i.organization_id=s.organization_id AND i.stay_id=s.id AND i.phase='pre_checkin' AND i.status='submitted') THEN 1 ELSE 0 END) AS pre, SUM(CASE WHEN s.status='checked_out' AND NOT EXISTS (SELECT 1 FROM stay_inspections i WHERE i.organization_id=s.organization_id AND i.stay_id=s.id AND i.phase='post_checkout' AND i.status='submitted') THEN 1 ELSE 0 END) AS post FROM guest_stays s WHERE s.organization_id=?${stayScope.sql}`,
          )
          .bind(access.organizationId, ...stayScope.values)
          .first<{ pre: number | null; post: number | null }>(),
        db
          .prepare(
            `SELECT COUNT(*) AS count FROM condition_discrepancies d JOIN guest_stays s ON s.organization_id=d.organization_id AND s.id=d.stay_id WHERE d.organization_id=? AND d.status<>'resolved'${discrepancyScope.sql}`,
          )
          .bind(access.organizationId, ...discrepancyScope.values)
          .first<{ count: number }>(),
        db
          .prepare(
            `SELECT SUM(CASE WHEN j.status IN ('reported','assigned','in_progress','correction_required') THEN 1 ELSE 0 END) AS open, SUM(CASE WHEN j.status='submitted' THEN 1 ELSE 0 END) AS review FROM maintenance_jobs j WHERE j.organization_id=?${maintenanceScope.sql}`,
          )
          .bind(access.organizationId, ...maintenanceScope.values)
          .first<{ open: number | null; review: number | null }>(),
      ]);

      const counts: CountRow = {
        activeApartments: Number(apartments?.count ?? 0),
        inventoryRecords: Number(inventory?.count ?? 0),
        cleaningAwaitingApproval: Number(cleaning?.awaiting ?? 0),
        cleaningCorrections: Number(cleaning?.corrections ?? 0),
        preCheckinInspections: Number(stays?.pre ?? 0),
        postCheckoutInspections: Number(stays?.post ?? 0),
        openDiscrepancies: Number(discrepancies?.count ?? 0),
        maintenanceOpen: Number(maintenance?.open ?? 0),
        maintenanceAwaitingVerification: Number(maintenance?.review ?? 0),
      };

      const actionQueries = [
        db
          .prepare(
            `SELECT j.id,'cleaning_review' AS kind,1 AS priority,'Cleaning submission awaiting review' AS title,COALESCE(cu.name,'Assigned cleaner') AS detail,j.location_id AS locationId,l.name AS locationName,u.name AS unitName,j.submitted_at AS dueAt,'cleaning' AS target FROM cleaning_jobs j JOIN locations l ON l.organization_id=j.organization_id AND l.id=j.location_id JOIN units u ON u.organization_id=j.organization_id AND u.id=j.unit_id LEFT JOIN user cu ON cu.id=j.assigned_cleaner_id WHERE j.organization_id=? AND j.status='submitted'${cleaningScope.sql} ORDER BY j.submitted_at LIMIT 20`,
          )
          .bind(access.organizationId, ...cleaningScope.values)
          .all<ActionRow>(),
        db
          .prepare(
            `SELECT j.id,'cleaning_correction' AS kind,2 AS priority,'Cleaning correction required' AS title,'Cleaner response required' AS detail,j.location_id AS locationId,l.name AS locationName,u.name AS unitName,j.updated_at AS dueAt,'cleaning' AS target FROM cleaning_jobs j JOIN locations l ON l.organization_id=j.organization_id AND l.id=j.location_id JOIN units u ON u.organization_id=j.organization_id AND u.id=j.unit_id WHERE j.organization_id=? AND j.status='correction_requested'${cleaningScope.sql} ORDER BY j.updated_at LIMIT 20`,
          )
          .bind(access.organizationId, ...cleaningScope.values)
          .all<ActionRow>(),
        db
          .prepare(
            `SELECT s.id,'pre_checkin' AS kind,3 AS priority,'Pre-check-in inspection required' AS title,'Prepare the apartment arrival baseline' AS detail,s.location_id AS locationId,l.name AS locationName,u.name AS unitName,s.expected_arrival_at AS dueAt,'stays' AS target FROM guest_stays s JOIN locations l ON l.organization_id=s.organization_id AND l.id=s.location_id JOIN units u ON u.organization_id=s.organization_id AND u.id=s.unit_id WHERE s.organization_id=? AND s.status='scheduled' AND NOT EXISTS (SELECT 1 FROM stay_inspections i WHERE i.organization_id=s.organization_id AND i.stay_id=s.id AND i.phase='pre_checkin' AND i.status='submitted')${stayScope.sql} ORDER BY s.expected_arrival_at LIMIT 20`,
          )
          .bind(access.organizationId, ...stayScope.values)
          .all<ActionRow>(),
        db
          .prepare(
            `SELECT s.id,'post_checkout' AS kind,2 AS priority,'Post-checkout inspection required' AS title,'Checkout inspection is incomplete' AS detail,s.location_id AS locationId,l.name AS locationName,u.name AS unitName,s.expected_checkout_at AS dueAt,'stays' AS target FROM guest_stays s JOIN locations l ON l.organization_id=s.organization_id AND l.id=s.location_id JOIN units u ON u.organization_id=s.organization_id AND u.id=s.unit_id WHERE s.organization_id=? AND s.status='checked_out' AND NOT EXISTS (SELECT 1 FROM stay_inspections i WHERE i.organization_id=s.organization_id AND i.stay_id=s.id AND i.phase='post_checkout' AND i.status='submitted')${stayScope.sql} ORDER BY s.expected_checkout_at LIMIT 20`,
          )
          .bind(access.organizationId, ...stayScope.values)
          .all<ActionRow>(),
        db
          .prepare(
            `SELECT d.id,'discrepancy' AS kind,1 AS priority,'Open discrepancy requires review' AS title,d.kind AS detail,s.location_id AS locationId,l.name AS locationName,u.name AS unitName,d.updated_at AS dueAt,'stays' AS target FROM condition_discrepancies d JOIN guest_stays s ON s.organization_id=d.organization_id AND s.id=d.stay_id JOIN locations l ON l.organization_id=s.organization_id AND l.id=s.location_id JOIN units u ON u.organization_id=s.organization_id AND u.id=s.unit_id WHERE d.organization_id=? AND d.status<>'resolved'${discrepancyScope.sql} ORDER BY d.updated_at LIMIT 20`,
          )
          .bind(access.organizationId, ...discrepancyScope.values)
          .all<ActionRow>(),
        db
          .prepare(
            `SELECT j.id,'maintenance_review' AS kind,1 AS priority,'Repair awaiting independent verification' AS title,r.name AS detail,j.location_id AS locationId,l.name AS locationName,r.name AS unitName,j.submitted_at AS dueAt,'maintenance' AS target FROM maintenance_jobs j JOIN inventory_records r ON r.organization_id=j.organization_id AND r.id=j.inventory_id JOIN locations l ON l.organization_id=j.organization_id AND l.id=j.location_id WHERE j.organization_id=? AND j.status='submitted'${maintenanceScope.sql} ORDER BY j.submitted_at LIMIT 20`,
          )
          .bind(access.organizationId, ...maintenanceScope.values)
          .all<ActionRow>(),
        db
          .prepare(
            `SELECT j.id,'maintenance_open' AS kind,2 AS priority,'Maintenance issue needs action' AS title,r.name AS detail,j.location_id AS locationId,l.name AS locationName,r.name AS unitName,j.updated_at AS dueAt,'maintenance' AS target FROM maintenance_jobs j JOIN inventory_records r ON r.organization_id=j.organization_id AND r.id=j.inventory_id JOIN locations l ON l.organization_id=j.organization_id AND l.id=j.location_id WHERE j.organization_id=? AND j.status IN ('reported','correction_required')${maintenanceScope.sql} ORDER BY CASE j.priority WHEN 'urgent' THEN 1 WHEN 'high' THEN 2 ELSE 3 END,j.updated_at LIMIT 20`,
          )
          .bind(access.organizationId, ...maintenanceScope.values)
          .all<ActionRow>(),
      ];
      const actionResults = await Promise.all(actionQueries);
      const actions = actionResults
        .flatMap((result) => result.results)
        .sort(
          (left, right) =>
            left.priority - right.priority ||
            String(left.dueAt ?? "").localeCompare(String(right.dueAt ?? "")),
        )
        .slice(0, 50);

      return {
        generatedAt: new Date().toISOString(),
        filter,
        locations: locations.results,
        counts,
        actions,
      };
    },
  };
}
