/* global self, caches, URL, Request, fetch, Response */

const CACHE = "stayproof-shell-v1";
const PUBLIC_PATHS = new Set([
  "/",
  "/index.html",
  "/favicon.svg",
  "/manifest.webmanifest",
]);

function isPublicShellRequest(request, url) {
  if (request.mode === "navigate") return true;
  return (
    PUBLIC_PATHS.has(url.pathname) ||
    url.pathname.startsWith("/assets/") ||
    url.pathname.startsWith("/brand/") ||
    url.pathname.startsWith("/icons/")
  );
}

function isCacheablePublicResponse(response) {
  const control = response.headers.get("Cache-Control") ?? "";
  return (
    response.ok &&
    response.type === "basic" &&
    !/(?:^|,)\s*(?:private|no-store)\b/i.test(control)
  );
}

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.filter((key) => key !== CACHE).map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (
    request.method !== "GET" ||
    url.origin !== self.location.origin ||
    url.pathname.startsWith("/api/") ||
    !isPublicShellRequest(request, url)
  )
    return;
  const shellRequest = request.mode === "navigate" ? new Request("/") : request;
  event.respondWith(
    fetch(request)
      .then((response) => {
        if (isCacheablePublicResponse(response)) {
          const copy = response.clone();
          event.waitUntil(
            caches.open(CACHE).then((cache) => cache.put(shellRequest, copy)),
          );
        }
        return response;
      })
      .catch(async () => {
        const cached = await caches.match(shellRequest);
        return (
          cached ??
          new Response(
            "StayProof is offline. Reconnect after opening the app once online.",
            {
              status: 503,
              headers: { "Content-Type": "text/plain; charset=utf-8" },
            },
          )
        );
      }),
  );
});
