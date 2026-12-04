import type { Membership, Organizations } from "../organizations";

export function d1Organizations(db: D1Database): Organizations {
  const memberships = db.prepare(
    "SELECT o.id,o.name,o.business_type AS businessType,o.country,o.currency,m.role FROM memberships m JOIN organizations o ON o.id=m.organization_id WHERE m.user_id=? UNION ALL SELECT o.id,o.name,o.business_type,o.country,o.currency,'maintenance' AS role FROM maintenance_workers w JOIN organizations o ON o.id=w.organization_id WHERE w.user_id=? AND w.active=1 UNION ALL SELECT o.id,o.name,o.business_type,o.country,o.currency,'owner_viewer' AS role FROM organizations o WHERE EXISTS (SELECT 1 FROM owner_viewer_grants g WHERE g.organization_id=o.id AND g.viewer_user_id=? AND g.revoked_at IS NULL)",
  );
  return {
    async list(userId) {
      return (await memberships.bind(userId, userId, userId).all<Membership>())
        .results;
    },
    async find(userId, organizationId) {
      return db
        .prepare(
          "SELECT o.id,o.name,o.business_type AS businessType,o.country,o.currency,m.role FROM memberships m JOIN organizations o ON o.id=m.organization_id WHERE m.user_id=? AND m.organization_id=? UNION ALL SELECT o.id,o.name,o.business_type,o.country,o.currency,'maintenance' AS role FROM maintenance_workers w JOIN organizations o ON o.id=w.organization_id WHERE w.user_id=? AND w.organization_id=? AND w.active=1 UNION ALL SELECT o.id,o.name,o.business_type,o.country,o.currency,'owner_viewer' AS role FROM organizations o WHERE o.id=? AND EXISTS (SELECT 1 FROM owner_viewer_grants g WHERE g.organization_id=o.id AND g.viewer_user_id=? AND g.revoked_at IS NULL)",
        )
        .bind(
          userId,
          organizationId,
          userId,
          organizationId,
          organizationId,
          userId,
        )
        .first<Membership>();
    },
    async create(userId, input) {
      const id = crypto.randomUUID();
      const now = new Date().toISOString();
      await db.batch([
        db
          .prepare("INSERT INTO organizations VALUES (?, ?, ?, ?, ?, ?, ?)")
          .bind(
            id,
            input.name,
            input.businessType,
            input.country,
            input.currency,
            now,
            now,
          ),
        db
          .prepare("INSERT INTO memberships VALUES (?, ?, 'owner', ?)")
          .bind(id, userId, now),
        db
          .prepare(
            "INSERT INTO audit_events VALUES (?, ?, ?, 'organization.created', ?)",
          )
          .bind(crypto.randomUUID(), id, userId, now),
      ]);
      return id;
    },
  };
}
