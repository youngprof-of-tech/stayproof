import { useEffect, useState, type FormEvent } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  CalendarDays,
  ClipboardCheck,
  Camera,
  GitCompare,
  Plus,
  ShieldCheck,
} from "lucide-react";
import type { Membership } from "../api/organizations";
import { imageVariant } from "./Cleaning";
import { QrWorkflow } from "./QrWorkflow";
import {
  confirmOfflineRecord,
  discardOfflineDraft,
  queueEvidenceUpload,
  queueJsonMutation,
  listOfflineDrafts,
  saveOfflineDraft,
} from "./offline";

type Stay = {
  id: string;
  status: string;
  version: number;
  unitName?: string;
  locationName?: string;
  expectedArrivalAt?: string;
  expectedCheckoutAt?: string;
  expected_arrival_at?: string;
  expected_checkout_at?: string;
  baseline_job_id?: string | null;
  baselineJobId?: string | null;
  pre_checkin_inspection_id?: string | null;
  post_checkout_inspection_id?: string | null;
  observations?: Observation[];
  discrepancies?: Discrepancy[];
  events?: Event[];
  baselineEvidence?: {
    id: string;
    stage: string;
    itemLabel?: string | null;
    serverReceivedAt: string;
  }[];
};
type Observation = {
  id: string;
  phase: string;
  source: string;
  condition: string;
  description: string;
  inventoryName?: string;
  serverRecordedAt: string;
};
type Discrepancy = {
  id: string;
  kind: string;
  description: string;
  status: string;
  version: number;
  finding?: string | null;
  earlierCondition?: string | null;
  laterCondition: string;
};
type Investigation = Discrepancy & {
  earlierObservationId?: string | null;
  laterObservationId?: string | null;
  evidence: (InspectionEvidence & {
    inspectionId: string;
    phase: "pre_checkin" | "post_checkout";
  })[];
  events: Event[];
};
type Event = {
  action: string;
  fromStatus?: string | null;
  toStatus?: string | null;
  createdAt: string;
  actorName: string;
  detail?: string | null;
};
type Location = { id: string; name: string };
type Unit = { id: string; name: string };
type InspectionItem = {
  id: string;
  inventoryId: string;
  name: string;
  kind: string;
  category?: string | null;
  placement?: string | null;
  inventoryStatus: string;
  observationId?: string | null;
  condition?: string | null;
  notes?: string | null;
  serverRecordedAt?: string | null;
  inspectorName?: string | null;
};
type InspectionEvidence = {
  id: string;
  observationId: string;
  inventoryId: string;
  serverReceivedAt: string;
  deviceCapturedAt?: string | null;
  uploaderName: string;
};
type Inspection = {
  id: string;
  phase: "pre_checkin" | "post_checkout";
  status: "draft" | "submitted";
  version: number;
  inspectorName: string;
  started_at: string;
  submitted_at?: string | null;
  items: InspectionItem[];
  evidence: InspectionEvidence[];
};
type Comparison = { before: Inspection | null; after: Inspection | null };

async function call<T>(
  org: string,
  path: string,
  options?: { method?: string; data?: object; key?: string },
): Promise<T> {
  const r = await fetch(
    `/api/organizations/${encodeURIComponent(org)}/${path}`,
    {
      method: options?.method ?? "GET",
      headers: options?.data
        ? {
            "Content-Type": "application/json",
            ...(options.key ? { "Idempotency-Key": options.key } : {}),
          }
        : undefined,
      body: options?.data ? JSON.stringify(options.data) : undefined,
    },
  );
  const value = (await r.json()) as T & { error?: string };
  if (!r.ok)
    throw new Error(value.error ?? "The request could not be completed.");
  return value;
}
const dateDisplay = (s?: string) =>
  s
    ? new Date(s).toLocaleString("en-NG", {
        dateStyle: "medium",
        timeStyle: "short",
        timeZone: "Africa/Lagos",
      })
    : "Not recorded";
const localToIso = (s: string) => new Date(s).toISOString();
const statuses: Record<string, string> = {
  scheduled: "Scheduled",
  checked_in: "Checked in",
  checked_out: "Checked out",
  completed: "Completed",
  cancelled: "Cancelled",
  under_review: "Under review",
  awaiting_information: "Awaiting information",
  resolved: "Resolved",
  open: "Open",
};
function FormButton({
  children,
  busy,
}: {
  children: React.ReactNode;
  busy: boolean;
}) {
  return (
    <button className="button primary-button" disabled={busy}>
      {children}
    </button>
  );
}

