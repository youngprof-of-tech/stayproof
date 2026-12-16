import { Camera, QrCode } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  discardOfflineDraft,
  queueJsonMutation,
  readOfflineDraft,
  saveOfflineDraft,
} from "./offline";

type ContextType = "cleaning_job" | "stay_inspection" | "maintenance_job";
type Item = {
  id: string;
  name: string;
  labelStatus?: string | null;
  shortReference?: string | null;
  serialComparisonRequired: number;
  photographRequired: number;
  functionalCheckRequired: number;
};
type EvidenceOption = {
  id: string;
  type: "cleaning" | "stay" | "maintenance";
  label: string;
  serverReceivedAt: string;
};
async function api<T>(organizationId: string, path: string, data?: object) {
  const response = await fetch(
    `/api/organizations/${encodeURIComponent(organizationId)}/${path}`,
    {
      method: data ? "POST" : "GET",
      headers: data ? { "Content-Type": "application/json" } : undefined,
      body: data ? JSON.stringify(data) : undefined,
    },
  );
  const body = (await response.json()) as { error?: string };
  if (!response.ok)
    throw new Error(body.error ?? "Verification could not be completed.");
  return body as unknown as T;
}

export function QrWorkflow({
  organizationId,
  contextType,
  contextId,
}: {
  organizationId: string;
  contextType: ContextType;
  contextId: string;
}) {
  const [items, setItems] = useState<Item[]>([]);
  const [evidence, setEvidence] = useState<EvidenceOption[]>([]);
  const [payload, setPayload] = useState("");
  const [captureMethod, setCaptureMethod] = useState<
    "camera_capture" | "manual_payload"
  >("manual_payload");
  const [identified, setIdentified] = useState<{
    labelId?: string;
    inventoryId: string;
    name: string;
    identificationProof?: string;
    method: "qr_scan" | "manual_reference";
  } | null>(null);
  const [restoredObservation, setRestoredObservation] = useState<Record<
    string,
    unknown
  > | null>(null);
  const [message, setMessage] = useState("");
  const [scanning, setScanning] = useState(false);
  const video = useRef<HTMLVideoElement>(null);
  const controls = useRef<{ stop: () => void } | null>(null);
  useEffect(() => {
    const scope = {
      organizationId,
      workflow: "qr_observation" as const,
      resourceId: `${contextType}:${contextId}`,
    };
    void api<{ items: Item[]; evidence: EvidenceOption[] }>(
      organizationId,
      `qr/context?type=${contextType}&id=${encodeURIComponent(contextId)}`,
    )
      .then((value) => {
        setItems(value.items);
        setEvidence(value.evidence);
        return readOfflineDraft(scope);
      })
      .then((draft) => {
        if (draft?.payload.payload) {
          setPayload(String(draft.payload.payload));
          setCaptureMethod(
            draft.payload.captureMethod === "camera_capture"
              ? "camera_capture"
              : "manual_payload",
          );
          setMessage(
            "Locally captured identifier restored. It is not server-authorized until you identify it online.",
          );
        }
        if (draft?.payload.inventoryId) {
          setRestoredObservation(draft.payload);
          setMessage(
            "Complete local observation restored. Identify the asset again online before submission.",
          );
        }
      })
      .catch((reason: Error) => setMessage(reason.message));
    return () => controls.current?.stop();
  }, [organizationId, contextType, contextId]);
  async function scan() {
    setScanning(true);
    try {
      const { BrowserQRCodeReader } = await import("@zxing/browser");
      controls.current = await new BrowserQRCodeReader().decodeFromConstraints(
        { video: { facingMode: { ideal: "environment" } }, audio: false },
        video.current!,
        (result) => {
          if (!result) return;
          setPayload(result.getText());
          setCaptureMethod("camera_capture");
          void saveOfflineDraft(
            {
              organizationId,
              workflow: "qr_observation",
              resourceId: `${contextType}:${contextId}`,
            },
            { payload: result.getText(), captureMethod: "camera_capture" },
            null,
          );
          controls.current?.stop();
          controls.current = null;
          setScanning(false);
          setMessage(
            "Identifier captured locally. Confirm it with StayProof before recording an observation.",
          );
        },
      );
    } catch {
      controls.current?.stop();
      setScanning(false);
      setMessage(
        "Camera unavailable or denied. Enter the label payload manually.",
      );
    }
  }
  async function identify(event: FormEvent) {
    event.preventDefault();
    if (!navigator.onLine) {
      await saveOfflineDraft(
        {
          organizationId,
          workflow: "qr_observation",
          resourceId: `${contextType}:${contextId}`,
        },
        { payload, captureMethod },
        null,
      );
      setIdentified(null);
      setMessage(
        "Identifier saved on this device. Reconnect to resolve it against the current label and assignment.",
      );
      return;
    }
    try {
      const value = await api<{
        labelId: string;
        inventoryId: string;
        name: string;
        identificationProof: string;
      }>(organizationId, "qr/lookup", {
        payload,
        captureMethod,
        contextType,
        contextId,
      });
      if (restoredObservation?.inventoryId !== value.inventoryId)
        setRestoredObservation(null);
      setIdentified({ ...value, method: "qr_scan" });
      setMessage(
        "Asset identified. This does not by itself prove presence, authenticity or function.",
      );
    } catch (reason) {
      setIdentified(null);
      setMessage(
        reason instanceof Error ? reason.message : "Asset not identified.",
      );
    }
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!identified) return;
    const data = new FormData(event.currentTarget);
    if (!navigator.onLine) {
      await saveOfflineDraft(
        {
          organizationId,
          workflow: "qr_observation",
          resourceId: `${contextType}:${contextId}`,
        },
        {
          payload,
          captureMethod,
          inventoryId: identified.inventoryId,
          presence: String(data.get("presence")),
          labelIntegrity: String(data.get("labelIntegrity")),
          serialComparison: String(data.get("serialComparison")),
          functionalResult: String(data.get("functionalResult")),
          conditionNote: String(data.get("conditionNote") || ""),
          evidenceRefs: data.getAll("evidenceRef").map(String),
        },
        null,
      );
      setIdentified(null);
      setMessage(
        "Observation saved on this device. QR authorization must be repeated after reconnection before submission.",
      );
      return;
    }
    await api(organizationId, "qr/verifications", {
      labelId: identified.labelId,
      identificationProof: identified.identificationProof,
      inventoryId: identified.inventoryId,
      method: identified.method,
      contextType,
      contextId,
      presence: String(data.get("presence")),
      labelIntegrity: String(data.get("labelIntegrity")),
      serialComparison: String(data.get("serialComparison")),
      functionalResult: String(data.get("functionalResult")),
      conditionNote: String(data.get("conditionNote") || ""),
      evidenceRefs: data.getAll("evidenceRef").map((value) => {
        const [type, id] = String(value).split(":");
        return { type, id };
      }),
      idempotencyKey: crypto.randomUUID(),
    });
    setIdentified(null);
    setRestoredObservation(null);
    setPayload("");
    await discardOfflineDraft({
      organizationId,
      workflow: "qr_observation",
      resourceId: `${contextType}:${contextId}`,
    });
    setMessage(
      "Attributable verification observation recorded for this workflow.",
    );
  }
  async function missing(item: Item) {
    const body = {
      inventoryId: item.id,
      method: "manual_absence",
      contextType,
      contextId,
      presence: "missing",
      labelIntegrity: "missing",
      serialComparison: "not_checked",
      functionalResult: "not_checked",
      conditionNote: "Asset reported missing without a physical QR scan.",
      idempotencyKey: crypto.randomUUID(),
    };
    if (!navigator.onLine) {
      await queueJsonMutation({
        scope: {
          organizationId,
          workflow: "qr_observation",
          resourceId: `${contextType}:${contextId}:${item.id}`,
        },
        path: `/api/organizations/${encodeURIComponent(organizationId)}/qr/verifications`,
        method: "POST",
        body,
        baseVersion: null,
        idempotencyKey: body.idempotencyKey,
      });
      setMessage(
        `${item.name} saved as a local missing-asset observation. It requires server authorization after reconnection.`,
      );
      return;
    }
    await api(organizationId, "qr/verifications", body);
    setMessage(
      `${item.name} recorded as a manual missing-asset observation for manager review.`,
    );
  }
  return (
    <section
      className="qr-workflow"
      aria-labelledby={`qr-workflow-${contextId}`}
    >
      <div>
        <p className="eyebrow">Physical asset verification</p>
        <h4 id={`qr-workflow-${contextId}`}>
          <QrCode size={18} /> Scan registered assets
        </h4>
        <p>
          Scanning identifies a candidate asset. Submit a separate observation
          and use the existing evidence controls when a photograph is required.
        </p>
      </div>
      {message && (
        <p className="alert" role="status">
          {message}
        </p>
      )}
      <div className="qr-context-assets">
        {items.map((item) => (
          <article key={item.id}>
            <span>
              <strong>{item.name}</strong>
              <small>
                {item.labelStatus
                  ? `${item.shortReference} · ${item.labelStatus.replaceAll("_", " ")}`
                  : "No active QR label"}
              </small>
            </span>
            {Boolean(item.photographRequired) && <small>Photo required</small>}
            <button className="text-button" onClick={() => void missing(item)}>
              Report missing
            </button>
            <button
              className="text-button"
              onClick={() => {
                if (restoredObservation?.inventoryId !== item.id)
                  setRestoredObservation(null);
                setIdentified({
                  inventoryId: item.id,
                  name: item.name,
                  method: "manual_reference",
                });
              }}
            >
              Record by reference
            </button>
          </article>
        ))}
      </div>
      <video
        ref={video}
        hidden={!scanning}
        muted
        playsInline
        aria-label="Workflow QR camera preview"
      />
      <button
        className="button secondary-button"
        type="button"
        onClick={() =>
          scanning
            ? (controls.current?.stop(), setScanning(false))
            : void scan()
        }
      >
        <Camera size={17} /> {scanning ? "Stop camera" : "Scan with camera"}
      </button>
      <form className="qr-lookup" onSubmit={identify}>
        <label>
          QR payload
          <input
            value={payload}
            onChange={(event) => {
              setPayload(event.target.value);
              setCaptureMethod("manual_payload");
              void saveOfflineDraft(
                {
                  organizationId,
                  workflow: "qr_observation",
                  resourceId: `${contextType}:${contextId}`,
                },
                {
                  payload: event.target.value,
                  captureMethod: "manual_payload",
                },
                null,
              );
            }}
            placeholder="SPQ1.…"
            required
          />
        </label>
        <button className="button secondary-button">
          Identify in this workflow
        </button>
      </form>
      {identified && (
        <form
          className="qr-verification"
          onSubmit={submit}
          key={`${identified.inventoryId}:${String(restoredObservation?.savedAt ?? "current")}`}
        >
          <h6>{identified.name}</h6>
          <label>
            Presence
            <select
              name="presence"
              defaultValue={String(restoredObservation?.presence ?? "present")}
            >
              <option value="present">Present</option>
              <option value="present_damaged">Present with damage</option>
              <option value="present_faulty">Present but faulty</option>
              <option value="suspected_replacement">
                Suspected replacement
              </option>
              <option value="unable_to_verify">Unable to verify</option>
            </select>
          </label>
          <label>
            Label integrity
            <select
              name="labelIntegrity"
              defaultValue={String(
                restoredObservation?.labelIntegrity ?? "intact",
              )}
            >
              <option value="intact">Intact</option>
              <option value="damaged">Damaged</option>
              <option value="suspected_replacement">
                Suspected replacement
              </option>
              <option value="not_observed">Not observed</option>
            </select>
          </label>
          <label>
            Serial comparison
            <select
              name="serialComparison"
              defaultValue={String(
                restoredObservation?.serialComparison ?? "not_checked",
              )}
            >
              <option value="not_checked">Not checked</option>
              <option value="matched">Matched</option>
              <option value="mismatched">Mismatched</option>
              <option value="not_available">Not available</option>
            </select>
          </label>
          <label>
            Functional check
            <select
              name="functionalResult"
              defaultValue={String(
                restoredObservation?.functionalResult ?? "not_checked",
              )}
            >
              <option value="not_checked">Not checked</option>
              <option value="passed">Passed</option>
              <option value="failed">Failed</option>
            </select>
          </label>
          <label>
            Condition note
            <textarea
              name="conditionNote"
              maxLength={1000}
              defaultValue={String(restoredObservation?.conditionNote ?? "")}
            />
          </label>
          <fieldset>
            <legend>Existing authorized evidence</legend>
            {evidence.length ? (
              evidence.map((option) => (
                <label key={option.id}>
                  <input
                    type="checkbox"
                    name="evidenceRef"
                    value={`${option.type}:${option.id}`}
                    defaultChecked={
                      Array.isArray(restoredObservation?.evidenceRefs) &&
                      restoredObservation.evidenceRefs.includes(
                        `${option.type}:${option.id}`,
                      )
                    }
                  />
                  {option.label.replaceAll("_", " ")} · received{" "}
                  {new Date(option.serverReceivedAt).toLocaleString()}
                </label>
              ))
            ) : (
              <small>
                No authorized evidence is available in this workflow yet.
              </small>
            )}
          </fieldset>
          <button className="button primary-button">Record observation</button>
        </form>
      )}
    </section>
  );
}
