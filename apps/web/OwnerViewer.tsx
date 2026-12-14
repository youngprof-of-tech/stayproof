import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  ClipboardCheck,
  Eye,
  History,
  Image,
  Package,
  RefreshCw,
  ShieldCheck,
  UserPlus,
  Wrench,
} from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import type { Membership } from "../api/organizations";
import { Reports } from "./Reports";

type Row = Record<string, string | number | null>;
type Dashboard = {
  generatedAt: string;
  counts: {
    accessibleApartments: number;
    inventoryRecords: number;
    cleaningActive: number;
    cleaningAwaitingApproval: number;
    pendingGuestInspections: number;
    openDiscrepancies: number;
    outstandingMaintenance: number;
    repairsAwaitingVerification: number;
  };
  latestCompletedCleaning: Row | null;
  properties: Row[];
  recentActivity: Row[];
};
type UnitDetail = {
  unit: Row;
  inventory: Row[];
  cleaning: Row[];
  stays: Row[];
  discrepancies: Row[];
  maintenance: Row[];
  evidence: Row[];
};
type GrantData = { grants: Row[]; units: Row[] };

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, init);
  const body = await response.json().catch(() => ({}));
  if (!response.ok)
    throw new Error(
      (body as { error?: string }).error ??
        "The request could not be completed.",
    );
  return body as T;
}

const title = (value: unknown) =>
  String(value ?? "Not recorded")
    .replaceAll("_", " ")
    .replace(/\b\w/g, (character) => character.toUpperCase());
const time = (value: unknown) =>
  value
    ? new Date(String(value)).toLocaleString("en-NG", {
        dateStyle: "medium",
        timeStyle: "short",
        timeZone: "Africa/Lagos",
      })
    : "Not recorded";

function Summary({
  icon: Icon,
  label,
  value,
}: {
  icon: typeof Eye;
  label: string;
  value: number;
}) {
  return (
    <article className="owner-summary-card">
      <span>
        <Icon size={19} />
      </span>
      <strong>{value}</strong>
      <small>{label}</small>
    </article>
  );
}