export function Stays({ organization }: { organization: Membership }) {
  const [stays, setStays] = useState<Stay[]>([]);
  const [selected, setSelected] = useState<Stay | null>(null);
  const [locations, setLocations] = useState<Location[]>([]);
  const [units, setUnits] = useState<Unit[]>([]);
  const [inventoryItems, setInventoryItems] = useState<
    { id: string; name: string; kind: string }[]
  >([]);
  const [locationId, setLocationId] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [inspection, setInspection] = useState<Inspection | null>(null);
  const [comparison, setComparison] = useState<Comparison | null>(null);
  const [investigation, setInvestigation] = useState<Investigation | null>(
    null,
  );
  const [comparisonFilter, setComparisonFilter] = useState("all");
  const isManager = organization.role !== "cleaner";
  async function load() {
    const [items, places] = await Promise.all([
      call<Stay[]>(organization.id, "stays"),
      call<{ items: Location[] }>(organization.id, "portfolio"),
    ]);
    setStays(items);
    setLocations(places.items ?? []);
  }
  async function open(id: string) {
    const [detail, items] = await Promise.all([
      call<Stay>(organization.id, `stays/${id}`),
      call<{ id: string; name: string; kind: string }[]>(
        organization.id,
        `stays/${id}/inventory`,
      ),
    ]);
    setSelected(detail);
    setInventoryItems(items);
    setInspection(null);
    setComparison(null);
  }
  async function openInspection(stayId: string, inspectionId: string) {
    const detail = await call<Inspection>(
      organization.id,
      `stays/${stayId}/inspections/${inspectionId}`,
    );
    const drafts = await listOfflineDrafts({
      organizationId: organization.id,
      workflow: "stay_inspection",
      resourcePrefix: `${inspectionId}:`,
    });
    setInspection({
      ...detail,
      items: detail.items.map((item) => {
        const draft = drafts.find(
          (candidate) => candidate.payload.inspectionItemId === item.id,
        );
        return draft
          ? {
              ...item,
              condition: String(draft.payload.condition ?? item.condition),
              notes: String(draft.payload.notes ?? item.notes ?? ""),
            }
          : item;
      }),
    });
  }
  async function openInvestigation(discrepancyId: string) {
    if (!selected) return;
    setInvestigation(
      await call<Investigation>(
        organization.id,
        `stays/${selected.id}/discrepancies/${discrepancyId}`,
      ),
    );
  }
  async function startInspection(phase: Inspection["phase"]) {
    if (!selected) return;
    const created = await call<{ id: string }>(
      organization.id,
      `stays/${selected.id}/inspections`,
      {
        method: "POST",
        key: crypto.randomUUID(),
        data: { phase },
      },
    );
    await openInspection(selected.id, created.id);
  }
  async function saveInspectionItem(
    item: InspectionItem,
    condition: string,
    notes: string,
  ) {
    if (!selected || !inspection) return;
    const scope = {
      organizationId: organization.id,
      workflow: "stay_inspection" as const,
      resourceId: `${inspection.id}:${item.id}`,
    };
    const body = {
      inspectionItemId: item.id,
      condition,
      notes: notes || undefined,
      version: inspection.version,
    };
    const key = crypto.randomUUID();
    await saveOfflineDraft(scope, body, inspection.version);
    const path = `/api/organizations/${encodeURIComponent(organization.id)}/stays/${selected.id}/inspections/${inspection.id}/observations`;
    if (!navigator.onLine) {
      await queueJsonMutation({
        scope,
        path,
        method: "POST",
        body,
        baseVersion: inspection.version,
        idempotencyKey: key,
      });
      setNotice(
        "Inspection observation saved on this device and waiting to synchronize.",
      );
      return;
    }
    try {
      await call(
        organization.id,
        `stays/${selected.id}/inspections/${inspection.id}/observations`,
        {
          method: "POST",
          key,
          data: body,
        },
      );
      await discardOfflineDraft(scope);
    } catch (error) {
      if (!(error instanceof TypeError)) throw error;
      await queueJsonMutation({
        scope,
        path,
        method: "POST",
        body,
        baseVersion: inspection.version,
        idempotencyKey: key,
      });
      setNotice("Connection interrupted. Observation saved on this device.");
      return;
    }
    await openInspection(selected.id, inspection.id);
  }
  async function uploadInspectionPhoto(item: InspectionItem, file: File) {
    if (!selected || !inspection || !item.observationId) return;
    const [thumbnail, display] = await Promise.all([
      imageVariant(file, 320, true),
      imageVariant(file, 1600, false),
    ]);
    const form = new FormData();
    form.append("original", file);
    form.append("thumbnail", thumbnail);
    form.append("display", display);
    form.append("observationId", item.observationId);
    if (file.lastModified)
      form.append(
        "deviceCapturedAt",
        new Date(file.lastModified).toISOString(),
      );
    form.append("captureOffset", String(-new Date().getTimezoneOffset()));
    const path = `/api/organizations/${encodeURIComponent(organization.id)}/stays/${selected.id}/inspections/${inspection.id}/evidence`;
    const key = crypto.randomUUID();
    const queued = await queueEvidenceUpload({
      scope: {
        organizationId: organization.id,
        workflow: "evidence",
        resourceId: `${inspection.id}:${item.id}`,
      },
      path,
      idempotencyKey: key,
      fields: {
        observationId: item.observationId!,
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
      setNotice(
        "Inspection photograph saved on this device and waiting to upload.",
      );
      return;
    }
    const response = await fetch(path, {
      method: "POST",
      headers: { "Idempotency-Key": key },
      body: form,
    }).catch(() => {
      setNotice("Upload interrupted. Photograph is waiting on this device.");
      return null;
    });
    if (!response) return;
    if (!response.ok) {
      const body = (await response.json().catch(() => ({}))) as {
        error?: string;
      };
      throw new Error(body.error ?? "Photo upload failed.");
    }
    await confirmOfflineRecord(queued.id, key);
    await openInspection(selected.id, inspection.id);
  }
  useEffect(() => {
    void load().catch((e: Error) => setError(e.message));
  }, [organization.id]);
  async function changeLocation(id: string) {
    setLocationId(id);
    setUnits([]);
    if (!id) return;
    const data = await call<{ units: Unit[] }>(
      organization.id,
      `portfolio/hierarchy/${id}`,
    );
    setUnits(data.units ?? []);
  }
  async function act(fn: () => Promise<void>) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await fn();
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Operation failed.");
    } finally {
      setBusy(false);
    }
  }
  const submit = (
    e: FormEvent<HTMLFormElement>,
    fn: (data: FormData) => Promise<void>,
  ) => {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    void act(() => fn(form));
  };
  if (!isManager)
    return (
      <section className="cleaning-panel">
        <h3>Stays are managed by authorized staff</h3>
        <p>Your cleaning assignments are available in Cleaning.</p>
      </section>
    );
  return (
    <section className="cleaning-panel" aria-labelledby="stays-title">
      <header className="cleaning-header">
        <div>
          <p className="eyebrow">Condition accountability</p>
          <h3 id="stays-title">Guest stays & investigations</h3>
          <p>
            Document guest-ready condition, arrival reports, checkout findings
            and investigation history. This is not a booking engine.
          </p>
        </div>
        {!selected && (
          <button
            className="button primary-button"
            onClick={() => setShowForm((x) => !x)}
          >
            <Plus size={17} /> New stay
          </button>
        )}
      </header>
      {error && (
        <p role="alert" className="alert error-alert">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="alert success-alert">
          {notice}
        </p>
      )}
      {selected ? (
        <>
          <button
            className="button secondary-button"
            onClick={() => {
              setSelected(null);
              setError("");
            }}
          >
            <ArrowLeft size={16} /> All stays
          </button>
          <article className="workspace-summary">
            <p className="eyebrow">{selected.locationName ?? "Property"}</p>
            <h3>{selected.unitName ?? "Apartment stay"}</h3>
            <p>
              <strong>Status:</strong>{" "}
              {statuses[selected.status] ?? selected.status}
            </p>
            <p>
              <strong>Arrival:</strong>{" "}
              {dateDisplay(selected.expected_arrival_at)}
            </p>
            <p>
              <strong>Checkout:</strong>{" "}
              {dateDisplay(selected.expected_checkout_at)}
            </p>
            <p>
              <ShieldCheck size={16} style={{ verticalAlign: "middle" }} />{" "}
              {selected.baseline_job_id
                ? "Linked approved cleaning baseline"
                : "No approved pre-arrival condition documented"}
            </p>
          </article>
          {!!selected.baseline_job_id && (
            <section className="workspace-summary">
              <h4>Approved guest-ready baseline</h4>
              <p>
                Historical cleaning photos, not a continuous record of guest
                access. Select a thumbnail to see the authorized display image.
              </p>
              {!selected.baselineEvidence?.length ? (
                <p>No photos attached to the approved cleaning record.</p>
              ) : (
                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(auto-fit,minmax(140px,1fr))",
                    gap: 12,
                  }}
                >
                  {selected.baselineEvidence.map((e) => {
                    const path = `/api/organizations/${encodeURIComponent(organization.id)}/cleaning-jobs/${selected.baseline_job_id}/evidence/${e.id}`;
                    return (
                      <a
                        key={e.id}
                        href={path + "/display"}
                        target="_blank"
                        rel="noreferrer"
                        aria-label={`Open ${e.stage} evidence`}
                      >
                        <img
                          src={path + "/thumbnail"}
                          alt={`${e.stage} cleaning evidence for ${e.itemLabel ?? "apartment"}`}
                          style={{
                            width: "100%",
                            aspectRatio: "1",
                            objectFit: "cover",
                            borderRadius: 12,
                          }}
                        />
                        <small>
                          {e.stage.toUpperCase()} · {e.itemLabel ?? "Apartment"}{" "}
                          · {dateDisplay(e.serverReceivedAt)}
                        </small>
                      </a>
                    );
                  })}
                </div>
              )}
            </section>
          )}
          {(["scheduled", "checked_in", "checked_out"] as string[]).includes(
            selected.status,
          ) && (
            <div className="cleaning-actions">
              {(selected.status === "scheduled"
                ? ["checked_in", "cancelled"]
                : selected.status === "checked_in"
                  ? ["checked_out"]
                  : ["completed"]
              ).map((status) => (
                <button
                  className="button secondary-button"
                  key={status}
                  disabled={busy}
                  onClick={() =>
                    void act(async () => {
                      await call(
                        organization.id,
                        `stays/${selected.id}/transition`,
                        {
                          method: "POST",
                          data: { status, version: selected.version },
                        },
                      );
                      setNotice("Stay updated.");
                      await open(selected.id);
                    })
                  }
                >
                  {statuses[status]}
                </button>
              ))}
            </div>
          )}
          <section className="workspace-summary inspection-workspace">
            <h4>Manager inspections</h4>
            <p>
              Record every registered item before check-in and again after
              checkout. Photos document appearance; they do not determine
              responsibility.
            </p>
            <div className="cleaning-actions">
              {selected.status === "scheduled" && (
                <button
                  className="button primary-button"
                  disabled={busy}
                  onClick={() => void act(() => startInspection("pre_checkin"))}
                >
                  <ClipboardCheck size={17} /> Start pre-check-in inspection
                </button>
              )}
              {selected.pre_checkin_inspection_id && (
                <button
                  className="button secondary-button"
                  onClick={() =>
                    void act(() =>
                      openInspection(
                        selected.id,
                        selected.pre_checkin_inspection_id!,
                      ),
                    )
                  }
                >
                  Open pre-check-in inspection
                </button>
              )}
              {selected.status === "checked_out" && (
                <button
                  className="button primary-button"
                  disabled={busy}
                  onClick={() =>
                    void act(() => startInspection("post_checkout"))
                  }
                >
                  <ClipboardCheck size={17} /> Start post-checkout inspection
                </button>
              )}
              {selected.post_checkout_inspection_id && (
                <button
                  className="button secondary-button"
                  onClick={() =>
                    void act(() =>
                      openInspection(
                        selected.id,
                        selected.post_checkout_inspection_id!,
                      ),
                    )
                  }
                >
                  Open post-checkout inspection
                </button>
              )}
              {(selected.pre_checkin_inspection_id ||
                selected.post_checkout_inspection_id) && (
                <button
                  className="button secondary-button"
                  onClick={() =>
                    void act(async () => {
                      setComparison(
                        await call<Comparison>(
                          organization.id,
                          `stays/${selected.id}/comparison`,
                        ),
                      );
                      setInspection(null);
                    })
                  }
                >
                  <GitCompare size={17} /> Compare conditions
                </button>
              )}
            </div>
          </section>
          {inspection && (
            <section className="workspace-summary inspection-workspace">
              <p className="eyebrow">
                {inspection.phase === "pre_checkin"
                  ? "Before check-in"
                  : "After checkout"}
              </p>
              <h4>
                Inspect inventory · {inspection.status.replaceAll("_", " ")}
              </h4>
              <p>
                {inspection.items.filter((item) => item.observationId).length}{" "}
                of {inspection.items.length} items recorded
              </p>
              <QrWorkflow
                organizationId={organization.id}
                contextType="stay_inspection"
                contextId={inspection.id}
              />
              {inspection.items.length === 0 ? (
                <p>No registered inventory is available for this apartment.</p>
              ) : (
                <div className="inspection-item-list">
                  {inspection.items.map((item) => (
                    <form
                      key={item.id}
                      className="inspection-item-card"
                      onSubmit={(event) => {
                        event.preventDefault();
                        const data = new FormData(event.currentTarget);
                        void act(() =>
                          saveInspectionItem(
                            item,
                            String(data.get("condition")),
                            String(data.get("notes") || ""),
                          ),
                        );
                      }}
                    >
                      <div>
                        <strong>{item.name}</strong>
                        <small>
                          {item.placement ?? "Apartment"} · {item.kind}
                        </small>
                      </div>
                      <label>
                        Condition
                        <select
                          name="condition"
                          defaultValue={item.condition ?? "not_checked"}
                          disabled={inspection.status === "submitted"}
                        >
                          {[
                            "good",
                            "damaged",
                            "faulty",
                            "missing",
                            "not_checked",
                          ].map((condition) => (
                            <option key={condition} value={condition}>
                              {condition.replaceAll("_", " ")}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label>
                        Notes
                        <textarea
                          name="notes"
                          rows={2}
                          maxLength={2000}
                          defaultValue={item.notes ?? ""}
                          disabled={inspection.status === "submitted"}
                        />
                      </label>
                      {inspection.status === "draft" && (
                        <button
                          className="button secondary-button"
                          disabled={busy}
                        >
                          Save condition
                        </button>
                      )}
                      {item.observationId && inspection.status === "draft" && (
                        <label className="button secondary-button photo-picker">
                          <Camera size={17} /> Add photo
                          <input
                            type="file"
                            accept="image/jpeg,image/png,image/webp"
                            capture="environment"
                            onChange={(event) => {
                              const file = event.target.files?.[0];
                              if (file)
                                void act(() =>
                                  uploadInspectionPhoto(item, file),
                                );
                            }}
                          />
                        </label>
                      )}
                      <div className="evidence-thumbnails">
                        {inspection.evidence
                          .filter(
                            (photo) =>
                              photo.observationId === item.observationId,
                          )
                          .map((photo) => {
                            const base = `/api/organizations/${encodeURIComponent(organization.id)}/stays/${selected.id}/inspections/${inspection.id}/evidence/${photo.id}`;
                            return (
                              <a
                                key={photo.id}
                                href={`${base}/display`}
                                target="_blank"
                                rel="noreferrer"
                              >
                                <img
                                  src={`${base}/thumbnail`}
                                  alt={`Condition evidence for ${item.name}`}
                                />
                                <small>
                                  Received {dateDisplay(photo.serverReceivedAt)}
                                </small>
                              </a>
                            );
                          })}
                      </div>
                    </form>
                  ))}
                </div>
              )}
              {inspection.status === "draft" && (
                <button
                  className="button primary-button"
                  disabled={
                    busy || inspection.items.some((item) => !item.observationId)
                  }
                  onClick={() =>
                    void act(async () => {
                      await call(
                        organization.id,
                        `stays/${selected.id}/inspections/${inspection.id}/submit`,
                        {
                          method: "POST",
                          key: crypto.randomUUID(),
                          data: { version: inspection.version },
                        },
                      );
                      setNotice("Inspection finalized and locked.");
                      await open(selected.id);
                    })
                  }
                >
                  Finalize inspection
                </button>
              )}
            </section>
          )}
          {comparison && (
            <section className="workspace-summary inspection-workspace">
              <h4>Before-and-after condition comparison</h4>
              <label>
                Filter
                <select
                  value={comparisonFilter}
                  onChange={(event) => setComparisonFilter(event.target.value)}
                >
                  <option value="all">All inspected items</option>
                  <option value="changed">Condition changed</option>
                  <option value="damaged">Damaged</option>
                  <option value="missing">Missing</option>
                  <option value="faulty">Faulty</option>
                  <option value="not_checked">Not checked</option>
                  <option value="incomplete">Evidence incomplete</option>
                </select>
              </label>
              {!comparison.before && (
                <p className="alert error-alert">
                  Pre-check-in baseline is missing.
                </p>
              )}
              {!comparison.after && <p>Post-checkout inspection is missing.</p>}
              <div className="comparison-list">
                {(comparison.before?.items ?? comparison.after?.items ?? [])
                  .filter((before) => {
                    const after = comparison.after?.items.find(
                      (item) => item.inventoryId === before.inventoryId,
                    );
                    if (comparisonFilter === "all") return true;
                    if (comparisonFilter === "changed")
                      return before.condition !== after?.condition;
                    if (comparisonFilter === "incomplete")
                      return !before.observationId || !after?.observationId;
                    return after?.condition === comparisonFilter;
                  })
                  .map((before) => {
                    const after = comparison.after?.items.find(
                      (item) => item.inventoryId === before.inventoryId,
                    );
                    return (
                      <article
                        key={before.inventoryId}
                        className="comparison-card"
                      >
                        <h5>{before.name}</h5>
                        <p>{before.placement ?? "Apartment"}</p>
                        <div className="comparison-columns">
                          {[before, after].map((item, index) => (
                            <div key={index}>
                              <strong>
                                {index ? "After checkout" : "Before check-in"}
                              </strong>
                              {!item ? (
                                <p>
                                  Not inspected or no longer in the snapshot.
                                </p>
                              ) : (
                                <>
                                  <p>
                                    {item.condition?.replaceAll("_", " ") ??
                                      "Unverified"}
                                  </p>
                                  <p>{item.notes || "No notes"}</p>
                                  <small>
                                    Received{" "}
                                    {dateDisplay(
                                      item.serverRecordedAt ?? undefined,
                                    )}
                                  </small>
                                  <div className="evidence-thumbnails">
                                    {(index
                                      ? comparison.after
                                      : comparison.before
                                    )?.evidence
                                      .filter(
                                        (photo) =>
                                          photo.observationId ===
                                          item.observationId,
                                      )
                                      .map((photo) => {
                                        const base = `/api/organizations/${encodeURIComponent(organization.id)}/stays/${selected.id}/inspections/${index ? comparison.after!.id : comparison.before!.id}/evidence/${photo.id}`;
                                        return (
                                          <a
                                            key={photo.id}
                                            href={`${base}/display`}
                                            target="_blank"
                                            rel="noreferrer"
                                            aria-label={`Open ${index ? "after" : "before"} evidence for ${item.name}`}
                                          >
                                            <img
                                              src={`${base}/thumbnail`}
                                              alt={`${index ? "After checkout" : "Before check-in"} evidence for ${item.name}`}
                                            />
                                          </a>
                                        );
                                      })}
                                    {!(
                                      index
                                        ? comparison.after
                                        : comparison.before
                                    )?.evidence.some(
                                      (photo) =>
                                        photo.observationId ===
                                        item.observationId,
                                    ) && <span>No photo attached</span>}
                                  </div>
                                </>
                              )}
                            </div>
                          ))}
                        </div>
                        {before.observationId && after?.observationId && (
                          <button
                            className="button secondary-button"
                            disabled={busy}
                            onClick={() =>
                              void act(async () => {
                                await call(
                                  organization.id,
                                  `stays/${selected.id}/discrepancies`,
                                  {
                                    method: "POST",
                                    data: {
                                      inventoryId: before.inventoryId,
                                      earlierObservationId:
                                        before.observationId,
                                      laterObservationId: after.observationId,
                                      kind:
                                        after.condition === "missing"
                                          ? "missing_asset"
                                          : after.condition === "faulty"
                                            ? "equipment_fault"
                                            : "damage",
                                      earlierCondition:
                                        before.condition ?? "unverified",
                                      laterCondition:
                                        after.condition ?? "unverified",
                                      description: `Condition changed from ${before.condition ?? "unverified"} to ${after.condition ?? "unverified"}. Responsibility is not determined.`,
                                    },
                                  },
                                );
                                setNotice("Neutral investigation opened.");
                                await open(selected.id);
                              })
                            }
                          >
                            <AlertTriangle size={16} /> Investigate difference
                          </button>
                        )}
                      </article>
                    );
                  })}
              </div>
            </section>
          )}
          {(selected.status === "checked_in" ||
            selected.status === "checked_out") && (
            <form
              className="cleaning-form"
              onSubmit={(e) =>
                submit(e, async (data) => {
                  await call(
                    organization.id,
                    `stays/${selected.id}/observations`,
                    {
                      method: "POST",
                      data: {
                        phase:
                          selected.status === "checked_in"
                            ? "arrival"
                            : "checkout",
                        source: String(data.get("source")),
                        condition: String(data.get("condition")),
                        description: String(data.get("description")),
                        inventoryId:
                          String(data.get("inventoryId") || "") || undefined,
                      },
                    },
                  );
                  setNotice("Observation recorded.");
                  await open(selected.id);
                })
              }
            >
              <h4>
                {selected.status === "checked_in"
                  ? "Record arrival issue or observation"
                  : "Record checkout condition"}
              </h4>
              <label>
                Report source
                <select name="source">
                  <option value="staff_observed">Staff observed</option>
                  <option value="guest_reported">
                    Guest reported to staff
                  </option>
                </select>
              </label>
              <label>
                Related registered item (optional)
                <select name="inventoryId">
                  <option value="">Apartment condition (no item)</option>
                  {inventoryItems.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name} · {item.kind}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Condition
                <select name="condition">
                  {[
                    "good",
                    "fair",
                    "damaged",
                    "missing",
                    "faulty",
                    "not_checked",
                  ].map((x) => (
                    <option key={x} value={x}>
                      {x.replaceAll("_", " ")}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Observation
                <textarea
                  required
                  name="description"
                  maxLength={2000}
                  rows={3}
                  placeholder="What was observed or reported?"
                />
              </label>
              <FormButton busy={busy}>Save observation</FormButton>
            </form>
          )}
          <section className="workspace-summary">
            <h4>Condition observations</h4>
            {!selected.observations?.length ? (
              <p>No observations recorded.</p>
            ) : (
              selected.observations.map((o) => (
                <article key={o.id}>
                  <strong>
                    {o.phase.toUpperCase()} · {o.condition.replaceAll("_", " ")}
                  </strong>
                  <p>{o.description}</p>
                  {o.inventoryName && (
                    <small>Registered item: {o.inventoryName}</small>
                  )}
                  <small>
                    {o.source.replaceAll("_", " ")} · Received{" "}
                    {dateDisplay(o.serverRecordedAt)}
                  </small>
                </article>
              ))
            )}
          </section>
          {["checked_out", "completed"].includes(selected.status) && (
            <form
              className="cleaning-form"
              onSubmit={(e) =>
                submit(e, async (data) => {
                  await call(
                    organization.id,
                    `stays/${selected.id}/discrepancies`,
                    {
                      method: "POST",
                      data: {
                        kind: String(data.get("kind")),
                        inventoryId:
                          String(data.get("inventoryId") || "") || undefined,
                        earlierCondition:
                          String(data.get("earlierCondition") || "") ||
                          undefined,
                        laterCondition: String(data.get("laterCondition")),
                        description: String(data.get("description")),
                      },
                    },
                  );
                  setNotice("Neutral discrepancy created.");
                  await open(selected.id);
                })
              }
            >
              <h4>
                <AlertTriangle size={17} /> Open a discrepancy
              </h4>
              <p>Record a condition difference without assigning blame.</p>
              <label>
                Category
                <select name="kind">
                  {[
                    "missing_asset",
                    "damage",
                    "equipment_fault",
                    "room_condition",
                    "consumables",
                    "cleaning",
                    "shared_facility",
                    "other",
                  ].map((x) => (
                    <option key={x} value={x}>
                      {x.replaceAll("_", " ")}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Related registered item (optional)
                <select name="inventoryId">
                  <option value="">No linked item</option>
                  {inventoryItems.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name} · {item.kind}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Earlier condition (optional)
                <input name="earlierCondition" maxLength={100} />
              </label>
              <label>
                Later condition
                <input required name="laterCondition" maxLength={100} />
              </label>
              <label>
                What changed?
                <textarea
                  required
                  name="description"
                  maxLength={2000}
                  rows={3}
                />
              </label>
              <FormButton busy={busy}>Open discrepancy</FormButton>
            </form>
          )}
          <section className="workspace-summary">
            <h4>Investigations</h4>
            {!selected.discrepancies?.length ? (
              <p>No discrepancies reported.</p>
            ) : (
              selected.discrepancies.map((d) => (
                <article key={d.id} className="cleaning-form">
                  <strong>
                    {d.kind.replaceAll("_", " ")} ·{" "}
                    {statuses[d.status] ?? d.status}
                  </strong>
                  <p>{d.description}</p>
                  {d.finding && (
                    <p>Finding: {d.finding.replaceAll("_", " ")}</p>
                  )}
                  <button
                    type="button"
                    className="button secondary-button"
                    disabled={busy}
                    onClick={() => void act(() => openInvestigation(d.id))}
                  >
                    <GitCompare size={16} /> Review linked evidence
                  </button>
                  <form
                    onSubmit={(e) =>
                      submit(e, async (data) => {
                        await call(
                          organization.id,
                          `stays/${selected.id}/discrepancies/${d.id}/transition`,
                          {
                            method: "POST",
                            data: {
                              version: d.version,
                              status: String(data.get("status")),
                              note: String(data.get("note") || "") || undefined,
                              finding:
                                String(data.get("finding") || "") || undefined,
                            },
                          },
                        );
                        setNotice("Investigation updated.");
                        await open(selected.id);
                      })
                    }
                  >
                    <label>
                      Next state
                      <select
                        name="status"
                        defaultValue={
                          d.status === "resolved"
                            ? "open"
                            : d.status === "open"
                              ? "under_review"
                              : d.status === "under_review"
                                ? "awaiting_information"
                                : "resolved"
                        }
                      >
                        {(d.status === "open"
                          ? ["under_review", "awaiting_information", "resolved"]
                          : d.status === "under_review"
                            ? ["awaiting_information", "resolved"]
                            : d.status === "awaiting_information"
                              ? ["under_review", "resolved"]
                              : ["open"]
                        ).map((x) => (
                          <option key={x} value={x}>
                            {statuses[x]}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      Finding (required when resolving)
                      <select name="finding">
                        <option value="">Not yet determined</option>
                        {[
                          "confirmed_issue",
                          "resolved_without_attribution",
                          "insufficient_evidence",
                          "inconclusive",
                          "other",
                        ].map((x) => (
                          <option key={x} value={x}>
                            {x.replaceAll("_", " ")}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      Reason / notes
                      <textarea name="note" maxLength={2000} rows={2} />
                    </label>
                    <FormButton busy={busy}>Record decision</FormButton>
                  </form>
                </article>
              ))
            )}
            {investigation && (
              <article className="comparison-card investigation-evidence">
                <h5>Investigation evidence</h5>
                <p>
                  Linked photographs are shown by inspection stage. They
                  document what StayProof received and do not determine
                  responsibility.
                </p>
                <div className="comparison-columns">
                  {(["pre_checkin", "post_checkout"] as const).map((phase) => {
                    const photos = investigation.evidence.filter(
                      (photo) => photo.phase === phase,
                    );
                    return (
                      <div key={phase}>
                        <strong>
                          {phase === "pre_checkin"
                            ? "Before check-in"
                            : "After checkout"}
                        </strong>
                        <div className="evidence-thumbnails">
                          {photos.map((photo) => {
                            const base = `/api/organizations/${encodeURIComponent(organization.id)}/stays/${selected.id}/inspections/${photo.inspectionId}/evidence/${photo.id}`;
                            return (
                              <a
                                key={photo.id}
                                href={`${base}/display`}
                                target="_blank"
                                rel="noreferrer"
                                aria-label={`Open ${phase.replaceAll("_", " ")} investigation evidence`}
                              >
                                <img
                                  src={`${base}/thumbnail`}
                                  alt={`${phase === "pre_checkin" ? "Before check-in" : "After checkout"} investigation evidence`}
                                />
                              </a>
                            );
                          })}
                          {!photos.length && <span>No photo attached</span>}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </article>
            )}
          </section>
          <section className="workspace-summary">
            <h4>Stay timeline</h4>
            {!selected.events?.length ? (
              <p>No events recorded.</p>
            ) : (
              <ol>
                {selected.events.map((event, i) => (
                  <li key={i}>
                    <strong>{event.action.replaceAll("_", " ")}</strong> ·{" "}
                    {event.actorName} · {dateDisplay(event.createdAt)}{" "}
                    {event.toStatus && (
                      <span>
                        {" "}
                        · {statuses[event.toStatus] ?? event.toStatus}
                      </span>
                    )}
                  </li>
                ))}
              </ol>
            )}
          </section>
        </>
      ) : (
        <>
          {showForm && (
            <form
              className="cleaning-form"
              onSubmit={(e) =>
                submit(e, async (data) => {
                  const result = await call<{ id: string }>(
                    organization.id,
                    "stays",
                    {
                      method: "POST",
                      key: crypto.randomUUID(),
                      data: {
                        unitId: String(data.get("unitId")),
                        expectedArrivalAt: localToIso(
                          String(data.get("arrival")),
                        ),
                        expectedCheckoutAt: localToIso(
                          String(data.get("checkout")),
                        ),
                        externalReference:
                          String(data.get("reference") || "") || undefined,
                      },
                    },
                  );
                  setShowForm(false);
                  setNotice("Stay created.");
                  await open(result.id);
                })
              }
            >
              <h4>Record an apartment stay</h4>
              <label>
                Location
                <select
                  required
                  value={locationId}
                  onChange={(e) => void changeLocation(e.target.value)}
                >
                  <option value="">Select location</option>
                  {locations.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Apartment
                <select required name="unitId" defaultValue="">
                  <option value="">Select apartment</option>
                  {units.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Expected arrival
                <input type="datetime-local" name="arrival" required />
              </label>
              <label>
                Expected checkout
                <input type="datetime-local" name="checkout" required />
              </label>
              <label>
                External booking reference (optional)
                <input name="reference" maxLength={120} />
              </label>
              <FormButton busy={busy}>Create stay</FormButton>
            </form>
          )}
          {!stays.length ? (
            <div className="workspace-summary">
              <CalendarDays size={24} />
              <h4>No guest stays recorded</h4>
              <p>
                Create your first stay to track condition before and after
                occupancy.
              </p>
            </div>
          ) : (
            <div className="workspace-summary">
              <h4>Guest stays</h4>
              {stays.map((s) => (
                <article key={s.id}>
                  <button
                    className="button secondary-button"
                    onClick={() => void act(() => open(s.id))}
                  >
                    <ClipboardCheck size={17} />
                    {s.unitName} · {statuses[s.status] ?? s.status} ·{" "}
                    {dateDisplay(s.expectedArrivalAt)}
                  </button>
                </article>
              ))}
            </div>
          )}
        </>
      )}
    </section>
  );
}
