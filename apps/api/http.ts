import type { DatabaseReadiness } from "../../packages/application/ports";

function json(
  status: number,
  payload: { status: string },
  headers?: Record<string, string>,
) {
  return Response.json(payload, {
    status,
    headers: {
      "Cache-Control": "no-store",
      "Cross-Origin-Resource-Policy": "same-origin",
      "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
      "Referrer-Policy": "no-referrer",
      "X-Content-Type-Options": "nosniff",
      "X-Frame-Options": "DENY",
      ...headers,
    },
  });
}

export async function handleApi(
  request: Request,
  database: DatabaseReadiness,
): Promise<Response> {
  if (new URL(request.url).pathname !== "/api/health") {
    return json(404, { status: "not_found" });
  }
  if (request.method !== "GET") {
    return json(405, { status: "method_not_allowed" }, { Allow: "GET" });
  }
  try {
    if (await database.isReady()) return json(200, { status: "ok" });
  } catch {
    // Readiness is public. Do not disclose backend exception details.
  }
  return json(503, { status: "unavailable" });
}