export function OwnerViewer({ organization }: { organization: Membership }) {
  const viewer = organization.role === "owner_viewer";
  const base = `/api/organizations/${encodeURIComponent(organization.id)}/owner-viewer`;
  const [dashboard, setDashboard] = useState<Dashboard | null>(null);
  const [detail, setDetail] = useState<UnitDetail | null>(null);
  const [grants, setGrants] = useState<GrantData | null>(null);
  const [selectedUnits, setSelectedUnits] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function load() {
    setLoading(true);
    setError("");
    try {
      if (viewer) {
        const value = await request<Dashboard>(`${base}/dashboard`);
        setDashboard(value);
        if (
          detail &&
          !value.properties.some((item) => item.id === detail.unit.id)
        )
          setDetail(null);
      } else setGrants(await request<GrantData>(`${base}/grants`));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Try again.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    setDashboard(null);
    setDetail(null);
    setGrants(null);
    setSelectedUnits([]);
    void load();
  }, [organization.id, viewer]);

  async function openUnit(id: string) {
    setLoading(true);
    setError("");
    try {
      setDetail(
        await request<UnitDetail>(`${base}/units/${encodeURIComponent(id)}`),
      );
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Try again.");
    } finally {
      setLoading(false);
    }
  }

  async function grant(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedUnits.length) {
      setError("Select at least one apartment.");
      return;
    }
    setBusy(true);
    setError("");
    const form = event.currentTarget;
    try {
      const data = new FormData(form);
      await request(`${base}/grants`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: data.get("email"),
          unitIds: selectedUnits,
        }),
      });
      form.reset();
      setSelectedUnits([]);
      setGrants(await request<GrantData>(`${base}/grants`));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Try again.");
    } finally {
      setBusy(false);
    }
  }

  async function revoke(id: string) {
    setBusy(true);
    setError("");
    try {
      await request(`${base}/grants/${encodeURIComponent(id)}/revoke`, {
        method: "POST",
      });
      setGrants(await request<GrantData>(`${base}/grants`));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Try again.");
    } finally {
      setBusy(false);
    }
  }

  if (!viewer)
    return (
      <section className="owner-viewer-page">
        <header className="owner-viewer-header">
          <div>
            <p className="eyebrow">Property owner access</p>
            <h3>Read-only owner viewers</h3>
            <p>
              Grant verified accounts access to selected apartments without
              sharing a manager login.
            </p>
          </div>
          <button
            className="button secondary-button"
            disabled={loading}
            onClick={() => void load()}
          >
            <RefreshCw size={16} /> Refresh
          </button>
        </header>
        {error && (
          <p className="alert error-alert" role="alert">
            {error}
          </p>
        )}
        <div className="owner-management-grid">
          <form
            className="owner-panel owner-grant-form"
            onSubmit={(event) => void grant(event)}
          >
            <h4>
              <UserPlus size={18} /> Grant property access
            </h4>
            <label>
              Email address
              <input
                name="email"
                type="email"
                required
                maxLength={254}
                placeholder="owner@example.com"
              />
            </label>
            <fieldset>
              <legend>Authorized apartments</legend>
              <div className="owner-unit-options">
                {grants?.units.map((unit) => (
                  <label key={String(unit.id)}>
                    <input
                      type="checkbox"
                      checked={selectedUnits.includes(String(unit.id))}
                      onChange={(event) =>
                        setSelectedUnits((current) =>
                          event.target.checked
                            ? [...current, String(unit.id)]
                            : current.filter((id) => id !== unit.id),
                        )
                      }
                    />
                    <span>
                      <strong>{unit.name}</strong>
                      <small>
                        {unit.locationName}
                        {unit.buildingName ? ` · ${unit.buildingName}` : ""}
                      </small>
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>
            <button
              className="button primary-button"
              disabled={busy || !selectedUnits.length}
            >
              Grant read-only access
            </button>
            <small>
              The account must already be verified and must not hold an
              operational role in this organization.
            </small>
          </form>
          <section className="owner-panel">
            <h4>
              <ShieldCheck size={18} /> Active grants
            </h4>
            {loading && !grants ? (
              <p role="status">Loading owner access…</p>
            ) : grants?.grants.length ? (
              <div className="owner-grant-list">
                {grants.grants.map((grant) => (
                  <article key={String(grant.id)}>
                    <span>
                      <strong>{grant.viewerName}</strong>
                      <small>{grant.email}</small>
                      <small>
                        {grant.unitName} · {grant.locationName}
                      </small>
                    </span>
                    <button
                      className="button text-button"
                      disabled={busy}
                      onClick={() => void revoke(String(grant.id))}
                    >
                      Revoke
                    </button>
                  </article>
                ))}
              </div>
            ) : (
              <div className="owner-empty">
                <Eye size={24} />
                <strong>No owner viewers yet.</strong>
                <p>
                  Verified accounts granted property access will appear here.
                </p>
              </div>
            )}
          </section>
        </div>
      </section>
    );

  if (detail)
    return (
      <section className="owner-viewer-page">
        <button
          className="button text-button owner-back"
          onClick={() => setDetail(null)}
        >
          ← Property overview
        </button>
        <header className="owner-viewer-header">
          <div>
            <p className="eyebrow">Read-only property view</p>
            <h3>{detail.unit.name}</h3>
            <p>
              {detail.unit.locationName}
              {detail.unit.buildingName ? ` · ${detail.unit.buildingName}` : ""}
            </p>
          </div>
          <span className="owner-readonly">
            <Eye size={15} /> Read only
          </span>
        </header>
        {error && (
          <p className="alert error-alert" role="alert">
            {error}
          </p>
        )}
        <div className="owner-detail-grid">
          <section className="owner-panel owner-wide">
            <h4>
              <Package size={18} /> Inventory and condition
            </h4>
            {detail.inventory.length ? (
              <div className="owner-record-list">
                {detail.inventory.map((item) => (
                  <article key={String(item.id)}>
                    <span>
                      <strong>{item.name}</strong>
                      <small>
                        {title(item.kind)} · {item.category}
                      </small>
                    </span>
                    <span className="owner-status">
                      {title(item.recordedCondition ?? item.status)}
                    </span>
                  </article>
                ))}
              </div>
            ) : (
              <div className="owner-empty">
                <Package size={24} />
                <strong>No inventory records.</strong>
              </div>
            )}
          </section>
          <section className="owner-panel">
            <h4>
              <ClipboardCheck size={18} /> Cleaning history
            </h4>
            {detail.cleaning.length ? (
              <div className="owner-record-list">
                {detail.cleaning.map((job) => (
                  <article key={String(job.id)}>
                    <span>
                      <strong>{title(job.jobType)}</strong>
                      <small>{time(job.scheduledAt)}</small>
                    </span>
                    <span className="owner-status">{title(job.status)}</span>
                  </article>
                ))}
              </div>
            ) : (
              <div className="owner-empty">
                <CheckCircle2 size={24} />
                <strong>No cleaning history.</strong>
              </div>
            )}
          </section>
          <section className="owner-panel">
            <h4>
              <History size={18} /> Guest inspections
            </h4>
            {detail.stays.length ? (
              <div className="owner-record-list">
                {detail.stays.map((stay) => (
                  <article key={String(stay.id)}>
                    <span>
                      <strong>{time(stay.expectedArrivalAt)}</strong>
                      <small>
                        Pre: {title(stay.preCheckinStatus)} · Post:{" "}
                        {title(stay.postCheckoutStatus)}
                      </small>
                    </span>
                    <span className="owner-status">{title(stay.status)}</span>
                  </article>
                ))}
              </div>
            ) : (
              <div className="owner-empty">
                <History size={24} />
                <strong>No inspection history.</strong>
              </div>
            )}
          </section>
          <section className="owner-panel">
            <h4>
              <AlertTriangle size={18} /> Property discrepancies
            </h4>
            {detail.discrepancies.length ? (
              <div className="owner-record-list">
                {detail.discrepancies.map((item) => (
                  <article key={String(item.id)}>
                    <span>
                      <strong>{title(item.kind)}</strong>
                      <small>{item.description}</small>
                      <small>
                        {item.finding
                          ? `Finding: ${title(item.finding)}`
                          : "Review in progress"}
                      </small>
                    </span>
                    <span className="owner-status">{title(item.status)}</span>
                  </article>
                ))}
              </div>
            ) : (
              <div className="owner-empty">
                <CheckCircle2 size={24} />
                <strong>No recorded discrepancies.</strong>
              </div>
            )}
          </section>
          <section className="owner-panel owner-wide">
            <h4>
              <Wrench size={18} /> Maintenance
            </h4>
            {detail.maintenance.length ? (
              <div className="owner-record-list">
                {detail.maintenance.map((job) => (
                  <article key={String(job.id)}>
                    <span>
                      <strong>{job.inventoryName}</strong>
                      <small>{job.description}</small>
                      {job.workPerformed && (
                        <small>Work: {job.workPerformed}</small>
                      )}
                      {job.functionalTestResult && (
                        <small>
                          Functional test: {title(job.functionalTestResult)}
                        </small>
                      )}
                    </span>
                    <span className="owner-status">
                      {title(
                        job.status === "submitted"
                          ? "awaiting manager verification"
                          : job.status,
                      )}
                    </span>
                  </article>
                ))}
              </div>
            ) : (
              <div className="owner-empty">
                <CheckCircle2 size={24} />
                <strong>No maintenance records.</strong>
              </div>
            )}
          </section>
          <section className="owner-panel owner-wide">
            <h4>
              <Image size={18} /> Approved evidence
            </h4>
            <p className="owner-helper">
              Safe previews are available only for submitted inspections and
              manager-reviewed cleaning. Private originals cannot be downloaded
              here.
            </p>
            {detail.evidence.length ? (
              <div className="owner-evidence-grid">
                {detail.evidence.map((item) => (
                  <a
                    key={`${item.source}-${item.id}`}
                    href={`${base}/evidence/${item.source}/${item.id}/display`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    <img
                      loading="lazy"
                      src={`${base}/evidence/${item.source}/${item.id}/thumbnail`}
                      alt={`${title(item.stage)} evidence preview`}
                    />
                    <span>
                      {title(item.stage)} · {time(item.receivedAt)}
                    </span>
                  </a>
                ))}
              </div>
            ) : (
              <div className="owner-empty">
                <Image size={24} />
                <strong>No approved previews available.</strong>
              </div>
            )}
          </section>
        </div>
      </section>
    );

  return (
    <section className="owner-viewer-page">
      <header className="owner-viewer-header">
        <div>
          <p className="eyebrow">Property owner overview</p>
          <h3>How your properties are being managed</h3>
          <p>
            Read-only operational status for apartments explicitly shared with
            you.
          </p>
        </div>
        <button
          className="button secondary-button"
          disabled={loading}
          onClick={() => void load()}
        >
          <RefreshCw size={16} /> Refresh
        </button>
      </header>
      {error && (
        <p className="alert error-alert" role="alert">
          {error}
        </p>
      )}
      {loading && !dashboard ? (
        <div className="owner-loading" role="status">
          Loading your property overview…
        </div>
      ) : dashboard ? (
        <>
          <div className="owner-summary-grid">
            <Summary
              icon={Building2}
              label="Accessible apartments"
              value={dashboard.counts.accessibleApartments}
            />
            <Summary
              icon={Package}
              label="Inventory records"
              value={dashboard.counts.inventoryRecords}
            />
            <Summary
              icon={ClipboardCheck}
              label="Active cleaning jobs"
              value={dashboard.counts.cleaningActive}
            />
            <Summary
              icon={History}
              label="Pending guest inspections"
              value={dashboard.counts.pendingGuestInspections}
            />
            <Summary
              icon={AlertTriangle}
              label="Open discrepancies"
              value={dashboard.counts.openDiscrepancies}
            />
            <Summary
              icon={Wrench}
              label="Outstanding maintenance"
              value={dashboard.counts.outstandingMaintenance}
            />
            <Summary
              icon={ShieldCheck}
              label="Repairs awaiting verification"
              value={dashboard.counts.repairsAwaitingVerification}
            />
          </div>
          <div className="owner-dashboard-grid">
            <section className="owner-panel owner-properties">
              <h4>
                <Building2 size={18} /> Your properties
              </h4>
              {dashboard.properties.length ? (
                dashboard.properties.map((property) => (
                  <button
                    key={String(property.id)}
                    onClick={() => void openUnit(String(property.id))}
                  >
                    <span>
                      <strong>{property.name}</strong>
                      <small>
                        {property.locationName}
                        {property.buildingName
                          ? ` · ${property.buildingName}`
                          : ""}
                      </small>
                    </span>
                    <span>View details →</span>
                  </button>
                ))
              ) : (
                <div className="owner-empty">
                  <Building2 size={24} />
                  <strong>No active property grants.</strong>
                  <p>Ask the managing organization to grant access.</p>
                </div>
              )}
            </section>
            <section className="owner-panel">
              <h4>
                <ClipboardCheck size={18} /> Latest completed cleaning
              </h4>
              {dashboard.latestCompletedCleaning ? (
                <div className="owner-highlight">
                  <CheckCircle2 size={22} />
                  <strong>{dashboard.latestCompletedCleaning.unitName}</strong>
                  <span>
                    Manager-reviewed{" "}
                    {time(dashboard.latestCompletedCleaning.completedAt)}
                  </span>
                </div>
              ) : (
                <div className="owner-empty">
                  <ClipboardCheck size={24} />
                  <strong>No completed cleaning inspection yet.</strong>
                </div>
              )}
            </section>
            <section className="owner-panel owner-activity">
              <h4>
                <History size={18} /> Recent operational activity
              </h4>
              {dashboard.recentActivity.length ? (
                dashboard.recentActivity.map((item, index) => (
                  <article key={`${item.occurredAt}-${index}`}>
                    <span className="owner-activity-dot" />
                    <span>
                      <strong>{title(item.action)}</strong>
                      <small>
                        {item.unitName} · {time(item.occurredAt)}
                      </small>
                    </span>
                  </article>
                ))
              ) : (
                <div className="owner-empty">
                  <History size={24} />
                  <strong>No recent activity.</strong>
                </div>
              )}
            </section>
          </div>
          <p className="owner-freshness">
            Updated {time(dashboard.generatedAt)} · Counts reflect only your
            current property grants.
          </p>
          <Reports organization={organization} />
        </>
      ) : null}
    </section>
  );
}
