import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import vm from "node:vm";

type FetchEvent = {
  request: Request;
  respondWith(response: Promise<Response>): void;
  waitUntil(value: Promise<unknown>): void;
};

async function serviceWorkerHarness() {
  const listeners = new Map<string, (event: FetchEvent) => void>();
  const writes: string[] = [];
  let networkResponse = new Response("asset", {
    headers: { "Content-Type": "text/javascript" },
  });
  Object.defineProperty(networkResponse, "type", { value: "basic" });
  const cache = {
    put: async (request: Request) => {
      writes.push(new URL(request.url).pathname);
    },
  };
  const context = vm.createContext({
    URL,
    Request,
    Response,
    Promise,
    fetch: async () => networkResponse,
    caches: {
      keys: async () => [],
      delete: async () => true,
      open: async () => cache,
      match: async () => undefined,
    },
    self: {
      location: { origin: "https://stayproof.example" },
      clients: { claim: async () => undefined },
      skipWaiting: async () => undefined,
      addEventListener: (name: string, listener: (event: FetchEvent) => void) =>
        listeners.set(name, listener),
    },
  });
  const source = await readFile(
    new URL("../public/offline-shell.js", import.meta.url),
    "utf8",
  );
  vm.runInContext(source, context);

  async function dispatch(path: string, mode: RequestMode = "cors") {
    let response: Promise<Response> | undefined;
    const waits: Promise<unknown>[] = [];
    listeners.get("fetch")?.({
      request: new Request(`https://stayproof.example${path}`, { mode }),
      respondWith: (value) => {
        response = value;
      },
      waitUntil: (value) => waits.push(value),
    });
    await response;
    await Promise.all(waits);
    return Boolean(response);
  }

  return {
    dispatch,
    writes,
    setNetworkResponse(response: Response) {
      networkResponse = response;
      Object.defineProperty(networkResponse, "type", { value: "basic" });
    },
  };
}

test("service worker intercepts only explicit public shell resources", async () => {
  const worker = await serviceWorkerHarness();
  assert.equal(await worker.dispatch("/assets/index.js"), true);
  assert.equal(await worker.dispatch("/brand/stayproof-mark-dark.svg"), true);
  assert.equal(await worker.dispatch("/api/auth/get-session"), false);
  assert.equal(await worker.dispatch("/private/evidence/item"), false);
  assert.equal(await worker.dispatch("/download/report.pdf"), false);
  assert.deepEqual(worker.writes, [
    "/assets/index.js",
    "/brand/stayproof-mark-dark.svg",
  ]);
});

test("service worker never stores private or no-store responses", async () => {
  const worker = await serviceWorkerHarness();
  worker.setNetworkResponse(
    new Response("private", {
      headers: { "Cache-Control": "private, no-store" },
    }),
  );
  assert.equal(await worker.dispatch("/assets/private.js"), true);
  assert.deepEqual(worker.writes, []);
});
