export type OfflineWorkflow =
  | "cleaning"
  | "stay_inspection"
  | "maintenance"
  | "qr_observation"
  | "evidence";

export type OfflineQueueStatus =
  | "waiting"
  | "uploading"
  | "synchronized"
  | "conflict"
  | "requires_review"
  | "failed";

type Scope = {
  actorHash: string;
  organizationId: string;
  workflow: OfflineWorkflow;
  resourceId: string;
};

type DraftRecord = Scope & {
  id: string;
  schemaVersion: 1;
  payload: Record<string, unknown>;
  baseVersion: number | null;
  savedAt: string;
  expiresAt: string;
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
  schemaVersion: 1;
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
  serverReceivedAt: string | null;
  error: string | null;
  byteSize: number;
};

type Lease = { id: "sync"; owner: string; expiresAt: number };

const DATABASE = "stayproof-field-v1";
const DATABASE_VERSION = 1;
const STORE_DRAFTS = "drafts";
const STORE_QUEUE = "queue";
const STORE_META = "meta";
const MAX_LOCAL_BYTES = 50 * 1024 * 1024;
const MAX_FILE_BYTES = 8 * 1024 * 1024;
const DRAFT_LIFETIME_MS = 14 * 24 * 60 * 60 * 1000;
const events = new EventTarget();
let actorHash = "";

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

export async function configureOfflineIdentity(email: string | null) {
  actorHash = email ? await hash(email) : "";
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
        "Device storage is full. Remove synchronized drafts or free browser storage before continuing.",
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

async function localBytes() {
  return (await all<QueueRecord>(STORE_QUEUE))
    .filter((record) => record.actorHash === actorHash)
    .reduce((total, record) => total + record.byteSize, 0);
}

async function put(storeName: string, value: unknown) {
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
  events.dispatchEvent(new Event("change"));
}

async function remove(storeName: string, id: string) {
  const db = await database();
  const transaction = db.transaction(storeName, "readwrite");
  transaction.objectStore(storeName).delete(id);
  await transactionDone(transaction);
  db.close();
  events.dispatchEvent(new Event("change"));
}

export async function saveOfflineDraft(
  scope: Omit<Scope, "actorHash">,
  payload: Record<string, unknown>,
  baseVersion: number | null,
) {
  const id = scopedId(scope);
  const savedAt = new Date();
  const record: DraftRecord = {
    ...scope,
    actorHash,
    id,
    schemaVersion: 1,
    payload,
    baseVersion,
    savedAt: savedAt.toISOString(),
    expiresAt: new Date(savedAt.getTime() + DRAFT_LIFETIME_MS).toISOString(),
  };
  await put(STORE_DRAFTS, record);
  return record;
}

export async function readOfflineDraft(scope: Omit<Scope, "actorHash">) {
  const id = scopedId(scope);
  const db = await database();
  const transaction = db.transaction(STORE_DRAFTS, "readonly");
  const record = await requestResult<DraftRecord | undefined>(
    transaction.objectStore(STORE_DRAFTS).get(id),
  );
  await transactionDone(transaction);
  db.close();
  if (!record || record.actorHash !== actorHash) return null;
  if (Date.parse(record.expiresAt) <= Date.now()) {
    await remove(STORE_DRAFTS, id);
    return null;
  }
  return record;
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
  const time = new Date().toISOString();
  return {
    ...scope,
    actorHash,
    id: crypto.randomUUID(),
    schemaVersion: 1,
    method,
    path,
    idempotencyKey,
    baseVersion,
    status: "waiting",
    attemptCount: 0,
    nextAttemptAt: time,
    createdAt: time,
    updatedAt: time,
    serverReceivedAt: null,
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
  if ((await localBytes()) + byteSize > MAX_LOCAL_BYTES)
    throw new Error(
      "Offline evidence storage is limited to 50 MB per signed-in account on this device.",
    );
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

async function updateQueue(record: QueueRecord) {
  await put(STORE_QUEUE, { ...record, updatedAt: new Date().toISOString() });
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
  store.put({ id: "sync", owner, expiresAt: Date.now() + 30_000 });
  await transactionDone(transaction);
  db.close();
  return true;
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

export async function synchronizeOfflineQueue(organizationId?: string) {
  if (!navigator.onLine) return { synchronized: 0, remaining: 0 };
  if (!actorHash) return { synchronized: 0, remaining: 0 };
  const owner = crypto.randomUUID();
  if (!(await acquireLease(owner))) return { synchronized: 0, remaining: 0 };
  let synchronized = 0;
  try {
    const records = (await all<QueueRecord>(STORE_QUEUE))
      .filter(
        (record) =>
          record.actorHash === actorHash &&
          (!organizationId || record.organizationId === organizationId) &&
          ["waiting", "failed"].includes(record.status) &&
          Date.parse(record.nextAttemptAt) <= Date.now(),
      )
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    for (const record of records) {
      record.status = "uploading";
      await updateQueue(record);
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
        });
        if (response.ok) {
          record.status = "synchronized";
          record.serverReceivedAt = new Date().toISOString();
          record.error = null;
          await updateQueue(record);
          synchronized += 1;
          continue;
        }
        if ([401, 403].includes(response.status)) {
          record.status = "requires_review";
          record.error =
            "Current access must be restored before synchronization.";
        } else if ([404, 409, 410, 412].includes(response.status)) {
          record.status = "conflict";
          record.error =
            "The server record changed, was reassigned, replaced or closed. Review before retrying.";
        } else throw new Error(`Server returned ${response.status}.`);
        await updateQueue(record);
      } catch (error) {
        record.attemptCount += 1;
        record.status = "failed";
        record.error =
          error instanceof Error ? error.message : "Synchronization failed.";
        const backoff = Math.min(300_000, 2 ** record.attemptCount * 1000);
        record.nextAttemptAt = new Date(Date.now() + backoff).toISOString();
        await updateQueue(record);
        if (!navigator.onLine) break;
      }
    }
    return {
      synchronized,
      remaining: (await offlineQueueSummary(organizationId)).pending,
    };
  } finally {
    await releaseLease(owner);
  }
}

export async function retryOfflineRecord(id: string) {
  const records = await all<QueueRecord>(STORE_QUEUE);
  const record = records.find(
    (candidate) => candidate.id === id && candidate.actorHash === actorHash,
  );
  if (!record) return;
  record.status = "waiting";
  record.nextAttemptAt = new Date().toISOString();
  record.error = null;
  await updateQueue(record);
  return synchronizeOfflineQueue(record.organizationId);
}

export async function discardOfflineRecord(id: string) {
  const records = await all<QueueRecord>(STORE_QUEUE);
  const record = records.find(
    (candidate) => candidate.id === id && candidate.actorHash === actorHash,
  );
  if (record) await remove(STORE_QUEUE, id);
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
  const current = actorHash;
  const db = await database();
  const transaction = db.transaction([STORE_DRAFTS, STORE_QUEUE], "readwrite");
  for (const storeName of [STORE_DRAFTS, STORE_QUEUE]) {
    const store = transaction.objectStore(storeName);
    const values = await requestResult<Array<DraftRecord | QueueRecord>>(
      store.getAll(),
    );
    for (const value of values)
      if (value.actorHash === current) store.delete(value.id);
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
  schemaVersion: 1,
  maximumAccountBytes: MAX_LOCAL_BYTES,
  maximumFileBytes: MAX_FILE_BYTES,
  draftLifetimeMs: DRAFT_LIFETIME_MS,
};
