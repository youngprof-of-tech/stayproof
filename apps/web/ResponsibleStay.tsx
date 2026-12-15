import { Activity, Gauge, Gift, Leaf, ShieldCheck } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import type { Membership } from "../api/organizations";

type Dashboard = {
  canConfigure: boolean;
  program: null | Record<string, unknown>;
  units: Array<{
    id: string;
    name: string;
    locationName: string;
    active: number;
  }>;
  availableUnits: Array<{ id: string; name: string; locationName: string }>;
  availableStays: Array<{
    id: string;
    status: string;
    unitName: string;
    locationName: string;
  }>;
  participations: Array<{
    id: string;
    stayId: string;
    status: string;
    version: number;
    unitName: string;
    locationName: string;
    voluntaryAgreement: number;
    currency: string;
  }>;
  counts: {
    participating: number;
    pendingReview: number;
    approvedRewards: number;
    externallyFulfilled: number;
    disputed: number;
  };
};

type Detail = Record<string, unknown> & {
  id: string;
  version: number;
  status: string;
  unitName: string;
  locationName: string;
  rewardType: string;
  maximumRewardMinor: number;
  currency: string;
  consumption: number | null;
  consumptionStatus: string;
  readings: Array<Record<string, unknown>>;
  reviews: Array<Record<string, unknown>>;
  evidence: Array<{ id: string; phase: string; serverReceivedAt: string }>;
  evidenceState: {
    preCheckinSubmitted: boolean;
    postCheckoutSubmitted: boolean;
    unresolvedDiscrepancies: number;
    qrItemsRequiringReview: number;
  };
};

const title = (value: string) =>
  value.replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());

async function request<T>(url: string, options?: RequestInit): Promise<T> {
  const response = await fetch(url, options);
  const body = (await response.json()) as T & { error?: string };
  if (!response.ok)
    throw new Error(body.error ?? "The request could not be completed.");
  return body;
}

