import type { TransactionalEmailProvider } from "../auth/email";
import type {
  InvitationCreateInput,
  InvitationManagerAccess,
  InvitationRole,
  StaffAccessInput,
} from "../team-invitations";

type Scope = { locationIds: string[]; unitIds: string[] };

function placeholders(values: readonly unknown[]) {
  return values.map(() => "?").join(",");
}

function normalizeEmail(value: string) {
  return value.trim().toLowerCase();
}

function invitationSecret() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...bytes))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replaceAll("=", "");
}

async function hashSecret(secret: string) {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(secret),
  );
  return [...new Uint8Array(digest)]
    .map((value) => value.toString(16).padStart(2, "0"))
    .join("");
}

export function d1TeamInvitations(
  db: D1Database,
  options: {
    emailProvider: TransactionalEmailProvider | null;
    deliveryEnabled: boolean;
    baseUrl: string;
  },
) {
  async function managerAccess(
    userId: string,
    organizationId: string,
  ): Promise<InvitationManagerAccess | null> {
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
        role: member.role as InvitationManagerAccess["role"],
        locationIds: null,
      };
    if (member.scope !== "location") return null;
    const locations = await db
      .prepare(
        "SELECT location_id AS id FROM location_assignments WHERE organization_id=? AND user_id=? ORDER BY location_id",
      )
      .bind(organizationId, userId)
      .all<{ id: string }>();
    return {
      organizationId,
      userId,
      role: "manager",
      locationIds: locations.results.map((row) => row.id),
    };
  }

  async function availableScope(access: InvitationManagerAccess) {
    const locationClause = access.locationIds
      ? access.locationIds.length
        ? ` AND id IN (${placeholders(access.locationIds)})`
        : " AND 0=1"
      : "";
    const locations = await db
      .prepare(
        `SELECT id,name FROM locations WHERE organization_id=? AND status='active'${locationClause} ORDER BY name LIMIT 100`,
      )
      .bind(access.organizationId, ...(access.locationIds ?? []))
      .all<{ id: string; name: string }>();
    const ids = locations.results.map((row) => row.id);
    const units = ids.length
      ? await db
          .prepare(
            `SELECT u.id,u.name,u.location_id AS locationId,l.name AS locationName FROM units u JOIN locations l ON l.organization_id=u.organization_id AND l.id=u.location_id WHERE u.organization_id=? AND u.status='active' AND u.location_id IN (${placeholders(ids)}) ORDER BY l.name,u.name LIMIT 300`,
          )
          .bind(access.organizationId, ...ids)
          .all<{
            id: string;
            name: string;
            locationId: string;
            locationName: string;
          }>()
      : { results: [] };
    return { locations: locations.results, units: units.results };
  }

  async function validatedScope(
    access: InvitationManagerAccess,
    input: InvitationCreateInput,
  ): Promise<Scope | null> {
    const locationIds = [...new Set(input.locationIds)];
    const unitIds = [...new Set(input.unitIds)];
    const available = await availableScope(access);
    const allowedLocations = new Set(available.locations.map((row) => row.id));
    const allowedUnits = new Set(available.units.map((row) => row.id));
    if (locationIds.some((id) => !allowedLocations.has(id))) return null;
    if (unitIds.some((id) => !allowedUnits.has(id))) return null;
    if (input.role === "owner_viewer") {
      if (!unitIds.length || locationIds.length) return null;
    } else if (!locationIds.length || unitIds.length) return null;
    return { locationIds, unitIds };
  }

  async function manageableInvitation(
    access: InvitationManagerAccess,
    invitationId: string,
  ) {
    const row = await db
      .prepare(
        "SELECT scope_json AS scopeJson FROM team_invitations WHERE organization_id=? AND id=?",
      )
      .bind(access.organizationId, invitationId)
      .first<{ scopeJson: string }>();
    if (!row) return false;
    if (access.locationIds === null) return true;
    const allowed = await availableScope(access);
    const unitIds = new Set(allowed.units.map((unit) => unit.id));
    const scope = JSON.parse(row.scopeJson) as Scope;
    return (
      scope.locationIds.every((id) => access.locationIds!.includes(id)) &&
      scope.unitIds.every((id) => unitIds.has(id))
    );
  }

  async function send(
    invitation: {
      id: string;
      email: string;
      role: InvitationRole;
      organizationName: string;
      expiresAt: string;
    },
    secret: string,
  ) {
    if (!options.deliveryEnabled || !options.emailProvider)
      throw new Error("INVITATION_DELIVERY_NOT_CONFIGURED");
    const actionUrl = new URL(options.baseUrl);
    actionUrl.searchParams.set("invitation", secret);
    await options.emailProvider.send({
      kind: "team-invitation",
      to: invitation.email,
      actionUrl: actionUrl.toString(),
      organizationName: invitation.organizationName,
      role: invitation.role,
      expiresAt: invitation.expiresAt,
    });
  }

  async function consumeRateLimit(key: string, action: string, limit: number) {
    const windowMs = 15 * 60_000;
    const now = Date.now();
    const existing = await db
      .prepare(
        "SELECT window_started_at AS windowStartedAt,request_count AS requestCount FROM team_invitation_rate_limits WHERE key=? AND action=?",
      )
      .bind(key, action)
      .first<{ windowStartedAt: number; requestCount: number }>();
    const started = Number(existing?.windowStartedAt ?? now);
    if (
      existing &&
      now - started < windowMs &&
      Number(existing.requestCount) >= limit
    )
      return false;
    await db
      .prepare(
        "INSERT INTO team_invitation_rate_limits (key,action,window_started_at,request_count,updated_at) VALUES (?,?,?,?,?) ON CONFLICT(key,action) DO UPDATE SET window_started_at=CASE WHEN excluded.window_started_at-team_invitation_rate_limits.window_started_at>=? THEN excluded.window_started_at ELSE team_invitation_rate_limits.window_started_at END,request_count=CASE WHEN excluded.window_started_at-team_invitation_rate_limits.window_started_at>=? THEN 1 ELSE team_invitation_rate_limits.request_count+1 END,updated_at=excluded.updated_at",
      )
      .bind(
        key,
        action,
        now,
        1,
        new Date(now).toISOString(),
        windowMs,
        windowMs,
      )
      .run();
    return true;
  }

  async function claimTokenTransition(
    invitationId: string,
    organizationId: string,
    tokenHash: string,
    action: "accept" | "resend" | "revoke",
    actorId: string,
  ) {
    try {
      await db
        .prepare(
          "INSERT INTO team_invitation_token_transitions (invitation_id,token_hash,organization_id,action,actor_id,created_at) VALUES (?,?,?,?,?,?)",
        )
        .bind(
          invitationId,
          tokenHash,
          organizationId,
          action,
          actorId,
          new Date().toISOString(),
        )
        .run();
      return true;
    } catch {
      return false;
    }
  }

  async function releaseAcceptanceClaim(
    invitationId: string,
    tokenHash: string,
    userId: string,
  ) {
    await db
      .prepare(
        "DELETE FROM team_invitation_token_transitions WHERE invitation_id=? AND token_hash=? AND action='accept' AND actor_id=? AND NOT EXISTS (SELECT 1 FROM team_invitation_acceptances a WHERE a.invitation_id=team_invitation_token_transitions.invitation_id)",
      )
      .bind(invitationId, tokenHash, userId)
      .run();
  }

  return {
    managerAccess,

    async configuration() {
      return {
        deliveryEnabled: options.deliveryEnabled,
        locationManagerRoleDeferred: true,
      };
    },

    async list(access: InvitationManagerAccess) {
      const scope = await availableScope(access);
      const scoped = access.locationIds !== null;
      const scopeValues = access.locationIds ?? [];
      const invitationFilter = scoped
        ? scopeValues.length
          ? ` AND NOT EXISTS (SELECT 1 FROM json_each(i.scope_json,'$.locationIds') s WHERE s.value NOT IN (${placeholders(scopeValues)})) AND NOT EXISTS (SELECT 1 FROM json_each(i.scope_json,'$.unitIds') s JOIN units su ON su.id=s.value AND su.organization_id=i.organization_id WHERE su.location_id NOT IN (${placeholders(scopeValues)}))`
          : " AND 0=1"
        : "";
      const invitations = await db
        .prepare(
          `SELECT i.id,i.recipient_email AS email,i.role,i.scope_json AS scopeJson,i.status,i.expires_at AS expiresAt,i.expired_at AS expiredAt,i.created_at AS createdAt,i.delivered_at AS deliveredAt,i.accepted_at AS acceptedAt,i.revoked_at AS revokedAt,i.resend_count AS resendCount,i.delivery_error_code AS deliveryErrorCode,c.name AS invitedByName FROM team_invitations i JOIN user c ON c.id=i.created_by WHERE i.organization_id=?${invitationFilter} ORDER BY i.created_at DESC LIMIT 200`,
        )
        .bind(access.organizationId, ...scopeValues, ...scopeValues)
        .all<Record<string, string | number | null>>();
      const locationFilter = scoped
        ? scopeValues.length
          ? ` AND x.location_id IN (${placeholders(scopeValues)})`
          : " AND 0=1"
        : "";
      const unitFilter = scoped
        ? scopeValues.length
          ? ` AND un.location_id IN (${placeholders(scopeValues)})`
          : " AND 0=1"
        : "";
      const [cleaners, maintenance, viewers] = await Promise.all([
        db
          .prepare(
            `SELECT u.id,u.name,u.email,'cleaner' AS role,GROUP_CONCAT(DISTINCT l.name) AS scope,GROUP_CONCAT(DISTINCT x.location_id) AS scopeIds FROM cleaner_profiles p JOIN user u ON u.id=p.user_id JOIN cleaner_location_access x ON x.organization_id=p.organization_id AND x.user_id=p.user_id AND x.revoked_at IS NULL JOIN locations l ON l.organization_id=x.organization_id AND l.id=x.location_id WHERE p.organization_id=? AND p.active=1${locationFilter} GROUP BY u.id,u.name,u.email ORDER BY u.name LIMIT 300`,
          )
          .bind(access.organizationId, ...scopeValues)
          .all<Record<string, string | number | null>>(),
        db
          .prepare(
            `SELECT u.id,u.name,u.email,'maintenance' AS role,GROUP_CONCAT(DISTINCT l.name) AS scope,GROUP_CONCAT(DISTINCT x.location_id) AS scopeIds FROM maintenance_workers w JOIN user u ON u.id=w.user_id JOIN maintenance_worker_locations x ON x.organization_id=w.organization_id AND x.user_id=w.user_id JOIN locations l ON l.organization_id=x.organization_id AND l.id=x.location_id WHERE w.organization_id=? AND w.active=1${locationFilter} GROUP BY u.id,u.name,u.email ORDER BY u.name LIMIT 300`,
          )
          .bind(access.organizationId, ...scopeValues)
          .all<Record<string, string | number | null>>(),
        db
          .prepare(
            `SELECT u.id,u.name,u.email,'owner_viewer' AS role,GROUP_CONCAT(DISTINCT un.name) AS scope,GROUP_CONCAT(DISTINCT un.id) AS unitIds FROM owner_viewer_grants g JOIN user u ON u.id=g.viewer_user_id JOIN units un ON un.organization_id=g.organization_id AND un.id=g.unit_id WHERE g.organization_id=? AND g.revoked_at IS NULL${unitFilter} GROUP BY u.id,u.name,u.email ORDER BY u.name LIMIT 300`,
          )
          .bind(access.organizationId, ...scopeValues)
          .all<Record<string, string | number | null>>(),
      ]);
      return {
        ...scope,
        invitations: invitations.results.map((row) => ({
          ...row,
          scope: JSON.parse(String(row.scopeJson)) as Scope,
          scopeJson: undefined,
          effectiveStatus:
            ["pending", "delivery_failed"].includes(String(row.status)) &&
            String(row.expiresAt) <= new Date().toISOString()
              ? "expired"
              : row.status,
        })),
        team: [
          ...cleaners.results,
          ...maintenance.results,
          ...viewers.results,
        ].map((row) => ({
          ...Object.fromEntries(
            Object.entries(row).filter(
              ([key]) => key !== "scopeIds" && key !== "unitIds",
            ),
          ),
          locationIds: String(row.scopeIds ?? "")
            .split(",")
            .filter(Boolean),
          unitIds: String(row.unitIds ?? "")
            .split(",")
            .filter(Boolean),
        })),
      };
    },

    async create(
      access: InvitationManagerAccess,
      input: InvitationCreateInput,
    ) {
      if (
        !(await consumeRateLimit(
          `${access.organizationId}:${access.userId}`,
          "create",
          20,
        ))
      )
        return { error: "rate_limited" as const };
      if (!options.deliveryEnabled || !options.emailProvider)
        return { error: "delivery_not_configured" as const };
      const scope = await validatedScope(access, input);
      if (!scope) return { error: "invalid_scope" as const };
      const email = normalizeEmail(input.email);
      const expiredAt = new Date().toISOString();
      await db
        .prepare(
          "UPDATE team_invitations SET expired_at=?,updated_at=? WHERE organization_id=? AND recipient_email=? AND status IN ('pending','delivery_failed') AND expired_at IS NULL AND expires_at<=?",
        )
        .bind(expiredAt, expiredAt, access.organizationId, email, expiredAt)
        .run();
      const conflict = await db
        .prepare(
          "SELECT 1 FROM user u WHERE lower(u.email)=? AND (EXISTS (SELECT 1 FROM memberships m WHERE m.organization_id=? AND m.user_id=u.id) OR EXISTS (SELECT 1 FROM maintenance_workers w WHERE w.organization_id=? AND w.user_id=u.id AND w.active=1) OR EXISTS (SELECT 1 FROM owner_viewer_grants g WHERE g.organization_id=? AND g.viewer_user_id=u.id AND g.revoked_at IS NULL))",
        )
        .bind(
          email,
          access.organizationId,
          access.organizationId,
          access.organizationId,
        )
        .first();
      if (conflict) return { error: "role_conflict" as const };
      const organization = await db
        .prepare("SELECT name FROM organizations WHERE id=?")
        .bind(access.organizationId)
        .first<{ name: string }>();
      if (!organization) return { error: "invalid_scope" as const };
      const secret = invitationSecret();
      const tokenHash = await hashSecret(secret);
      const id = crypto.randomUUID();
      const now = new Date().toISOString();
      const expiresAt = new Date(Date.now() + 7 * 86_400_000).toISOString();
      try {
        await db.batch([
          db
            .prepare(
              "INSERT INTO team_invitations (id,organization_id,recipient_email,role,scope_json,token_hash,status,expires_at,created_by,created_at,updated_at) VALUES (?,?,?,?,?,?,'pending',?,?,?,?)",
            )
            .bind(
              id,
              access.organizationId,
              email,
              input.role,
              JSON.stringify(scope),
              tokenHash,
              expiresAt,
              access.userId,
              now,
              now,
            ),
          db
            .prepare(
              "INSERT INTO team_invitation_events VALUES (?,?,?,?, 'created',NULL,?)",
            )
            .bind(
              crypto.randomUUID(),
              access.organizationId,
              id,
              access.userId,
              now,
            ),
        ]);
      } catch {
        return { error: "duplicate" as const };
      }
      try {
        await send(
          {
            id,
            email,
            role: input.role,
            organizationName: organization.name,
            expiresAt,
          },
          secret,
        );
        const deliveredAt = new Date().toISOString();
        await db.batch([
          db
            .prepare(
              "UPDATE team_invitations SET delivered_at=?,delivery_error_code=NULL,updated_at=? WHERE organization_id=? AND id=? AND status='pending'",
            )
            .bind(deliveredAt, deliveredAt, access.organizationId, id),
          db
            .prepare(
              "INSERT INTO team_invitation_events VALUES (?,?,?,?, 'delivery_succeeded',NULL,?)",
            )
            .bind(
              crypto.randomUUID(),
              access.organizationId,
              id,
              access.userId,
              deliveredAt,
            ),
        ]);
        return { id, delivered: true as const };
      } catch {
        const failedAt = new Date().toISOString();
        await db.batch([
          db
            .prepare(
              "UPDATE team_invitations SET status='delivery_failed',delivery_error_code='provider_rejected',updated_at=? WHERE organization_id=? AND id=? AND status='pending'",
            )
            .bind(failedAt, access.organizationId, id),
          db
            .prepare(
              "INSERT INTO team_invitation_events VALUES (?,?,?,?, 'delivery_failed',?,?)",
            )
            .bind(
              crypto.randomUUID(),
              access.organizationId,
              id,
              access.userId,
              JSON.stringify({ code: "provider_rejected" }),
              failedAt,
            ),
        ]);
        return { id, delivered: false as const };
      }
    },

    async revoke(access: InvitationManagerAccess, invitationId: string) {
      if (!(await manageableInvitation(access, invitationId))) return false;
      const invitation = await db
        .prepare(
          "SELECT token_hash AS tokenHash FROM team_invitations WHERE organization_id=? AND id=? AND status IN ('pending','delivery_failed') AND expired_at IS NULL",
        )
        .bind(access.organizationId, invitationId)
        .first<{ tokenHash: string }>();
      if (
        !invitation ||
        !(await claimTokenTransition(
          invitationId,
          access.organizationId,
          invitation.tokenHash,
          "revoke",
          access.userId,
        ))
      )
        return false;
      const now = new Date().toISOString();
      const result = await db
        .prepare(
          "UPDATE team_invitations SET status='revoked',revoked_by=?,revoked_at=?,updated_at=? WHERE organization_id=? AND id=? AND token_hash=? AND status IN ('pending','delivery_failed')",
        )
        .bind(
          access.userId,
          now,
          now,
          access.organizationId,
          invitationId,
          invitation.tokenHash,
        )
        .run();
      if (!result.meta.changes) return false;
      await db
        .prepare(
          "INSERT INTO team_invitation_events VALUES (?,?,?,?, 'revoked',NULL,?)",
        )
        .bind(
          crypto.randomUUID(),
          access.organizationId,
          invitationId,
          access.userId,
          now,
        )
        .run();
      return true;
    },

    async resend(access: InvitationManagerAccess, invitationId: string) {
      if (
        !(await consumeRateLimit(
          `${access.organizationId}:${access.userId}`,
          "resend",
          30,
        ))
      )
        return false;
      if (!options.deliveryEnabled || !options.emailProvider) return false;
      if (!(await manageableInvitation(access, invitationId))) return false;
      const resendWindow = Math.floor(Date.now() / 30_000);
      if (
        !(await claimTokenTransition(
          invitationId,
          access.organizationId,
          `resend-window:${resendWindow}`,
          "resend",
          access.userId,
        ))
      )
        return false;
      const invitation = await db
        .prepare(
          "SELECT i.recipient_email AS email,i.role,i.expires_at AS expiresAt,i.token_hash AS tokenHash,o.name AS organizationName FROM team_invitations i JOIN organizations o ON o.id=i.organization_id WHERE i.organization_id=? AND i.id=? AND i.status IN ('pending','delivery_failed') AND i.expired_at IS NULL",
        )
        .bind(access.organizationId, invitationId)
        .first<{
          email: string;
          role: InvitationRole;
          expiresAt: string;
          organizationName: string;
          tokenHash: string;
        }>();
      if (!invitation) return false;
      if (
        !(await claimTokenTransition(
          invitationId,
          access.organizationId,
          invitation.tokenHash,
          "resend",
          access.userId,
        ))
      )
        return false;
      const secret = invitationSecret();
      const hash = await hashSecret(secret);
      const expiresAt = new Date(Date.now() + 7 * 86_400_000).toISOString();
      const rotatedAt = new Date().toISOString();
      const rotated = await db
        .prepare(
          "UPDATE team_invitations SET token_hash=?,status='pending',expires_at=?,expired_at=NULL,delivered_at=NULL,delivery_error_code=NULL,resend_count=resend_count+1,updated_at=? WHERE organization_id=? AND id=? AND status IN ('pending','delivery_failed') AND token_hash=? AND expired_at IS NULL",
        )
        .bind(
          hash,
          expiresAt,
          rotatedAt,
          access.organizationId,
          invitationId,
          invitation.tokenHash,
        )
        .run();
      if (!rotated.meta.changes) return false;
      try {
        await send({ ...invitation, id: invitationId, expiresAt }, secret);
      } catch {
        const failedAt = new Date().toISOString();
        await db.batch([
          db
            .prepare(
              "UPDATE team_invitations SET status='delivery_failed',delivery_error_code='provider_rejected',updated_at=? WHERE organization_id=? AND id=? AND status='pending' AND token_hash=?",
            )
            .bind(failedAt, access.organizationId, invitationId, hash),
          db
            .prepare(
              "INSERT INTO team_invitation_events VALUES (?,?,?,?, 'delivery_failed',?,?)",
            )
            .bind(
              crypto.randomUUID(),
              access.organizationId,
              invitationId,
              access.userId,
              JSON.stringify({ code: "provider_rejected" }),
              failedAt,
            ),
        ]);
        return false;
      }
      const now = new Date().toISOString();
      await db.batch([
        db
          .prepare(
            "UPDATE team_invitations SET delivered_at=?,delivery_error_code=NULL,updated_at=? WHERE organization_id=? AND id=? AND status='pending' AND token_hash=?",
          )
          .bind(now, now, access.organizationId, invitationId, hash),
        db
          .prepare(
            "INSERT INTO team_invitation_events VALUES (?,?,?,?, 'resent',NULL,?)",
          )
          .bind(
            crypto.randomUUID(),
            access.organizationId,
            invitationId,
            access.userId,
            now,
          ),
      ]);
      return true;
    },

    async history(access: InvitationManagerAccess, invitationId: string) {
      if (!(await manageableInvitation(access, invitationId))) return null;
      return (
        await db
          .prepare(
            "SELECT e.action,e.detail_json AS detail,e.created_at AS createdAt,u.name AS actorName FROM team_invitation_events e LEFT JOIN user u ON u.id=e.actor_id WHERE e.organization_id=? AND e.invitation_id=? ORDER BY e.created_at,e.id LIMIT 100",
          )
          .bind(access.organizationId, invitationId)
          .all<Record<string, string | null>>()
      ).results;
    },

    async updateStaff(
      access: InvitationManagerAccess,
      userId: string,
      input: StaffAccessInput,
    ) {
      const requested = await validatedScope(access, {
        email: "scope-change@example.invalid",
        ...input,
      });
      if (!requested) return false;
      const currentScope = await availableScope(access);
      const allowedLocations = new Set(
        currentScope.locations.map((row) => row.id),
      );
      const allowedUnits = new Set(currentScope.units.map((row) => row.id));
      const current =
        input.role === "cleaner"
          ? await db
              .prepare(
                "SELECT GROUP_CONCAT(location_id) AS ids FROM cleaner_location_access WHERE organization_id=? AND user_id=? AND revoked_at IS NULL",
              )
              .bind(access.organizationId, userId)
              .first<{ ids: string | null }>()
          : input.role === "maintenance"
            ? await db
                .prepare(
                  "SELECT GROUP_CONCAT(location_id) AS ids FROM maintenance_worker_locations WHERE organization_id=? AND user_id=?",
                )
                .bind(access.organizationId, userId)
                .first<{ ids: string | null }>()
            : await db
                .prepare(
                  "SELECT GROUP_CONCAT(unit_id) AS ids FROM owner_viewer_grants WHERE organization_id=? AND viewer_user_id=? AND revoked_at IS NULL",
                )
                .bind(access.organizationId, userId)
                .first<{ ids: string | null }>();
      const currentIds = String(current?.ids ?? "")
        .split(",")
        .filter(Boolean);
      if (!currentIds.length) return false;
      if (
        access.locationIds !== null &&
        currentIds.some((id) =>
          input.role === "owner_viewer"
            ? !allowedUnits.has(id)
            : !allowedLocations.has(id),
        )
      )
        return false;
      const now = new Date().toISOString();
      const statements: D1PreparedStatement[] = [];
      if (input.role === "cleaner") {
        statements.push(
          db
            .prepare(
              "UPDATE cleaner_location_access SET revoked_by=?,revoked_at=? WHERE organization_id=? AND user_id=? AND revoked_at IS NULL",
            )
            .bind(access.userId, now, access.organizationId, userId),
          ...requested.locationIds.map((locationId) =>
            db
              .prepare(
                "INSERT INTO cleaner_location_access (organization_id,user_id,location_id,assigned_by,assigned_at) VALUES (?,?,?,?,?)",
              )
              .bind(
                access.organizationId,
                userId,
                locationId,
                access.userId,
                now,
              ),
          ),
        );
      } else if (input.role === "maintenance") {
        statements.push(
          db
            .prepare(
              "DELETE FROM maintenance_worker_locations WHERE organization_id=? AND user_id=?",
            )
            .bind(access.organizationId, userId),
          ...requested.locationIds.map((locationId) =>
            db
              .prepare(
                "INSERT INTO maintenance_worker_locations VALUES (?,?,?,?,?)",
              )
              .bind(
                access.organizationId,
                userId,
                locationId,
                access.userId,
                now,
              ),
          ),
        );
      } else {
        statements.push(
          db
            .prepare(
              "UPDATE owner_viewer_grants SET revoked_by=?,revoked_at=? WHERE organization_id=? AND viewer_user_id=? AND revoked_at IS NULL",
            )
            .bind(access.userId, now, access.organizationId, userId),
          db
            .prepare(
              "INSERT INTO owner_viewer_grant_events (id,organization_id,grant_id,actor_id,action,created_at) SELECT lower(hex(randomblob(4)))||'-'||lower(hex(randomblob(2)))||'-4'||substr(lower(hex(randomblob(2))),2)||'-a'||substr(lower(hex(randomblob(2))),2)||'-'||lower(hex(randomblob(6))),organization_id,id,?,'revoked',? FROM owner_viewer_grants WHERE organization_id=? AND viewer_user_id=? AND revoked_at=?",
            )
            .bind(access.userId, now, access.organizationId, userId, now),
          ...requested.unitIds.flatMap((unitId) => {
            const grantId = crypto.randomUUID();
            return [
              db
                .prepare(
                  "INSERT INTO owner_viewer_grants (id,organization_id,viewer_user_id,unit_id,granted_by,granted_at) VALUES (?,?,?,?,?,?)",
                )
                .bind(
                  grantId,
                  access.organizationId,
                  userId,
                  unitId,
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
                  grantId,
                  access.userId,
                  now,
                ),
            ];
          }),
        );
      }
      statements.push(
        db
          .prepare(
            "INSERT INTO staff_access_events VALUES (?,?,?,?,?,'scope_updated',?,?)",
          )
          .bind(
            crypto.randomUUID(),
            access.organizationId,
            userId,
            access.userId,
            input.role,
            JSON.stringify(requested),
            now,
          ),
      );
      try {
        await db.batch(statements);
        return true;
      } catch {
        return false;
      }
    },

    async deactivateStaff(
      access: InvitationManagerAccess,
      userId: string,
      role: InvitationRole,
    ) {
      const now = new Date().toISOString();
      const visible = await availableScope(access);
      const locationIds = new Set(visible.locations.map((row) => row.id));
      const unitIds = new Set(visible.units.map((row) => row.id));
      const rows =
        role === "cleaner"
          ? await db
              .prepare(
                "SELECT location_id AS id FROM cleaner_location_access WHERE organization_id=? AND user_id=? AND revoked_at IS NULL",
              )
              .bind(access.organizationId, userId)
              .all<{ id: string }>()
          : role === "maintenance"
            ? await db
                .prepare(
                  "SELECT location_id AS id FROM maintenance_worker_locations WHERE organization_id=? AND user_id=?",
                )
                .bind(access.organizationId, userId)
                .all<{ id: string }>()
            : await db
                .prepare(
                  "SELECT unit_id AS id FROM owner_viewer_grants WHERE organization_id=? AND viewer_user_id=? AND revoked_at IS NULL",
                )
                .bind(access.organizationId, userId)
                .all<{ id: string }>();
      if (!rows.results.length) return false;
      if (
        access.locationIds !== null &&
        rows.results.some((row) =>
          role === "owner_viewer"
            ? !unitIds.has(row.id)
            : !locationIds.has(row.id),
        )
      )
        return false;
      const mutation =
        role === "cleaner"
          ? db
              .prepare(
                "UPDATE cleaner_profiles SET active=0,updated_at=? WHERE organization_id=? AND user_id=? AND active=1",
              )
              .bind(now, access.organizationId, userId)
          : role === "maintenance"
            ? db
                .prepare(
                  "UPDATE maintenance_workers SET active=0,updated_at=? WHERE organization_id=? AND user_id=? AND active=1",
                )
                .bind(now, access.organizationId, userId)
            : db
                .prepare(
                  "UPDATE owner_viewer_grants SET revoked_by=?,revoked_at=? WHERE organization_id=? AND viewer_user_id=? AND revoked_at IS NULL",
                )
                .bind(access.userId, now, access.organizationId, userId);
      const statements = [mutation];
      if (role === "cleaner")
        statements.push(
          db
            .prepare(
              "UPDATE cleaner_location_access SET revoked_by=?,revoked_at=? WHERE organization_id=? AND user_id=? AND revoked_at IS NULL",
            )
            .bind(access.userId, now, access.organizationId, userId),
        );
      if (role === "owner_viewer")
        statements.push(
          db
            .prepare(
              "INSERT INTO owner_viewer_grant_events (id,organization_id,grant_id,actor_id,action,created_at) SELECT lower(hex(randomblob(4)))||'-'||lower(hex(randomblob(2)))||'-4'||substr(lower(hex(randomblob(2))),2)||'-a'||substr(lower(hex(randomblob(2))),2)||'-'||lower(hex(randomblob(6))),organization_id,id,?,'revoked',? FROM owner_viewer_grants WHERE organization_id=? AND viewer_user_id=? AND revoked_at=?",
            )
            .bind(access.userId, now, access.organizationId, userId, now),
        );
      statements.push(
        db
          .prepare(
            "INSERT INTO staff_access_events VALUES (?,?,?,?,?,'deactivated',NULL,?)",
          )
          .bind(
            crypto.randomUUID(),
            access.organizationId,
            userId,
            access.userId,
            role,
            now,
          ),
        db
          .prepare("INSERT INTO audit_events VALUES (?,?,?,?,?)")
          .bind(
            crypto.randomUUID(),
            access.organizationId,
            access.userId,
            `team.staff.deactivated.${role}`,
            now,
          ),
      );
      try {
        const results = await db.batch(statements);
        return Boolean(results[0]?.meta.changes);
      } catch {
        return false;
      }
    },

    async preview(secret: string) {
      const hash = await hashSecret(secret);
      if (!(await consumeRateLimit(hash, "preview", 40))) return null;
      const invitation = await db
        .prepare(
          "SELECT i.id,o.name AS organizationName,i.recipient_email AS email,i.role,i.status,i.expires_at AS expiresAt FROM team_invitations i JOIN organizations o ON o.id=i.organization_id WHERE i.token_hash=?",
        )
        .bind(hash)
        .first<Record<string, string>>();
      if (!invitation) return null;
      const [local, domain = ""] = invitation.email.split("@");
      return {
        organizationName: invitation.organizationName,
        role: invitation.role,
        expiresAt: invitation.expiresAt,
        status:
          invitation.status === "pending" &&
          invitation.expiresAt <= new Date().toISOString()
            ? "expired"
            : invitation.status,
        maskedEmail: `${local.slice(0, 2)}***@${domain}`,
      };
    },

    async accept(
      user: { id: string; email: string; verified: boolean },
      secret: string,
    ) {
      if (!user.verified) return { error: "unverified" as const };
      const hash = await hashSecret(secret);
      if (!(await consumeRateLimit(hash, "accept", 20)))
        return { error: "rate_limited" as const };
      const invitation = await db
        .prepare(
          "SELECT id,organization_id AS organizationId,recipient_email AS email,role,scope_json AS scopeJson,status,expires_at AS expiresAt,created_by AS createdBy FROM team_invitations WHERE token_hash=?",
        )
        .bind(hash)
        .first<{
          id: string;
          organizationId: string;
          email: string;
          role: InvitationRole;
          scopeJson: string;
          status: string;
          expiresAt: string;
          createdBy: string;
        }>();
      if (!invitation) return { error: "not_found" as const };
      if (normalizeEmail(user.email) !== invitation.email)
        return { error: "wrong_email" as const };
      if (invitation.status !== "pending")
        return {
          error: invitation.status as
            "accepted" | "revoked" | "delivery_failed",
        };
      if (invitation.expiresAt <= new Date().toISOString())
        return { error: "expired" as const };
      const conflict = await db
        .prepare(
          "SELECT 1 FROM user u WHERE u.id=? AND (EXISTS (SELECT 1 FROM memberships m WHERE m.organization_id=? AND m.user_id=u.id) OR EXISTS (SELECT 1 FROM maintenance_workers w WHERE w.organization_id=? AND w.user_id=u.id AND w.active=1) OR EXISTS (SELECT 1 FROM owner_viewer_grants g WHERE g.organization_id=? AND g.viewer_user_id=u.id AND g.revoked_at IS NULL))",
        )
        .bind(
          user.id,
          invitation.organizationId,
          invitation.organizationId,
          invitation.organizationId,
        )
        .first();
      if (conflict) return { error: "role_conflict" as const };
      const scope = JSON.parse(invitation.scopeJson) as Scope;
      const now = new Date().toISOString();
      if (
        !(await claimTokenTransition(
          invitation.id,
          invitation.organizationId,
          hash,
          "accept",
          user.id,
        ))
      )
        return { error: "replayed" as const };
      const statements: D1PreparedStatement[] = [
        db
          .prepare(
            "INSERT INTO team_invitation_acceptances (invitation_id,organization_id,user_id,accepted_at) SELECT i.id,i.organization_id,?,? FROM team_invitations i WHERE i.id=? AND i.token_hash=? AND i.recipient_email=? AND i.status='pending' AND i.expired_at IS NULL AND i.expires_at>? AND NOT EXISTS (SELECT 1 FROM json_each(i.scope_json,'$.locationIds') s WHERE NOT EXISTS (SELECT 1 FROM locations l WHERE l.organization_id=i.organization_id AND l.id=s.value AND l.status='active')) AND NOT EXISTS (SELECT 1 FROM json_each(i.scope_json,'$.unitIds') s WHERE NOT EXISTS (SELECT 1 FROM units u WHERE u.organization_id=i.organization_id AND u.id=s.value AND u.status='active')) AND EXISTS (SELECT 1 FROM memberships m LEFT JOIN membership_scopes ms ON ms.organization_id=m.organization_id AND ms.user_id=m.user_id WHERE m.organization_id=i.organization_id AND m.user_id=i.created_by AND (m.role IN ('owner','admin') OR (m.role='manager' AND (ms.scope='company' OR (ms.scope='location' AND NOT EXISTS (SELECT 1 FROM json_each(i.scope_json,'$.locationIds') ls WHERE NOT EXISTS (SELECT 1 FROM location_assignments la WHERE la.organization_id=i.organization_id AND la.user_id=i.created_by AND la.location_id=ls.value)) AND NOT EXISTS (SELECT 1 FROM json_each(i.scope_json,'$.unitIds') us JOIN units uu ON uu.organization_id=i.organization_id AND uu.id=us.value WHERE NOT EXISTS (SELECT 1 FROM location_assignments la WHERE la.organization_id=i.organization_id AND la.user_id=i.created_by AND la.location_id=uu.location_id)))))))",
          )
          .bind(user.id, now, invitation.id, hash, invitation.email, now),
      ];
      if (invitation.role === "cleaner") {
        statements.push(
          db
            .prepare(
              "INSERT INTO memberships (organization_id,user_id,role,created_at) SELECT i.organization_id,a.user_id,'cleaner',a.accepted_at FROM team_invitation_acceptances a JOIN team_invitations i ON i.id=a.invitation_id WHERE a.invitation_id=? AND a.user_id=? AND a.accepted_at=?",
            )
            .bind(invitation.id, user.id, now),
          db
            .prepare(
              "INSERT INTO cleaner_profiles (organization_id,user_id,cleaning_company_id,active,created_by,created_at,updated_at) SELECT i.organization_id,a.user_id,NULL,1,i.created_by,a.accepted_at,a.accepted_at FROM team_invitation_acceptances a JOIN team_invitations i ON i.id=a.invitation_id WHERE a.invitation_id=? AND a.user_id=? AND a.accepted_at=?",
            )
            .bind(invitation.id, user.id, now),
          db
            .prepare(
              "INSERT INTO cleaner_location_access (organization_id,user_id,location_id,assigned_by,assigned_at) SELECT i.organization_id,a.user_id,s.value,i.created_by,a.accepted_at FROM team_invitation_acceptances a JOIN team_invitations i ON i.id=a.invitation_id JOIN json_each(i.scope_json,'$.locationIds') s WHERE a.invitation_id=? AND a.user_id=? AND a.accepted_at=?",
            )
            .bind(invitation.id, user.id, now),
        );
      } else if (invitation.role === "maintenance") {
        statements.push(
          db
            .prepare(
              "INSERT INTO maintenance_workers (organization_id,user_id,display_name,active,created_by,created_at,updated_at) SELECT i.organization_id,a.user_id,u.name,1,i.created_by,a.accepted_at,a.accepted_at FROM team_invitation_acceptances a JOIN team_invitations i ON i.id=a.invitation_id JOIN user u ON u.id=a.user_id WHERE a.invitation_id=? AND a.user_id=? AND a.accepted_at=?",
            )
            .bind(invitation.id, user.id, now),
          db
            .prepare(
              "INSERT INTO maintenance_worker_locations (organization_id,user_id,location_id,assigned_by,assigned_at) SELECT i.organization_id,a.user_id,s.value,i.created_by,a.accepted_at FROM team_invitation_acceptances a JOIN team_invitations i ON i.id=a.invitation_id JOIN json_each(i.scope_json,'$.locationIds') s WHERE a.invitation_id=? AND a.user_id=? AND a.accepted_at=?",
            )
            .bind(invitation.id, user.id, now),
        );
      } else {
        statements.push(
          ...scope.unitIds.flatMap((unitId) => {
            const grantId = crypto.randomUUID();
            return [
              db
                .prepare(
                  "INSERT INTO owner_viewer_grants (id,organization_id,viewer_user_id,unit_id,granted_by,granted_at) SELECT ?,i.organization_id,a.user_id,?,i.created_by,a.accepted_at FROM team_invitation_acceptances a JOIN team_invitations i ON i.id=a.invitation_id WHERE a.invitation_id=? AND a.user_id=? AND a.accepted_at=?",
                )
                .bind(grantId, unitId, invitation.id, user.id, now),
              db
                .prepare(
                  "INSERT INTO owner_viewer_grant_events (id,organization_id,grant_id,actor_id,action,created_at) SELECT ?,i.organization_id,?,i.created_by,'granted',a.accepted_at FROM team_invitation_acceptances a JOIN team_invitations i ON i.id=a.invitation_id WHERE a.invitation_id=? AND a.user_id=? AND a.accepted_at=?",
                )
                .bind(
                  crypto.randomUUID(),
                  grantId,
                  invitation.id,
                  user.id,
                  now,
                ),
            ];
          }),
        );
      }
      statements.push(
        db
          .prepare(
            "UPDATE team_invitations SET status='accepted',accepted_by=?,accepted_at=?,updated_at=? WHERE id=? AND token_hash=? AND status='pending' AND expired_at IS NULL AND expires_at>? AND EXISTS (SELECT 1 FROM team_invitation_acceptances a WHERE a.invitation_id=team_invitations.id AND a.user_id=? AND a.accepted_at=?)",
          )
          .bind(user.id, now, now, invitation.id, hash, now, user.id, now),
        db
          .prepare(
            "INSERT INTO team_invitation_events (id,organization_id,invitation_id,actor_id,action,detail_json,created_at) SELECT ?,organization_id,invitation_id,user_id,'accepted',NULL,accepted_at FROM team_invitation_acceptances WHERE invitation_id=? AND user_id=? AND accepted_at=?",
          )
          .bind(crypto.randomUUID(), invitation.id, user.id, now),
        db
          .prepare(
            "INSERT INTO audit_events (id,organization_id,actor_id,action,created_at) SELECT ?,organization_id,user_id,?,accepted_at FROM team_invitation_acceptances WHERE invitation_id=? AND user_id=? AND accepted_at=?",
          )
          .bind(
            crypto.randomUUID(),
            `team.invitation.accepted.${invitation.role}`,
            invitation.id,
            user.id,
            now,
          ),
      );
      try {
        const results = await db.batch(statements);
        if (!results[0]?.meta.changes) {
          await releaseAcceptanceClaim(invitation.id, hash, user.id);
          return { error: "replayed" as const };
        }
        return {
          organizationId: invitation.organizationId,
          role: invitation.role,
        };
      } catch {
        await releaseAcceptanceClaim(invitation.id, hash, user.id);
        return { error: "role_conflict" as const };
      }
    },
  };
}
