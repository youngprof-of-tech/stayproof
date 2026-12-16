import {
  CheckCircle2,
  Camera,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Clock3,
  Plus,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  UserPlus,
  WifiOff,
  X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import type { Membership } from "../api/organizations";
import { QrWorkflow } from "./QrWorkflow";
import {
  confirmOfflineRecord,
  discardOfflineDraft,
  offlineQueueSummary,
  queueEvidenceUpload,
  queueJsonMutation,
  listOfflineDrafts,
  readOfflineDraft,
  saveOfflineDraft,
  synchronizeOfflineQueue,
} from "./offline";

type Cleaner = {
  id: string;
  name: string;
  email: string;
  companyName?: string;
};
type Template = { id: string; name: string; currentVersion: number };
type Location = { id: string; name: string };
type Unit = { id: string; name: string };
type JobItem = {
  id: string;
  stage: "before" | "during" | "after";
  label: string;
  required: number;
  evidenceRequired: number;
  completed: number;
  condition?: string;
  exceptionNote?: string;
};
type Evidence = {
  id: string;
  jobItemId?: string;
  stage: "before" | "after";
  uploaderName: string;
  receivedAt: string;
  deviceCapturedAt?: string;
  captureOffset?: string;
  processingStatus: "ready" | "failed";
  width: number;
  height: number;
};
type Job = {
  id: string;
  status: string;
  jobType: string;
  scheduledAt: string;
  version: number;
  unitName: string;
  locationName: string;
  cleanerName?: string;
};
type Detail = Job & {
  instructions?: string;
  timezone: string;
  actorRole: string;
  items: JobItem[];
  reviews: {
    id: string;
    decision: string;
    notes?: string;
    reviewerName: string;
    createdAt: string;
  }[];
  submissions: { id: string; revision: number; submittedAt: string }[];
  evidence: Evidence[];
};

export async function imageVariant(file: File, size: number, square: boolean) {
  const image = await createImageBitmap(file, {
    imageOrientation: "from-image",
  });
  const scale = square
    ? Math.max(size / image.width, size / image.height)
    : Math.min(1, size / Math.max(image.width, image.height));
  const width = square ? size : Math.max(1, Math.round(image.width * scale));
  const height = square ? size : Math.max(1, Math.round(image.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Image preview is unavailable.");
  if (square) {
    const drawWidth = image.width * scale;
    const drawHeight = image.height * scale;
    context.drawImage(
      image,
      (width - drawWidth) / 2,
      (height - drawHeight) / 2,
      drawWidth,
      drawHeight,
    );
  } else context.drawImage(image, 0, 0, width, height);
  image.close();
  const blob = await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(
      (value) =>
        value ? resolve(value) : reject(new Error("Image processing failed.")),
      "image/jpeg",
      0.82,
    ),
  );
  return new File([blob], square ? "thumbnail.jpg" : "display.jpg", {
    type: "image/jpeg",
  });
}

async function call<T>(
  organizationId: string,
  path: string,
  options?: { method?: string; data?: object; key?: string },
) {
  const response = await fetch(
    `/api/organizations/${encodeURIComponent(organizationId)}/${path}`,
    {
      method: options?.method ?? "GET",
      headers: options?.data
        ? {
            "Content-Type": "application/json",
            ...(options.key && { "Idempotency-Key": options.key }),
          }
        : undefined,
      body: options?.data ? JSON.stringify(options.data) : undefined,
    },
  );
  const body = await response.json();
  if (!response.ok)
    throw new Error(
      (body as { error?: string }).error ??
        "The request could not be completed.",
    );
  return body as T;
}

const statusLabel = (status: string) => status.replaceAll("_", " ");

export function Cleaning({ organization }: { organization: Membership }) {
  const cleanerView = organization.role === "cleaner";
  const [jobs, setJobs] = useState<Job[]>([]);
  const [cleaners, setCleaners] = useState<Cleaner[]>([]);
  const [templates, setTemplates] = useState<Template[]>([]);
  const [locations, setLocations] = useState<Location[]>([]);
  const [units, setUnits] = useState<Unit[]>([]);
  const [selected, setSelected] = useState<Detail | null>(null);
  const [mode, setMode] = useState<"list" | "job" | "cleaner" | "template">(
    "list",
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [syncState, setSyncState] = useState<"synced" | "local" | "syncing">(
    "synced",
  );
  const [uploads, setUploads] = useState<
    Record<string, { state: string; progress: number; error?: string }>
  >({});
  const [lightbox, setLightbox] = useState(0);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const uploadRequests = useRef<Record<string, XMLHttpRequest>>({});

  async function load() {
    const nextJobs = await call<Job[]>(organization.id, "cleaning-jobs");
    setJobs(nextJobs);
    if (!cleanerView) {
      const [nextCleaners, nextTemplates, portfolio] = await Promise.all([
        call<Cleaner[]>(organization.id, "cleaners"),
        call<Template[]>(organization.id, "checklist-templates"),
        call<{ items: Location[] }>(organization.id, "portfolio"),
      ]);
      setCleaners(nextCleaners);
      setTemplates(nextTemplates);
      setLocations(portfolio.items);
    }
  }

  useEffect(() => {
    void load().catch((reason: Error) => setError(reason.message));
  }, [organization.id]);

  async function open(id: string) {
    const detail = await call<Detail>(organization.id, `cleaning-jobs/${id}`);
    const scope = {
      organizationId: organization.id,
      workflow: "cleaning" as const,
      resourceId: id,
    };
    const legacyKey = `stayproof:draft:${organization.id}:${id}`;
    const legacy = localStorage.getItem(legacyKey);
    if (legacy) {
      try {
        await saveOfflineDraft(
          scope,
          JSON.parse(legacy) as Record<string, unknown>,
          detail.version,
        );
      } finally {
        localStorage.removeItem(legacyKey);
      }
    }
    const legacyDraft = await readOfflineDraft(scope);
    const drafts = [
      ...(legacyDraft ? [legacyDraft] : []),
      ...(await listOfflineDrafts({
        organizationId: organization.id,
        workflow: "cleaning",
        resourcePrefix: `${id}:`,
      })),
    ];
    setSelected(
      drafts.length
        ? {
            ...detail,
            items: detail.items.map((item) => {
              const draft = drafts.find(
                (candidate) => candidate.payload.itemId === item.id,
              );
              return draft
                ? {
                    ...item,
                    completed: draft.payload.completed ? 1 : 0,
                    condition:
                      String(draft.payload.condition ?? "") || undefined,
                    exceptionNote:
                      String(draft.payload.exceptionNote ?? "") || undefined,
                  }
                : item;
            }),
          }
        : detail,
    );
    setSyncState(drafts.length ? "local" : "synced");
    setMode("list");
  }

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await action();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Try again.");
    } finally {
      setBusy(false);
    }
  }

  async function submitForm(
    event: FormEvent<HTMLFormElement>,
    action: (data: FormData) => Promise<void>,
  ) {
    event.preventDefault();
    await run(() => action(new FormData(event.currentTarget)));
  }

  async function chooseLocation(id: string) {
    const hierarchy = await call<{ units: Unit[] }>(
      organization.id,
      `portfolio/hierarchy/${id}`,
    );
    setUnits(hierarchy.units);
  }

  async function updateItem(
    item: JobItem,
    completed: boolean,
    condition?: string,
    exceptionNote?: string,
  ) {
    if (!selected) return;
    const scope = {
      organizationId: organization.id,
      workflow: "cleaning" as const,
      resourceId: `${selected.id}:${item.id}`,
    };
    const draft = {
      itemId: item.id,
      completed,
      condition,
      exceptionNote,
      savedAt: new Date().toISOString(),
    };
    await saveOfflineDraft(scope, draft, selected.version);
    setSelected((current) =>
      current
        ? {
            ...current,
            items: current.items.map((candidate) =>
              candidate.id === item.id
                ? {
                    ...candidate,
                    completed: completed ? 1 : 0,
                    condition,
                    exceptionNote,
                  }
                : candidate,
            ),
          }
        : current,
    );
    setSyncState("local");
    await run(async () => {
      const idempotencyKey = crypto.randomUUID();
      const body = {
        completed,
        condition: condition || undefined,
        exceptionNote: exceptionNote || undefined,
        version: selected.version,
      };
      if (!navigator.onLine) {
        await queueJsonMutation({
          scope,
          path: `/api/organizations/${encodeURIComponent(organization.id)}/cleaning-jobs/${selected.id}/items/${item.id}`,
          method: "PATCH",
          body,
          baseVersion: selected.version,
          idempotencyKey,
        });
        setNotice("Saved on this device. Waiting to synchronize.");
        return;
      }
      setSyncState("syncing");
      try {
        await call(
          organization.id,
          `cleaning-jobs/${selected.id}/items/${item.id}`,
          {
            method: "PATCH",
            data: body,
            key: idempotencyKey,
          },
        );
        await discardOfflineDraft(scope);
        setSyncState("synced");
        await open(selected.id);
      } catch (reason) {
        setSyncState("local");
        if (reason instanceof TypeError) {
          await queueJsonMutation({
            scope,
            path: `/api/organizations/${encodeURIComponent(organization.id)}/cleaning-jobs/${selected.id}/items/${item.id}`,
            method: "PATCH",
            body,
            baseVersion: selected.version,
            idempotencyKey,
          });
          setNotice("Connection interrupted. Saved on this device.");
          return;
        }
        throw reason;
      }
    });
  }

  async function retryDraft() {
    if (!selected) return;
    setSyncState("syncing");
    let summary = await offlineQueueSummary(organization.id);
    for (let attempt = 0; attempt < 6 && summary.pending; attempt += 1) {
      await synchronizeOfflineQueue(organization.id);
      await new Promise((resolve) => setTimeout(resolve, 250));
      summary = await offlineQueueSummary(organization.id);
    }
    if (summary.pending || summary.conflicts) return setSyncState("local");
    const drafts = await listOfflineDrafts({
      organizationId: organization.id,
      workflow: "cleaning",
      resourcePrefix: `${selected.id}:`,
    });
    await Promise.all(
      drafts.map((draft) =>
        discardOfflineDraft({
          organizationId: draft.organizationId,
          workflow: draft.workflow,
          resourceId: draft.resourceId,
        }),
      ),
    );
    setSyncState("synced");
    await open(selected.id);
  }

  async function uploadPhoto(item: JobItem, file: File) {
    if (!selected) return;
    if (file.size > 8 * 1024 * 1024) {
      setUploads((current) => ({
        ...current,
        [item.id]: {
          state: "failed",
          progress: 0,
          error: "Choose an image no larger than 8 MB.",
        },
      }));
      return;
    }
    setUploads((current) => ({
      ...current,
      [item.id]: { state: "preparing", progress: 0 },
    }));
    let prepared: [File, File] | null = null;
    let queued: Awaited<ReturnType<typeof queueEvidenceUpload>> | null = null;
    const uploadKey = crypto.randomUUID();
    try {
      prepared = await Promise.all([
        imageVariant(file, 320, true),
        imageVariant(file, 1600, false),
      ]);
      const [thumbnail, display] = prepared;
      queued = await queueEvidenceUpload({
        scope: {
          organizationId: organization.id,
          workflow: "evidence",
          resourceId: `${selected.id}:${item.id}`,
        },
        path: `/api/organizations/${encodeURIComponent(organization.id)}/cleaning-jobs/${selected.id}/evidence`,
        idempotencyKey: uploadKey,
        fields: {
          stage: item.stage,
          jobItemId: item.id,
          ...(file.lastModified
            ? { deviceCapturedAt: new Date(file.lastModified).toISOString() }
            : {}),
          captureOffset: String(-new Date().getTimezoneOffset()),
        },
        files: [
          { field: "original", file },
          { field: "thumbnail", file: thumbnail },
          { field: "display", file: display },
        ],
      });
      if (!navigator.onLine) {
        setUploads((current) => ({
          ...current,
          [item.id]: { state: "waiting", progress: 0 },
        }));
        setNotice(
          "Photograph saved privately on this device and waiting to upload.",
        );
        return;
      }
      const form = new FormData();
      form.append("original", file);
      form.append("thumbnail", thumbnail);
      form.append("display", display);
      form.append("stage", item.stage);
      form.append("jobItemId", item.id);
      if (file.lastModified)
        form.append(
          "deviceCapturedAt",
          new Date(file.lastModified).toISOString(),
        );
      form.append("captureOffset", String(-new Date().getTimezoneOffset()));
      await new Promise<void>((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        uploadRequests.current[item.id] = xhr;
        xhr.open(
          "POST",
          `/api/organizations/${encodeURIComponent(organization.id)}/cleaning-jobs/${selected.id}/evidence`,
        );
        xhr.setRequestHeader("Idempotency-Key", uploadKey);
        xhr.upload.onprogress = (event) =>
          setUploads((current) => ({
            ...current,
            [item.id]: {
              state: "uploading",
              progress: event.lengthComputable
                ? Math.round((event.loaded / event.total) * 100)
                : 0,
            },
          }));
        xhr.onerror = () =>
          reject(new Error("Upload interrupted. Select retry when connected."));
        xhr.onabort = () => reject(new Error("Upload cancelled."));
        xhr.onload = () => {
          delete uploadRequests.current[item.id];
          if (xhr.status >= 200 && xhr.status < 300) resolve();
          else {
            const message = (() => {
              try {
                return (JSON.parse(xhr.responseText) as { error?: string })
                  .error;
              } catch {
                return undefined;
              }
            })();
            reject(new Error(message ?? "Upload was not accepted."));
          }
        };
        xhr.send(form);
      });
      await confirmOfflineRecord(queued.id, uploadKey);
      setUploads((current) => ({
        ...current,
        [item.id]: { state: "confirmed", progress: 100 },
      }));
      await open(selected.id);
    } catch (reason) {
      if (
        prepared &&
        (!navigator.onLine ||
          (reason instanceof Error && reason.message.includes("interrupted")))
      ) {
        setUploads((current) => ({
          ...current,
          [item.id]: { state: "waiting", progress: 0 },
        }));
        setNotice(
          "Photograph saved privately on this device and waiting to upload.",
        );
        return;
      }
      setUploads((current) => ({
        ...current,
        [item.id]: {
          state: "failed",
          progress: 0,
          error: reason instanceof Error ? reason.message : "Upload failed.",
        },
      }));
    }
  }

  const evidenceUrl = (item: Evidence, variant: "thumbnail" | "display") =>
    `/api/organizations/${encodeURIComponent(organization.id)}/cleaning-jobs/${selected?.id}/evidence/${item.id}/${variant}`;
  const orderedEvidence = selected?.evidence ?? [];

  useEffect(() => {
    if (!lightboxOpen) return;
    const keyboard = (event: KeyboardEvent) => {
      if (event.key === "Escape") setLightboxOpen(false);
      if (event.key === "ArrowRight")
        setLightbox((index) => (index + 1) % orderedEvidence.length);
      if (event.key === "ArrowLeft")
        setLightbox(
          (index) =>
            (index - 1 + orderedEvidence.length) % orderedEvidence.length,
        );
    };
    window.addEventListener("keydown", keyboard);
    return () => window.removeEventListener("keydown", keyboard);
  }, [lightboxOpen, orderedEvidence.length]);

  const progress = useMemo(() => {
    if (!selected?.items.length) return 0;
    return Math.round(
      (selected.items.filter((item) => item.completed).length /
        selected.items.length) *
        100,
    );
  }, [selected]);

  return (
    <section className="cleaning-panel" aria-labelledby="cleaning-title">
      <header className="cleaning-header">
        <div>
          <p className="eyebrow">Cleaning operations</p>
          <h3 id="cleaning-title">
            {cleanerView ? "My assigned work" : "Turnover accountability"}
          </h3>
          <p>
            {cleanerView
              ? "Inspect, complete and submit only the apartments assigned to you."
              : "Assign work, track submissions and independently review each clean."}
          </p>
        </div>
        {!cleanerView && (
          <div className="cleaning-actions">
            <button
              className="button secondary-button"
              onClick={() => setMode("cleaner")}
            >
              <UserPlus size={17} /> Add cleaner
            </button>
            <button
              className="button primary-button"
              onClick={() => setMode("job")}
            >
              <Plus size={17} /> New job
            </button>
          </div>
        )}
      </header>
      {error && (
        <p className="alert error-alert" role="alert">
          {error}
        </p>
      )}
      {notice && (
        <p className="alert success-alert" role="status">
          {notice}
        </p>
      )}
      {mode === "cleaner" && !cleanerView && (
        <form
          className="cleaning-form"
          onSubmit={(event) =>
            void submitForm(event, async (data) => {
              await call(organization.id, "cleaners", {
                method: "POST",
                data: {
                  email: String(data.get("email")),
                  companyName:
                    String(data.get("companyName") || "") || undefined,
                  locationIds: data.getAll("locationIds").map(String),
                },
              });
              setMode("list");
              setNotice("Cleaner access added.");
              await load();
            })
          }
        >
          <h4>Add a verified cleaner</h4>
          <p>
            The cleaner first creates and verifies their own StayProof account.
            Use their email—never an opaque user ID.
          </p>
          <label>
            Email address
            <input required type="email" name="email" />
          </label>
          <label>
            Cleaning company <small>Optional</small>
            <input name="companyName" maxLength={120} />
          </label>
          <fieldset className="team-scope-picker">
            <legend>Authorized locations</legend>
            <p>The cleaner can be assigned jobs only at these locations.</p>
            <div>
              {locations.map((location) => (
                <label key={location.id}>
                  <input
                    required={locations.length === 1}
                    type="checkbox"
                    name="locationIds"
                    value={location.id}
                  />
                  <span>{location.name}</span>
                </label>
              ))}
            </div>
          </fieldset>
          <div className="form-buttons">
            <button
              type="button"
              className="button secondary-button"
              onClick={() => setMode("list")}
            >
              Cancel
            </button>
            <button disabled={busy} className="button primary-button">
              Add cleaner
            </button>
          </div>
        </form>
      )}
      {mode === "template" && !cleanerView && (
        <form
          className="cleaning-form"
          onSubmit={(event) =>
            void submitForm(event, async (data) => {
              const labels = String(data.get("items"))
                .split("\n")
                .map((label) => label.trim())
                .filter(Boolean);
              await call(organization.id, "checklist-templates", {
                method: "POST",
                data: {
                  name: String(data.get("name")),
                  scopeType: "apartment",
                  items: labels.map((label, index) => ({
                    stage:
                      index === 0
                        ? "before"
                        : index === labels.length - 1
                          ? "after"
                          : "during",
                    itemType: "condition_check",
                    label,
                    required: true,
                    evidenceRequired:
                      index === 0 || index === labels.length - 1,
                  })),
                },
              });
              setMode("job");
              setNotice("Versioned checklist template created.");
              await load();
            })
          }
        >
          <h4>Create checklist template</h4>
          <p>Each job receives a permanent snapshot of this version.</p>
          <label>
            Template name
            <input required name="name" maxLength={120} />
          </label>
          <label>
            Checklist items <small>One item per line</small>
            <textarea
              required
              name="items"
              rows={8}
              defaultValue={
                "Inspect apartment condition before cleaning\nClean floors and surfaces\nInspect existing inventory and report exceptions\nComplete final condition check"
              }
            />
          </label>
          <div className="form-buttons">
            <button
              type="button"
              className="button secondary-button"
              onClick={() => setMode("job")}
            >
              Cancel
            </button>
            <button disabled={busy} className="button primary-button">
              Save template
            </button>
          </div>
        </form>
      )}
      {mode === "job" && !cleanerView && (
        <form
          className="cleaning-form"
          onSubmit={(event) =>
            void submitForm(event, async (data) => {
              await call(organization.id, "cleaning-jobs", {
                method: "POST",
                key: crypto.randomUUID(),
                data: {
                  unitId: String(data.get("unitId")),
                  templateId: String(data.get("templateId")),
                  assignedCleanerId:
                    String(data.get("cleanerId") || "") || undefined,
                  jobType: String(data.get("jobType")),
                  scheduledAt: new Date(
                    String(data.get("scheduledAt")),
                  ).toISOString(),
                  instructions:
                    String(data.get("instructions") || "") || undefined,
                },
              });
              setMode("list");
              setNotice("Cleaning job scheduled.");
              await load();
            })
          }
        >
          <h4>Schedule cleaning job</h4>
          {!templates.length && (
            <div className="empty-inline">
              <ClipboardCheck size={20} />
              <span>Create a reusable checklist before scheduling work.</span>
              <button
                type="button"
                className="text-button"
                onClick={() => setMode("template")}
              >
                Create checklist
              </button>
            </div>
          )}
          <label>
            Location
            <select
              required
              defaultValue=""
              onChange={(event) => void chooseLocation(event.target.value)}
            >
              <option value="" disabled>
                Select location
              </option>
              {locations.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Apartment
            <select required name="unitId" defaultValue="">
              <option value="" disabled>
                Select apartment
              </option>
              {units.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Checklist
            <select required name="templateId" defaultValue="">
              <option value="" disabled>
                Select checklist
              </option>
              {templates.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name} · v{item.currentVersion}
                </option>
              ))}
            </select>
          </label>
          <label>
            Cleaner
            <select name="cleanerId" defaultValue="">
              <option value="">Assign later</option>
              {cleaners.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                  {item.companyName ? ` · ${item.companyName}` : ""}
                </option>
              ))}
            </select>
          </label>
          <div className="field-row">
            <label>
              Job type
              <select name="jobType" defaultValue="turnover">
                <option value="turnover">Turnover</option>
                <option value="routine">Routine clean</option>
                <option value="deep_clean">Deep clean</option>
                <option value="inspection_only">Inspection only</option>
              </select>
            </label>
            <label>
              Scheduled time
              <input required type="datetime-local" name="scheduledAt" />
            </label>
          </div>
          <label>
            Instructions
            <textarea name="instructions" rows={3} maxLength={1000} />
          </label>
          <div className="form-buttons">
            <button
              type="button"
              className="button secondary-button"
              onClick={() => setMode("list")}
            >
              Cancel
            </button>
            <button
              disabled={busy || !templates.length}
              className="button primary-button"
            >
              Schedule job
            </button>
          </div>
        </form>
      )}
      {mode === "list" && !selected && (
        <div className="job-list">
          {jobs.length ? (
            jobs.map((job) => (
              <button key={job.id} onClick={() => void open(job.id)}>
                <span className={`job-status status-${job.status}`}>
                  {statusLabel(job.status)}
                </span>
                <strong>{job.unitName}</strong>
                <span>
                  {job.locationName} ·{" "}
                  {new Date(job.scheduledAt).toLocaleString("en-NG", {
                    timeZone: "Africa/Lagos",
                    dateStyle: "medium",
                    timeStyle: "short",
                  })}
                </span>
                <small>
                  {job.cleanerName ?? "Awaiting cleaner assignment"}
                </small>
              </button>
            ))
          ) : (
            <div className="cleaning-empty">
              <Sparkles size={28} />
              <h4>
                {cleanerView ? "No assigned jobs" : "No cleaning jobs yet"}
              </h4>
              <p>
                {cleanerView
                  ? "New work will appear here after a manager assigns it to your verified account."
                  : "Schedule the first real cleaning job when an apartment is ready."}
              </p>
              {!cleanerView && (
                <button
                  className="button primary-button"
                  onClick={() => setMode("job")}
                >
                  <Plus size={17} /> New job
                </button>
              )}
            </div>
          )}
        </div>
      )}
      {selected && (
        <div className="job-detail">
          <button className="text-button" onClick={() => setSelected(null)}>
            ← Back to jobs
          </button>
          <div className="job-detail-heading">
            <div>
              <span className={`job-status status-${selected.status}`}>
                {statusLabel(selected.status)}
              </span>
              <h4>{selected.unitName}</h4>
              <p>
                {selected.locationName} ·{" "}
                {selected.jobType.replaceAll("_", " ")}
              </p>
            </div>
            {cleanerView && (
              <span className={`sync-state sync-${syncState}`}>
                {syncState === "local" ? (
                  <WifiOff size={15} />
                ) : syncState === "syncing" ? (
                  <RefreshCw size={15} />
                ) : (
                  <CheckCircle2 size={15} />
                )}{" "}
                {syncState === "local"
                  ? "Saved on this device"
                  : syncState === "syncing"
                    ? "Synchronizing"
                    : "Synchronized"}
              </span>
            )}
          </div>
          <QrWorkflow
            organizationId={organization.id}
            contextType="cleaning_job"
            contextId={selected.id}
          />
          {cleanerView && selected.status === "in_progress" && (
            <button
              className="button secondary-button"
              disabled={busy}
              onClick={() => void retryDraft()}
            >
              <RefreshCw size={16} /> Retry synchronization
            </button>
          )}
          {!cleanerView && selected.status === "reviewed" && (
            <button
              className="button secondary-button"
              onClick={() =>
                void run(async () => {
                  await call(
                    organization.id,
                    `cleaning-jobs/${selected.id}/close`,
                    { method: "POST", data: { version: selected.version } },
                  );
                  await open(selected.id);
                })
              }
            >
              Close approved job
            </button>
          )}
          {!cleanerView &&
            ["draft", "scheduled", "assigned", "in_progress"].includes(
              selected.status,
            ) && (
              <button
                className="button text-button"
                onClick={() =>
                  void run(async () => {
                    await call(
                      organization.id,
                      `cleaning-jobs/${selected.id}/cancel`,
                      { method: "POST", data: { version: selected.version } },
                    );
                    await open(selected.id);
                  })
                }
              >
                Cancel job
              </button>
            )}
          {cleanerView && selected.status === "assigned" && (
            <button
              className="button primary-button"
              onClick={() =>
                void run(async () => {
                  await call(
                    organization.id,
                    `cleaning-jobs/${selected.id}/start`,
                    { method: "POST", data: { version: selected.version } },
                  );
                  await open(selected.id);
                })
              }
            >
              Start inspection
            </button>
          )}
          {cleanerView && selected.status === "correction_requested" && (
            <button
              className="button primary-button"
              onClick={() =>
                void run(async () => {
                  await call(
                    organization.id,
                    `cleaning-jobs/${selected.id}/start`,
                    { method: "POST", data: { version: selected.version } },
                  );
                  await open(selected.id);
                })
              }
            >
              Start correction
            </button>
          )}
          <div className="progress-block">
            <div>
              <span>Checklist progress</span>
              <strong>{progress}%</strong>
            </div>
            <progress value={progress} max={100} />
          </div>
          {(["before", "during", "after"] as const).map((stage) => (
            <section className="checklist-stage" key={stage}>
              <h5>
                <Clock3 size={17} />
                {stage === "before"
                  ? "Before cleaning"
                  : stage === "during"
                    ? "During cleaning"
                    : "After cleaning"}
              </h5>
              {selected.items
                .filter((item) => item.stage === stage)
                .map((item) => (
                  <article
                    key={item.id}
                    className={item.completed ? "complete" : ""}
                  >
                    <label>
                      <input
                        type="checkbox"
                        checked={Boolean(item.completed)}
                        disabled={
                          !cleanerView ||
                          selected.status !== "in_progress" ||
                          busy
                        }
                        onChange={(event) =>
                          void updateItem(
                            item,
                            event.target.checked,
                            item.condition,
                            item.exceptionNote,
                          )
                        }
                      />
                      <span>
                        <strong>{item.label}</strong>
                        {item.required ? (
                          <small>Required</small>
                        ) : (
                          <small>Optional</small>
                        )}
                        {!!item.evidenceRequired && (
                          <small className="photo-required">
                            Photo required
                          </small>
                        )}
                      </span>
                    </label>
                    {cleanerView && selected.status === "in_progress" && (
                      <div className="item-fields">
                        <select
                          aria-label={`Condition for ${item.label}`}
                          defaultValue={item.condition ?? ""}
                          onChange={(event) =>
                            void updateItem(
                              item,
                              Boolean(item.completed),
                              event.target.value,
                              item.exceptionNote,
                            )
                          }
                        >
                          <option value="">Condition</option>
                          <option value="good">Good</option>
                          <option value="fair">Fair</option>
                          <option value="damaged">Damaged</option>
                          <option value="missing">Missing</option>
                          <option value="not_applicable">Not applicable</option>
                        </select>
                        <input
                          aria-label={`Exception for ${item.label}`}
                          placeholder="Exception or note"
                          defaultValue={item.exceptionNote ?? ""}
                          onBlur={(event) => {
                            if (
                              event.target.value !== (item.exceptionNote ?? "")
                            )
                              void updateItem(
                                item,
                                Boolean(item.completed),
                                item.condition,
                                event.target.value,
                              );
                          }}
                        />
                      </div>
                    )}
                    {(item.stage === "before" || item.stage === "after") && (
                      <div className="item-evidence">
                        <div className="evidence-thumbnails">
                          {selected.evidence
                            .filter((photo) => photo.jobItemId === item.id)
                            .map((photo) => (
                              <button
                                type="button"
                                key={photo.id}
                                onClick={() => {
                                  setLightbox(orderedEvidence.indexOf(photo));
                                  setLightboxOpen(true);
                                }}
                                aria-label={`Open ${photo.stage} photo uploaded by ${photo.uploaderName}`}
                              >
                                <img
                                  src={evidenceUrl(photo, "thumbnail")}
                                  alt=""
                                />
                                <span>{photo.stage}</span>
                              </button>
                            ))}
                        </div>
                        {cleanerView && selected.status === "in_progress" && (
                          <label className="photo-picker">
                            <Camera size={17} /> Add {item.stage} photo
                            <input
                              type="file"
                              accept="image/jpeg,image/png,image/webp"
                              capture="environment"
                              onChange={(event) => {
                                const file = event.target.files?.[0];
                                if (file) void uploadPhoto(item, file);
                                event.currentTarget.value = "";
                              }}
                            />
                          </label>
                        )}
                        {uploads[item.id] && (
                          <div
                            className={`upload-state upload-${uploads[item.id].state}`}
                            role="status"
                          >
                            <span>
                              {uploads[item.id].state === "confirmed"
                                ? "Upload confirmed"
                                : uploads[item.id].state === "failed"
                                  ? uploads[item.id].error
                                  : uploads[item.id].state === "preparing"
                                    ? "Preparing private variants…"
                                    : `Uploading ${uploads[item.id].progress}%`}
                            </span>
                            {uploads[item.id].state === "uploading" && (
                              <button
                                type="button"
                                onClick={() =>
                                  uploadRequests.current[item.id]?.abort()
                                }
                              >
                                Cancel
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                  </article>
                ))}
            </section>
          ))}
          <section
            className="evidence-comparison"
            aria-labelledby="evidence-title"
          >
            <div>
              <p className="eyebrow">Private inspection media</p>
              <h5 id="evidence-title">Before and after evidence</h5>
              <p>
                Server receipt time is trusted. Device time is reported by the
                device and is not independently verified.
              </p>
            </div>
            <div className="comparison-grid">
              {(["before", "after"] as const).map((stage) => {
                const photos = selected.evidence.filter(
                  (item) => item.stage === stage,
                );
                return (
                  <div key={stage} className="comparison-column">
                    <h6>{stage}</h6>
                    {photos.length ? (
                      photos.map((photo) => (
                        <article key={photo.id}>
                          <button
                            type="button"
                            onClick={() => {
                              setLightbox(orderedEvidence.indexOf(photo));
                              setLightboxOpen(true);
                            }}
                          >
                            <img
                              src={evidenceUrl(photo, "thumbnail")}
                              alt={`${stage} cleaning evidence`}
                            />
                          </button>
                          <strong>{photo.uploaderName}</strong>
                          <small>
                            Received by StayProof{" "}
                            {new Date(photo.receivedAt).toLocaleString(
                              "en-NG",
                              { timeZone: selected.timezone || "Africa/Lagos" },
                            )}
                          </small>
                          {photo.deviceCapturedAt && (
                            <small>
                              Device-reported{" "}
                              {new Date(photo.deviceCapturedAt).toLocaleString(
                                "en-NG",
                              )}
                            </small>
                          )}
                        </article>
                      ))
                    ) : (
                      <p className="missing-evidence">
                        No {stage} photo received
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
          {cleanerView && selected.status === "in_progress" && (
            <button
              disabled={busy || progress < 100}
              className="button primary-button submit-job"
              onClick={() =>
                void run(async () => {
                  await call(
                    organization.id,
                    `cleaning-jobs/${selected.id}/submit`,
                    {
                      method: "POST",
                      key: crypto.randomUUID(),
                      data: { version: selected.version },
                    },
                  );
                  await discardOfflineDraft({
                    organizationId: organization.id,
                    workflow: "cleaning",
                    resourceId: selected.id,
                  });
                  setNotice("Work submitted for independent manager review.");
                  await open(selected.id);
                })
              }
            >
              <ShieldCheck size={17} /> Submit for manager review
            </button>
          )}
          {!cleanerView && selected.status === "submitted" && (
            <form
              className="review-card"
              onSubmit={(event) =>
                void submitForm(event, async (data) => {
                  await call(
                    organization.id,
                    `cleaning-jobs/${selected.id}/review`,
                    {
                      method: "POST",
                      data: {
                        decision: String(data.get("decision")),
                        notes: String(data.get("notes") || "") || undefined,
                        version: selected.version,
                      },
                    },
                  );
                  setNotice("Review decision recorded.");
                  await open(selected.id);
                })
              }
            >
              <h5>Independent manager review</h5>
              <p>
                Submission is not approval. Confirm the recorded checks before
                deciding.
              </p>
              <label>
                Decision
                <select name="decision">
                  <option value="approved">Approve submitted work</option>
                  <option value="correction_requested">
                    Request correction
                  </option>
                </select>
              </label>
              <label>
                Review notes
                <textarea name="notes" rows={3} maxLength={2000} />
              </label>
              <button className="button primary-button">Record review</button>
            </form>
          )}
          {!!selected.reviews.length && (
            <section className="history-card">
              <h5>Review history</h5>
              {selected.reviews.map((review) => (
                <article key={review.id}>
                  <strong>{statusLabel(review.decision)}</strong>
                  <span>
                    {review.reviewerName} ·{" "}
                    {new Date(review.createdAt).toLocaleString("en-NG")}
                  </span>
                  {review.notes && <p>{review.notes}</p>}
                </article>
              ))}
            </section>
          )}
        </div>
      )}
      {lightboxOpen && orderedEvidence[lightbox] && (
        <div
          className="evidence-lightbox"
          role="dialog"
          aria-modal="true"
          aria-label="Evidence viewer"
        >
          <button
            className="lightbox-close"
            aria-label="Close evidence viewer"
            onClick={() => setLightboxOpen(false)}
          >
            <X />
          </button>
          <button
            aria-label="Previous image"
            onClick={() =>
              setLightbox(
                (index) =>
                  (index - 1 + orderedEvidence.length) % orderedEvidence.length,
              )
            }
          >
            <ChevronLeft />
          </button>
          <figure>
            <img
              src={evidenceUrl(orderedEvidence[lightbox], "display")}
              alt={`${orderedEvidence[lightbox].stage} cleaning evidence`}
            />
            <figcaption>
              {orderedEvidence[lightbox].stage.toUpperCase()} ·{" "}
              {orderedEvidence[lightbox].uploaderName} · received{" "}
              {new Date(orderedEvidence[lightbox].receivedAt).toLocaleString(
                "en-NG",
              )}
            </figcaption>
          </figure>
          <button
            aria-label="Next image"
            onClick={() =>
              setLightbox((index) => (index + 1) % orderedEvidence.length)
            }
          >
            <ChevronRight />
          </button>
        </div>
      )}
    </section>
  );
}
