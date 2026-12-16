import { betterAuth } from "better-auth";
import {
  captureEmailProvider,
  findCapturedEmail,
  listCapturedEmails,
  resendEmailProvider,
  takeCapturedEmail,
} from "./auth/email";
import { verifyTurnstile } from "./auth/turnstile";
import { localAuthenticationMode } from "./auth/local-mode";
import { isDuplicateAccountResponse } from "./auth/signup-response";
import {
  authenticationHeaders,
  authenticationIpHeader,
  trustedClientIp,
} from "./auth/client-ip";
import { d1Readiness } from "./adapters/d1";
import { d1Organizations } from "./adapters/organizations";
import { d1Portfolio } from "./adapters/portfolio";
import { d1Inventory } from "./adapters/inventory";
import { d1Cleaning } from "./adapters/cleaning";
import { d1Evidence } from "./adapters/evidence";
import { d1InspectionEvidence } from "./adapters/inspection-evidence";
import { d1Stays } from "./adapters/stays";
import { d1OperationalOverview } from "./adapters/overview";
import { d1Maintenance } from "./adapters/maintenance";
import { d1OwnerViewer } from "./adapters/owner-viewer";
import { d1TeamInvitations } from "./adapters/team-invitations";
import { d1Reports } from "./adapters/reports";
import { d1Qr } from "./adapters/qr";
import { d1ResponsibleStay } from "./adapters/responsible-stay";
import {
  stayCreateInput,
  stayTransitionInput,
  observationInput,
  discrepancyInput,
  investigationInput,
  investigationNoteInput,
  inspectionStartInput,
  inspectionObservationInput,
  inspectionSubmitInput,
} from "./stays";
import { r2PrivateStorage } from "./adapters/r2-storage";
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
import {
  inventoryCreateInput,
  inventoryKind,
  inventoryUpdateInput,
  serviceLinkInput,
} from "./inventory";
import {
  assignmentInput,
  cleanerInput,
  itemUpdateInput,
  jobInput,
  reviewInput,
  templateInput,
  versionInput,
} from "./cleaning";
import {
  maintenanceAssignInput,
  maintenanceJobInput,
  maintenanceReviewInput,
  maintenanceVersionInput,
  maintenanceWorkerInput,
  maintenanceWorkInput,
} from "./maintenance";
import { ownerViewerGrantInput } from "./owner-viewer";
import {
  invitationCreateInput,
  invitationTokenInput,
  staffAccessInput,
  staffDeactivateInput,
} from "./team-invitations";
import {
  lifecycleRequestInput,
  preservationHoldInput,
  reportGenerationInput,
  retentionPolicyInput,
} from "./reports";
import {
  qrGenerateInput,
  qrLifecycleInput,
  qrLookupInput,
  qrRequirementInput,
  qrReviewInput,
  qrVerificationInput,
} from "./qr";
import {
  responsibleStayParticipationInput,
  responsibleStayProgramInput,
  responsibleStayReadingInput,
  responsibleStayReviewInput,
} from "./responsible-stay";

interface Env {
  DB: D1Database;
  EVIDENCE_BUCKET: R2Bucket;
  APP_ENV?: "development" | "test" | "production";
  BETTER_AUTH_SECRET?: string;
  BETTER_AUTH_URL?: string;
  RESEND_API_KEY?: string;
  AUTH_EMAIL_FROM?: string;
  TURNSTILE_SITE_KEY?: string;
  TURNSTILE_SECRET_KEY?: string;
  TURNSTILE_HOSTNAME?: string;
  AUTH_EMAIL_CAPTURE_KEY?: string;
  AUTH_TOKEN_TTL_SECONDS?: string;
  LOCAL_AUTH_FAST_PATH?: string;
  LOCAL_D1_ISOLATED?: string;
  INVITATION_EMAIL_ENABLED?: string;
}

const apiSecurityHeaders = {
  "Cache-Control": "no-store",
  "Cross-Origin-Resource-Policy": "same-origin",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
  "Referrer-Policy": "no-referrer",
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
} as const;

function json(body: unknown, status = 200) {
  return Response.json(body, {
    status,
    headers: apiSecurityHeaders,
  });
}

function escapeHtml(value: string) {
  return value.replace(
    /[&<>"']/g,
    (character) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        character
      ]!,
  );
}

function localInbox() {
  const messages = listCapturedEmails();
  const rows = messages.length
    ? messages
        .map(
          (message) =>
            `<li><div><strong>${message.kind === "verification" ? "Verify email" : message.kind === "team-invitation" ? "Team invitation" : "Reset password"}</strong><span>${escapeHtml(message.to)}</span><time>${escapeHtml(message.createdAt)}</time></div><a href="/api/auth/dev-inbox/open?id=${encodeURIComponent(message.id)}">Open secure link</a></li>`,
        )
        .join("")
    : "<li class=empty>No captured email yet. Create an account or request a password reset, then refresh.</li>";
  return new Response(
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta http-equiv="refresh" content="10"><title>StayProof local inbox</title><style>body{margin:0;background:#f3f7f4;color:#183431;font:16px system-ui}.shell{max-width:760px;margin:auto;padding:32px 16px}header{display:flex;justify-content:space-between;align-items:center;gap:16px}h1{margin:4px 0}p,span,time{color:#58706b}ul{padding:0;display:grid;gap:12px}li{list-style:none;background:white;border:1px solid #d8e2dc;border-radius:14px;padding:16px;display:flex;justify-content:space-between;align-items:center;gap:16px}li div{display:grid;gap:4px}a{background:#187b73;color:white;padding:11px 15px;border-radius:10px;text-decoration:none;font-weight:700}.empty{display:block}small{color:#187b73;font-weight:700}@media(max-width:560px){header,li{align-items:stretch;flex-direction:column}a{text-align:center}}</style></head><body><main class="shell"><header><div><small>LOCAL DEVELOPMENT ONLY</small><h1>StayProof inbox</h1><p>Captured locally. No message was sent over the internet.</p></div><a href="/">Back to StayProof</a></header><ul>${rows}</ul></main></body></html>`,
    {
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "no-store",
        "X-Robots-Tag": "noindex, nofollow",
        "Content-Security-Policy":
          "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
      },
    },
  );
}

