import { Download, FileCheck2, RefreshCw, ShieldAlert } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import type { Membership } from "../api/organizations";

type Report = {
  id: string;
  reportType: string;
  generatedAt: string;
  pdfByteSize: number;
  status: string;
};
type Source = {
  id: string;
  reportType: string;
  locationName: string;
  unitName: string;
  status: string;
};

const label: Record<string, string> = {
  guest_condition: "Guest condition verification",
  cleaning: "Cleaning accountability",
  maintenance: "Maintenance and repair",
  investigation: "Discrepancy and investigation",
};

export function Reports({ organization }: { organization: Membership }) {
  const [reports, setReports] = useState<Report[]>([]);
  const [sources, setSources] = useState<Source[]>([]);
  const [selected, setSelected] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const base = `/api/organizations/${encodeURIComponent(organization.id)}/reports`;

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = await fetch(base);
      const body = (await response.json()) as {
        reports?: Report[];
        sources?: Source[];
        error?: string;
      };
      if (!response.ok)
        throw new Error(body.error ?? "Reports could not be loaded.");
      setReports(body.reports ?? []);
      setSources(body.sources ?? []);
      const first = body.sources?.[0];
      setSelected(
        (current) =>
          current || (first ? `${first.id}:${first.reportType}` : ""),
      );
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Reports could not be loaded.",
      );
    } finally {
      setLoading(false);
    }
  }, [base]);

  useEffect(() => void load(), [load]);

  async function generate() {
    const [sourceId, reportType] = selected.split(":");
    if (!sourceId || !reportType) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const response = await fetch(base, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sourceId,
          reportType,
          idempotencyKey: crypto.randomUUID(),
        }),
      });
      const body = (await response.json()) as { error?: string };
      if (!response.ok)
        throw new Error(body.error ?? "Report generation failed.");
      setMessage("The immutable report snapshot is ready to download.");
      await load();
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Report generation failed.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="reports-panel" aria-labelledby="reports-title">
      <div className="attention-heading">
        <div>
          <p className="eyebrow">Accountability exports</p>
          <h4 id="reports-title">Secure PDF reports</h4>
          <p>
            Generated snapshots do not silently change when operational records
            are corrected.
          </p>
        </div>
        <button
          className="button secondary-button"
          onClick={() => void load()}
          disabled={loading}
        >
          <RefreshCw size={16} /> Refresh
        </button>
      </div>
      {error && (
        <p className="alert error-alert" role="alert">
          {error}
        </p>
      )}
      {message && (
        <p className="alert success-alert" role="status">
          {message}
        </p>
      )}
      {organization.role !== "owner_viewer" && (
        <div className="report-generator">
          <label className="field">
            <span>Authorized operational record</span>
            <select
              value={selected}
              onChange={(event) => setSelected(event.target.value)}
              disabled={busy || !sources.length}
            >
              {!sources.length && (
                <option value="">No report sources yet</option>
              )}
              {sources.map((source) => (
                <option
                  key={`${source.reportType}:${source.id}`}
                  value={`${source.id}:${source.reportType}`}
                >
                  {label[source.reportType]} — {source.locationName} /{" "}
                  {source.unitName} ({source.status})
                </option>
              ))}
            </select>
          </label>
          <button
            className="button primary-button"
            onClick={() => void generate()}
            disabled={busy || !selected}
          >
            <FileCheck2 size={17} />{" "}
            {busy ? "Generating…" : "Generate snapshot"}
          </button>
        </div>
      )}
      <div className="report-list">
        {reports.length ? (
          reports.map((report) => (
            <article key={report.id}>
              <FileCheck2 size={20} aria-hidden="true" />
              <div>
                <strong>{label[report.reportType] ?? report.reportType}</strong>
                <small>
                  {new Date(report.generatedAt).toLocaleString("en-NG")} ·{" "}
                  {(report.pdfByteSize / 1024).toFixed(1)} KB · {report.status}
                </small>
              </div>
              <a
                className="button secondary-button"
                href={`${base}/${encodeURIComponent(report.id)}/download`}
              >
                <Download size={16} /> Download PDF
              </a>
            </article>
          ))
        ) : (
          <div className="attention-empty">
            <ShieldAlert size={25} aria-hidden="true" />
            <div>
              <strong>No report snapshots yet.</strong>
              <p>
                Generate one from an authorized completed or in-progress record.
              </p>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
