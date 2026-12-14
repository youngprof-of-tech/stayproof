import {
  AlertTriangle,
  Building2,
  CalendarCheck,
  CheckCircle2,
  ClipboardCheck,
  MapPin,
  Package,
  RefreshCw,
  SearchCheck,
  Wrench,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import type { Membership } from "../api/organizations";
import type {
  OperationalOverview,
  OverviewAction,
  OverviewCounts,
} from "../api/overview";
import { Reports } from "./Reports";

type Destination =
  "properties" | "inventory" | "cleaning" | "stays" | "maintenance";

const cards: Array<{
  key: keyof OverviewCounts;
  label: string;
  detail: string;
  icon: typeof Building2;
  destination: Destination;
}> = [
  {
    key: "maintenanceOpen",
    label: "Open maintenance",
    detail: "Reported, assigned or correction work",
    icon: Wrench,
    destination: "maintenance",
  },
  {
    key: "maintenanceAwaitingVerification",
    label: "Repairs awaiting verification",
    detail: "Technician submissions requiring manager review",
    icon: CheckCircle2,
    destination: "maintenance",
  },
  {
    key: "activeApartments",
    label: "Active apartments",
    detail: "Available in your authorized scope",
    icon: Building2,
    destination: "properties",
  },
  {
    key: "inventoryRecords",
    label: "Inventory records",
    detail: "Active registered records, not quantities",
    icon: Package,
    destination: "inventory",
  },
  {
    key: "cleaningAwaitingApproval",
    label: "Cleaning awaiting approval",
    detail: "Submitted jobs requiring manager review",
    icon: ClipboardCheck,
    destination: "cleaning",
  },
  {
    key: "cleaningCorrections",
    label: "Cleaning corrections",
    detail: "Jobs returned for correction",
    icon: AlertTriangle,
    destination: "cleaning",
  },
  {
    key: "preCheckinInspections",
    label: "Pre-check-in inspections",
    detail: "Scheduled stays without a finalized baseline",
    icon: CalendarCheck,
    destination: "stays",
  },
  {
    key: "postCheckoutInspections",
    label: "Post-checkout inspections",
    detail: "Checked-out stays awaiting final inspection",
    icon: SearchCheck,
    destination: "stays",
  },
  {
    key: "openDiscrepancies",
    label: "Open discrepancies",
    detail: "Unresolved observations under review",
    icon: AlertTriangle,
    destination: "stays",
  },
];

function formatTime(value: string | null) {
  if (!value) return "No due time recorded";
  return new Intl.DateTimeFormat("en-NG", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Africa/Lagos",
  }).format(new Date(value));
}

function actionLabel(action: OverviewAction) {
  return action.kind === "maintenance_review"
    ? "Verify repair"
    : action.kind === "maintenance_open"
      ? "Open maintenance"
      : action.kind === "cleaning_review"
        ? "Review cleaning"
        : action.kind === "cleaning_correction"
          ? "Open cleaning job"
          : action.kind === "discrepancy"
            ? "Review investigation"
            : "Open inspection";
}

export function Overview({
  organization,
  navigate,
}: {
  organization: Membership;
  navigate: (destination: Destination) => void;
}) {
  const [overview, setOverview] = useState<OperationalOverview | null>(null);
  const [locationId, setLocationId] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const query = locationId
        ? `?locationId=${encodeURIComponent(locationId)}`
        : "";
      const response = await fetch(
        `/api/organizations/${encodeURIComponent(organization.id)}/overview${query}`,
      );
      const body = (await response.json()) as OperationalOverview & {
        error?: string;
      };
      if (!response.ok)
        throw new Error(body.error ?? "The overview could not be loaded.");
      setOverview(body);
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "The overview could not be loaded.",
      );
    } finally {
      setLoading(false);
    }
  }, [locationId, organization.id]);

  useEffect(() => {
    setLocationId("");
  }, [organization.id]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <section className="overview-page" aria-labelledby="overview-title">
      <header className="overview-header">
        <div>
          <p className="eyebrow">Operational overview</p>
          <h3 id="overview-title">What needs your attention today?</h3>
          <p>
            Live records from the apartments and locations you are authorized to
            manage.
          </p>
        </div>
        <label className="overview-filter">
          <span>Location</span>
          <span>
            <MapPin size={17} aria-hidden="true" />
            <select
              value={locationId}
              onChange={(event) => setLocationId(event.target.value)}
              disabled={loading}
            >
              <option value="">All authorized locations</option>
              {overview?.locations.map((location) => (
                <option key={location.id} value={location.id}>
                  {location.name}
                </option>
              ))}
            </select>
          </span>
        </label>
      </header>

      {error && (
        <div className="overview-state error-alert" role="alert">
          <AlertTriangle size={20} />
          <div>
            <strong>Overview unavailable</strong>
            <p>{error}</p>
          </div>
          <button
            className="button secondary-button"
            onClick={() => void load()}
          >
            <RefreshCw size={16} /> Retry
          </button>
        </div>
      )}

      {loading && !overview ? (
        <div className="overview-loading" aria-live="polite">
          <span className="loading-spinner" aria-hidden="true" />
          Loading authorized operational records…
        </div>
      ) : (
        overview && (
          <>
            <div className="overview-cards" aria-label="Operational totals">
              {cards.map(({ key, label, detail, icon: Icon, destination }) => (
                <button
                  className="overview-card"
                  key={key}
                  onClick={() => navigate(destination)}
                >
                  <span className="overview-card-icon">
                    <Icon size={20} aria-hidden="true" />
                  </span>
                  <strong>{overview.counts[key]}</strong>
                  <span>{label}</span>
                  <small>{detail}</small>
                </button>
              ))}
            </div>

            <section
              className="attention-panel"
              aria-labelledby="attention-title"
            >
              <div className="attention-heading">
                <div>
                  <p className="eyebrow">Prioritized work</p>
                  <h4 id="attention-title">Needs attention</h4>
                </div>
                <span>{overview.actions.length} open actions</span>
              </div>
              {overview.actions.length ? (
                <ol className="attention-list">
                  {overview.actions.map((action) => (
                    <li key={`${action.kind}-${action.id}`}>
                      <span
                        className={`attention-priority priority-${action.priority}`}
                      >
                        {action.priority === 1 ? "Urgent" : "Next"}
                      </span>
                      <div>
                        <strong>{action.title}</strong>
                        <p>
                          {action.unitName} · {action.locationName}
                        </p>
                        <small>
                          {action.detail} · {formatTime(action.dueAt)}
                        </small>
                      </div>
                      <button
                        className="button secondary-button"
                        onClick={() => navigate(action.target)}
                      >
                        {actionLabel(action)}
                      </button>
                    </li>
                  ))}
                </ol>
              ) : (
                <div className="attention-empty">
                  <CheckCircle2 size={28} aria-hidden="true" />
                  <div>
                    <strong>No operational actions need attention.</strong>
                    <p>
                      New cleaning reviews, inspections and discrepancies will
                      appear here from authorized records.
                    </p>
                  </div>
                </div>
              )}
            </section>
            <Reports organization={organization} />
          </>
        )
      )}
    </section>
  );
}