export default {
  async fetch(request, env, ctx) {
    const path = new URL(request.url).pathname;
    if (
      !path.startsWith("/api/auth/") &&
      !path.startsWith("/api/team-invitations") &&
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
      const requestUrl = new URL(request.url);
      const authenticationMode = localAuthenticationMode({
        appEnv: env.APP_ENV,
        configuredOrigin: baseURL.origin,
        requestOrigin: requestUrl.origin,
        fastPathSetting: env.LOCAL_AUTH_FAST_PATH,
        isolatedDatabaseSetting: env.LOCAL_D1_ISOLATED,
      });
      if (authenticationMode === "invalid")
        return json({ error: "Authentication configuration is invalid." }, 503);
      const local = authenticationMode.startsWith("local-");
      const fastPath = authenticationMode === "local-fast-path";
      const loopback = local;
      const configuredTtl = Number.parseInt(
        env.AUTH_TOKEN_TTL_SECONDS ?? "",
        10,
      );
      const tokenTtl =
        local && configuredTtl >= 1 && configuredTtl <= 3600
          ? configuredTtl
          : 3600;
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
      const captureEnabled =
        env.APP_ENV !== "production" &&
        loopback &&
        Boolean(env.AUTH_EMAIL_CAPTURE_KEY);
      const emailProvider = captureEnabled
        ? captureEmailProvider()
        : env.RESEND_API_KEY && env.AUTH_EMAIL_FROM
          ? resendEmailProvider(env.RESEND_API_KEY, env.AUTH_EMAIL_FROM)
          : null;
      const invitationDeliveryEnabled = Boolean(
        emailProvider &&
        (captureEnabled ||
          (env.INVITATION_EMAIL_ENABLED === "true" &&
            Boolean(env.AUTH_EMAIL_FROM) &&
            !env.AUTH_EMAIL_FROM?.toLowerCase().includes("@resend.dev"))),
      );
      const invitations = d1TeamInvitations(env.DB, {
        emailProvider,
        deliveryEnabled: invitationDeliveryEnabled,
        baseUrl: baseURL.origin,
      });
      const sendEmail = (
        kind: "verification" | "password-reset",
        to: string,
        actionUrl: string,
      ) => {
        if (!emailProvider) return;
        ctx.waitUntil(
          emailProvider
            .send({ kind, to, actionUrl })
            .catch((error) =>
              console.error(
                "Authentication email delivery failed",
                error instanceof Error ? error.name : "UnknownError",
              ),
            ),
        );
      };
      const browserResetUrl = (generatedUrl: string) => {
        const generated = new URL(generatedUrl);
        const token = generated.pathname.split("/").filter(Boolean).at(-1);
        if (!token) throw new Error("Password reset token is unavailable.");
        const requested = generated.searchParams.get("callbackURL");
        const target = requested
          ? new URL(requested, baseURL)
          : new URL(baseURL);
        if (target.origin !== baseURL.origin)
          throw new Error("Password reset callback origin is forbidden.");
        target.searchParams.set("auth", "reset");
        target.searchParams.set("token", token);
        return target.toString();
      };
      const auth = betterAuth({
        database: env.DB,
        baseURL: baseURL.origin,
        secret: env.BETTER_AUTH_SECRET,
        emailAndPassword: {
          enabled: true,
          minPasswordLength: 12,
          requireEmailVerification: !fastPath,
          revokeSessionsOnPasswordReset: true,
          resetPasswordTokenExpiresIn: tokenTtl,
          sendResetPassword: async ({ user, url }) =>
            sendEmail("password-reset", user.email, browserResetUrl(url)),
        },
        emailVerification: {
          sendOnSignUp: !fastPath,
          sendOnSignIn: true,
          autoSignInAfterVerification: false,
          expiresIn: tokenTtl,
          sendVerificationEmail: async ({ user, url }) =>
            sendEmail("verification", user.email, url),
        },
        advanced: {
          useSecureCookies: !local,
          database: { generateId: () => crypto.randomUUID() },
          ipAddress: { ipAddressHeaders: [authenticationIpHeader(local)] },
        },
        rateLimit: {
          enabled: !local,
          storage: "database",
          window: 60,
          max: 100,
          customRules: {
            "/sign-up/email": { window: 60, max: 10 },
            "/sign-in/email": { window: 60, max: 10 },
            "/send-verification-email": { window: 60, max: 5 },
            "/request-password-reset": { window: 60, max: 5 },
          },
        },
        databaseHooks: {
          user: {
            create: {
              before: async (user) => ({
                data: fastPath ? { ...user, emailVerified: true } : user,
              }),
              after: async (user) => {
                await audit(
                  user.id,
                  fastPath
                    ? "account.created.local-fast-path"
                    : "account.created",
                );
              },
            },
          },
        },
      });
      if (path.startsWith("/api/auth/")) {
        const authHeaders = authenticationHeaders(request, local);
        if (path === "/api/auth/dev-inbox" && request.method === "GET") {
          if (
            !captureEnabled ||
            new URL(request.url).hostname !== baseURL.hostname
          )
            return json({ error: "Not found." }, 404);
          return localInbox();
        }
        if (path === "/api/auth/dev-inbox/open" && request.method === "GET") {
          if (
            !captureEnabled ||
            new URL(request.url).hostname !== baseURL.hostname
          )
            return json({ error: "Not found." }, 404);
          const message = findCapturedEmail(
            new URL(request.url).searchParams.get("id") ?? "",
          );
          return message
            ? new Response(null, {
                status: 303,
                headers: {
                  Location: message.actionUrl,
                  "Cache-Control": "no-store",
                  "Referrer-Policy": "no-referrer",
                },
              })
            : json({ error: "Email not found." }, 404);
        }
        if (path === "/api/auth/test-email" && request.method === "GET") {
          if (
            !captureEnabled ||
            request.headers.get("X-StayProof-Test-Key") !==
              env.AUTH_EMAIL_CAPTURE_KEY
          )
            return json({ error: "Not found." }, 404);
          const query = new URL(request.url).searchParams;
          const email = query.get("email") ?? "";
          const kind = query.get("kind");
          if (
            kind !== "verification" &&
            kind !== "password-reset" &&
            kind !== "team-invitation"
          )
            return json({ error: "Not found." }, 404);
          const message = takeCapturedEmail(email, kind);
          return message
            ? json({ actionUrl: message.actionUrl })
            : json({ error: "Email not available." }, 404);
        }
        if (path === "/api/auth/security-config" && request.method === "GET") {
          return json({ turnstileSiteKey: env.TURNSTILE_SITE_KEY ?? null });
        }
        const endpoints = new Set([
          "GET /api/auth/get-session",
          "POST /api/auth/sign-up/email",
          "POST /api/auth/sign-in/email",
          "POST /api/auth/sign-out",
          "POST /api/auth/send-verification-email",
          "GET /api/auth/verify-email",
          "POST /api/auth/request-password-reset",
          "POST /api/auth/reset-password",
        ]);
        if (!endpoints.has(request.method + " " + path))
          return json({ error: "Not found." }, 404);
        const deliveryRoutes = new Set([
          "/api/auth/sign-up/email",
          "/api/auth/send-verification-email",
          "/api/auth/request-password-reset",
        ]);
        if (
          deliveryRoutes.has(path) &&
          !emailProvider &&
          !(fastPath && path === "/api/auth/sign-up/email")
        ) {
          return json({ error: "Email delivery is not configured." }, 503);
        }
        let authRequest: Request = request;
        const protectedByChallenge = new Map([
          ["/api/auth/sign-up/email", "signup"],
          ["/api/auth/send-verification-email", "resend"],
          ["/api/auth/request-password-reset", "password-reset"],
        ]);
        const challengeAction = protectedByChallenge.get(path);
        if (challengeAction && request.method === "POST") {
          const input = (await request
            .clone()
            .json()
            .catch(() => null)) as
            (Record<string, unknown> & { turnstileToken?: string }) | null;
          if (!input)
            return json(
              { error: "Check your information and try again." },
              400,
            );
          if (!local) {
            if (!env.TURNSTILE_SECRET_KEY || !env.TURNSTILE_SITE_KEY) {
              return json(
                { error: "Security verification is unavailable." },
                503,
              );
            }
            const valid = await verifyTurnstile({
              secret: env.TURNSTILE_SECRET_KEY,
              token: input.turnstileToken ?? "",
              remoteIp: trustedClientIp(request, local),
              expectedHostname: env.TURNSTILE_HOSTNAME ?? baseURL.hostname,
              expectedAction: challengeAction,
            });
            if (!valid)
              return json(
                { error: "Security verification failed. Please try again." },
                400,
              );
          }
          delete input.turnstileToken;
          authRequest = new Request(request.url, {
            method: request.method,
            headers: authHeaders,
            body: JSON.stringify(input),
          }) as typeof request;
        }
        if (authRequest === request)
          authRequest = new Request(request, { headers: authHeaders });
        const response = await auth.handler(authRequest);
        if (
          path.endsWith("/sign-up/email") &&
          !response.ok &&
          response.status < 500 &&
          response.status !== 429
        ) {
          if (fastPath && (await isDuplicateAccountResponse(response))) {
            return json({ token: null, user: null }, 200);
          }
          return json(
            {
              error:
                "Registration could not be completed. Check your information or sign in.",
            },
            400,
          );
        }
        if (path.endsWith("/sign-in/email") && response.status === 403) {
          return json(
            {
              error:
                "Verify your email before signing in. Open the local inbox or request a fresh verification email.",
              code: "EMAIL_VERIFICATION_REQUIRED",
            },
            403,
          );
        }
        if (path.endsWith("/sign-in/email") && response.status === 401) {
          return json(
            { error: "The email address or password is incorrect." },
            401,
          );
        }
        const result = new Response(response.body, response);
        for (const [name, value] of Object.entries(apiSecurityHeaders))
          result.headers.set(name, value);
        return result;
      }

      if (
        path === "/api/team-invitations/preview" &&
        request.method === "GET"
      ) {
        const token = new URL(request.url).searchParams.get("token") ?? "";
        const parsed = invitationTokenInput.safeParse({ token });
        if (!parsed.success)
          return json({ error: "Invitation not found." }, 404);
        const preview = await invitations.preview(parsed.data.token);
        return preview
          ? json(preview)
          : json({ error: "Invitation not found." }, 404);
      }

      const session = await auth.api.getSession({
        headers: authenticationHeaders(request, local),
      });
      if (!session) return json({ error: "Sign in required." }, 401);
      if (!session.user.emailVerified)
        return json(
          {
            error: "Verify your email to access this workspace.",
            code: "EMAIL_VERIFICATION_REQUIRED",
          },
          403,
        );
      if (
        path === "/api/team-invitations/accept" &&
        request.method === "POST"
      ) {
        const input = invitationTokenInput.safeParse(
          await request.json().catch(() => null),
        );
        if (!input.success)
          return json({ error: "Invitation not found." }, 404);
        const result = await invitations.accept(
          {
            id: session.user.id,
            email: session.user.email,
            verified: session.user.emailVerified,
          },
          input.data.token,
        );
        if ("error" in result) {
          const messages: Record<string, string> = {
            wrong_email:
              "Sign in with the verified email address that received this invitation.",
            expired:
              "This invitation has expired. Ask the manager to resend it.",
            revoked: "This invitation has been revoked.",
            accepted: "This invitation has already been accepted.",
            replayed: "This invitation has already been used.",
            role_conflict:
              "This account already has a conflicting role in the organization.",
            delivery_failed: "This invitation was not delivered successfully.",
            unverified: "Verify your email before accepting this invitation.",
            rate_limited: "Too many invitation attempts. Try again later.",
          };
          return json(
            {
              error:
                messages[result.error as keyof typeof messages] ??
                "Invitation not found.",
            },
            result.error === "rate_limited"
              ? 429
              : result.error === "wrong_email" || result.error === "unverified"
                ? 403
                : result.error === "role_conflict"
                  ? 409
                  : 400,
          );
        }
        return json(result);
      }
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
      const invitationMatch = path.match(
        /^\/api\/organizations\/([^/]+)\/team-invitations(?:\/([^/]+)\/(revoke|resend|history))?$/,
      );
      const staffMatch = path.match(
        /^\/api\/organizations\/([^/]+)\/team-members\/([^/]+)\/(access|deactivate)$/,
      );
      if (staffMatch) {
        if (request.method !== "POST")
          return json({ error: "Method not allowed." }, 405);
        const organizationId = decodeURIComponent(staffMatch[1]);
        const staffUserId = decodeURIComponent(staffMatch[2]);
        const action = staffMatch[3];
        const access = await invitations.managerAccess(
          session.user.id,
          organizationId,
        );
        if (!access) return json({ error: "Team management not found." }, 404);
        const body = await request.json().catch(() => null);
        if (action === "access") {
          const input = staffAccessInput.safeParse(body);
          if (!input.success)
            return json(
              { error: "Select a valid role and access scope." },
              400,
            );
          return (await invitations.updateStaff(
            access,
            staffUserId,
            input.data,
          ))
            ? json({ updated: true })
            : json({ error: "Team access not found." }, 404);
        }
        const input = staffDeactivateInput.safeParse(body);
        if (!input.success)
          return json({ error: "Select a valid team role." }, 400);
        return (await invitations.deactivateStaff(
          access,
          staffUserId,
          input.data.role,
        ))
          ? json({ deactivated: true })
          : json({ error: "Team access not found." }, 404);
      }
      if (invitationMatch) {
        const organizationId = decodeURIComponent(invitationMatch[1]);
        const invitationId = invitationMatch[2]
          ? decodeURIComponent(invitationMatch[2])
          : null;
        const action = invitationMatch[3] ?? null;
        const access = await invitations.managerAccess(
          session.user.id,
          organizationId,
        );
        if (!access) return json({ error: "Team management not found." }, 404);
        if (request.method === "GET" && !invitationId)
          return json({
            ...(await invitations.list(access)),
            configuration: await invitations.configuration(),
          });
        if (request.method === "POST" && !invitationId) {
          const input = invitationCreateInput.safeParse(
            await request.json().catch(() => null),
          );
          if (!input.success)
            return json(
              { error: "Check the email, role and access scope." },
              400,
            );
          const result = await invitations.create(access, input.data);
          if ("error" in result) {
            const messages = {
              delivery_not_configured:
                "Invitation email delivery requires a verified sender domain.",
              invalid_scope:
                "Select locations or apartments in your access scope.",
              role_conflict:
                "This account already has access to this organization.",
              duplicate: "A pending invitation already exists for this email.",
              rate_limited: "Too many invitation attempts. Try again later.",
            } as const;
            return json(
              {
                error:
                  messages[result.error as keyof typeof messages] ??
                  "Invitation could not be created.",
              },
              result.error === "delivery_not_configured"
                ? 503
                : result.error === "rate_limited"
                  ? 429
                  : 409,
            );
          }
          return json(result, 201);
        }
        if (request.method === "POST" && invitationId && action === "revoke")
          return (await invitations.revoke(access, invitationId))
            ? json({ revoked: true })
            : json({ error: "Pending invitation not found." }, 404);
        if (request.method === "POST" && invitationId && action === "resend")
          return (await invitations.resend(access, invitationId))
            ? json({ resent: true })
            : json({ error: "Invitation could not be resent." }, 400);
        if (request.method === "GET" && invitationId && action === "history") {
          const history = await invitations.history(access, invitationId);
          return history
            ? json(history)
            : json({ error: "Invitation not found." }, 404);
        }
        return json({ error: "Method not allowed." }, 405);
      }
      const reportMatch = path.match(
        /^\/api\/organizations\/([^/]+)\/reports(?:\/([^/]+)\/(manifest|download))?$/,
      );
      if (reportMatch) {
        const organizationId = decodeURIComponent(reportMatch[1]);
        const reportId = reportMatch[2]
          ? decodeURIComponent(reportMatch[2])
          : null;
        const action = reportMatch[3] ?? null;
        const reports = d1Reports(
          env.DB,
          r2PrivateStorage(env.EVIDENCE_BUCKET),
        );
        const access = await reports.access(session.user.id, organizationId);
        if (!access) return json({ error: "Reports not found." }, 404);
        if (request.method === "GET" && !reportId)
          return json(await reports.list(access));
        if (request.method === "POST" && !reportId) {
          const input = reportGenerationInput.safeParse(
            await request.json().catch(() => null),
          );
          if (!input.success)
            return json({ error: "Select a valid report source." }, 400);
          const result = await reports.generate(access, input.data);
          if ("error" in result) {
            const status = result.error === "limit" ? 429 : 404;
            return json(
              {
                error:
                  result.error === "limit"
                    ? "Report generation limit reached. Try again later."
                    : "Report source not found.",
              },
              status,
            );
          }
          return json(result, result.replayed ? 200 : 201);
        }
        if (request.method === "GET" && reportId && action === "manifest") {
          const value = await reports.manifest(access, reportId);
          return value
            ? json(value)
            : json({ error: "Report not found." }, 404);
        }
        if (request.method === "GET" && reportId && action === "download") {
          const object = await reports.download(access, reportId);
          return object
            ? new Response(object.body, {
                headers: {
                  "Content-Type": "application/pdf",
                  "Content-Disposition": `attachment; filename="stayproof-${reportId}.pdf"`,
                  "Cache-Control": "private, no-store",
                  "X-Content-Type-Options": "nosniff",
                  "X-Robots-Tag": "noindex, nofollow",
                },
              })
            : json({ error: "Report not found." }, 404);
        }
        return json({ error: "Method not allowed." }, 405);
      }
      const lifecycleMatch = path.match(
        /^\/api\/organizations\/([^/]+)\/evidence-lifecycle(?:\/(retention-policies|holds|requests))?$/,
      );
      if (lifecycleMatch) {
        const organizationId = decodeURIComponent(lifecycleMatch[1]);
        const resource = lifecycleMatch[2] ?? null;
        const reports = d1Reports(
          env.DB,
          r2PrivateStorage(env.EVIDENCE_BUCKET),
        );
        const access = await reports.access(session.user.id, organizationId);
        if (!access) return json({ error: "Evidence policy not found." }, 404);
        if (request.method === "GET" && !resource) {
          const value = await reports.policies(access);
          return value
            ? json(value)
            : json({ error: "Evidence policy not found." }, 404);
        }
        const body = await request.json().catch(() => null);
        if (request.method === "POST" && resource === "retention-policies") {
          const input = retentionPolicyInput.safeParse(body);
          if (!input.success)
            return json({ error: "Check the retention policy." }, 400);
          return (await reports.setPolicy(access, input.data))
            ? json({ updated: true })
            : json({ error: "Evidence policy not found." }, 404);
        }
        if (request.method === "POST" && resource === "holds") {
          const input = preservationHoldInput.safeParse(body);
          if (!input.success)
            return json({ error: "Check the preservation hold." }, 400);
          const id = await reports.hold(access, input.data);
          return id
            ? json({ id }, 201)
            : json({ error: "Evidence policy not found." }, 404);
        }
        if (request.method === "POST" && resource === "requests") {
          const input = lifecycleRequestInput.safeParse(body);
          if (!input.success)
            return json({ error: "Check the lifecycle request." }, 400);
          const value = await reports.requestLifecycle(access, input.data);
          return value
            ? json(value, value.replayed ? 200 : 201)
            : json({ error: "Evidence policy not found." }, 404);
        }
        return json({ error: "Method not allowed." }, 405);
      }
      const ownerViewerEvidenceMatch = path.match(
        /^\/api\/organizations\/([^/]+)\/owner-viewer\/evidence\/(cleaning|stay)\/([^/]+)\/(thumbnail|display)$/,
      );
      if (ownerViewerEvidenceMatch) {
        if (request.method !== "GET")
          return json({ error: "Method not allowed." }, 405);
        const organizationId = decodeURIComponent(ownerViewerEvidenceMatch[1]);
        const source = ownerViewerEvidenceMatch[2] as "cleaning" | "stay";
        const evidenceId = decodeURIComponent(ownerViewerEvidenceMatch[3]);
        const variant = ownerViewerEvidenceMatch[4] as "thumbnail" | "display";
        const service = d1OwnerViewer(
          env.DB,
          r2PrivateStorage(env.EVIDENCE_BUCKET),
        );
        const access = await service.viewerAccess(
          session.user.id,
          organizationId,
        );
        if (!access) return json({ error: "Owner view not found." }, 404);
        const object = await service.evidence(
          access,
          source,
          evidenceId,
          variant,
        );
        return object
          ? new Response(object.body, {
              headers: {
                "Content-Type": object.contentType,
                "Content-Disposition": "inline",
                "Cache-Control": "private, no-store",
                "X-Content-Type-Options": "nosniff",
              },
            })
          : json({ error: "Evidence not found." }, 404);
      }
      const ownerViewerUnitMatch = path.match(
        /^\/api\/organizations\/([^/]+)\/owner-viewer\/units\/([^/]+)$/,
      );
      if (ownerViewerUnitMatch) {
        if (request.method !== "GET")
          return json({ error: "Method not allowed." }, 405);
        const organizationId = decodeURIComponent(ownerViewerUnitMatch[1]);
        const unitId = decodeURIComponent(ownerViewerUnitMatch[2]);
        const service = d1OwnerViewer(
          env.DB,
          r2PrivateStorage(env.EVIDENCE_BUCKET),
        );
        const access = await service.viewerAccess(
          session.user.id,
          organizationId,
        );
        if (!access) return json({ error: "Owner view not found." }, 404);
        const value = await service.unit(access, unitId);
        return value
          ? json(value)
          : json({ error: "Property not found." }, 404);
      }
      const ownerViewerGrantMatch = path.match(
        /^\/api\/organizations\/([^/]+)\/owner-viewer\/grants(?:\/([^/]+)\/revoke)?$/,
      );
      if (ownerViewerGrantMatch) {
        const organizationId = decodeURIComponent(ownerViewerGrantMatch[1]);
        const grantId = ownerViewerGrantMatch[2]
          ? decodeURIComponent(ownerViewerGrantMatch[2])
          : null;
        const service = d1OwnerViewer(
          env.DB,
          r2PrivateStorage(env.EVIDENCE_BUCKET),
        );
        const access = await service.managerAccess(
          session.user.id,
          organizationId,
        );
        if (!access)
          return json({ error: "Owner access management not found." }, 404);
        if (request.method === "GET" && !grantId) {
          const [grants, units] = await Promise.all([
            service.listGrants(access),
            service.listManageableUnits(access),
          ]);
          return json({ grants, units });
        }
        if (request.method === "POST" && !grantId) {
          const input = ownerViewerGrantInput.safeParse(
            await request.json().catch(() => null),
          );
          if (!input.success)
            return json({ error: "Check the viewer and properties." }, 400);
          const result = await service.grant(access, input.data);
          return result
            ? json(result, 201)
            : json(
                {
                  error:
                    "Use an existing verified account without an operational role, and select properties in your scope.",
                },
                400,
              );
        }
        if (request.method === "POST" && grantId) {
          return (await service.revoke(access, grantId))
            ? json({ revoked: true })
            : json({ error: "Grant not found." }, 404);
        }
        return json({ error: "Method not allowed." }, 405);
      }
      const ownerViewerDashboardMatch = path.match(
        /^\/api\/organizations\/([^/]+)\/owner-viewer\/dashboard$/,
      );
      if (ownerViewerDashboardMatch) {
        if (request.method !== "GET")
          return json({ error: "Method not allowed." }, 405);
        const organizationId = decodeURIComponent(ownerViewerDashboardMatch[1]);
        const service = d1OwnerViewer(
          env.DB,
          r2PrivateStorage(env.EVIDENCE_BUCKET),
        );
        const access = await service.viewerAccess(
          session.user.id,
          organizationId,
        );
        return access
          ? json(await service.dashboard(access))
          : json({ error: "Owner view not found." }, 404);
      }
      // Phase 4C: only authorized owner/admin/manager identities can manage stays.
      const overviewMatch = path.match(
        /^\/api\/organizations\/([^/]+)\/overview$/,
      );
      if (overviewMatch) {
        if (request.method !== "GET")
          return json({ error: "Method not allowed." }, 405);
        const organizationId = decodeURIComponent(overviewMatch[1]);
        const overview = d1OperationalOverview(env.DB);
        const access = await overview.access(session.user.id, organizationId);
        if (!access)
          return json({ error: "Operational overview not found." }, 404);
        const locationId = new URL(request.url).searchParams.get("locationId");
        if (locationId && !/^[0-9a-f-]{36}$/i.test(locationId))
          return json({ error: "Invalid location filter." }, 400);
        const value = await overview.load(access, {
          ...(locationId ? { locationId } : {}),
        });
        return value
          ? json(value)
          : json({ error: "Operational overview not found." }, 404);
      }
      const maintenanceEvidenceMatch = path.match(
        /^\/api\/organizations\/([^/]+)\/maintenance-jobs\/([^/]+)\/evidence(?:\/([^/]+))?$/,
      );
      if (maintenanceEvidenceMatch) {
        const organizationId = decodeURIComponent(maintenanceEvidenceMatch[1]);
        const jobId = decodeURIComponent(maintenanceEvidenceMatch[2]);
        const evidenceId = maintenanceEvidenceMatch[3]
          ? decodeURIComponent(maintenanceEvidenceMatch[3])
          : undefined;
        const service = d1Maintenance(
          env.DB,
          r2PrivateStorage(env.EVIDENCE_BUCKET),
        );
        const access = await service.access(session.user.id, organizationId);
        if (!access)
          return json({ error: "Maintenance workspace not found." }, 404);
        if (request.method === "POST" && !evidenceId) {
          const kind = request.headers.get("x-evidence-kind") ?? "";
          const key = request.headers.get("idempotency-key") ?? "";
          if (
            !/^(report|before_repair|repair|receipt)$/.test(kind) ||
            key.length < 8 ||
            key.length > 200
          )
            return json({ error: "Valid evidence metadata is required." }, 400);
          const value = await service.upload(access, jobId, kind, request, key);
          return value
            ? json(value, value.replayed ? 200 : 201)
            : json({ error: "Evidence could not be accepted." }, 400);
        }
        if (request.method === "GET" && evidenceId) {
          const object = await service.deliver(access, jobId, evidenceId);
          return object
            ? new Response(object.body, {
                headers: {
                  "Content-Type": object.contentType,
                  "Cache-Control": "private, no-store",
                  "X-Content-Type-Options": "nosniff",
                },
              })
            : json({ error: "Evidence not found." }, 404);
        }
        return json({ error: "Method not allowed." }, 405);
      }
      const maintenanceMatch = path.match(
        /^\/api\/organizations\/([^/]+)\/(maintenance-workers|maintenance-jobs)(?:\/([^/]+))?(?:\/(assign|start|submit|review|close))?$/,
      );
      if (maintenanceMatch) {
        const organizationId = decodeURIComponent(maintenanceMatch[1]);
        const resource = maintenanceMatch[2];
        const jobId = maintenanceMatch[3]
          ? decodeURIComponent(maintenanceMatch[3])
          : undefined;
        const action = maintenanceMatch[4];
        const service = d1Maintenance(
          env.DB,
          r2PrivateStorage(env.EVIDENCE_BUCKET),
        );
        const access = await service.access(session.user.id, organizationId);
        if (!access)
          return json({ error: "Maintenance workspace not found." }, 404);
        if (resource === "maintenance-workers") {
          if (request.method === "GET")
            return json(await service.listWorkers(access));
          if (request.method === "POST") {
            const parsed = maintenanceWorkerInput.safeParse(
              await request.json().catch(() => null),
            );
            if (!parsed.success)
              return json({ error: "Check the technician information." }, 400);
            const value = await service.addWorker(access, parsed.data);
            return value
              ? json(value, 201)
              : json(
                  { error: "Use a verified account and authorized locations." },
                  400,
                );
          }
        }
        if (resource === "maintenance-jobs" && !jobId) {
          if (request.method === "GET") return json(await service.list(access));
          if (request.method === "POST") {
            const parsed = maintenanceJobInput.safeParse(
              await request.json().catch(() => null),
            );
            const key = request.headers.get("idempotency-key") ?? "";
            if (!parsed.success || key.length < 8 || key.length > 200)
              return json({ error: "Check the fault report." }, 400);
            const value = await service.create(access, parsed.data, key);
            return value
              ? json(value, value.replayed ? 200 : 201)
              : json({ error: "The selected asset is unavailable." }, 400);
          }
        }
        if (
          resource === "maintenance-jobs" &&
          jobId &&
          !action &&
          request.method === "GET"
        ) {
          const value = await service.detail(access, jobId);
          return value
            ? json(value)
            : json({ error: "Maintenance job not found." }, 404);
        }
        const body = await request.json().catch(() => null);
        if (request.method !== "POST")
          return json({ error: "Method not allowed." }, 405);
        if (action === "assign") {
          const parsed = maintenanceAssignInput.safeParse(body);
          return parsed.success &&
            (await service.assign(access, jobId!, parsed.data))
            ? json({ id: jobId })
            : json({ error: "Assignment is unavailable or changed." }, 409);
        }
        if (action === "start" || action === "close") {
          const parsed = maintenanceVersionInput.safeParse(body);
          const changed =
            parsed.success &&
            (action === "start"
              ? await service.start(access, jobId!, parsed.data.version)
              : await service.close(access, jobId!, parsed.data.version));
          return changed
            ? json({ id: jobId })
            : json({ error: "Job state changed or access was denied." }, 409);
        }
        if (action === "submit") {
          const parsed = maintenanceWorkInput.safeParse(body);
          return parsed.success &&
            (await service.submit(access, jobId!, parsed.data))
            ? json({ id: jobId })
            : json(
                { error: "Repair submission is unavailable or changed." },
                409,
              );
        }
        if (action === "review") {
          const parsed = maintenanceReviewInput.safeParse(body);
          return parsed.success &&
            (await service.review(access, jobId!, parsed.data))
            ? json({ id: jobId })
            : json(
                { error: "Independent review is unavailable or changed." },
                409,
              );
        }
        return json({ error: "Method not allowed." }, 405);
      }
      const inspectionMatch = path.match(
        /^\/api\/organizations\/([^/]+)\/stays\/([^/]+)\/(inspections|comparison)(?:\/([^/]+))?(?:\/(observations|submit|evidence))?(?:\/([^/]+))?(?:\/(thumbnail|display|original))?$/,
      );
      if (inspectionMatch) {
        const organizationId = decodeURIComponent(inspectionMatch[1]);
        const stayId = decodeURIComponent(inspectionMatch[2]);
        const root = inspectionMatch[3];
        const inspectionId = inspectionMatch[4]
          ? decodeURIComponent(inspectionMatch[4])
          : undefined;
        const action = inspectionMatch[5];
        const evidenceId = inspectionMatch[6]
          ? decodeURIComponent(inspectionMatch[6])
          : undefined;
        const variant = inspectionMatch[7] as
          "thumbnail" | "display" | "original" | undefined;
        const service = d1Stays(env.DB);
        const access = await service.access(session.user.id, organizationId);
        if (!access)
          return json({ error: "Inspection workspace not found." }, 404);
        if (root === "comparison" && request.method === "GET") {
          const value = await service.comparison(access, stayId);
          return value ? json(value) : json({ error: "Stay not found." }, 404);
        }
        if (root !== "inspections")
          return json({ error: "Method not allowed." }, 405);
        if (!inspectionId && request.method === "POST") {
          const parsed = inspectionStartInput.safeParse(
            await request.json().catch(() => null),
          );
          const key = request.headers.get("Idempotency-Key");
          if (!parsed.success || !key || key.length > 100)
            return json({ error: "Inspection request is invalid." }, 400);
          const value = await service.startInspection(
            access,
            stayId,
            parsed.data.phase,
            key,
          );
          return "error" in value
            ? json(
                { error: "Inspection cannot start in this stay state." },
                409,
              )
            : json(value, value.replayed ? 200 : 201);
        }
        if (!inspectionId) return json({ error: "Inspection not found." }, 404);
        if (!action && request.method === "GET") {
          const value = await service.inspection(access, stayId, inspectionId);
          return value
            ? json(value)
            : json({ error: "Inspection not found." }, 404);
        }
        if (action === "observations" && request.method === "POST") {
          const parsed = inspectionObservationInput.safeParse(
            await request.json().catch(() => null),
          );
          const key = request.headers.get("Idempotency-Key");
          if (!parsed.success || !key || key.length > 100)
            return json({ error: "Observation is invalid." }, 400);
          const value = await service.observeInspection(
            access,
            stayId,
            inspectionId,
            parsed.data,
            key,
          );
          return "error" in value
            ? json({ error: "Observation changed or is out of scope." }, 409)
            : json(value, value.replayed ? 200 : 201);
        }
        if (action === "submit" && request.method === "POST") {
          const parsed = inspectionSubmitInput.safeParse(
            await request.json().catch(() => null),
          );
          const key = request.headers.get("Idempotency-Key");
          if (!parsed.success || !key || key.length > 100)
            return json({ error: "Submission is invalid." }, 400);
          const value = await service.submitInspection(
            access,
            stayId,
            inspectionId,
            parsed.data.version,
            key,
          );
          return "error" in value
            ? json(
                {
                  error:
                    value.error === "incomplete"
                      ? "Record a condition for every inventory item before submitting."
                      : "Inspection changed or cannot be submitted.",
                },
                409,
              )
            : json(value);
        }
        if (action === "evidence") {
          const evidence = d1InspectionEvidence(
            env.DB,
            r2PrivateStorage(env.EVIDENCE_BUCKET),
          );
          if (request.method === "POST" && !evidenceId) {
            const key = request.headers.get("Idempotency-Key");
            const form = await request.formData().catch(() => null);
            const original = form?.get("original");
            const thumbnail = form?.get("thumbnail");
            const display = form?.get("display");
            const observationId = String(form?.get("observationId") || "");
            if (
              !key ||
              key.length > 100 ||
              !form ||
              !observationId ||
              !(original instanceof File) ||
              !(thumbnail instanceof File) ||
              !(display instanceof File)
            )
              return json({ error: "Choose a valid image and retry." }, 400);
            const value = await evidence.upload(
              access,
              stayId,
              inspectionId,
              {
                observationId,
                deviceCapturedAt:
                  String(form.get("deviceCapturedAt") || "") || undefined,
                captureOffset:
                  String(form.get("captureOffset") || "") || undefined,
                original,
                thumbnail,
                display,
              },
              key,
            );
            return "error" in value
              ? json(
                  { error: "Photo could not be validated or attached." },
                  400,
                )
              : json(value, value.replayed ? 200 : 201);
          }
          if (request.method === "GET" && evidenceId && variant) {
            const object = await evidence.deliver(
              access,
              stayId,
              inspectionId,
              evidenceId,
              variant,
            );
            return object
              ? new Response(object.body, {
                  headers: {
                    "Content-Type": object.contentType,
                    "Cache-Control": "private, no-store",
                    "X-Content-Type-Options": "nosniff",
                  },
                })
              : json({ error: "Evidence not found." }, 404);
          }
        }
        return json({ error: "Method not allowed." }, 405);
      }
      const responsibleStayMatch = path.match(
        /^\/api\/organizations\/([^/]+)\/responsible-stay(?:\/(configuration|participations))?(?:\/([^/]+))?(?:\/(readings|review))?$/,
      );
      if (responsibleStayMatch) {
        const organizationId = decodeURIComponent(responsibleStayMatch[1]);
        const resource = responsibleStayMatch[2];
        const participationId = responsibleStayMatch[3]
          ? decodeURIComponent(responsibleStayMatch[3])
          : undefined;
        const action = responsibleStayMatch[4];
        const service = d1ResponsibleStay(env.DB);
        const access = await service.access(session.user.id, organizationId);
        if (!access)
          return json({ error: "Responsible Stay workspace not found." }, 404);
        if (!resource && request.method === "GET")
          return json(await service.dashboard(access));
        if (resource === "configuration" && request.method === "POST") {
          const parsed = responsibleStayProgramInput.safeParse(
            await request.json().catch(() => null),
          );
          if (!parsed.success)
            return json({ error: "Check the programme configuration." }, 400);
          const value = await service.configure(access, parsed.data);
          return "error" in value
            ? json(
                {
                  error:
                    value.error === "conflict"
                      ? "Programme settings changed. Refresh and retry."
                      : "Programme configuration is invalid or out of scope.",
                },
                value.error === "conflict"
                  ? 409
                  : value.error === "forbidden"
                    ? 403
                    : 400,
              )
            : json(value);
        }
        if (
          resource === "participations" &&
          !participationId &&
          request.method === "POST"
        ) {
          const parsed = responsibleStayParticipationInput.safeParse(
            await request.json().catch(() => null),
          );
          const key = request.headers.get("Idempotency-Key") ?? "";
          if (!parsed.success || key.length < 8 || key.length > 100)
            return json({ error: "Participation record is invalid." }, 400);
          const value = await service.enroll(access, parsed.data, key);
          return "error" in value
            ? json(
                {
                  error:
                    value.error === "disabled"
                      ? "Responsible Stay is not active."
                      : "The stay cannot participate under the current programme.",
                },
                value.error === "idempotency" ? 409 : 400,
              )
            : json(value, value.replayed ? 200 : 201);
        }
        if (
          resource === "participations" &&
          participationId &&
          !action &&
          request.method === "GET"
        ) {
          const value = await service.detail(access, participationId);
          return value
            ? json(value)
            : json({ error: "Participation not found." }, 404);
        }
        if (
          resource === "participations" &&
          participationId &&
          action === "readings" &&
          request.method === "POST"
        ) {
          const parsed = responsibleStayReadingInput.safeParse(
            await request.json().catch(() => null),
          );
          if (!parsed.success)
            return json({ error: "Meter reading is invalid." }, 400);
          const value = await service.recordReading(
            access,
            participationId,
            parsed.data,
          );
          return "error" in value
            ? json(
                {
                  error:
                    value.error === "evidence"
                      ? "Reliable readings require authorized photographic evidence."
                      : "The meter reading could not be recorded.",
                },
                value.error === "duplicate" ? 409 : 400,
              )
            : json(value, 201);
        }
        if (
          resource === "participations" &&
          participationId &&
          action === "review" &&
          request.method === "POST"
        ) {
          const parsed = responsibleStayReviewInput.safeParse(
            await request.json().catch(() => null),
          );
          if (!parsed.success)
            return json({ error: "Review decision is invalid." }, 400);
          const value = await service.review(
            access,
            participationId,
            parsed.data,
          );
          return "error" in value
            ? json(
                {
                  error:
                    value.error === "incomplete"
                      ? "Condition evidence or an investigation still requires review."
                      : "Review transition is unavailable or changed.",
                },
                409,
              )
            : json(value);
        }
        return json({ error: "Method not allowed." }, 405);
      }
      const stayMatch = path.match(
        /^\/api\/organizations\/([^/]+)\/stays(?:\/([^/]+))?(?:\/(transition|observations|inventory|discrepancies))?(?:\/([^/]+))?(?:\/(transition|notes))?$/,
      );
      if (stayMatch) {
        const organizationId = decodeURIComponent(stayMatch[1]);
        const stayId = stayMatch[2]
          ? decodeURIComponent(stayMatch[2])
          : undefined;
        const resource = stayMatch[3],
          discrepancyId = stayMatch[4],
          action = stayMatch[5];
        const service = d1Stays(env.DB);
        const access = await service.access(session.user.id, organizationId);
        if (!access) return json({ error: "Stay workspace not found." }, 404);
        if (request.method === "GET" && !stayId)
          return json(await service.list(access));
        if (request.method === "POST" && !stayId) {
          const parsed = stayCreateInput.safeParse(
            await request.json().catch(() => null),
          );
          const key = request.headers.get("Idempotency-Key");
          if (!parsed.success || !key || key.length > 100)
            return json({ error: "Check stay details and retry." }, 400);
          const value = await service.create(access, parsed.data, key);
          return "error" in value
            ? json(
                {
                  error:
                    value.error === "overlap"
                      ? "The apartment has an overlapping stay."
                      : "Stay cannot be created.",
                },
                value.error === "overlap" ? 409 : 404,
              )
            : json(value, value.replayed ? 200 : 201);
        }
        if (!stayId) return json({ error: "Not found." }, 404);
        if (request.method === "GET" && !resource) {
          const value = await service.detail(access, stayId);
          return value ? json(value) : json({ error: "Stay not found." }, 404);
        }
        if (
          request.method === "GET" &&
          resource === "inventory" &&
          !discrepancyId
        ) {
          const value = await service.inventory(access, stayId);
          return value ? json(value) : json({ error: "Stay not found." }, 404);
        }
        if (
          request.method === "POST" &&
          resource === "transition" &&
          !discrepancyId
        ) {
          const parsed = stayTransitionInput.safeParse(
            await request.json().catch(() => null),
          );
          if (!parsed.success)
            return json({ error: "Invalid transition." }, 400);
          const value = await service.transition(access, stayId, parsed.data);
          return "error" in value
            ? json({ error: "Stay changed or transition not allowed." }, 409)
            : json(value);
        }
        if (
          request.method === "POST" &&
          resource === "observations" &&
          !discrepancyId
        ) {
          const parsed = observationInput.safeParse(
            await request.json().catch(() => null),
          );
          if (!parsed.success)
            return json({ error: "Invalid condition observation." }, 400);
          const value = await service.observe(access, stayId, parsed.data);
          return "error" in value
            ? json(
                {
                  error:
                    "Observation cannot be recorded in this stay or inventory scope.",
                },
                409,
              )
            : json(value, 201);
        }
        if (resource === "discrepancies") {
          if (!discrepancyId && request.method === "POST") {
            const parsed = discrepancyInput.safeParse(
              await request.json().catch(() => null),
            );
            if (!parsed.success)
              return json({ error: "Invalid discrepancy." }, 400);
            const value = await service.openDiscrepancy(
              access,
              stayId,
              parsed.data,
            );
            return "error" in value
              ? json({ error: "Discrepancy could not be linked." }, 409)
              : json(value, 201);
          }
          if (discrepancyId && request.method === "GET" && !action) {
            const value = await service.discrepancy(
              access,
              stayId,
              discrepancyId,
            );
            return value
              ? json(value)
              : json({ error: "Discrepancy not found." }, 404);
          }
          if (
            discrepancyId &&
            action === "transition" &&
            request.method === "POST"
          ) {
            const parsed = investigationInput.safeParse(
              await request.json().catch(() => null),
            );
            if (!parsed.success)
              return json({ error: "Invalid investigation change." }, 400);
            const value = await service.investigate(
              access,
              stayId,
              discrepancyId,
              parsed.data,
            );
            return "error" in value
              ? json(
                  {
                    error: "Investigation changed or transition not permitted.",
                  },
                  409,
                )
              : json(value);
          }
          if (
            discrepancyId &&
            action === "notes" &&
            request.method === "POST"
          ) {
            const parsed = investigationNoteInput.safeParse(
              await request.json().catch(() => null),
            );
            if (!parsed.success)
              return json({ error: "Enter an investigation note." }, 400);
            const value = await service.addNote(
              access,
              stayId,
              discrepancyId,
              parsed.data.note,
            );
            return value
              ? json(value)
              : json({ error: "Discrepancy not found." }, 404);
          }
        }
        return json({ error: "Method not allowed." }, 405);
      }
      const evidenceMatch = path.match(
        /^\/api\/organizations\/([^/]+)\/cleaning-jobs\/([^/]+)\/evidence(?:\/([^/]+)\/(thumbnail|display|original))?$/,
      );
      if (evidenceMatch) {
        const organizationId = decodeURIComponent(evidenceMatch[1]);
        const jobId = decodeURIComponent(evidenceMatch[2]);
        const evidenceId = evidenceMatch[3]
          ? decodeURIComponent(evidenceMatch[3])
          : undefined;
        const variant = evidenceMatch[4] as
          "thumbnail" | "display" | "original" | undefined;
        const cleaning = d1Cleaning(env.DB);
        const access = await cleaning.access(session.user.id, organizationId);
        if (!access)
          return json({ error: "Evidence workspace not found." }, 404);
        const evidence = d1Evidence(
          env.DB,
          r2PrivateStorage(env.EVIDENCE_BUCKET),
        );
        if (request.method === "POST" && !evidenceId) {
          const key = request.headers.get("Idempotency-Key");
          const type = request.headers.get("content-type") ?? "";
          if (
            !key ||
            key.length > 100 ||
            !type.startsWith("multipart/form-data")
          )
            return json({ error: "Evidence upload is invalid." }, 400);
          const form = await request.formData().catch(() => null);
          const original = form?.get("original");
          const thumbnail = form?.get("thumbnail");
          const display = form?.get("display");
          const stage = form?.get("stage");
          if (
            !form ||
            !(original instanceof File) ||
            !(thumbnail instanceof File) ||
            !(display instanceof File) ||
            (stage !== "before" && stage !== "after")
          )
            return json({ error: "Choose a valid image and try again." }, 400);
          const result = await evidence.upload(
            access,
            jobId,
            {
              stage,
              jobItemId: String(form.get("jobItemId") || "") || undefined,
              deviceCapturedAt:
                String(form.get("deviceCapturedAt") || "") || undefined,
              captureOffset:
                String(form.get("captureOffset") || "") || undefined,
              priorEvidenceId:
                String(form.get("priorEvidenceId") || "") || undefined,
              original,
              thumbnail,
              display,
            },
            key,
          );
          if ("error" in result) {
            const failure = result.error ?? "invalid";
            const status = ["forbidden", "scope"].includes(failure)
              ? 404
              : failure === "closed"
                ? 409
                : 400;
            return json(
              {
                error:
                  failure === "size"
                    ? "Image is too large. Originals must be 8 MB or less."
                    : failure === "closed"
                      ? "Evidence can only be added while assigned work is in progress."
                      : "The image could not be validated or attached to this job.",
              },
              status,
            );
          }
          return json(result, result.replayed ? 200 : 201);
        }
        if (request.method === "GET" && evidenceId && variant) {
          const object = await evidence.deliver(
            access,
            jobId,
            evidenceId,
            variant,
          );
          return object
            ? new Response(object.body, {
                headers: {
                  "Content-Type": object.contentType,
                  "Cache-Control": "private, no-store",
                  "Content-Disposition": "inline",
                  "X-Content-Type-Options": "nosniff",
                },
              })
            : json({ error: "Evidence not found." }, 404);
        }
        return json({ error: "Method not allowed." }, 405);
      }
      const cleaningMatch = path.match(
        /^\/api\/organizations\/([^/]+)\/(cleaners|checklist-templates|cleaning-jobs)(?:\/([^/]+))?(?:\/(assign|start|submit|review|items|cancel|close))?(?:\/([^/]+))?$/,
      );
      if (cleaningMatch) {
        const organizationId = decodeURIComponent(cleaningMatch[1]);
        const resource = cleaningMatch[2];
        const resourceId = cleaningMatch[3]
          ? decodeURIComponent(cleaningMatch[3])
          : undefined;
        const action = cleaningMatch[4];
        const childId = cleaningMatch[5]
          ? decodeURIComponent(cleaningMatch[5])
          : undefined;
        const cleaning = d1Cleaning(env.DB);
        const access = await cleaning.access(session.user.id, organizationId);
        if (!access)
          return json({ error: "Cleaning workspace not found." }, 404);
        if (resource === "cleaners") {
          if (request.method === "GET")
            return json(await cleaning.listCleaners(access));
          if (request.method === "POST") {
            const parsed = cleanerInput.safeParse(
              await request.json().catch(() => null),
            );
            if (!parsed.success)
              return json(
                { error: "Check the cleaner information and try again." },
                400,
              );
            const result = await cleaning.addCleaner(access, parsed.data);
            return result
              ? json(result, 201)
              : json(
                  {
                    error:
                      "Use an existing verified cleaner account that is not already assigned another role.",
                  },
                  400,
                );
          }
        }
        if (resource === "checklist-templates") {
          if (request.method === "GET")
            return json(await cleaning.listTemplates(access));
          if (request.method === "POST") {
            const parsed = templateInput.safeParse(
              await request.json().catch(() => null),
            );
            if (!parsed.success)
              return json(
                { error: "Check the checklist template and try again." },
                400,
              );
            const result = resourceId
              ? await cleaning.versionTemplate(access, resourceId, parsed.data)
              : await cleaning.createTemplate(access, parsed.data);
            return result
              ? json(result, 201)
              : json({ error: "Forbidden." }, 403);
          }
        }
        if (resource === "cleaning-jobs") {
          if (request.method === "GET" && !resourceId)
            return json(await cleaning.listJobs(access));
          if (request.method === "GET" && resourceId && !action) {
            const result = await cleaning.detail(access, resourceId);
            return result
              ? json(result)
              : json({ error: "Cleaning job not found." }, 404);
          }
          if (request.method === "POST" && !resourceId) {
            const parsed = jobInput.safeParse(
              await request.json().catch(() => null),
            );
            const key = request.headers.get("Idempotency-Key");
            if (!parsed.success || !key || key.length > 100)
              return json(
                { error: "Check the job information and try again." },
                400,
              );
            const result = await cleaning.createJob(access, parsed.data, key);
            return result
              ? json(result, result.replayed ? 200 : 201)
              : json(
                  { error: "The unit, template or cleaner is unavailable." },
                  400,
                );
          }
          if (request.method === "POST" && resourceId && action === "assign") {
            const parsed = assignmentInput.safeParse(
              await request.json().catch(() => null),
            );
            return parsed.success &&
              (await cleaning.assign(access, resourceId, parsed.data))
              ? json({ updated: true })
              : json(
                  { error: "Job changed or assignment is unavailable." },
                  409,
                );
          }
          if (request.method === "POST" && resourceId && action === "start") {
            const parsed = versionInput.safeParse(
              await request.json().catch(() => null),
            );
            return parsed.success &&
              (await cleaning.start(access, resourceId, parsed.data.version))
              ? json({ updated: true })
              : json({ error: "Job changed or cannot be started." }, 409);
          }
          if (
            request.method === "PATCH" &&
            resourceId &&
            action === "items" &&
            childId
          ) {
            const parsed = itemUpdateInput.safeParse(
              await request.json().catch(() => null),
            );
            return parsed.success &&
              (await cleaning.updateItem(
                access,
                resourceId,
                childId,
                parsed.data,
              ))
              ? json({ updated: true })
              : json({ error: "Job changed. Refresh before continuing." }, 409);
          }
          if (request.method === "POST" && resourceId && action === "submit") {
            const parsed = versionInput.safeParse(
              await request.json().catch(() => null),
            );
            const key = request.headers.get("Idempotency-Key");
            if (!parsed.success || !key || key.length > 100)
              return json({ error: "Submission information is invalid." }, 400);
            const result = await cleaning.submit(
              access,
              resourceId,
              parsed.data.version,
              key,
            );
            return result
              ? json(result, result.replayed ? 200 : 201)
              : json(
                  {
                    error:
                      "Complete every required check or refresh the changed job.",
                  },
                  409,
                );
          }
          if (request.method === "POST" && resourceId && action === "review") {
            const parsed = reviewInput.safeParse(
              await request.json().catch(() => null),
            );
            return parsed.success &&
              (await cleaning.review(access, resourceId, parsed.data))
              ? json({ updated: true })
              : json(
                  {
                    error:
                      "Only an authorized manager can review the latest submission.",
                  },
                  409,
                );
          }
          if (
            request.method === "POST" &&
            resourceId &&
            (action === "cancel" || action === "close")
          ) {
            const parsed = versionInput.safeParse(
              await request.json().catch(() => null),
            );
            return parsed.success &&
              (await cleaning.transition(
                access,
                resourceId,
                action,
                parsed.data.version,
              ))
              ? json({ updated: true })
              : json(
                  { error: "The requested job transition is not allowed." },
                  409,
                );
          }
        }
        return json({ error: "Method not allowed." }, 405);
      }
      const qrMatch = path.match(
        /^\/api\/organizations\/([^/]+)\/qr(?:\/(lookup|verifications|labels|context))?(?:\/([^/]+))?(?:\/(history|lifecycle|requirements|review))?$/,
      );
      if (qrMatch) {
        const organizationId = decodeURIComponent(qrMatch[1]);
        const resource = qrMatch[2] ?? null;
        const resourceId = qrMatch[3] ? decodeURIComponent(qrMatch[3]) : null;
        const action = qrMatch[4] ?? null;
        const qr = d1Qr(env.DB);
        const scope = await qr.access(session.user.id, organizationId);
        if (!scope)
          return json({ error: "Asset verification not found." }, 404);
        const body =
          request.method === "POST"
            ? await request.json().catch(() => null)
            : null;
        if (request.method === "GET" && resource === "context") {
          const query = new URL(request.url).searchParams;
          const contextType = query.get("type");
          const contextId = query.get("id");
          if (
            !contextId ||
            !["cleaning_job", "stay_inspection", "maintenance_job"].includes(
              contextType ?? "",
            )
          )
            return json({ error: "Check the verification context." }, 400);
          const value = await qr.contextAssets(
            scope,
            contextType as
              "cleaning_job" | "stay_inspection" | "maintenance_job",
            contextId,
          );
          const evidence = value
            ? await qr.contextEvidence(
                scope,
                contextType as
                  "cleaning_job" | "stay_inspection" | "maintenance_job",
                contextId,
              )
            : null;
          return value
            ? json({ items: value, evidence: evidence ?? [] })
            : json({ error: "Verification context not found." }, 404);
        }
        if (request.method === "POST" && resource === "labels" && !resourceId) {
          const parsed = qrGenerateInput.safeParse(body);
          if (!parsed.success)
            return json({ error: "Check the label request." }, 400);
          const result = await qr.generate(
            scope,
            parsed.data.inventoryId,
            parsed.data.idempotencyKey,
          );
          if ("error" in result)
            return json(
              {
                error:
                  result.error === "active_label"
                    ? "This asset already has a current QR label."
                    : "Asset not found.",
              },
              result.error === "active_label" ? 409 : 404,
            );
          return json(result, result.replayed ? 200 : 201);
        }
        if (
          request.method === "GET" &&
          resource === "labels" &&
          resourceId &&
          action === "history"
        ) {
          const value = await qr.list(scope, resourceId);
          return value ? json(value) : json({ error: "Asset not found." }, 404);
        }
        if (
          request.method === "POST" &&
          resource === "labels" &&
          resourceId &&
          action === "lifecycle"
        ) {
          const parsed = qrLifecycleInput.safeParse(body);
          if (!parsed.success)
            return json({ error: "Check the label action." }, 400);
          const result = await qr.lifecycle(scope, resourceId, parsed.data);
          return "error" in result
            ? json({ error: "Label action is not allowed." }, 409)
            : json(result);
        }
        if (
          request.method === "POST" &&
          resource === "labels" &&
          resourceId &&
          action === "requirements"
        ) {
          const parsed = qrRequirementInput.safeParse(body);
          if (!parsed.success)
            return json({ error: "Check the verification requirements." }, 400);
          return (await qr.setRequirements(scope, resourceId, parsed.data))
            ? json({ updated: true })
            : json({ error: "Asset not found." }, 404);
        }
        if (request.method === "POST" && resource === "lookup") {
          const parsed = qrLookupInput.safeParse(body);
          if (!parsed.success)
            return json({ error: "Unsupported StayProof QR code." }, 400);
          const value = await qr.lookup(scope, parsed.data);
          if (value?.rateLimited)
            return json(
              { error: "Too many QR lookup attempts. Try again shortly." },
              429,
            );
          return value
            ? json(value)
            : json({ error: "Asset could not be identified." }, 404);
        }
        if (
          request.method === "POST" &&
          resource === "verifications" &&
          !resourceId
        ) {
          const parsed = qrVerificationInput.safeParse(body);
          if (!parsed.success)
            return json({ error: "Check the verification observation." }, 400);
          const result = await qr.verify(scope, parsed.data);
          return "error" in result
            ? json({ error: "Verification is not allowed." }, 409)
            : json(result, result.replayed ? 200 : 201);
        }
        if (
          request.method === "POST" &&
          resource === "verifications" &&
          resourceId &&
          action === "review"
        ) {
          const parsed = qrReviewInput.safeParse(body);
          if (!parsed.success)
            return json({ error: "Check the verification review." }, 400);
          return (await qr.review(scope, resourceId, parsed.data))
            ? json({ updated: true })
            : json({ error: "Verification could not be reviewed." }, 409);
        }
        return json({ error: "Method not allowed." }, 405);
      }
      const inventoryMatch = path.match(
        /^\/api\/organizations\/([^/]+)\/inventory(?:\/([^/]+))?(?:\/(service-links))?$/,
      );
      if (inventoryMatch) {
        const organizationId = decodeURIComponent(inventoryMatch[1]);
        const inventoryId = inventoryMatch[2]
          ? decodeURIComponent(inventoryMatch[2])
          : undefined;
        const serviceLinks = inventoryMatch[3] === "service-links";
        const portfolio = d1Portfolio(env.DB);
        const scope = await portfolio.scope(session.user.id, organizationId);
        if (!scope) return json({ error: "Inventory not found." }, 404);
        const inventory = d1Inventory(env.DB);
        if (request.method === "GET" && !inventoryId) {
          const query = new URL(request.url).searchParams;
          const kind = query.get("kind") ?? undefined;
          const status = query.get("status") ?? "active";
          if (
            (kind && !inventoryKind.safeParse(kind).success) ||
            !["active", "archived", "retired", "all"].includes(status)
          )
            return json({ error: "Invalid inventory filter." }, 400);
          const limit = Math.min(
            Math.max(Number.parseInt(query.get("limit") ?? "24", 10) || 24, 1),
            50,
          );
          const items = await inventory.list(scope, {
            cursor: query.get("cursor"),
            limit,
            kind,
            locationId: query.get("locationId") ?? undefined,
            status: status === "all" ? undefined : status,
          });
          return json({
            items,
            nextCursor:
              items.length === limit
                ? (items.at(-1) as { id: string }).id
                : null,
          });
        }
        if (request.method === "GET" && inventoryId && !serviceLinks) {
          const item = await inventory.detail(scope, inventoryId);
          return item
            ? json(item)
            : json({ error: "Inventory not found." }, 404);
        }
        if (!canManage(scope)) return json({ error: "Forbidden." }, 403);
        const idempotencyKey = request.headers.get("Idempotency-Key");
        if (request.method === "POST" && !inventoryId) {
          const parsed = inventoryCreateInput.safeParse(
            await request.json().catch(() => null),
          );
          if (!parsed.success || !idempotencyKey || idempotencyKey.length > 100)
            return json(
              { error: "Check the inventory information and try again." },
              400,
            );
          try {
            const result = await inventory.create(
              scope,
              parsed.data,
              idempotencyKey,
            );
            return json(result, result.replayed ? 200 : 201);
          } catch {
            return json(
              { error: "The selected placement is unavailable." },
              400,
            );
          }
        }
        if (request.method === "PATCH" && inventoryId && !serviceLinks) {
          const parsed = inventoryUpdateInput.safeParse(
            await request.json().catch(() => null),
          );
          if (!parsed.success)
            return json(
              { error: "Check the inventory information and try again." },
              400,
            );
          return (await inventory.update(scope, inventoryId, parsed.data))
            ? json({ id: inventoryId })
            : json(
                {
                  error:
                    "Inventory changed or was not found. Refresh and try again.",
                },
                409,
              );
        }
        if (request.method === "POST" && inventoryId && serviceLinks) {
          const parsed = serviceLinkInput.safeParse(
            await request.json().catch(() => null),
          );
          if (!parsed.success || !idempotencyKey || idempotencyKey.length > 100)
            return json(
              { error: "Check the service target and try again." },
              400,
            );
          try {
            const result = await inventory.linkFacility(
              scope,
              inventoryId,
              parsed.data,
              idempotencyKey,
            );
            return json(result, result.replayed ? 200 : 201);
          } catch {
            return json({ error: "The service target is unavailable." }, 400);
          }
        }
        return json({ error: "Method not allowed." }, 405);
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
        error instanceof Error
          ? env.APP_ENV === "production"
            ? error.name
            : `${error.name}: ${error.message}`
          : "UnknownError",
      );
      return json({ error: "Request could not be completed." }, 500);
    }
  },
} satisfies ExportedHandler<Env>;
