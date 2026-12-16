export type OfflineWorkflow =
  | "cleaning"
  | "stay_inspection"
  | "maintenance"
  | "qr_observation"
  | "evidence";
export type OfflineQueueStatus =
  "waiting" | "uploading" | "conflict" | "requires_review" | "failed";
type Scope = {
  actorHash: string;
  organizationId: string;
  workflow: OfflineWorkflow;
  resourceId: string;
};
export type DraftRecord = Scope & {
  id: string;
  schemaVersion: 2;
  payload: Record<string, unknown>;
  baseVersion: number | null;
  savedAt: string;
  expiresAt: string;
  byteSize: number;
};
type QueuedFile = {
  field: string;
  name: string;
  type: string;
  lastModified: number;
  blob: Blob;
};
export type QueueRecord = Scope & {
  id: string;
  schemaVersion: 2;
  requestKind: "json" | "multipart" | "binary";
  method: "POST" | "PATCH";
  path: string;
  body: Record<string, unknown> | null;
  fields: Record<string, string> | null;
  files: QueuedFile[];
  contentType: string | null;
  idempotencyKey: string;
  baseVersion: number | null;
  status: OfflineQueueStatus;
  attemptCount: number;
  nextAttemptAt: string;
  createdAt: string;
  updatedAt: string;
  operationOwner: string | null;
  operationLeaseExpiresAt: number | null;
  error: string | null;
  byteSize: number;
};
type Lease = { id: "sync"; owner: string; expiresAt: number };
type Receipt = {
  id: string;
  kind: "receipt";
  actorHash: string;
  organizationId: string;
  workflow: OfflineWorkflow;
  resourceId: string;
  idempotencyKey: string;
  receivedAt: string;
  expiresAt: string;
};

const DATABASE = "stayproof-field-v1";
const DATABASE_VERSION = 2;
const STORE_DRAFTS = "drafts";
const STORE_QUEUE = "queue";
const STORE_META = "meta";
const MAX_LOCAL_BYTES = 50 * 1024 * 1024;
const MAX_FILE_BYTES = 8 * 1024 * 1024;
const DRAFT_LIFETIME_MS = 14 * 24 * 60 * 60 * 1000;
const ABANDONED_LIFETIME_MS = 30 * 24 * 60 * 60 * 1000;
const RECEIPT_LIFETIME_MS = 7 * 24 * 60 * 60 * 1000;
const DEFAULT_LEASE_MS = 30_000;
const events = new EventTarget();
let actorHash = "";
let identityEpoch = 0;
let activeSynchronization: AbortController | null = null;
let leaseMs = DEFAULT_LEASE_MS;

