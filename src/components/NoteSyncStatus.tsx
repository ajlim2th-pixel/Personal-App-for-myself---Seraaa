"use client";
import { useEffect, useState } from "react";
import {
  CloudCheck,
  CloudOff,
  RefreshCw,
  HardDrive,
  AlertCircle,
} from "lucide-react";
import type { Workspace } from "@/hooks/useNotes";
import { useOfflineShell } from "./PwaRegistration";
import { Modal } from "./NotesSidebar";

export default function NoteSyncStatus({ w }: { w: Workspace }) {
  const shell = useOfflineShell();
  const [details, show] = useState(false);
  const [usage, measure] = useState("");
  const [kept, keep] = useState<boolean | null>(null);
  const failed = w.notes.some((n) => w.dirty(n.id) && !!w.failures[n.id]);
  const unsafe = w.notes.some((n) => w.unsafe(n.id));
  const local = w.notes.filter(
    (n) => !w.blank(n.id) && w.available(n.id),
  ).length;
  const ready = shell === "ready" && w.ready && w.persistent && !unsafe;
  const Icon =
    unsafe || failed
      ? AlertCircle
      : !w.online
        ? CloudOff
        : w.pending || w.cached
          ? RefreshCw
          : CloudCheck;
  const label = unsafe
    ? "Storage full"
    : !w.online
      ? "Offline"
      : failed
        ? "Sync delayed"
        : w.pending
          ? "Syncing"
          : w.cached || !w.ready
            ? "Connecting"
            : "Synced";

  useEffect(() => {
    if (!details || w.shared) return;
    const storage = navigator.storage;
    void storage
      ?.estimate?.()
      .then(({ usage }) => {
        if (usage != null) measure((usage / 1048576).toFixed(1) + " MB");
      })
      .catch(() => {});
    void storage
      ?.persisted?.()
      .then(keep)
      .catch(() => {});
  }, [details, w.shared]);

  return (
    <>
      <button
        className="note-sync"
        type="button"
        onClick={() => show(true)}
        aria-haspopup="dialog"
        aria-label="Notes sync and offline storage"
      >
        <Icon size={16} />
        <span role="status">
          {label}
          {w.pending
            ? " · " + w.pending + " pending"
            : w.shared
              ? " · Session only"
              : ready && w.online && !w.cached
                ? " · Offline ready"
                : ""}
        </span>
      </button>
      {details && (
        <Modal title="Sync & offline storage" close={() => show(false)}>
          <div className="note-storage">
            <p>
              <strong>{label}</strong> · {w.pending} pending
            </p>
            {w.lastSync > 0 && (
              <p>Last sync · {new Date(w.lastSync).toLocaleString()}</p>
            )}
            {unsafe && (
              <p role="alert">
                Some drafts could not be stored. Keep this tab open and export
                them or reconnect.
              </p>
            )}
            {w.shared ? (
              <p>
                Shared device. Sync before closing this tab. Notes are only
                cached for this session.
              </p>
            ) : (
              <>
                <p>
                  <HardDrive size={17} /> {local}{" "}
                  {local === 1 ? "note" : "notes"} on this device
                  {usage && " · Site storage " + usage}
                </p>
                <p>
                  {shell === "checking"
                    ? "Preparing the offline editor…"
                    : shell !== "ready"
                      ? "The offline editor is unavailable. Open the production app online to prepare it."
                      : !w.persistent
                        ? "Persistent note storage is unavailable. Keep this tab open."
                        : !w.ready
                          ? "Open Notes online to load your subjects."
                          : "Editor cached. You can read, edit and create notes offline. Reconnect with the app open to sync."}
                </p>
                <p>
                  Stay signed in. Members may need to reconnect to verify an
                  expired session. External links and files need a connection.
                </p>
                {kept === true ? (
                  <p>Persistent site storage granted.</p>
                ) : (
                  typeof navigator.storage?.persist === "function" && (
                    <button
                      onClick={async () =>
                        keep(
                          await navigator.storage.persist().catch(() => false),
                        )
                      }
                    >
                      Request persistent storage
                    </button>
                  )
                )}
                {kept === false && (
                  <small>
                    {" "}
                    Your browser may clear site data when space runs low.
                  </small>
                )}
              </>
            )}
            {w.pending > 0 && (
              <button
                disabled={!w.online}
                onClick={() => {
                  w.flush();
                  show(false);
                }}
              >
                <RefreshCw size={16} /> Retry sync
              </button>
            )}
          </div>
        </Modal>
      )}
    </>
  );
}
