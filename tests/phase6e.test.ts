import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";
import { indexedDB } from "fake-indexeddb";
import {
  __resetOfflineForTests,
  __setOfflineLeaseForTests,
  configureOfflineIdentity,
  maintainOfflineStorage,
  normalizeOfflineStorageError,
  offlineLimits,
  offlineQueueSummary,
  purgeOfflineAccount,
  queueEvidenceUpload,
  queueJsonMutation,
  readOfflineDraft,
  retryOfflineRecord,
  saveOfflineDraft,
  synchronizeOfflineQueue,
} from "../apps/web/offline.ts";

Object.defineProperty(globalThis, "indexedDB", {
  configurable: true,
  value: indexedDB,
});
Object.defineProperty(globalThis, "navigator", {
  configurable: true,
  value: { onLine: true },
});

const originalFetch = globalThis.fetch;
const organizationId = "00000000-0000-4000-8000-000000000001";
const accountA = "00000000-0000-4000-8000-0000000000a1";
const accountB = "00000000-0000-4000-8000-0000000000b2";
const scope = {
  organizationId,
  workflow: "stay_inspection" as const,
  resourceId: "inspection:item",
};

function session(account = accountA) {
  return new Response(JSON.stringify({ user: { id: account } }), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
}

function mockFetch(
  mutation: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>,
  account = accountA,
) {
  globalThis.fetch = async (input, init) =>
    String(input) === "/api/auth/get-session"
      ? session(account)
      : mutation(input, init);
}

beforeEach(async () => {
  await __resetOfflineForTests();
  await configureOfflineIdentity(accountA);
});

afterEach(() => {
  globalThis.fetch = originalFetch;
});

test("storage is versioned, bounded and rejects authoritative operations", async () => {
  assert.equal(offlineLimits.schemaVersion, 2);
  assert.equal(offlineLimits.maximumFileBytes, 8 * 1024 * 1024);
  assert.equal(offlineLimits.maximumAccountBytes, 50 * 1024 * 1024);
  await assert.rejects(
    queueJsonMutation({
      scope,
      path: "/api/example/approve",
      method: "POST",
      body: {},
      baseVersion: 1,
      authoritative: true,
    }),
    /confirmed by the server/,
  );
  const error = normalizeOfflineStorageError(
    new DOMException("Synthetic quota", "QuotaExceededError"),
  );
  assert.match((error as Error).message, /Device storage is full/);
});

test("slow synchronization renews its lease and two tabs submit once", async () => {
  __setOfflineLeaseForTests(90);
  const queued = await queueJsonMutation({
    scope,
    path: "/api/observation",
    method: "POST",
    body: { version: 1, condition: "good" },
    baseVersion: 1,
    idempotencyKey: "slow-operation",
  });
  let calls = 0;
  mockFetch(async (_input, init) => {
    calls += 1;
    assert.equal(
      (init?.headers as Record<string, string>)["Idempotency-Key"],
      queued.idempotencyKey,
    );
    await new Promise((resolve) => setTimeout(resolve, 240));
    return Response.json({ version: 2 });
  });
  const first = synchronizeOfflineQueue(organizationId);
  await new Promise((resolve) => setTimeout(resolve, 130));
  const second = synchronizeOfflineQueue(organizationId);
  const [firstResult, secondResult] = await Promise.all([first, second]);
  assert.equal(calls, 1);
  assert.equal(firstResult.synchronized + secondResult.synchronized, 1);
  assert.equal((await offlineQueueSummary()).records.length, 0);
});

test("account switching aborts an active upload and startup recovers it", async () => {
  __setOfflineLeaseForTests(90);
  await queueJsonMutation({
    scope,
    path: "/api/interrupted",
    method: "POST",
    body: { condition: "damaged" },
    baseVersion: 3,
    idempotencyKey: "interrupted-key",
  });
  let aborted = false;
  mockFetch(
    async (_input, init) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => {
          aborted = true;
          reject(new DOMException("aborted", "AbortError"));
        });
      }),
  );
  const running = synchronizeOfflineQueue(organizationId);
  await new Promise((resolve) => setTimeout(resolve, 25));
  await configureOfflineIdentity(accountB);
  await running;
  assert.equal(aborted, true);
  assert.equal((await offlineQueueSummary()).records.length, 0);
  await new Promise((resolve) => setTimeout(resolve, 100));
  await configureOfflineIdentity(accountA);
  await maintainOfflineStorage();
  const recovered = await offlineQueueSummary();
  assert.equal(recovered.records.length, 1);
  assert.equal(recovered.records[0].status, "waiting");
  assert.equal(recovered.records[0].idempotencyKey, "interrupted-key");
});

