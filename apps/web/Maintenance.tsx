import {
  Camera,
  CheckCircle2,
  Plus,
  RefreshCw,
  UserPlus,
  Wrench,
} from "lucide-react";
import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type FormEvent,
} from "react";
import type { Membership } from "../api/organizations";
import { QrWorkflow } from "./QrWorkflow";

type Job = {
  id: string;
  status: string;
  priority: string;
  description: string;
  version: number;
  inventoryName: string;
  inventoryKind: string;
  locationName: string;
  workerName?: string;
  work_performed?: string;
  parts_replaced?: string;
  functional_test_result?: string;
  completion_notes?: string;
  review_notes?: string;
  evidence?: Evidence[];
  events?: Array<{ action: string; actorName: string; createdAt: string }>;
  actorRole?: string;
};
type Evidence = {
  id: string;
  kind: string;
  receivedAt: string;
  uploaderName: string;
};
type Worker = { id: string; name: string; email: string; locationIds: string };
type Inventory = {
  id: string;
  name: string;
  kind: string;
  locationId: string;
  locationName: string;
};
const request = async <T,>(url: string, options?: RequestInit) => {
  const response = await fetch(url, options);
  const body = (await response.json()) as T & { error?: string };
  if (!response.ok)
    throw new Error(body.error ?? "The request could not be completed.");
  return body;
};
const label = (value: string) =>
  value.replaceAll("_", " ").replace(/\b\w/g, (x) => x.toUpperCase());

