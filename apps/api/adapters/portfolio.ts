import type {
  BuildingInput,
  LocationInput,
  PortfolioRepository,
  RoomInput,
  Scope,
  SharedAreaInput,
  UnitInput,
} from "../portfolio";

type Row = Record<string, string | number | null>;

function allowedSql(scope: Scope, alias: string) {
  if (scope.locationIds === null)
    return { clause: "", bindings: [] as string[] };
  if (!scope.locationIds.length)
    return { clause: " AND 0 = 1", bindings: [] as string[] };
  return {
    clause: ` AND ${alias}.location_id IN (${scope.locationIds.map(() => "?").join(",")})`,
    bindings: scope.locationIds,
  };
}

export function d1Portfolio(db: D1Database): PortfolioRepository {
  async function exists(sql: string, values: unknown[]) {
    return Boolean(
      await db
        .prepare(sql)
        .bind(...values)
        .first(),
    );
  }
  async function idempotent(scope: Scope, operation: string, key: string) {
    return db
      .prepare(
        "SELECT resource_id AS id FROM portfolio_idempotency WHERE organization_id = ? AND actor_id = ? AND operation = ? AND idempotency_key = ?",
      )
      .bind(scope.organizationId, scope.userId, operation, key)
      .first<{ id: string }>();
  }
  return {
    async scope(userId, organizationId) {
      const member = await db
        .prepare(
          "SELECT m.role, ms.scope FROM memberships m LEFT JOIN membership_scopes ms ON ms.organization_id = m.organization_id AND ms.user_id = m.user_id WHERE m.user_id = ? AND m.organization_id = ?",
        )
        .bind(userId, organizationId)
        .first<{ role: Scope["role"]; scope: string | null }>();
      if (!member) return null;
      if (
        member.role === "owner" ||
        member.role === "admin" ||
        (member.role === "manager" && member.scope === "company")
      )
        return { organizationId, userId, role: member.role, locationIds: null };
      if (member.role !== "manager" || member.scope !== "location") return null;
      const assigned = await db
        .prepare(
          "SELECT location_id AS locationId FROM location_assignments WHERE organization_id = ? AND user_id = ?",
        )
        .bind(organizationId, userId)
        .all<{ locationId: string }>();
      return {
        organizationId,
        userId,
        role: member.role,
        locationIds: assigned.results.map((row) => row.locationId),
      };
    },
    async list(scope, cursor, limit) {
      const permitted =
        scope.locationIds === null
          ? { clause: "", bindings: [] as string[] }
          : scope.locationIds.length
            ? {
                clause: ` AND l.id IN (${scope.locationIds.map(() => "?").join(",")})`,
                bindings: scope.locationIds,
              }
            : { clause: " AND 0 = 1", bindings: [] as string[] };
      return (
        await db
          .prepare(
            `SELECT l.id, l.name, l.description, l.city, l.state, l.country, l.timezone, l.status,
        (SELECT COUNT(*) FROM buildings b WHERE b.organization_id = l.organization_id AND b.location_id = l.id AND b.status = 'active') AS buildingCount,
        (SELECT COUNT(*) FROM units u WHERE u.organization_id = l.organization_id AND u.location_id = l.id AND u.status = 'active') AS unitCount
        FROM locations l WHERE l.organization_id = ? AND l.id > ?${permitted.clause} ORDER BY l.id LIMIT ?`,
          )
          .bind(
            scope.organizationId,
            cursor ?? "",
            ...permitted.bindings,
            limit,
          )
          .all<Row>()
      ).results;
    },
    async hierarchy(scope, locationId) {
      const permitted =
        scope.locationIds === null
          ? { clause: "", bindings: [] as string[] }
          : scope.locationIds.length
            ? {
                clause: ` AND l.id IN (${scope.locationIds.map(() => "?").join(",")})`,
                bindings: scope.locationIds,
              }
            : { clause: " AND 0 = 1", bindings: [] as string[] };
      const location = await db
        .prepare(
          `SELECT l.* FROM locations l WHERE l.organization_id = ? AND l.id = ?${permitted.clause}`,
        )
        .bind(scope.organizationId, locationId, ...permitted.bindings)
        .first<Row>();
      if (!location) return null;
      const [buildings, units, areas] = await Promise.all([
        db
          .prepare(
            "SELECT * FROM buildings WHERE organization_id = ? AND location_id = ? ORDER BY name",
          )
          .bind(scope.organizationId, locationId)
          .all<Row>(),
        db
          .prepare(
            "SELECT * FROM units WHERE organization_id = ? AND location_id = ? ORDER BY name",
          )
          .bind(scope.organizationId, locationId)
          .all<Row>(),
        db
          .prepare(
            "SELECT * FROM shared_areas WHERE organization_id = ? AND location_id = ? ORDER BY name",
          )
          .bind(scope.organizationId, locationId)
          .all<Row>(),
      ]);
      return {
        ...location,
        buildings: buildings.results,
        units: units.results,
        sharedAreas: areas.results,
      };
    },
    async unit(scope, unitId) {
      const permitted = allowedSql(scope, "u");
      const unit = await db
        .prepare(
          `SELECT u.*, l.name AS location_name, b.name AS building_name FROM units u JOIN locations l ON l.id = u.location_id AND l.organization_id = u.organization_id LEFT JOIN buildings b ON b.id = u.building_id AND b.organization_id = u.organization_id WHERE u.organization_id = ? AND u.id = ?${permitted.clause}`,
        )
        .bind(scope.organizationId, unitId, ...permitted.bindings)
        .first<Row>();
      if (!unit) return null;
      const rooms = await db
        .prepare(
          "SELECT * FROM rooms WHERE organization_id = ? AND unit_id = ? ORDER BY name",
        )
        .bind(scope.organizationId, unitId)
        .all<Row>();
      return { ...unit, rooms: rooms.results };
    },
    async create(scope, kind, raw, idempotencyKey) {
      const operation = `${kind}.create`;
      const prior = await idempotent(scope, operation, idempotencyKey);
      if (prior) return { id: prior.id, replayed: true };
      const id = crypto.randomUUID();
      const now = new Date().toISOString();
      let statement: D1PreparedStatement;
      let locationId: string;
      if (kind === "locations") {
        const input = raw as LocationInput;
        locationId = id;
        statement = db
          .prepare(
            "INSERT INTO locations (id, organization_id, name, description, address_line1, address_line2, city, state, country, timezone, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
          )
          .bind(
            id,
            scope.organizationId,
            input.name,
            input.description ?? null,
            input.addressLine1 ?? null,
            input.addressLine2 ?? null,
            input.city ?? null,
            input.state ?? null,
            input.country,
            input.timezone,
            now,
            now,
          );
      } else if (kind === "buildings") {
        const input = raw as BuildingInput;
        locationId = input.locationId;
        statement = db
          .prepare(
            "INSERT INTO buildings (id, organization_id, location_id, name, description, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
          )
          .bind(
            id,
            scope.organizationId,
            input.locationId,
            input.name,
            input.description ?? null,
            now,
            now,
          );
      } else if (kind === "units") {
        const input = raw as UnitInput;
        locationId = input.locationId;
        statement = db
          .prepare(
            "INSERT INTO units (id, organization_id, location_id, building_id, name, description, apartment_type, custom_type, bedroom_count, bathroom_count, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
          )
          .bind(
            id,
            scope.organizationId,
            input.locationId,
            input.buildingId ?? null,
            input.name,
            input.description ?? null,
            input.apartmentType,
            input.customType ?? null,
            input.bedroomCount,
            input.bathroomCount,
            now,
            now,
          );
      } else if (kind === "rooms") {
        const input = raw as RoomInput;
        const unit = await db
          .prepare(
            "SELECT location_id AS locationId FROM units WHERE organization_id = ? AND id = ?",
          )
          .bind(scope.organizationId, input.unitId)
          .first<{ locationId: string }>();
        if (!unit) throw new Error("Invalid parent");
        locationId = unit.locationId;
        statement = db
          .prepare(
            "INSERT INTO rooms (id, organization_id, unit_id, name, description, zone_type, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
          )
          .bind(
            id,
            scope.organizationId,
            input.unitId,
            input.name,
            input.description ?? null,
            input.zoneType ?? null,
            now,
            now,
          );
      } else {
        const input = raw as SharedAreaInput;
        locationId = input.locationId;
        statement = db
          .prepare(
            "INSERT INTO shared_areas (id, organization_id, location_id, building_id, name, description, area_type, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
          )
          .bind(
            id,
            scope.organizationId,
            input.locationId,
            input.buildingId ?? null,
            input.name,
            input.description ?? null,
            input.areaType ?? null,
            now,
            now,
          );
      }
      if (scope.locationIds !== null && !scope.locationIds.includes(locationId))
        throw new Error("Forbidden scope");
      if (
        kind !== "locations" &&
        !(await exists(
          "SELECT 1 FROM locations WHERE organization_id = ? AND id = ? AND status = 'active'",
          [scope.organizationId, locationId],
        ))
      )
        throw new Error("Invalid parent");
      await db.batch([
        statement,
        db
          .prepare(
            "INSERT INTO portfolio_idempotency VALUES (?, ?, ?, ?, ?, ?)",
          )
          .bind(
            scope.organizationId,
            scope.userId,
            operation,
            idempotencyKey,
            id,
            now,
          ),
        db
          .prepare("INSERT INTO audit_events VALUES (?, ?, ?, ?, ?)")
          .bind(
            crypto.randomUUID(),
            scope.organizationId,
            scope.userId,
            `portfolio.${operation}`,
            now,
          ),
      ]);
      return { id, replayed: false };
    },
    async update(scope, kind, id, input) {
      const table = kind === "shared-areas" ? "shared_areas" : kind;
      const locationExpression =
        kind === "locations"
          ? "id"
          : kind === "rooms"
            ? "(SELECT location_id FROM units WHERE units.id = rooms.unit_id AND units.organization_id = rooms.organization_id)"
            : "location_id";
      const permitted =
        scope.locationIds === null
          ? { clause: "", bindings: [] as string[] }
          : scope.locationIds.length
            ? {
                clause: ` AND ${locationExpression} IN (${scope.locationIds.map(() => "?").join(",")})`,
                bindings: scope.locationIds,
              }
            : { clause: " AND 0 = 1", bindings: [] as string[] };
      const result = await db
        .prepare(
          `UPDATE ${table} SET name = ?, description = ?, status = ?, updated_at = ? WHERE organization_id = ? AND id = ?${permitted.clause}`,
        )
        .bind(
          input.name,
          input.description ?? null,
          input.status,
          new Date().toISOString(),
          scope.organizationId,
          id,
          ...permitted.bindings,
        )
        .run();
      return result.meta.changes === 1;
    },
    async assignLocation(scope, userId, locationId) {
      if (scope.role !== "owner") return false;
      const targetUser = await db
        .prepare("SELECT 1 FROM user WHERE id = ?")
        .bind(userId)
        .first();
      const targetMembership = await db
        .prepare(
          "SELECT role FROM memberships WHERE organization_id = ? AND user_id = ?",
        )
        .bind(scope.organizationId, userId)
        .first<{ role: string }>();
      const location = await db
        .prepare(
          "SELECT 1 FROM locations WHERE organization_id = ? AND id = ? AND status = 'active'",
        )
        .bind(scope.organizationId, locationId)
        .first();
      if (
        !targetUser ||
        !location ||
        (targetMembership && targetMembership.role !== "manager")
      )
        return false;
      const now = new Date().toISOString();
      await db.batch([
        db
          .prepare(
            "INSERT OR IGNORE INTO memberships VALUES (?, ?, 'manager', ?)",
          )
          .bind(scope.organizationId, userId, now),
        db
          .prepare(
            "INSERT INTO membership_scopes VALUES (?, ?, 'location', ?, ?) ON CONFLICT (organization_id, user_id) DO UPDATE SET scope = 'location', updated_at = excluded.updated_at",
          )
          .bind(scope.organizationId, userId, now, now),
        db
          .prepare(
            "INSERT OR IGNORE INTO location_assignments VALUES (?, ?, ?, ?)",
          )
          .bind(scope.organizationId, locationId, userId, now),
        db
          .prepare("INSERT INTO audit_events VALUES (?, ?, ?, ?, ?)")
          .bind(
            crypto.randomUUID(),
            scope.organizationId,
            scope.userId,
            "portfolio.location_manager.assigned",
            now,
          ),
      ]);
      return true;
    },
  };
}