test("logout purge cannot be undone by a late response", async () => {
  await queueJsonMutation({
    scope,
    path: "/api/late",
    method: "POST",
    body: { value: 1 },
    baseVersion: null,
  });
  mockFetch(
    async (_input, init) =>
      new Promise<Response>((resolve) => {
        init?.signal?.addEventListener("abort", () =>
          resolve(Response.json({ accepted: true })),
        );
      }),
  );
  const running = synchronizeOfflineQueue();
  await new Promise((resolve) => setTimeout(resolve, 20));
  await purgeOfflineAccount();
  await running;
  await configureOfflineIdentity(accountA);
  assert.equal((await offlineQueueSummary()).records.length, 0);
});

test("sequential observations reconcile only their shared base version", async () => {
  for (const condition of ["good", "damaged"]) {
    await queueJsonMutation({
      scope,
      path: "/api/observation",
      method: "POST",
      body: { version: 7, condition },
      baseVersion: 7,
    });
    await new Promise((resolve) => setTimeout(resolve, 2));
  }
  const versions: number[] = [];
  mockFetch(async (_input, init) => {
    versions.push(JSON.parse(String(init?.body)).version as number);
    return Response.json({ version: versions.length === 1 ? 8 : 9 });
  });
  const result = await synchronizeOfflineQueue();
  assert.equal(result.synchronized, 2);
  assert.deepEqual(versions, [7, 8]);
});

test("revoked access retains work for review", async () => {
  await queueJsonMutation({
    scope,
    path: "/api/revoked",
    method: "POST",
    body: { condition: "missing" },
    baseVersion: 2,
  });
  mockFetch(async () => new Response(null, { status: 403 }));
  await synchronizeOfflineQueue();
  const summary = await offlineQueueSummary();
  assert.equal(summary.conflicts, 1);
  assert.equal(summary.records[0].status, "requires_review");
});

test("lost evidence response retries with one idempotency key then removes blobs", async () => {
  const file = new File([new Uint8Array(1024)], "condition.jpg", {
    type: "image/jpeg",
  });
  const queued = await queueEvidenceUpload({
    scope: { ...scope, workflow: "evidence" },
    path: "/api/evidence",
    fields: { observationId: "observation" },
    files: [{ field: "original", file }],
    idempotencyKey: "evidence-key",
  });
  const keys: string[] = [];
  let first = true;
  mockFetch(async (_input, init) => {
    keys.push((init?.headers as Record<string, string>)["Idempotency-Key"]);
    if (first) {
      first = false;
      throw new TypeError("response lost after acceptance");
    }
    return Response.json({ id: "same-server-evidence" });
  });
  await synchronizeOfflineQueue();
  assert.equal((await offlineQueueSummary()).records[0].status, "failed");
  await retryOfflineRecord(queued.id);
  assert.deepEqual(keys, ["evidence-key", "evidence-key"]);
  assert.equal((await offlineQueueSummary()).byteSize, 0);
});

test("complete QR observation and multiple drafts survive a browser restart", async () => {
  await saveOfflineDraft(
    { ...scope, workflow: "qr_observation", resourceId: "context" },
    {
      payload: "SPQ1.synthetic",
      captureMethod: "manual_payload",
      inventoryId: "asset-1",
      presence: "present_damaged",
      labelIntegrity: "intact",
      serialComparison: "matched",
      functionalResult: "failed",
      conditionNote: "Screen crack",
      evidenceRefs: ["cleaning:evidence-1"],
    },
    null,
  );
  await saveOfflineDraft(
    { ...scope, resourceId: "inspection:item-2" },
    { inspectionItemId: "item-2", condition: "good" },
    4,
  );
  await configureOfflineIdentity(null);
  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value: { onLine: false },
  });
  await configureOfflineIdentity(accountA);
  const qr = await readOfflineDraft({
    ...scope,
    workflow: "qr_observation",
    resourceId: "context",
  });
  assert.deepEqual(qr?.payload.evidenceRefs, ["cleaning:evidence-1"]);
  assert.equal(qr?.payload.functionalResult, "failed");
  assert.equal(
    (await readOfflineDraft({ ...scope, resourceId: "inspection:item-2" }))
      ?.payload.condition,
    "good",
  );
  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value: { onLine: true },
  });
});

test("account quota includes queued evidence", async () => {
  const file = new File([new Uint8Array(8 * 1024 * 1024)], "large.jpg", {
    type: "image/jpeg",
  });
  for (let index = 0; index < 6; index += 1)
    await queueEvidenceUpload({
      scope: { ...scope, workflow: "evidence", resourceId: `photo-${index}` },
      path: "/api/evidence",
      fields: {},
      files: [{ field: "original", file }],
    });
  await assert.rejects(
    queueEvidenceUpload({
      scope: { ...scope, workflow: "evidence", resourceId: "photo-overflow" },
      path: "/api/evidence",
      fields: {},
      files: [{ field: "original", file }],
    }),
    /50 MB/,
  );
});
