import { betterAuth } from "better-auth";
import { d1Readiness } from "./adapters/d1";
import { d1Organizations } from "./adapters/organizations";
import { d1Portfolio } from "./adapters/portfolio";
import { handleApi } from "./http";
import { authorizeOrganization, businessInput } from "./organizations";
import {
  buildingInput,
  canManage,
  locationAssignmentInput,
  locationInput,
  roomInput,
  sharedAreaInput,
  unitInput,
  updateInput,
  type PortfolioKind,
} from "./portfolio";

interface Env {
  DB: D1Database;
  BETTER_AUTH_SECRET?: string;
  BETTER_AUTH_URL?: string;
}

function json(body: unknown, status = 200) {
  return Response.json(body, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

export default {
  async fetch(request, env) {
    const path = new URL(request.url).pathname;
    if (
      !path.startsWith("/api/auth/") &&
      path !== "/api/organizations" &&
      !path.startsWith("/api/organizations/")
    ) {
      return handleApi(request, d1Readiness(env.DB));
    }

    if (
      !env.BETTER_AUTH_SECRET ||
      env.BETTER_AUTH_SECRET.length < 32 ||
      !env.BETTER_AUTH_URL
    ) {
      return json({ error: "Authentication is unavailable." }, 503);
    }
    try {
      const baseURL = new URL(env.BETTER_AUTH_URL);
      const local = ["localhost", "127.0.0.1"].includes(baseURL.hostname);
      if (
        baseURL.protocol !== "https:" &&
        !(local && baseURL.protocol === "http:")
      ) {
        return json({ error: "Authentication is unavailable." }, 503);
      }
      if (
        request.method !== "GET" &&
        request.headers.get("Origin") !== baseURL.origin
      ) {
        return json({ error: "Request origin is forbidden." }, 403);
      }
      const audit = async (actor: string, action: string) => {
        await env.DB.prepare(
          "INSERT INTO audit_events VALUES (?, NULL, ?, ?, ?)",
        )
          .bind(crypto.randomUUID(), actor, action, new Date().toISOString())
          .run();
      };
      const auth = betterAuth({
        database: env.DB,
        baseURL: baseURL.origin,
        secret: env.BETTER_AUTH_SECRET,
        emailAndPassword: { enabled: true, minPasswordLength: 12 },
        advanced: {
          useSecureCookies: !local,
          database: { generateId: () => crypto.randomUUID() },
        },
        rateLimit: { enabled: !local, storage: "database" },
        databaseHooks: {
          user: {
            create: {
              after: async (user) => {
                await audit(user.id, "account.created");
              },
            },
          },
        },
      });
      if (path.startsWith("/api/auth/")) {
        const endpoints = new Set([
          "GET /api/auth/get-session",
          "POST /api/auth/sign-up/email",
          "POST /api/auth/sign-in/email",
          "POST /api/auth/sign-out",
        ]);
        if (!endpoints.has(request.method + " " + path))
          return json({ error: "Not found." }, 404);
        const response = await auth.handler(request);
        if (
          path.endsWith("/sign-up/email") &&
          !response.ok &&
          response.status < 500 &&
          response.status !== 429
        ) {
          return json(
            {
              error:
                "Registration could not be completed. Check your information or sign in.",
            },
            400,
          );
        }
        const result = new Response(response.body, response);
        result.headers.set("Cache-Control", "no-store");
        return result;
      }

      const session = await auth.api.getSession({ headers: request.headers });
      if (!session) return json({ error: "Sign in required." }, 401);
      const organizations = d1Organizations(env.DB);
      if (path === "/api/organizations" && request.method === "GET") {
        return json(await organizations.list(session.user.id));
      }
      if (path === "/api/organizations" && request.method === "POST") {
        const input = businessInput.safeParse(
          await request.json().catch(() => null),
        );
        if (!input.success)
          return json(
            { error: "Check the business information and try again." },
            400,
          );
        return json(
          { id: await organizations.create(session.user.id, input.data) },
          201,
        );
      }
      const portfolioMatch = path.match(
        /^\/api\/organizations\/([^/]+)\/portfolio(?:\/([^/]+))?(?:\/([^/]+))?$/,
      );
      if (portfolioMatch) {
        const organizationId = decodeURIComponent(portfolioMatch[1]);
        const resource = portfolioMatch[2] as
          PortfolioKind | "hierarchy" | "location-assignments" | undefined;
        const resourceId = portfolioMatch[3]
          ? decodeURIComponent(portfolioMatch[3])
          : undefined;
        const portfolio = d1Portfolio(env.DB);
        const scope = await portfolio.scope(session.user.id, organizationId);
        if (!scope) return json({ error: "Portfolio not found." }, 404);
        if (request.method === "GET" && !resource) {
          const query = new URL(request.url).searchParams;
          const limit = Math.min(
            Math.max(Number.parseInt(query.get("limit") ?? "24", 10) || 24, 1),
            50,
          );
          const items = await portfolio.list(scope, query.get("cursor"), limit);
          return json({
            items,
            nextCursor:
              items.length === limit
                ? (items.at(-1) as { id: string }).id
                : null,
          });
        }
        if (
          request.method === "GET" &&
          resource === "hierarchy" &&
          resourceId
        ) {
          const result = await portfolio.hierarchy(scope, resourceId);
          return result
            ? json(result)
            : json({ error: "Location not found." }, 404);
        }
        if (request.method === "GET" && resource === "units" && resourceId) {
          const result = await portfolio.unit(scope, resourceId);
          return result
            ? json(result)
            : json({ error: "Unit not found." }, 404);
        }
        if (request.method === "POST" && resource === "location-assignments") {
          if (scope.role !== "owner") return json({ error: "Forbidden." }, 403);
          const parsed = locationAssignmentInput.safeParse(
            await request.json().catch(() => null),
          );
          if (!parsed.success)
            return json({ error: "Check the assignment and try again." }, 400);
          return (await portfolio.assignLocation(
            scope,
            parsed.data.userId,
            parsed.data.locationId,
          ))
            ? json({ assigned: true }, 201)
            : json({ error: "Manager or location not found." }, 404);
        }
        const schemas = {
          locations: locationInput,
          buildings: buildingInput,
          units: unitInput,
          rooms: roomInput,
          "shared-areas": sharedAreaInput,
        } as const;
        if (resource && resource in schemas && request.method === "POST") {
          if (!canManage(scope)) return json({ error: "Forbidden." }, 403);
          if (resource === "locations" && scope.locationIds !== null)
            return json({ error: "Forbidden." }, 403);
          const parsed = schemas[resource as PortfolioKind].safeParse(
            await request.json().catch(() => null),
          );
          const idempotencyKey = request.headers.get("Idempotency-Key");
          if (!parsed.success || !idempotencyKey || idempotencyKey.length > 100)
            return json(
              { error: "Check the property information and try again." },
              400,
            );
          try {
            const result = await portfolio.create(
              scope,
              resource as PortfolioKind,
              parsed.data,
              idempotencyKey,
            );
            return json(result, result.replayed ? 200 : 201);
          } catch {
            return json({ error: "The selected parent is unavailable." }, 400);
          }
        }
        if (
          resource &&
          resourceId &&
          resource in schemas &&
          request.method === "PATCH"
        ) {
          if (!canManage(scope)) return json({ error: "Forbidden." }, 403);
          const parsed = updateInput.safeParse(
            await request.json().catch(() => null),
          );
          if (!parsed.success)
            return json(
              { error: "Check the property information and try again." },
              400,
            );
          return (await portfolio.update(
            scope,
            resource as PortfolioKind,
            resourceId,
            parsed.data,
          ))
            ? json({ id: resourceId })
            : json({ error: "Property record not found." }, 404);
        }
        return json({ error: "Method not allowed." }, 405);
      }
      if (request.method === "GET") {
        const membership = await authorizeOrganization(
          organizations,
          session.user.id,
          path.slice("/api/organizations/".length),
        );
        return membership
          ? json(membership)
          : json({ error: "Organization not found." }, 404);
      }
      return json({ error: "Method not allowed." }, 405);
    } catch (error) {
      console.error(
        "StayProof request failed",
        error instanceof Error ? error.name : "UnknownError",
      );
      return json({ error: "Request could not be completed." }, 500);
    }
  },
} satisfies ExportedHandler<Env>;