const requestResult = <T>(request: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
const transactionDone = (transaction: IDBTransaction) =>
  new Promise<void>((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onabort = () => reject(transaction.error);
    transaction.onerror = () => reject(transaction.error);
  });

async function database() {
  if (!globalThis.indexedDB)
    throw new Error("Offline storage is unavailable in this browser.");
  const request = indexedDB.open(DATABASE, DATABASE_VERSION);
  request.onupgradeneeded = () => {
    const db = request.result;
    if (!db.objectStoreNames.contains(STORE_DRAFTS))
      db.createObjectStore(STORE_DRAFTS, { keyPath: "id" });
    if (!db.objectStoreNames.contains(STORE_QUEUE))
      db.createObjectStore(STORE_QUEUE, { keyPath: "id" });
    if (!db.objectStoreNames.contains(STORE_META))
      db.createObjectStore(STORE_META, { keyPath: "id" });
  };
  return requestResult(request);
}

async function hash(value: string) {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(value.trim().toLocaleLowerCase()),
  );
  return [...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

export async function configureOfflineIdentity(stableAccountId: string | null) {
  const next = stableAccountId ? await hash(stableAccountId) : "";
  if (next === actorHash) return;
  identityEpoch += 1;
  activeSynchronization?.abort("Authenticated account changed.");
  activeSynchronization = null;
  actorHash = next;
  if (actorHash) await maintainOfflineStorage();
  events.dispatchEvent(new Event("change"));
}

function scopedId(scope: Omit<Scope, "actorHash">) {
  if (!actorHash) throw new Error("Sign in again before using device drafts.");
  return `${actorHash}|${scope.organizationId}|${scope.workflow}|${scope.resourceId}`;
}

export function normalizeOfflineStorageError(error: unknown) {
  return error instanceof DOMException &&
    ["QuotaExceededError", "NS_ERROR_DOM_QUOTA_REACHED"].includes(error.name)
    ? new Error(
        "Device storage is full. Synchronize or discard reviewed local work, or free browser storage before continuing.",
      )
    : error;
}

async function all<T>(storeName: string) {
  const db = await database();
  const transaction = db.transaction(storeName, "readonly");
  const result = await requestResult(
    transaction.objectStore(storeName).getAll() as IDBRequest<T[]>,
  );
  await transactionDone(transaction);
  db.close();
  return result;
}

async function put(storeName: string, value: unknown, notify = true) {
  const db = await database();
  const transaction = db.transaction(storeName, "readwrite");
  transaction.objectStore(storeName).put(value);
  try {
    await transactionDone(transaction);
  } catch (error) {
    throw normalizeOfflineStorageError(error);
  } finally {
    db.close();
  }
  if (notify) events.dispatchEvent(new Event("change"));
}

async function remove(storeName: string, id: string, notify = true) {
  const db = await database();
  const transaction = db.transaction(storeName, "readwrite");
  transaction.objectStore(storeName).delete(id);
  await transactionDone(transaction);
  db.close();
  if (notify) events.dispatchEvent(new Event("change"));
}

async function localBytes() {
  const [queue, drafts] = await Promise.all([
    all<QueueRecord>(STORE_QUEUE),
    all<DraftRecord>(STORE_DRAFTS),
  ]);
  return [...queue, ...drafts]
    .filter((record) => record.actorHash === actorHash)
    .reduce((total, record) => total + (record.byteSize ?? 0), 0);
}
async function assertStorageCapacity(incomingBytes: number, replacedBytes = 0) {
  if ((await localBytes()) - replacedBytes + incomingBytes > MAX_LOCAL_BYTES)
    throw new Error(
      "Offline storage is limited to 50 MB per signed-in account on this device.",
    );
}

export async function saveOfflineDraft(
  scope: Omit<Scope, "actorHash">,
  payload: Record<string, unknown>,
  baseVersion: number | null,
) {
  const id = scopedId(scope);
  const existing = (await all<DraftRecord>(STORE_DRAFTS)).find(
    (draft) => draft.id === id && draft.actorHash === actorHash,
  );
  const byteSize = new TextEncoder().encode(JSON.stringify(payload)).length;
  await assertStorageCapacity(byteSize, existing?.byteSize ?? 0);
  const savedAt = new Date();
  const record: DraftRecord = {
    ...scope,
    actorHash,
    id,
    schemaVersion: 2,
    payload,
    baseVersion,
    savedAt: savedAt.toISOString(),
    expiresAt: new Date(savedAt.getTime() + DRAFT_LIFETIME_MS).toISOString(),
    byteSize,
  };
  await put(STORE_DRAFTS, record);
  return record;
}

export async function readOfflineDraft(scope: Omit<Scope, "actorHash">) {
  const id = scopedId(scope);
  const record = (await all<DraftRecord>(STORE_DRAFTS)).find(
    (draft) => draft.id === id && draft.actorHash === actorHash,
  );
  if (!record) return null;
  if (Date.parse(record.expiresAt) <= Date.now()) {
    await remove(STORE_DRAFTS, id);
    return null;
  }
  return record;
}

export async function listOfflineDrafts(input: {
  organizationId: string;
  workflow: OfflineWorkflow;
  resourcePrefix: string;
}) {
  return (await all<DraftRecord>(STORE_DRAFTS))
    .filter(
      (draft) =>
        draft.actorHash === actorHash &&
        draft.organizationId === input.organizationId &&
        draft.workflow === input.workflow &&
        draft.resourceId.startsWith(input.resourcePrefix) &&
        Date.parse(draft.expiresAt) > Date.now(),
    )
    .sort((a, b) => a.savedAt.localeCompare(b.savedAt));
}
export async function discardOfflineDraft(scope: Omit<Scope, "actorHash">) {
  await remove(STORE_DRAFTS, scopedId(scope));
}

function commonQueueRecord(
  scope: Omit<Scope, "actorHash">,
  path: string,
  method: "POST" | "PATCH",
  baseVersion: number | null,
  idempotencyKey: string,
): Omit<
  QueueRecord,
  "requestKind" | "body" | "fields" | "files" | "contentType" | "byteSize"
> {
  if (!actorHash) throw new Error("Sign in again before saving offline work.");
  const time = new Date().toISOString();
  return {
    ...scope,
    actorHash,
    id: crypto.randomUUID(),
    schemaVersion: 2,
    method,
    path,
    idempotencyKey,
    baseVersion,
    status: "waiting",
    attemptCount: 0,
    nextAttemptAt: time,
    createdAt: time,
    updatedAt: time,
    operationOwner: null,
    operationLeaseExpiresAt: null,
    error: null,
  };
}

export async function queueJsonMutation(input: {
  scope: Omit<Scope, "actorHash">;
  path: string;
  method: "POST" | "PATCH";
  body: Record<string, unknown>;
  baseVersion: number | null;
  idempotencyKey?: string;
  authoritative?: boolean;
}) {
  if (input.authoritative)
    throw new Error(
      "This decision must be confirmed by the server while online.",
    );
  const byteSize = new TextEncoder().encode(JSON.stringify(input.body)).length;
  await assertStorageCapacity(byteSize);
  const record: QueueRecord = {
    ...commonQueueRecord(
      input.scope,
      input.path,
      input.method,
      input.baseVersion,
      input.idempotencyKey ?? crypto.randomUUID(),
    ),
    requestKind: "json",
    body: input.body,
    fields: null,
    files: [],
    contentType: "application/json",
    byteSize,
  };
  await put(STORE_QUEUE, record);
  return record;
}

export async function queueEvidenceUpload(input: {
  scope: Omit<Scope, "actorHash">;
  path: string;
  fields: Record<string, string>;
  files: Array<{ field: string; file: File }>;
  baseVersion?: number | null;
  idempotencyKey?: string;
  binary?: boolean;
  contentType?: string;
}) {
  let byteSize = 0;
  const files = input.files.map(({ field, file }) => {
    if (!file.type.startsWith("image/") || file.size > MAX_FILE_BYTES)
      throw new Error("Choose a supported image no larger than 8 MB.");
    byteSize += file.size;
    return {
      field,
      name: file.name,
      type: file.type,
      lastModified: file.lastModified,
      blob: file.slice(0, file.size, file.type),
    };
  });
  await assertStorageCapacity(byteSize);
  const record: QueueRecord = {
    ...commonQueueRecord(
      input.scope,
      input.path,
      "POST",
      input.baseVersion ?? null,
      input.idempotencyKey ?? crypto.randomUUID(),
    ),
    requestKind: input.binary ? "binary" : "multipart",
    body: null,
    fields: input.fields,
    files,
    contentType: input.contentType ?? null,
    byteSize,
  };
  await put(STORE_QUEUE, record);
  return record;
}

async function acquireLease(owner: string) {
  const db = await database();
  const transaction = db.transaction(STORE_META, "readwrite");
  const store = transaction.objectStore(STORE_META);
  const current = await requestResult<Lease | undefined>(store.get("sync"));
  if (current && current.expiresAt > Date.now() && current.owner !== owner) {
    transaction.abort();
    db.close();
    return false;
  }
  store.put({ id: "sync", owner, expiresAt: Date.now() + leaseMs });
  await transactionDone(transaction);
  db.close();
  return true;
}
async function renewLease(owner: string) {
  const db = await database();
  const transaction = db.transaction(STORE_META, "readwrite");
  const store = transaction.objectStore(STORE_META);
  const current = await requestResult<Lease | undefined>(store.get("sync"));
  if (!current || current.owner !== owner || current.expiresAt <= Date.now()) {
    transaction.abort();
    db.close();
    return false;
  }
  store.put({ id: "sync", owner, expiresAt: Date.now() + leaseMs });
  await transactionDone(transaction);
  db.close();
  return true;
}
async function ownsLease(owner: string) {
  const lease = (await all<Lease>(STORE_META)).find(
    (entry) => entry.id === "sync",
  );
  return lease?.owner === owner && lease.expiresAt > Date.now();
}
async function releaseLease(owner: string) {
  const db = await database();
  const transaction = db.transaction(STORE_META, "readwrite");
  const store = transaction.objectStore(STORE_META);
  const current = await requestResult<Lease | undefined>(store.get("sync"));
  if (current?.owner === owner) store.delete("sync");
  await transactionDone(transaction);
  db.close();
}

function requestBody(record: QueueRecord) {
  if (record.requestKind === "json") return JSON.stringify(record.body);
  if (record.requestKind === "binary") return record.files[0]?.blob;
  const body = new FormData();
  for (const [name, value] of Object.entries(record.fields ?? {}))
    body.append(name, value);
  for (const file of record.files)
    body.append(
      file.field,
      new File([file.blob], file.name, {
        type: file.type,
        lastModified: file.lastModified,
      }),
    );
  return body;
}

async function claimRecord(id: string, owner: string, expectedActor: string) {
  const db = await database();
  const transaction = db.transaction(STORE_QUEUE, "readwrite");
  const store = transaction.objectStore(STORE_QUEUE);
  const record = await requestResult<QueueRecord | undefined>(store.get(id));
  if (
    !record ||
    record.actorHash !== expectedActor ||
    !["waiting", "failed"].includes(record.status)
  ) {
    transaction.abort();
    db.close();
    return null;
  }
  record.status = "uploading";
  record.operationOwner = owner;
  record.operationLeaseExpiresAt = Date.now() + leaseMs;
  record.updatedAt = new Date().toISOString();
  store.put(record);
  await transactionDone(transaction);
  db.close();
  events.dispatchEvent(new Event("change"));
  return record;
}

async function updateClaimedRecord(
  candidate: QueueRecord,
  owner: string,
  expectedActor: string,
) {
  const db = await database();
  const transaction = db.transaction(STORE_QUEUE, "readwrite");
  const store = transaction.objectStore(STORE_QUEUE);
  const current = await requestResult<QueueRecord | undefined>(
    store.get(candidate.id),
  );
  if (
    !current ||
    current.actorHash !== expectedActor ||
    current.operationOwner !== owner
  ) {
    transaction.abort();
    db.close();
    return false;
  }
  store.put({ ...candidate, updatedAt: new Date().toISOString() });
  await transactionDone(transaction);
  db.close();
  events.dispatchEvent(new Event("change"));
  return true;
}

async function renewClaimLease(
  id: string,
  owner: string,
  expectedActor: string,
) {
  const db = await database();
  const transaction = db.transaction(STORE_QUEUE, "readwrite");
  const store = transaction.objectStore(STORE_QUEUE);
  const record = await requestResult<QueueRecord | undefined>(store.get(id));
  if (
    !record ||
    record.actorHash !== expectedActor ||
    record.operationOwner !== owner ||
    record.status !== "uploading"
  ) {
    transaction.abort();
    db.close();
    return false;
  }
  record.operationLeaseExpiresAt = Date.now() + leaseMs;
  store.put(record);
  await transactionDone(transaction);
  db.close();
  return true;
}

async function completeClaim(
  record: QueueRecord,
  owner: string,
  expectedActor: string,
) {
  const db = await database();
  const transaction = db.transaction([STORE_QUEUE, STORE_META], "readwrite");
  const queue = transaction.objectStore(STORE_QUEUE);
  const current = await requestResult<QueueRecord | undefined>(
    queue.get(record.id),
  );
  if (
    !current ||
    current.actorHash !== expectedActor ||
    current.operationOwner !== owner
  ) {
    transaction.abort();
    db.close();
    return false;
  }
  queue.delete(record.id);
  const receivedAt = new Date().toISOString();
  const receipt: Receipt = {
    id: `receipt:${record.id}`,
    kind: "receipt",
    actorHash: expectedActor,
    organizationId: record.organizationId,
    workflow: record.workflow,
    resourceId: record.resourceId,
    idempotencyKey: record.idempotencyKey,
    receivedAt,
    expiresAt: new Date(Date.now() + RECEIPT_LIFETIME_MS).toISOString(),
  };
  transaction.objectStore(STORE_META).put(receipt);
  await transactionDone(transaction);
  db.close();
  events.dispatchEvent(new Event("change"));
  return true;
}

async function sessionMatches(expectedActor: string, signal: AbortSignal) {
  const response = await fetch("/api/auth/get-session", {
    credentials: "same-origin",
    signal,
  });
  if (!response.ok) return false;
  const value = (await response.json()) as {
    user?: { id?: string; email?: string };
  } | null;
  const stableId = value?.user?.id ?? value?.user?.email;
  return Boolean(stableId) && (await hash(stableId!)) === expectedActor;
}

async function reconcileSequentialVersions(
  completed: QueueRecord,
  canonicalVersion: number | null,
) {
  if (canonicalVersion === null) return;
  const db = await database();
  const transaction = db.transaction(STORE_QUEUE, "readwrite");
  const store = transaction.objectStore(STORE_QUEUE);
  const records = await requestResult<QueueRecord[]>(store.getAll());
  for (const record of records) {
    if (
      record.actorHash !== completed.actorHash ||
      record.organizationId !== completed.organizationId ||
      record.workflow !== completed.workflow ||
      record.resourceId !== completed.resourceId ||
      record.createdAt <= completed.createdAt ||
      !["waiting", "failed"].includes(record.status) ||
      record.baseVersion !== completed.baseVersion
    )
      continue;
    record.baseVersion = canonicalVersion;
    if (record.body && typeof record.body.version === "number")
      record.body.version = canonicalVersion;
    store.put(record);
  }
  await transactionDone(transaction);
  db.close();
}

export async function maintainOfflineStorage() {
  const now = Date.now();
  const db = await database();
  const transaction = db.transaction(
    [STORE_DRAFTS, STORE_QUEUE, STORE_META],
    "readwrite",
  );
  const drafts = transaction.objectStore(STORE_DRAFTS);
  for (const draft of await requestResult<DraftRecord[]>(drafts.getAll()))
    if (Date.parse(draft.expiresAt) <= now) drafts.delete(draft.id);
  const meta = transaction.objectStore(STORE_META);
  const activeLease = await requestResult<Lease | undefined>(meta.get("sync"));
  const queue = transaction.objectStore(STORE_QUEUE);
  for (const record of await requestResult<QueueRecord[]>(queue.getAll())) {
    if ((record.status as string) === "synchronized") {
      queue.delete(record.id);
    } else if (
      record.status === "uploading" &&
      (!record.operationLeaseExpiresAt ||
        record.operationLeaseExpiresAt <= now) &&
      (!activeLease ||
        activeLease.expiresAt <= now ||
        activeLease.owner !== record.operationOwner)
    ) {
      record.status = "waiting";
      record.operationOwner = null;
      record.operationLeaseExpiresAt = null;
      record.nextAttemptAt = new Date().toISOString();
      record.error = "Interrupted synchronization recovered for safe retry.";
      queue.put(record);
    } else if (
      Date.parse(record.createdAt) + ABANDONED_LIFETIME_MS <= now &&
      !["conflict", "requires_review"].includes(record.status)
    ) {
      record.status = "requires_review";
      record.operationOwner = null;
      record.operationLeaseExpiresAt = null;
      record.error =
        "This unsynchronized record is older than 30 days. Review it before retrying or discarding.";
      queue.put(record);
    }
  }
  for (const entry of await requestResult<Array<Lease | Receipt>>(
    meta.getAll(),
  ))
    if (
      "kind" in entry &&
      entry.kind === "receipt" &&
      Date.parse(entry.expiresAt) <= now
    )
      meta.delete(entry.id);
  await transactionDone(transaction);
  db.close();
  events.dispatchEvent(new Event("change"));
}

export async function synchronizeOfflineQueue(organizationId?: string) {
  if (!navigator.onLine || !actorHash) return { synchronized: 0, remaining: 0 };
  await maintainOfflineStorage();
  const expectedActor = actorHash;
  const expectedEpoch = identityEpoch;
  const owner = crypto.randomUUID();
  if (!(await acquireLease(owner))) return { synchronized: 0, remaining: 0 };
  const controller = new AbortController();
  activeSynchronization?.abort("A newer synchronization started.");
  activeSynchronization = controller;
  let synchronized = 0;
  let currentRecordId: string | null = null;
  const renewal = globalThis.setInterval(
    () => {
      void Promise.all([
        renewLease(owner),
        currentRecordId
          ? renewClaimLease(currentRecordId, owner, expectedActor)
          : Promise.resolve(true),
      ]).then(([leaseRenewed, claimRenewed]) => {
        if (!leaseRenewed || !claimRenewed)
          controller.abort("Synchronization lease was lost.");
      });
    },
    Math.max(25, Math.floor(leaseMs / 3)),
  );
  try {
    if (!(await sessionMatches(expectedActor, controller.signal))) {
      controller.abort("Session identity changed.");
      return { synchronized: 0, remaining: 0 };
    }
    const records = (await all<QueueRecord>(STORE_QUEUE))
      .filter(
        (record) =>
          record.actorHash === expectedActor &&
          (!organizationId || record.organizationId === organizationId) &&
          ["waiting", "failed"].includes(record.status) &&
          Date.parse(record.nextAttemptAt) <= Date.now(),
      )
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    for (const candidate of records) {
      if (
        controller.signal.aborted ||
        actorHash !== expectedActor ||
        identityEpoch !== expectedEpoch ||
        !(await ownsLease(owner)) ||
        !(await sessionMatches(expectedActor, controller.signal))
      )
        break;
      const record = await claimRecord(candidate.id, owner, expectedActor);
      if (!record) continue;
      currentRecordId = record.id;
      try {
        const headers: Record<string, string> = {
          "Idempotency-Key": record.idempotencyKey,
        };
        if (record.requestKind === "json")
          headers["Content-Type"] = "application/json";
        if (record.requestKind === "binary" && record.contentType)
          headers["Content-Type"] = record.contentType;
        for (const [name, value] of Object.entries(record.fields ?? {}))
          if (record.requestKind === "binary" && name.startsWith("header:"))
            headers[name.slice(7)] = value;
        const response = await fetch(record.path, {
          method: record.method,
          headers,
          body: requestBody(record),
          credentials: "same-origin",
          signal: controller.signal,
        });
        if (
          controller.signal.aborted ||
          actorHash !== expectedActor ||
          identityEpoch !== expectedEpoch ||
          !(await ownsLease(owner)) ||
          !(await sessionMatches(expectedActor, controller.signal))
        )
          break;
        if (response.ok) {
          let canonicalVersion: number | null = null;
          try {
            const value = (await response.clone().json()) as {
              version?: unknown;
            };
            if (typeof value.version === "number")
              canonicalVersion = value.version;
          } catch {
            /* Evidence endpoints need not return JSON. */
          }
          await reconcileSequentialVersions(record, canonicalVersion);
          currentRecordId = null;
          if (await completeClaim(record, owner, expectedActor))
            synchronized += 1;
          continue;
        }
        record.operationOwner = owner;
        record.operationLeaseExpiresAt = Date.now() + leaseMs;
        if ([401, 403].includes(response.status)) {
          record.status = "requires_review";
          record.error =
            "Current access must be restored before synchronization.";
        } else if ([404, 409, 410, 412].includes(response.status)) {
          record.status = "conflict";
          record.error =
            "The server record changed, was reassigned, replaced or closed. Review before retrying.";
        } else throw new Error(`Server returned ${response.status}.`);
        currentRecordId = null;
        await updateClaimedRecord(record, owner, expectedActor);
      } catch (error) {
        if (
          actorHash !== expectedActor ||
          identityEpoch !== expectedEpoch ||
          controller.signal.aborted
        )
          break;
        record.attemptCount += 1;
        record.status = "failed";
        record.operationOwner = owner;
        record.operationLeaseExpiresAt = Date.now() + leaseMs;
        record.error =
          error instanceof Error ? error.message : "Synchronization failed.";
        record.nextAttemptAt = new Date(
          Date.now() + Math.min(300_000, 2 ** record.attemptCount * 1000),
        ).toISOString();
        currentRecordId = null;
        await updateClaimedRecord(record, owner, expectedActor);
        if (!navigator.onLine) break;
      }
    }
    return {
      synchronized,
      remaining: (await offlineQueueSummary(organizationId)).pending,
    };
  } finally {
    clearInterval(renewal);
    if (activeSynchronization === controller) activeSynchronization = null;
    await releaseLease(owner);
  }
}

export async function retryOfflineRecord(id: string) {
  const record = (await all<QueueRecord>(STORE_QUEUE)).find(
    (candidate) => candidate.id === id && candidate.actorHash === actorHash,
  );
  if (!record) return;
  record.status = "waiting";
  record.nextAttemptAt = new Date().toISOString();
  record.operationOwner = null;
  record.operationLeaseExpiresAt = null;
  record.error = null;
  await put(STORE_QUEUE, record);
  return synchronizeOfflineQueue(record.organizationId);
}
export async function discardOfflineRecord(id: string) {
  const record = (await all<QueueRecord>(STORE_QUEUE)).find(
    (candidate) => candidate.id === id && candidate.actorHash === actorHash,
  );
  if (record) await remove(STORE_QUEUE, id);
}
export async function confirmOfflineRecord(id: string, idempotencyKey: string) {
  const record = (await all<QueueRecord>(STORE_QUEUE)).find(
    (candidate) =>
      candidate.id === id &&
      candidate.actorHash === actorHash &&
      candidate.idempotencyKey === idempotencyKey,
  );
  if (!record) return false;
  const db = await database();
  const transaction = db.transaction([STORE_QUEUE, STORE_META], "readwrite");
  transaction.objectStore(STORE_QUEUE).delete(record.id);
  const receivedAt = new Date().toISOString();
  transaction.objectStore(STORE_META).put({
    id: `receipt:${record.id}`,
    kind: "receipt",
    actorHash,
    organizationId: record.organizationId,
    workflow: record.workflow,
    resourceId: record.resourceId,
    idempotencyKey,
    receivedAt,
    expiresAt: new Date(Date.now() + RECEIPT_LIFETIME_MS).toISOString(),
  } satisfies Receipt);
  await transactionDone(transaction);
  db.close();
  events.dispatchEvent(new Event("change"));
  return true;
}
export async function offlineQueueSummary(organizationId?: string) {
  const records = (await all<QueueRecord>(STORE_QUEUE)).filter(
    (record) =>
      record.actorHash === actorHash &&
      (!organizationId || record.organizationId === organizationId),
  );
  return {
    pending: records.filter((record) =>
      ["waiting", "uploading", "failed"].includes(record.status),
    ).length,
    conflicts: records.filter((record) =>
      ["conflict", "requires_review"].includes(record.status),
    ).length,
    byteSize: records.reduce((total, record) => total + record.byteSize, 0),
    records,
  };
}

export async function purgeOfflineAccount() {
  if (!actorHash) return;
  identityEpoch += 1;
  activeSynchronization?.abort("Local account data is being removed.");
  activeSynchronization = null;
  const current = actorHash;
  const db = await database();
  const transaction = db.transaction(
    [STORE_DRAFTS, STORE_QUEUE, STORE_META],
    "readwrite",
  );
  for (const storeName of [STORE_DRAFTS, STORE_QUEUE, STORE_META]) {
    const store = transaction.objectStore(storeName);
    const values = await requestResult<
      Array<DraftRecord | QueueRecord | Receipt>
    >(store.getAll());
    for (const value of values)
      if ("actorHash" in value && value.actorHash === current)
        store.delete(value.id);
  }
  await transactionDone(transaction);
  db.close();
  actorHash = "";
  events.dispatchEvent(new Event("change"));
}
export function subscribeOfflineStatus(listener: () => void) {
  events.addEventListener("change", listener);
  return () => events.removeEventListener("change", listener);
}
export const offlineLimits = {
  schemaVersion: 2,
  maximumAccountBytes: MAX_LOCAL_BYTES,
  maximumFileBytes: MAX_FILE_BYTES,
  draftLifetimeMs: DRAFT_LIFETIME_MS,
  abandonedLifetimeMs: ABANDONED_LIFETIME_MS,
};

export async function __resetOfflineForTests() {
  activeSynchronization?.abort();
  activeSynchronization = null;
  actorHash = "";
  identityEpoch = 0;
  leaseMs = DEFAULT_LEASE_MS;
  await new Promise<void>((resolve, reject) => {
    const request = indexedDB.deleteDatabase(DATABASE);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
    request.onblocked = () =>
      reject(new Error("Offline test database blocked."));
  });
}
export function __setOfflineLeaseForTests(value: number) {
  leaseMs = Math.max(75, value);
}
