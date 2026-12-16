import { AlertTriangle, Cloud, CloudOff, RefreshCw } from "lucide-react";
import { useEffect, useState } from "react";
import {
  discardOfflineRecord,
  offlineQueueSummary,
  type QueueRecord,
  retryOfflineRecord,
  subscribeOfflineStatus,
  synchronizeOfflineQueue,
} from "./offline";

export function OfflineStatus({ organizationId }: { organizationId: string }) {
  const [online, setOnline] = useState(navigator.onLine);
  const [pending, setPending] = useState(0);
  const [conflicts, setConflicts] = useState(0);
  const [records, setRecords] = useState<QueueRecord[]>([]);
  const [busy, setBusy] = useState(false);

  async function refresh() {
    const summary = await offlineQueueSummary(organizationId);
    setPending(summary.pending);
    setConflicts(summary.conflicts);
    setRecords(
      summary.records.filter((record) =>
        ["conflict", "requires_review"].includes(record.status),
      ),
    );
  }

  useEffect(() => {
    const onlineHandler = () => {
      setOnline(true);
      void synchronizeOfflineQueue(organizationId).then(refresh);
    };
    const offlineHandler = () => setOnline(false);
    window.addEventListener("online", onlineHandler);
    window.addEventListener("offline", offlineHandler);
    const unsubscribe = subscribeOfflineStatus(() => void refresh());
    void (online
      ? synchronizeOfflineQueue(organizationId).then(refresh)
      : refresh());
    return () => {
      window.removeEventListener("online", onlineHandler);
      window.removeEventListener("offline", offlineHandler);
      unsubscribe();
    };
  }, [organizationId]);

  if (online && !pending && !conflicts) return null;
  return (
    <aside className="offline-status" aria-live="polite">
      <span>
        {online ? <Cloud size={18} /> : <CloudOff size={18} />}
        <strong>{online ? "Connected" : "Offline"}</strong>
      </span>
      <small>
        {!online
          ? `${pending} saved on this device; waiting to synchronize.`
          : conflicts
            ? `${conflicts} item${conflicts === 1 ? "" : "s"} require review.`
            : `${pending} item${pending === 1 ? "" : "s"} waiting to synchronize.`}
      </small>
      {Boolean(conflicts) && <AlertTriangle size={18} aria-hidden="true" />}
      {online && Boolean(pending) && (
        <button
          className="text-button"
          disabled={busy}
          onClick={() => {
            setBusy(true);
            void synchronizeOfflineQueue(organizationId)
              .then(refresh)
              .finally(() => setBusy(false));
          }}
        >
          <RefreshCw size={16} /> {busy ? "Synchronizing…" : "Retry now"}
        </button>
      )}
      {records.length > 0 && (
        <ul className="offline-conflicts" aria-label="Items requiring review">
          {records.map((record) => (
            <li key={record.id}>
              <span>
                <strong>{record.workflow.replaceAll("_", " ")}</strong>
                <small>{record.error ?? "The server copy changed."}</small>
              </span>
              <span>
                <button
                  className="text-button"
                  disabled={!online || busy}
                  onClick={() => {
                    setBusy(true);
                    void retryOfflineRecord(record.id)
                      .then(refresh)
                      .finally(() => setBusy(false));
                  }}
                >
                  Retry
                </button>
                <button
                  className="text-button"
                  disabled={busy}
                  onClick={() =>
                    void discardOfflineRecord(record.id).then(refresh)
                  }
                >
                  Discard local copy
                </button>
              </span>
            </li>
          ))}
        </ul>
      )}
    </aside>
  );
}