export function ResponsibleStay({
  organization,
}: {
  organization: Membership;
}) {
  const base = `/api/organizations/${encodeURIComponent(organization.id)}/responsible-stay`;
  const [dashboard, setDashboard] = useState<Dashboard | null>(null);
  const [selected, setSelected] = useState<Detail | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  async function load() {
    setError("");
    try {
      setDashboard(await request<Dashboard>(base));
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Responsible Stay is unavailable.",
      );
    }
  }

  async function open(id: string) {
    setError("");
    try {
      setSelected(await request<Detail>(`${base}/participations/${id}`));
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Participation could not be loaded.",
      );
    }
  }

  useEffect(() => void load(), [organization.id]);

  async function submit(
    event: FormEvent<HTMLFormElement>,
    action: (data: FormData) => Promise<void>,
  ) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await action(new FormData(event.currentTarget));
      event.currentTarget.reset();
      await load();
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "The request could not be completed.",
      );
    } finally {
      setBusy(false);
    }
  }

  if (!dashboard)
    return <p className="empty-state">Loading Responsible Stay…</p>;
  const program = dashboard.program;

  return (
    <section
      className="responsible-stay"
      aria-labelledby="responsible-stay-title"
    >
      <header className="section-heading">
        <div>
          <p className="eyebrow">Optional pilot programme</p>
          <h3 id="responsible-stay-title">Responsible Stay</h3>
          <p>
            Record voluntary participation, truthful evidence and externally
            fulfilled rewards.
          </p>
        </div>
        <span
          className={`status-pill ${Number(program?.enabled) ? "active" : ""}`}
        >
          {Number(program?.enabled) ? "Active" : "Disabled by default"}
        </span>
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

      <div className="responsible-metrics">
        <Metric
          icon={Leaf}
          label="Participating stays"
          value={dashboard.counts.participating}
        />
        <Metric
          icon={ShieldCheck}
          label="Pending review"
          value={dashboard.counts.pendingReview}
        />
        <Metric
          icon={Gift}
          label="Approved rewards"
          value={dashboard.counts.approvedRewards}
        />
        <Metric
          icon={Activity}
          label="Disputed"
          value={dashboard.counts.disputed}
        />
      </div>

      {selected ? (
        <article className="responsible-detail">
          <button className="text-button" onClick={() => setSelected(null)}>
            ← All participating stays
          </button>
          <h4>{selected.unitName}</h4>
          <p>
            {selected.locationName} · <strong>{title(selected.status)}</strong>
          </p>
          <div className="responsible-evidence-state">
            <span>
              Pre-check-in:{" "}
              {selected.evidenceState.preCheckinSubmitted
                ? "submitted"
                : "missing"}
            </span>
            <span>
              Checkout:{" "}
              {selected.evidenceState.postCheckoutSubmitted
                ? "submitted"
                : "missing"}
            </span>
            <span>
              Open investigations:{" "}
              {selected.evidenceState.unresolvedDiscrepancies}
            </span>
            <span>
              QR items requiring review:{" "}
              {selected.evidenceState.qrItemsRequiringReview}
            </span>
            <span>
              Electricity:{" "}
              {selected.consumptionStatus === "measured"
                ? `${selected.consumption} ${selected.energyTargetUnit ?? ""}`
                : "undetermined"}
            </span>
          </div>
          <div className="responsible-grid">
            {dashboard.canConfigure ? (
              <form
                onSubmit={(event) =>
                  void submit(event, async (data) => {
                    await request(
                      `${base}/participations/${selected.id}/readings`,
                      {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({
                          stage: data.get("stage"),
                          meterIdentity: data.get("meterIdentity"),
                          readingValue: data.get("readingValue")
                            ? Number(data.get("readingValue"))
                            : null,
                          readingUnit: data.get("readingUnit"),
                          capturedAt: new Date(
                            String(data.get("capturedAt")),
                          ).toISOString(),
                          reliability: data.get("reliability"),
                          note: String(data.get("note") || "") || undefined,
                          evidenceId:
                            String(data.get("evidenceId") || "") || null,
                        }),
                      },
                    );
                    setNotice("Meter observation recorded.");
                    await open(selected.id);
                  })
                }
              >
                <h5>
                  <Gauge size={18} /> Record meter observation
                </h5>
                <label>
                  Stage
                  <select name="stage">
                    <option value="opening">Opening</option>
                    <option value="closing">Closing</option>
                  </select>
                </label>
                <label>
                  Meter identity
                  <input name="meterIdentity" required maxLength={160} />
                </label>
                <label>
                  Reading
                  <input
                    name="readingValue"
                    type="number"
                    min="0"
                    step="0.001"
                  />
                </label>
                <label>
                  Unit
                  <select name="readingUnit">
                    <option>kWh</option>
                    <option>Wh</option>
                  </select>
                </label>
                <label>
                  Capture time
                  <input name="capturedAt" type="datetime-local" required />
                </label>
                <label>
                  Reliability
                  <select name="reliability">
                    <option value="reliable">Reliable apartment meter</option>
                    <option value="missing">Missing</option>
                    <option value="invalid">Invalid</option>
                    <option value="disputed">Disputed</option>
                    <option value="shared_meter">Shared meter</option>
                    <option value="outage_affected">Outage affected</option>
                    <option value="generator_affected">
                      Generator affected
                    </option>
                  </select>
                </label>
                <label>
                  Existing private photo
                  <select name="evidenceId">
                    <option value="">No linked photograph</option>
                    {selected.evidence.map((item) => (
                      <option key={item.id} value={item.id}>
                        {title(item.phase)} ·{" "}
                        {new Date(item.serverReceivedAt).toLocaleString()}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Note
                  <textarea name="note" maxLength={2000} />
                </label>
                <button disabled={busy}>Record observation</button>
              </form>
            ) : (
              <article className="responsible-detail">
                <h4>Programme configuration</h4>
                <p>
                  Only company administrators can change organisation-wide pilot
                  rules or participating apartments.
                </p>
              </article>
            )}

            <form
              onSubmit={(event) =>
                void submit(event, async (data) => {
                  await request(
                    `${base}/participations/${selected.id}/review`,
                    {
                      method: "POST",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({
                        version: selected.version,
                        status: data.get("status"),
                        reason: data.get("reason"),
                        rewardType: data.get("rewardType") || null,
                        rewardAmountMinor: data.get("rewardAmountMinor")
                          ? Math.round(
                              Number(data.get("rewardAmountMinor")) * 100,
                            )
                          : null,
                        externalReference:
                          data.get("externalReference") || null,
                      }),
                    },
                  );
                  setNotice("Review decision recorded.");
                  await open(selected.id);
                })
              }
            >
              <h5>
                <ShieldCheck size={18} /> Manager eligibility review
              </h5>
              <label>
                Decision
                <select name="status">
                  <option value="evidence_incomplete">
                    Evidence incomplete
                  </option>
                  <option value="eligible">Eligible</option>
                  <option value="not_eligible">Not eligible</option>
                  <option value="disputed">Disputed</option>
                  <option value="pending_review">
                    Return to pending review
                  </option>
                  <option value="approved_external_fulfilment">
                    Approve for external fulfilment
                  </option>
                  <option value="externally_fulfilled">
                    Record external fulfilment
                  </option>
                </select>
              </label>
              <label>
                Documented reason
                <textarea name="reason" required maxLength={2000} />
              </label>
              <label>
                Reward type
                <select name="rewardType" defaultValue={selected.rewardType}>
                  <option value="future_stay_discount">
                    Future-stay discount
                  </option>
                  <option value="complimentary_service">
                    Complimentary service
                  </option>
                  <option value="external_cashback">
                    Externally fulfilled cashback
                  </option>
                </select>
              </label>
              <label>
                Reward amount ({selected.currency})
                <input
                  name="rewardAmountMinor"
                  type="number"
                  min="0"
                  step="0.01"
                />
              </label>
              <label>
                External fulfilment reference
                <input name="externalReference" maxLength={240} />
              </label>
              <button disabled={busy}>Record review</button>
              <small>
                StayProof records approval and external fulfilment only. It does
                not hold or transfer funds.
              </small>
            </form>
          </div>
        </article>
      ) : (
        <>
          <div className="responsible-grid">
            <form
              onSubmit={(event) =>
                void submit(event, async (data) => {
                  await request(`${base}/configuration`, {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                      enabled: data.get("enabled") === "on",
                      unitIds: data.getAll("unitIds"),
                      eligibilityConditions: data.get("eligibilityConditions"),
                      propertyCareRequirements: data.get(
                        "propertyCareRequirements",
                      ),
                      energyTargetValue: data.get("energyTargetValue")
                        ? Number(data.get("energyTargetValue"))
                        : null,
                      energyTargetUnit: data.get("energyTargetValue")
                        ? data.get("energyTargetUnit")
                        : null,
                      rewardType: data.get("rewardType"),
                      maximumRewardMinor: Math.round(
                        Number(data.get("maximumReward") || 0) * 100,
                      ),
                      currency: data.get("currency"),
                      terms: data.get("terms"),
                      effectiveFrom: new Date(
                        String(data.get("effectiveFrom")),
                      ).toISOString(),
                      effectiveUntil: data.get("effectiveUntil")
                        ? new Date(
                            String(data.get("effectiveUntil")),
                          ).toISOString()
                        : null,
                      version: program ? Number(program.version) : undefined,
                    }),
                  });
                  setNotice(
                    "A new rules version was saved. Existing participating stays keep their original terms.",
                  );
                })
              }
            >
              <h4>Programme configuration</h4>
              <label className="check-row">
                <input
                  name="enabled"
                  type="checkbox"
                  defaultChecked={Boolean(Number(program?.enabled))}
                />{" "}
                Activate optional programme
              </label>
              <fieldset>
                <legend>Participating apartments</legend>
                {dashboard.availableUnits.map((unit) => (
                  <label className="check-row" key={unit.id}>
                    <input
                      type="checkbox"
                      name="unitIds"
                      value={unit.id}
                      defaultChecked={dashboard.units.some(
                        (item) => item.id === unit.id && item.active,
                      )}
                    />
                    {unit.name} · {unit.locationName}
                  </label>
                ))}
              </fieldset>
              <label>
                Guest eligibility conditions
                <textarea
                  name="eligibilityConditions"
                  required
                  defaultValue={String(program?.eligibilityConditions ?? "")}
                />
              </label>
              <label>
                Property care requirements
                <textarea
                  name="propertyCareRequirements"
                  required
                  defaultValue={String(program?.propertyCareRequirements ?? "")}
                />
              </label>
              <label>
                Optional energy target
                <input
                  name="energyTargetValue"
                  type="number"
                  min="0"
                  step="0.001"
                  defaultValue={String(program?.energyTargetValue ?? "")}
                />
              </label>
              <label>
                Energy unit
                <select
                  name="energyTargetUnit"
                  defaultValue={String(program?.energyTargetUnit ?? "kWh")}
                >
                  <option>kWh</option>
                  <option>Wh</option>
                </select>
              </label>
              <label>
                Reward type
                <select
                  name="rewardType"
                  defaultValue={String(
                    program?.rewardType ?? "future_stay_discount",
                  )}
                >
                  <option value="future_stay_discount">
                    Future-stay discount
                  </option>
                  <option value="complimentary_service">
                    Complimentary service
                  </option>
                  <option value="external_cashback">
                    Externally fulfilled cashback
                  </option>
                </select>
              </label>
              <label>
                Maximum reward
                <input
                  name="maximumReward"
                  type="number"
                  min="0"
                  step="0.01"
                  defaultValue={Number(program?.maximumRewardMinor ?? 0) / 100}
                />
              </label>
              <label>
                Currency
                <input
                  name="currency"
                  required
                  pattern="[A-Z]{3}"
                  maxLength={3}
                  defaultValue={String(program?.currency ?? "NGN")}
                />
              </label>
              <label>
                Programme terms
                <textarea
                  name="terms"
                  required
                  defaultValue={String(program?.terms ?? "")}
                />
              </label>
              <label>
                Effective from
                <input name="effectiveFrom" type="datetime-local" required />
              </label>
              <label>
                Effective until
                <input name="effectiveUntil" type="datetime-local" />
              </label>
              <button disabled={busy}>Save new rules version</button>
            </form>
            <form
              onSubmit={(event) =>
                void submit(event, async (data) => {
                  await request(`${base}/participations`, {
                    method: "POST",
                    headers: {
                      "Content-Type": "application/json",
                      "Idempotency-Key": crypto.randomUUID(),
                    },
                    body: JSON.stringify({
                      stayId: data.get("stayId"),
                      voluntaryAgreement:
                        data.get("voluntaryAgreement") === "on",
                      informedAt: new Date(
                        String(data.get("informedAt")),
                      ).toISOString(),
                    }),
                  });
                  setNotice(
                    "Guest participation was recorded with the current rules snapshot.",
                  );
                })
              }
            >
              <h4>Record voluntary participation</h4>
              {!Number(program?.enabled) && (
                <p className="alert">
                  Activate the programme before recording participation.
                </p>
              )}
              <label>
                Existing guest stay
                <select name="stayId" required>
                  <option value="">Select a stay</option>
                  {dashboard.availableStays.map((stay) => (
                    <option key={stay.id} value={stay.id}>
                      {stay.unitName} · {stay.locationName}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Guest informed at
                <input name="informedAt" type="datetime-local" required />
              </label>
              <label className="check-row">
                <input name="voluntaryAgreement" type="checkbox" /> Guest
                voluntarily agreed
              </label>
              <button disabled={busy || !Number(program?.enabled)}>
                Record participation
              </button>
            </form>
          </div>
          <div className="responsible-list">
            <h4>Participating stays</h4>
            {dashboard.participations.length ? (
              dashboard.participations.map((item) => (
                <button key={item.id} onClick={() => void open(item.id)}>
                  <span>
                    <strong>{item.unitName}</strong>
                    <small>{item.locationName}</small>
                  </span>
                  <span>{title(item.status)}</span>
                </button>
              ))
            ) : (
              <p className="empty-state">No stays are participating yet.</p>
            )}
          </div>
        </>
      )}
    </section>
  );
}

function Metric({
  icon: Icon,
  label,
  value,
}: {
  icon: typeof Leaf;
  label: string;
  value: number;
}) {
  return (
    <article>
      <Icon size={20} />
      <strong>{value}</strong>
      <span>{label}</span>
    </article>
  );
}
