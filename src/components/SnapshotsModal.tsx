import { useCallback, useEffect, useState } from "react";
import { GitCompare, History, Plus, RotateCcw, X } from "lucide-react";
import { ipc } from "../ipc/client";
import { resolveTextDirection } from "../ipc/persianLocal";
import type { DiffReport, ProjectStateDto, SnapshotMeta } from "../ipc/types";
import { ELEMENT_LABELS, formatJalaliDateTime, formatNumber, MESSAGES, type Locale } from "../i18n/messages";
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
  const isFa = locale === "fa";

  const [snapshots, setSnapshots] = useState<SnapshotMeta[]>([]);
  const [label, setLabel] = useState("");
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const [comparingSnap, setComparingSnap] = useState<SnapshotMeta | null>(null);
  const [diffReport, setDiffReport] = useState<DiffReport | null>(null);
  const [diffChangesOnly, setDiffChangesOnly] = useState(true);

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
      setComparingSnap(null);
      setDiffReport(null);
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

  const handleCompare = async (snap: SnapshotMeta) => {
    if (comparingSnap?.id === snap.id) {
      setComparingSnap(null);
      setDiffReport(null);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const report = await ipc.compareSnapshot(snap.id);
      setComparingSnap(snap);
      setDiffReport(report);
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
      setComparingSnap(null);
      setDiffReport(null);
      await loadSnapshots();
      onNotify(t.snapshotRestoredToast);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const visibleEntries = diffReport
    ? diffChangesOnly
      ? diffReport.entries.filter((e) => e.status !== "unchanged")
      : diffReport.entries
    : [];

  return (
    <StudioDialog
      open={open}
      className={diffReport ? "studio-dialog studio-dialog--wide" : "studio-dialog"}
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
            {snapshots.map((snap) => {
              const isComparing = comparingSnap?.id === snap.id;
              return (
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
                    <div className="snapshot-row-actions">
                      <button
                        type="button"
                        className={
                          isComparing
                            ? "modal-btn modal-btn--compact modal-btn--compare-active"
                            : "modal-btn modal-btn--compact"
                        }
                        disabled={busy}
                        onClick={() => void handleCompare(snap)}
                      >
                        <GitCompare size={13} aria-hidden="true" />
                        <span>{isFa ? "مقایسه" : "Compare"}</span>
                      </button>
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
              );
            })}
          </ul>
        )}

        {diffReport && comparingSnap && (
          <section
            className="redline-diff-panel"
            aria-label={isFa ? "مقایسه تغییرات نسخه" : "Redline Diff View"}
          >
            <div className="redline-diff-header">
              <div>
                <h3 className="redline-diff-title">
                  {isFa
                    ? `مقایسه نسخه «${comparingSnap.label}» با متن فعلی`
                    : `Comparing "${comparingSnap.label}" → Current Draft`}
                </h3>
                <div className="redline-diff-stats">
                  <span className="diff-stat diff-stat--added">
                    +{formatNumber(diffReport.added_count, locale)}{" "}
                    {isFa ? "افزوده" : "added"}
                  </span>
                  <span className="diff-stat diff-stat--removed">
                    -{formatNumber(diffReport.removed_count, locale)}{" "}
                    {isFa ? "حذف‌شده" : "removed"}
                  </span>
                  <span className="diff-stat diff-stat--modified">
                    ~{formatNumber(diffReport.modified_count, locale)}{" "}
                    {isFa ? "ویرایش‌شده" : "modified"}
                  </span>
                </div>
              </div>
              <div className="redline-diff-controls">
                <label className="inspector-inline-check">
                  <input
                    type="checkbox"
                    checked={diffChangesOnly}
                    onChange={(e) => setDiffChangesOnly(e.target.checked)}
                  />
                  <span>{isFa ? "فقط تغییرات" : "Changes only"}</span>
                </label>
                <button
                  type="button"
                  className="modal-btn modal-btn--compact"
                  onClick={() => {
                    setComparingSnap(null);
                    setDiffReport(null);
                  }}
                >
                  {isFa ? "بستن مقایسه" : "Close Diff"}
                </button>
              </div>
            </div>

            {visibleEntries.length === 0 ? (
              <p className="redline-diff-empty">
                {isFa
                  ? "هیچ تفاوتی میان این پشتیبان و متن فعلی یافت نشد."
                  : "No differences between this snapshot and the current draft."}
              </p>
            ) : (
              <div className="redline-diff-list">
                {visibleEntries.map((entry, idx) => (
                  <div
                    key={`${entry.status}-${idx}`}
                    className={`redline-entry redline-entry--${entry.status}`}
                  >
                    <span className="redline-entry-kind">
                      {ELEMENT_LABELS[locale][entry.kind] ?? entry.kind}
                    </span>
                    <div className="redline-entry-body">
                      {entry.status === "modified" ? (
                        <>
                          <div className="redline-old-text">{entry.old_text}</div>
                          <div className="redline-new-text">{entry.new_text}</div>
                        </>
                      ) : entry.status === "removed" ? (
                        <div className="redline-old-text">{entry.old_text}</div>
                      ) : (
                        <div className="redline-new-text">
                          {entry.new_text ?? entry.old_text}
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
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
