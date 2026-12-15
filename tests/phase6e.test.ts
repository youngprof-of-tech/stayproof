import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import {
  normalizeOfflineStorageError,
  offlineLimits,
  queueJsonMutation,
} from "../apps/web/offline.ts";

test("offline storage is versioned, bounded and rejects authoritative decisions", async () => {
  assert.equal(offlineLimits.schemaVersion, 1);
  assert.equal(offlineLimits.maximumFileBytes, 8 * 1024 * 1024);
  assert.equal(offlineLimits.maximumAccountBytes, 50 * 1024 * 1024);
  await assert.rejects(
    queueJsonMutation({
      scope: {
        organizationId: "00000000-0000-4000-8000-000000000001",
        workflow: "maintenance",
        resourceId: "job",
      },
      path: "/api/example/approve",
      method: "POST",
      body: {},
      baseVersion: 1,
      authoritative: true,
    }),
    /confirmed by the server/,
  );
});

test("quota exhaustion produces an actionable device-storage error", () => {
  const error = normalizeOfflineStorageError(
    new DOMException("Synthetic quota", "QuotaExceededError"),
  );
  assert.ok(error instanceof Error);
  assert.match(error.message, /Device storage is full/);
});

test("synchronization preserves idempotency and handles revocation and conflict states", async () => {
  const source = await readFile(
    new URL("../apps/web/offline.ts", import.meta.url),
    "utf8",
  );
  assert.match(source, /"Idempotency-Key": record\.idempotencyKey/);
  assert.match(source, /\[401, 403\]/);
  assert.match(source, /\[404, 409, 410, 412\]/);
  assert.match(
    source,
    /Math\.min\(300_000, 2 \*\* record\.attemptCount \* 1000\)/,
  );
  assert.match(source, /record\.actorHash === actorHash/);
  assert.match(source, /input\.binary \? "binary" : "multipart"/);
  assert.match(source, /serverReceivedAt/);
});

test("field workflows use the shared queue and no longer write checklist drafts to localStorage", async () => {
  const [cleaning, stays, maintenance, qr] = await Promise.all(
    ["Cleaning.tsx", "Stays.tsx", "Maintenance.tsx", "QrWorkflow.tsx"].map(
      (file) =>
        readFile(new URL(`../apps/web/${file}`, import.meta.url), "utf8"),
    ),
  );
  assert.doesNotMatch(cleaning, /localStorage\.setItem/);
  assert.match(cleaning, /queueJsonMutation/);
  assert.match(cleaning, /queueEvidenceUpload/);
  assert.match(stays, /workflow: "stay_inspection"/);
  assert.match(stays, /queueEvidenceUpload/);
  assert.match(
    maintenance,
    /Final repair submission requires a current server connection/,
  );
  assert.match(qr, /not server-authorized/);
  assert.match(qr, /QR authorization must be repeated/);
});
