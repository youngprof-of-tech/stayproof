import type { InventoryCreateInput, InventoryRepository } from "../inventory";
import { locationAllowed, type Scope } from "../portfolio";

type Row = Record<string, string | number | null>;

export function d1Inventory(db: D1Database): InventoryRepository {
  async function placement(
    scope: Scope,
    input: InventoryCreateInput["placement"],
  ) {
    if (!locationAllowed(scope, input.locationId)) return null;
    if (input.type === "location") {
      const row = await db
        .prepare(
          "SELECT name FROM locations WHERE organization_id = ? AND id = ? AND status = 'active'",
        )
        .bind(scope.organizationId, input.locationId)
        .first<{ name: string }>();
      return row
        ? { label: row.name, columns: [null, null, null, null] }
        : null;
    }
    const queries = {
      building:
        "SELECT name FROM buildings WHERE organization_id = ? AND location_id = ? AND id = ? AND status = 'active'",
      unit: "SELECT name FROM units WHERE organization_id = ? AND location_id = ? AND id = ? AND status = 'active'",
      room: "SELECT r.name FROM rooms r JOIN units u ON u.organization_id = r.organization_id AND u.id = r.unit_id WHERE r.organization_id = ? AND u.location_id = ? AND r.id = ? AND r.status = 'active'",
      shared_area:
        "SELECT name FROM shared_areas WHERE organization_id = ? AND location_id = ? AND id = ? AND status = 'active'",
    } as const;
    const row = await db
      .prepare(queries[input.type])
      .bind(scope.organizationId, input.locationId, input.targetId)
      .first<{ name: string }>();
    if (!row) return null;
    return {
      label: row.name,
      columns: [
        input.type === "building" ? input.targetId : null,
        input.type === "unit" ? input.targetId : null,
        input.type === "room" ? input.targetId : null,
        input.type === "shared_area" ? input.targetId : null,
      ],
    };
  }

  async function replay(scope: Scope, operation: string, key: string) {
    return db
      .prepare(
        "SELECT resource_id AS id FROM inventory_idempotency WHERE organization_id = ? AND actor_id = ? AND operation = ? AND idempotency_key = ?",
      )
      .bind(scope.organizationId, scope.userId, operation, key)
      .first<{ id: string }>();
  }

  return {
    async list(scope, filters) {
      const conditions = ["r.organization_id = ?", "r.id > ?"];
      const bindings: unknown[] = [scope.organizationId, filters.cursor ?? ""];
      if (filters.kind) {
        conditions.push("r.kind = ?");
        bindings.push(filters.kind);
      }
      if (filters.status) {
        conditions.push("r.status = ?");
        bindings.push(filters.status);
      }
      if (filters.locationId) {
        conditions.push("p.location_id = ?");
        bindings.push(filters.locationId);
      }
      if (scope.locationIds !== null) {
        if (!scope.locationIds.length) conditions.push("0 = 1");
        else {
          conditions.push(
            `p.location_id IN (${scope.locationIds.map(() => "?").join(",")})`,
          );
          bindings.push(...scope.locationIds);
        }
      }
      bindings.push(filters.limit);
      return (
        await db
          .prepare(
            `SELECT r.id, r.kind, r.name, r.category, r.description, r.status, r.version,
        p.location_id AS locationId, l.name AS locationName,
        COALESCE(ro.name, u.name, b.name, sa.name, l.name) AS placementName,
        COALESCE(ad.quantity, fd.quantity, cd.expected_quantity, 1) AS quantity
        FROM inventory_records r JOIN inventory_placements p ON p.inventory_id = r.id
        JOIN locations l ON l.organization_id = r.organization_id AND l.id = p.location_id
        LEFT JOIN buildings b ON b.id = p.building_id
        LEFT JOIN units u ON u.id = p.unit_id
        LEFT JOIN rooms ro ON ro.id = p.room_id
        LEFT JOIN shared_areas sa ON sa.id = p.shared_area_id
        LEFT JOIN inventory_asset_details ad ON ad.inventory_id = r.id
        LEFT JOIN inventory_fixture_details fd ON fd.inventory_id = r.id
        LEFT JOIN inventory_consumable_details cd ON cd.inventory_id = r.id
        WHERE ${conditions.join(" AND ")} ORDER BY r.id LIMIT ?`,
          )
          .bind(...bindings)
          .all<Row>()
      ).results;
    },

    async detail(scope, inventoryId) {
      const allowed =
        scope.locationIds === null
          ? { sql: "", values: [] as string[] }
          : scope.locationIds.length
            ? {
                sql: ` AND p.location_id IN (${scope.locationIds.map(() => "?").join(",")})`,
                values: scope.locationIds,
              }
            : { sql: " AND 0 = 1", values: [] as string[] };
      const item = await db
        .prepare(
          `SELECT r.*, p.location_id AS locationId, p.building_id AS buildingId,
        p.unit_id AS unitId, p.room_id AS roomId, p.shared_area_id AS sharedAreaId, p.placement_note AS placementNote,
        l.name AS locationName, COALESCE(ro.name, u.name, b.name, sa.name, l.name) AS placementName,
        ad.brand, ad.model, ad.serial_number AS serialNumber, ad.internal_reference AS internalReference,
        ad.quantity, ad.initial_condition AS initialCondition, ad.acquisition_date AS acquisitionDate,
        ad.replacement_cost_minor AS replacementCostMinor, ad.currency,
        fd.expected_condition AS fixtureExpectedCondition, fd.quantity AS fixtureQuantity,
        cod.expected_condition AS expectedCondition, cd.unit_of_measure AS unitOfMeasure,
        cd.expected_quantity AS expectedQuantity, od.expected_state AS expectedState, od.instructions,
        fad.brand AS facilityBrand, fad.model AS facilityModel, fad.serial_number AS facilitySerialNumber,
        fad.expected_condition AS facilityExpectedCondition
        FROM inventory_records r JOIN inventory_placements p ON p.inventory_id = r.id
        JOIN locations l ON l.organization_id = r.organization_id AND l.id = p.location_id
        LEFT JOIN buildings b ON b.id = p.building_id LEFT JOIN units u ON u.id = p.unit_id
        LEFT JOIN rooms ro ON ro.id = p.room_id LEFT JOIN shared_areas sa ON sa.id = p.shared_area_id
        LEFT JOIN inventory_asset_details ad ON ad.inventory_id = r.id
        LEFT JOIN inventory_fixture_details fd ON fd.inventory_id = r.id
        LEFT JOIN inventory_condition_details cod ON cod.inventory_id = r.id
        LEFT JOIN inventory_consumable_details cd ON cd.inventory_id = r.id
        LEFT JOIN inventory_operational_check_details od ON od.inventory_id = r.id
        LEFT JOIN inventory_facility_details fad ON fad.inventory_id = r.id
        WHERE r.organization_id = ? AND r.id = ?${allowed.sql}`,
        )
        .bind(scope.organizationId, inventoryId, ...allowed.values)
        .first<Row>();
      if (!item) return null;
      const links =
        item.kind === "facility"
          ? (
              await db
                .prepare(
                  `SELECT f.id, f.location_id AS locationId,
        CASE WHEN f.unit_id IS NOT NULL THEN 'unit' WHEN f.building_id IS NOT NULL THEN 'building' ELSE 'shared_area' END AS targetType,
        COALESCE(u.name, b.name, sa.name) AS targetName, COALESCE(f.unit_id, f.building_id, f.shared_area_id) AS targetId
        FROM facility_service_links f LEFT JOIN units u ON u.id = f.unit_id LEFT JOIN buildings b ON b.id = f.building_id
        LEFT JOIN shared_areas sa ON sa.id = f.shared_area_id WHERE f.organization_id = ? AND f.facility_id = ? ORDER BY targetName`,
                )
                .bind(scope.organizationId, inventoryId)
                .all<Row>()
            ).results
          : [];
      return { ...item, serviceLinks: links };
    },

    async create(scope, input, idempotencyKey) {
      const operation = "inventory.create";
      const prior = await replay(scope, operation, idempotencyKey);
      if (prior) return { id: prior.id, replayed: true };
      const resolved = await placement(scope, input.placement);
      if (!resolved) throw new Error("Invalid placement");
      const inventoryId = crypto.randomUUID();
      const now = new Date().toISOString();
      const [buildingId, unitId, roomId, sharedAreaId] = resolved.columns;
      let detail: D1PreparedStatement;
      if (input.kind === "asset")
        detail = db
          .prepare(
            "INSERT INTO inventory_asset_details VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
          )
          .bind(
            inventoryId,
            input.brand ?? null,
            input.model ?? null,
            input.serialNumber ?? null,
            input.internalReference ?? null,
            input.quantity,
            input.initialCondition ?? null,
            input.acquisitionDate ?? null,
            input.replacementCostMinor ?? null,
            input.currency ?? null,
          );
      else if (input.kind === "fixture")
        detail = db
          .prepare("INSERT INTO inventory_fixture_details VALUES (?, ?, ?)")
          .bind(inventoryId, input.expectedCondition ?? null, input.quantity);
      else if (input.kind === "condition")
        detail = db
          .prepare("INSERT INTO inventory_condition_details VALUES (?, ?)")
          .bind(inventoryId, input.expectedCondition);
      else if (input.kind === "consumable")
        detail = db
          .prepare("INSERT INTO inventory_consumable_details VALUES (?, ?, ?)")
          .bind(inventoryId, input.unitOfMeasure, input.expectedQuantity);
      else if (input.kind === "operational_check")
        detail = db
          .prepare(
            "INSERT INTO inventory_operational_check_details VALUES (?, ?, ?)",
          )
          .bind(inventoryId, input.expectedState, input.instructions ?? null);
      else
        detail = db
          .prepare(
            "INSERT INTO inventory_facility_details VALUES (?, ?, ?, ?, ?)",
          )
          .bind(
            inventoryId,
            input.brand ?? null,
            input.model ?? null,
            input.serialNumber ?? null,
            input.expectedCondition ?? null,
          );
      await db.batch([
        db
          .prepare(
            "INSERT INTO inventory_records (id, organization_id, kind, name, category, description, created_by, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
          )
          .bind(
            inventoryId,
            scope.organizationId,
            input.kind,
            input.name,
            input.category,
            input.description ?? null,
            scope.userId,
            now,
            now,
          ),
        db
          .prepare(
            "INSERT INTO inventory_placements VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
          )
          .bind(
            inventoryId,
            scope.organizationId,
            input.placement.locationId,
            buildingId,
            unitId,
            roomId,
            sharedAreaId,
            input.placement.note ?? null,
            now,
            now,
          ),
        detail,
        db
          .prepare(
            "INSERT INTO inventory_idempotency VALUES (?, ?, ?, ?, ?, ?)",
          )
          .bind(
            scope.organizationId,
            scope.userId,
            operation,
            idempotencyKey,
            inventoryId,
            now,
          ),
        db
          .prepare(
            "INSERT INTO audit_events VALUES (?, ?, ?, 'inventory.created', ?)",
          )
          .bind(crypto.randomUUID(), scope.organizationId, scope.userId, now),
      ]);
      return { id: inventoryId, replayed: false };
    },

    async update(scope, inventoryId, input) {
      const allowed =
        scope.locationIds === null
          ? { sql: "", values: [] as string[] }
          : scope.locationIds.length
            ? {
                sql: ` AND p.location_id IN (${scope.locationIds.map(() => "?").join(",")})`,
                values: scope.locationIds,
              }
            : { sql: " AND 0 = 1", values: [] as string[] };
      const result = await db
        .prepare(
          `UPDATE inventory_records SET name = ?, category = ?, description = ?, status = ?, version = version + 1, updated_at = ?
        WHERE organization_id = ? AND id = ? AND version = ? AND EXISTS (SELECT 1 FROM inventory_placements p WHERE p.inventory_id = inventory_records.id${allowed.sql})`,
        )
        .bind(
          input.name,
          input.category,
          input.description ?? null,
          input.status,
          new Date().toISOString(),
          scope.organizationId,
          inventoryId,
          input.version,
          ...allowed.values,
        )
        .run();
      if (!result.meta.changes) return false;
      await db
        .prepare(
          "INSERT INTO audit_events VALUES (?, ?, ?, 'inventory.updated', ?)",
        )
        .bind(
          crypto.randomUUID(),
          scope.organizationId,
          scope.userId,
          new Date().toISOString(),
        )
        .run();
      return true;
    },

    async linkFacility(scope, facilityId, input, idempotencyKey) {
      const operation = `facility.service.${facilityId}`;
      const prior = await replay(scope, operation, idempotencyKey);
      if (prior) return { id: prior.id, replayed: true };
      const facility = await db
        .prepare(
          "SELECT p.location_id AS locationId FROM inventory_records r JOIN inventory_placements p ON p.inventory_id = r.id WHERE r.organization_id = ? AND r.id = ? AND r.kind = 'facility' AND r.status = 'active'",
        )
        .bind(scope.organizationId, facilityId)
        .first<{ locationId: string }>();
      if (!facility || !locationAllowed(scope, facility.locationId))
        throw new Error("Invalid facility");
      const queries = {
        building:
          "SELECT id FROM buildings WHERE organization_id = ? AND location_id = ? AND id = ? AND status = 'active'",
        unit: "SELECT id FROM units WHERE organization_id = ? AND location_id = ? AND id = ? AND status = 'active'",
        shared_area:
          "SELECT id FROM shared_areas WHERE organization_id = ? AND location_id = ? AND id = ? AND status = 'active'",
      } as const;
      const target = await db
        .prepare(queries[input.targetType])
        .bind(scope.organizationId, facility.locationId, input.targetId)
        .first();
      if (!target) throw new Error("Invalid service target");
      const linkId = crypto.randomUUID();
      const now = new Date().toISOString();
      await db.batch([
        db
          .prepare(
            "INSERT INTO facility_service_links (id, organization_id, facility_id, location_id, building_id, unit_id, shared_area_id, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
          )
          .bind(
            linkId,
            scope.organizationId,
            facilityId,
            facility.locationId,
            input.targetType === "building" ? input.targetId : null,
            input.targetType === "unit" ? input.targetId : null,
            input.targetType === "shared_area" ? input.targetId : null,
            scope.userId,
            now,
          ),
        db
          .prepare(
            "INSERT INTO inventory_idempotency VALUES (?, ?, ?, ?, ?, ?)",
          )
          .bind(
            scope.organizationId,
            scope.userId,
            operation,
            idempotencyKey,
            linkId,
            now,
          ),
        db
          .prepare(
            "INSERT INTO audit_events VALUES (?, ?, ?, 'facility.service-linked', ?)",
          )
          .bind(crypto.randomUUID(), scope.organizationId, scope.userId, now),
      ]);
      return { id: linkId, replayed: false };
    },
  };
}
