import { useCallback, useEffect, useState } from "react";
import { History, Plus, RotateCcw, X } from "lucide-react";
import { ipc } from "../ipc/client";
import { resolveTextDirection } from "../ipc/persianLocal";
import type { ProjectStateDto, SnapshotMeta } from "../ipc/types";
import { formatJalaliDateTime, MESSAGES, type Locale } from "../i18n/messages";
import { StudioDialog } from "./StudioDialog";

export interface SnapshotsModalProps {
  open: boolean;
  locale: Locale;
  dir: "rtl" | "ltr";
  onRestoreState: (state: ProjectStateDto) => void;
  onNotify: (msg: string) => void;
  onClose: () => void;
}

export function SnapshotsModal({
  open,
  locale,
  dir,
  onRestoreState,
  onNotify,
  onClose,
}: SnapshotsModalProps) {
  const t = MESSAGES[locale];

  const [snapshots, setSnapshots] = useState<SnapshotMeta[]>([]);
  const [label, setLabel] = useState("");
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmingId, setConfirmingId] = useState<string | null>(null);

  const loadSnapshots = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await ipc.listSnapshots();
      setSnapshots(list);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (open) {
      setConfirmingId(null);
      void loadSnapshots();
    }
  }, [open, loadSnapshots]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await ipc.createSnapshot(label.trim() || t.snapshotsHeading);
      setLabel("");
      await loadSnapshots();
      onNotify(t.snapshotManualCreatedToast);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleRestore = async (snapshotId: string) => {
    setBusy(true);
    setError(null);
    try {
      const next = await ipc.restoreSnapshot(snapshotId);
      onRestoreState(next);
      setConfirmingId(null);
      await loadSnapshots();
      onNotify(t.snapshotRestoredToast);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <StudioDialog
      open={open}
      className="studio-dialog"
      dir={dir}
      lang={locale}
      ariaLabelledBy="snapshots-heading"
      onClose={onClose}
    >
      <div className="dialog-header">
        <h2 id="snapshots-heading" className="dialog-title">
          {t.snapshotsHeading}
        </h2>
        <button
          type="button"
          className="icon-action-btn"
          aria-label={t.close}
          title={t.close}
          onClick={onClose}
        >
          <X size={18} aria-hidden="true" />
        </button>
      </div>

      <div className="dialog-body">
        {error && (
          <div className="error-summary" role="alert">
            <span>{error}</span>
          </div>
        )}

        <form className="snapshot-create-form" onSubmit={(e) => void handleCreate(e)}>
          <label className="form-field snapshot-input-grow" htmlFor="snapshot-label-input">
            <span className="form-label">{t.snapshotLabelInput}</span>
            <input
              id="snapshot-label-input"
              type="text"
              dir={resolveTextDirection(label, dir)}
              className="form-input"
              value={label}
              placeholder={t.snapshotLabelPlaceholder}
              onChange={(e) => setLabel(e.target.value)}
            />
          </label>
          <button
            type="submit"
            className="modal-btn modal-btn--primary"
            aria-busy={busy}
          >
            <Plus size={15} aria-hidden="true" />
            <span>{t.createSnapshotAction}</span>
          </button>
        </form>

        {loading ? (
          <div className="analytics-skeleton" aria-busy="true">
            <div className="skeleton-row" />
            <div className="skeleton-row" />
          </div>
        ) : snapshots.length === 0 ? (
          <div className="empty-state-panel">
            <History size={20} aria-hidden="true" />
            <p>{t.snapshotsEmpty}</p>
          </div>
        ) : (
          <ul className="snapshot-list">
            {snapshots.map((snap) => (
              <li key={snap.id} className="snapshot-row">
                <div className="snapshot-row-main">
                  <div className="snapshot-row-meta">
                    <strong className="snapshot-row-label">
                      <bdi>{snap.label}</bdi>
                    </strong>
                    <span className="snapshot-row-date">
                      {formatJalaliDateTime(snap.created_at_utc, locale)}
                    </span>
                  </div>
                  <button
                    type="button"
                    className="modal-btn modal-btn--compact"
                    disabled={busy}
                    onClick={() =>
                      setConfirmingId((prev) => (prev === snap.id ? null : snap.id))
                    }
                  >
                    <RotateCcw size={13} aria-hidden="true" />
                    <span>{t.restoreAction}</span>
                  </button>
                </div>

                {confirmingId === snap.id && (
                  <div className="snapshot-confirm" role="group" aria-label={t.restoreAction}>
                    <p>{t.confirmRestorePrompt}</p>
                    <div className="snapshot-confirm-actions">
                      <button
                        type="button"
                        className="modal-btn modal-btn--compact"
                        onClick={() => setConfirmingId(null)}
                      >
                        {t.cancel}
                      </button>
                      <button
                        type="button"
                        className="modal-btn modal-btn--compact modal-btn--primary"
                        disabled={busy}
                        onClick={() => void handleRestore(snap.id)}
                      >
                        {t.confirm}
                      </button>
                    </div>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="dialog-footer">
        <button type="button" className="modal-btn" onClick={onClose}>
          {t.close}
        </button>
      </div>
    </StudioDialog>
  );
}
