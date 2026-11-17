import {
  CheckCircle2,
  ClipboardCheck,
  Clock3,
  Plus,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  UserPlus,
  WifiOff,
} from "lucide-react";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import type { Membership } from "../api/organizations";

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
  completed: number;
  condition?: string;
  exceptionNote?: string;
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
};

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
    setSelected(await call<Detail>(organization.id, `cleaning-jobs/${id}`));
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
    const draftKey = `stayproof:draft:${organization.id}:${selected.id}`;
    const draft = {
      itemId: item.id,
      completed,
      condition,
      exceptionNote,
      savedAt: new Date().toISOString(),
    };
    localStorage.setItem(draftKey, JSON.stringify(draft));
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
      if (!navigator.onLine)
        throw new Error(
          "Saved on this device. Reconnect and retry synchronization.",
        );
      setSyncState("syncing");
      try {
        await call(
          organization.id,
          `cleaning-jobs/${selected.id}/items/${item.id}`,
          {
            method: "PATCH",
            data: {
              completed,
              condition: condition || undefined,
              exceptionNote: exceptionNote || undefined,
              version: selected.version,
            },
          },
        );
        localStorage.removeItem(draftKey);
        setSyncState("synced");
        await open(selected.id);
      } catch (reason) {
        setSyncState("local");
        throw reason;
      }
    });
  }

  async function retryDraft() {
    if (!selected) return;
    const draftKey = `stayproof:draft:${organization.id}:${selected.id}`;
    const raw = localStorage.getItem(draftKey);
    if (!raw) return setSyncState("synced");
    const draft = JSON.parse(raw) as {
      itemId: string;
      completed: boolean;
      condition?: string;
      exceptionNote?: string;
    };
    const item = selected.items.find(
      (candidate) => candidate.id === draft.itemId,
    );
    if (!item) {
      localStorage.removeItem(draftKey);
      return setSyncState("synced");
    }
    await updateItem(
      item,
      draft.completed,
      draft.condition,
      draft.exceptionNote,
    );
  }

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
                  </article>
                ))}
            </section>
          ))}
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
                  localStorage.removeItem(
                    `stayproof:draft:${organization.id}:${selected.id}`,
                  );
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
    </section>
  );
}
