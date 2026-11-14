import type { Membership, Organizations } from "../organizations";

export function d1Organizations(db: D1Database): Organizations {
  const memberships = db.prepare(
    "SELECT o.id, o.name, o.business_type AS businessType, o.country, o.currency, m.role FROM memberships m JOIN organizations o ON o.id = m.organization_id WHERE m.user_id = ?",
  );
  return {
    async list(userId) {
      return (await memberships.bind(userId).all<Membership>()).results;
    },
    async find(userId, organizationId) {
      return db
        .prepare(
          "SELECT o.id, o.name, o.business_type AS businessType, o.country, o.currency, m.role FROM memberships m JOIN organizations o ON o.id = m.organization_id WHERE m.user_id = ? AND m.organization_id = ?",
        )
        .bind(userId, organizationId)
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