export function Maintenance({ organization }: { organization: Membership }) {
  const base = `/api/organizations/${encodeURIComponent(organization.id)}`;
  const technician = organization.role === "maintenance";
  const [jobs, setJobs] = useState<Job[]>([]),
    [workers, setWorkers] = useState<Worker[]>([]),
    [inventory, setInventory] = useState<Inventory[]>([]);
  const [selected, setSelected] = useState<Job | null>(null),
    [loading, setLoading] = useState(true),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const locations = useMemo(
    () => [
      ...new Map(
        inventory.map((item) => [
          item.locationId,
          { id: item.locationId, name: item.locationName },
        ]),
      ).values(),
    ],
    [inventory],
  );
  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [jobRows, workerRows, inventoryResponse] = await Promise.all([
        request<Job[]>(`${base}/maintenance-jobs`),
        technician
          ? Promise.resolve([])
          : request<Worker[]>(`${base}/maintenance-workers`),
        technician
          ? Promise.resolve({ items: [] as Inventory[] })
          : request<{ items: Inventory[] }>(`${base}/inventory?status=active`),
      ]);
      setJobs(jobRows);
      setWorkers(workerRows);
      setInventory(
        inventoryResponse.items.filter((item) =>
          ["asset", "fixture", "facility"].includes(item.kind),
        ),
      );
      if (selected) {
        const fresh = await request<Job>(
          `${base}/maintenance-jobs/${selected.id}`,
        );
        setSelected(fresh);
      }
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Maintenance could not be loaded.",
      );
    } finally {
      setLoading(false);
    }
  }, [base, selected?.id, technician]);
  useEffect(() => {
    void load();
  }, [organization.id]);
  async function act(path: string, body: unknown) {
    setBusy(true);
    setError("");
    try {
      await request(`${base}${path}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The action failed.");
    } finally {
      setBusy(false);
    }
  }
  async function open(job: Job) {
    setLoading(true);
    try {
      setSelected(await request<Job>(`${base}/maintenance-jobs/${job.id}`));
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "The job could not be opened.",
      );
    } finally {
      setLoading(false);
    }
  }
  async function submit(
    event: FormEvent<HTMLFormElement>,
    kind: "job" | "worker",
  ) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    if (kind === "job")
      await act("/maintenance-jobs", {
        inventoryId: data.get("inventoryId"),
        priority: data.get("priority"),
        description: data.get("description"),
      });
    else
      await act("/maintenance-workers", {
        email: data.get("email"),
        locationIds: [data.get("locationId")],
      });
    event.currentTarget.reset();
  }
  async function upload(file: File, kind: string) {
    if (!selected) return;
    setBusy(true);
    setError("");
    try {
      await request(`${base}/maintenance-jobs/${selected.id}/evidence`, {
        method: "POST",
        headers: {
          "Content-Type": file.type,
          "X-Evidence-Kind": kind,
          "Idempotency-Key": crypto.randomUUID(),
        },
        body: file,
      });
      await load();
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "The photograph could not be uploaded.",
      );
    } finally {
      setBusy(false);
    }
  }
  if (selected)
    return (
      <section className="maintenance-page">
        <button
          className="button text-button"
          onClick={() => setSelected(null)}
        >
          ← All maintenance
        </button>
        <header className="maintenance-header">
          <div>
            <p className="eyebrow">{selected.inventoryKind} repair</p>
            <h3>{selected.inventoryName}</h3>
            <p>
              {selected.locationName} · {label(selected.status)}
            </p>
          </div>
          <span className={`maintenance-status status-${selected.status}`}>
            {label(selected.status)}
          </span>
        </header>
        <QrWorkflow
          organizationId={organization.id}
          contextType="maintenance_job"
          contextId={selected.id}
        />
        {error && (
          <p className="alert error-alert" role="alert">
            {error}
          </p>
        )}
        <div className="maintenance-detail-grid">
          <section className="maintenance-card">
            <h4>Fault report</h4>
            <p>{selected.description}</p>
            <dl>
              <div>
                <dt>Priority</dt>
                <dd>{label(selected.priority)}</dd>
              </div>
              <div>
                <dt>Assigned technician</dt>
                <dd>{selected.workerName ?? "Not assigned"}</dd>
              </div>
            </dl>
            {!technician && selected.status === "reported" && (
              <label>
                Assign verified technician
                <select id="worker-assignment" defaultValue="">
                  <option value="" disabled>
                    Select technician
                  </option>
                  {workers.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.name}
                    </option>
                  ))}
                </select>
                <button
                  className="button primary-button"
                  disabled={busy}
                  onClick={() => {
                    const value = (
                      document.getElementById(
                        "worker-assignment",
                      ) as HTMLSelectElement | null
                    )?.value;
                    if (value)
                      void act(`/maintenance-jobs/${selected.id}/assign`, {
                        workerId: value,
                        version: selected.version,
                      });
                  }}
                >
                  Assign
                </button>
              </label>
            )}
            {technician && selected.status === "assigned" && (
              <button
                className="button primary-button"
                disabled={busy}
                onClick={() =>
                  void act(`/maintenance-jobs/${selected.id}/start`, {
                    version: selected.version,
                  })
                }
              >
                Start repair
              </button>
            )}
            {technician &&
              ["in_progress", "correction_required"].includes(
                selected.status,
              ) && (
                <form
                  className="maintenance-form"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const d = new FormData(e.currentTarget);
                    void act(`/maintenance-jobs/${selected.id}/submit`, {
                      workPerformed: d.get("workPerformed"),
                      partsReplaced: d.get("partsReplaced") || undefined,
                      costMinor: d.get("costMinor")
                        ? Number(d.get("costMinor")) * 100
                        : undefined,
                      currency: "NGN",
                      functionalTestResult: d.get("functionalTestResult"),
                      completionNotes: d.get("completionNotes") || undefined,
                      version: selected.version,
                    });
                  }}
                >
                  <label>
                    Work performed
                    <textarea name="workPerformed" required maxLength={4000} />
                  </label>
                  <label>
                    Parts replaced
                    <textarea name="partsReplaced" maxLength={2000} />
                  </label>
                  <label>
                    Repair cost (NGN)
                    <input name="costMinor" type="number" min="0" step="0.01" />
                  </label>
                  <label>
                    Functional test
                    <select
                      name="functionalTestResult"
                      defaultValue="not_tested"
                    >
                      <option value="passed">Passed</option>
                      <option value="failed">Failed</option>
                      <option value="not_tested">Not tested</option>
                    </select>
                  </label>
                  <label>
                    Completion notes
                    <textarea name="completionNotes" maxLength={4000} />
                  </label>
                  <button className="button primary-button" disabled={busy}>
                    Submit for manager verification
                  </button>
                </form>
              )}
            {!technician && selected.status === "submitted" && (
              <form
                className="maintenance-form"
                onSubmit={(e) => {
                  e.preventDefault();
                  const d = new FormData(e.currentTarget);
                  void act(`/maintenance-jobs/${selected.id}/review`, {
                    decision: d.get("decision"),
                    notes: d.get("notes"),
                    version: selected.version,
                  });
                }}
              >
                <label>
                  Independent decision
                  <select name="decision">
                    <option value="verified">Verified</option>
                    <option value="correction_required">
                      Correction required
                    </option>
                  </select>
                </label>
                <label>
                  Review notes
                  <textarea name="notes" required maxLength={4000} />
                </label>
                <button className="button primary-button" disabled={busy}>
                  Record manager decision
                </button>
              </form>
            )}
            {!technician && selected.status === "verified" && (
              <button
                className="button primary-button"
                disabled={busy}
                onClick={() =>
                  void act(`/maintenance-jobs/${selected.id}/close`, {
                    version: selected.version,
                  })
                }
              >
                Close verified repair
              </button>
            )}
          </section>
          <section className="maintenance-card">
            <h4>Private evidence</h4>
            <p>
              Original files are retained privately. Photographs document
              appearance; the functional test is recorded separately.
            </p>
            <label className="evidence-upload">
              <Camera size={18} /> Add {technician ? "repair" : "fault"}{" "}
              photograph
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                disabled={busy}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file)
                    void upload(
                      file,
                      technician
                        ? selected.status === "assigned"
                          ? "before_repair"
                          : "repair"
                        : "report",
                    );
                }}
              />
            </label>
            {technician && (
              <label className="evidence-upload">
                <Camera size={18} /> Add receipt image
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  disabled={busy}
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) void upload(file, "receipt");
                  }}
                />
              </label>
            )}
            <div className="evidence-grid">
              {selected.evidence?.map((item) => (
                <a
                  key={item.id}
                  href={`${base}/maintenance-jobs/${selected.id}/evidence/${item.id}`}
                  target="_blank"
                  rel="noreferrer"
                >
                  <strong>{label(item.kind)}</strong>
                  <small>{item.uploaderName}</small>
                </a>
              ))}
            </div>
          </section>
          <section className="maintenance-card maintenance-history">
            <h4>Attributable history</h4>
            {selected.events?.map((event, index) => (
              <div key={`${event.createdAt}-${index}`}>
                <CheckCircle2 size={16} />
                <span>
                  <strong>
                    {label(event.action.replace("maintenance.", ""))}
                  </strong>
                  <small>
                    {event.actorName} ·{" "}
                    {new Date(event.createdAt).toLocaleString("en-NG")}
                  </small>
                </span>
              </div>
            ))}
          </section>
        </div>
      </section>
    );
  return (
    <section className="maintenance-page">
      <header className="maintenance-header">
        <div>
          <p className="eyebrow">Maintenance accountability</p>
          <h3>
            {technician
              ? "Your assigned repairs"
              : "Asset and facility repairs"}
          </h3>
          <p>
            {technician
              ? "Record the work, evidence and functional test before manager review."
              : "Report faults, assign verified technicians and independently verify repairs."}
          </p>
        </div>
        <button
          className="button secondary-button"
          onClick={() => void load()}
          disabled={loading}
        >
          <RefreshCw size={16} />
          Refresh
        </button>
      </header>
      {error && (
        <p className="alert error-alert" role="alert">
          {error}
        </p>
      )}
      {!technician && (
        <div className="maintenance-setup">
          <form
            className="maintenance-card maintenance-form"
            onSubmit={(e) => void submit(e, "job")}
          >
            <h4>
              <Plus size={18} /> Report a fault
            </h4>
            <label>
              Asset, fixture or facility
              <select name="inventoryId" required defaultValue="">
                <option value="" disabled>
                  Select a record
                </option>
                {inventory.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name} · {item.locationName}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Priority
              <select name="priority" defaultValue="normal">
                <option value="low">Low</option>
                <option value="normal">Normal</option>
                <option value="high">High</option>
                <option value="urgent">Urgent</option>
              </select>
            </label>
            <label>
              Issue description
              <textarea name="description" required maxLength={4000} />
            </label>
            <button className="button primary-button" disabled={busy}>
              Create fault report
            </button>
          </form>
          <form
            className="maintenance-card maintenance-form"
            onSubmit={(e) => void submit(e, "worker")}
          >
            <h4>
              <UserPlus size={18} /> Add verified technician
            </h4>
            <label>
              Email address
              <input name="email" type="email" required />
            </label>
            <label>
              Authorized location
              <select name="locationId" required defaultValue="">
                <option value="" disabled>
                  Select location
                </option>
                {locations.map((location) => (
                  <option key={location.id} value={location.id}>
                    {location.name}
                  </option>
                ))}
              </select>
            </label>
            <button className="button secondary-button" disabled={busy}>
              Add technician
            </button>
          </form>
        </div>
      )}
      <div className="maintenance-list">
        {loading && !jobs.length ? (
          <p>Loading maintenance work…</p>
        ) : jobs.length ? (
          jobs.map((job) => (
            <button
              key={job.id}
              className="maintenance-job"
              onClick={() => void open(job)}
            >
              <span className={`priority-marker priority-${job.priority}`}>
                <Wrench size={18} />
              </span>
              <span>
                <strong>{job.inventoryName}</strong>
                <small>
                  {job.locationName} · {job.workerName ?? "Unassigned"}
                </small>
                <small>{job.description}</small>
              </span>
              <span className={`maintenance-status status-${job.status}`}>
                {label(job.status)}
              </span>
            </button>
          ))
        ) : (
          <div className="maintenance-empty">
            <CheckCircle2 size={28} />
            <strong>No maintenance records in this scope.</strong>
            <p>New fault reports and assigned repair work will appear here.</p>
          </div>
        )}
      </div>
    </section>
  );
}
