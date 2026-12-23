import { useEffect, useMemo, useState } from "react";
import { Plus, Trash2, X } from "lucide-react";
import { resolveTextDirection } from "../ipc/persianLocal";
import { MESSAGES, type Locale } from "../i18n/messages";
import { StudioDialog } from "./StudioDialog";

export type ManagedSmartTypeCategory =
  | "character"
  | "location"
  | "time_of_day"
  | "transition";

export interface SmartTypeModalProps {
  open: boolean;
  entries: [string, string][];
  locale: Locale;
  dir: "rtl" | "ltr";
  onSave: (entries: [string, string][]) => Promise<void>;
  onClose: () => void;
}

const CATEGORIES: readonly ManagedSmartTypeCategory[] = [
  "character",
  "location",
  "time_of_day",
  "transition",
];

export function SmartTypeModal({
  open,
  entries,
  locale,
  dir,
  onSave,
  onClose,
}: SmartTypeModalProps) {
  const t = MESSAGES[locale];

  const [activeCategory, setActiveCategory] =
    useState<ManagedSmartTypeCategory>("character");
  const [draftEntries, setDraftEntries] = useState<[string, string][]>(entries);
  const [newValue, setNewValue] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setDraftEntries(entries);
      setNewValue("");
    }
  }, [open, entries]);

  const categoryLabels: Record<ManagedSmartTypeCategory, string> = {
    character: t.categoryCharacter,
    location: t.categoryLocation,
    time_of_day: t.categoryTime,
    transition: t.categoryTransition,
  };

  const visibleEntries = useMemo(
    () =>
      draftEntries
        .map((pair, idx) => ({ cat: pair[0], val: pair[1], idx }))
        .filter((item) => item.cat === activeCategory),
    [draftEntries, activeCategory]
  );

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newValue.trim();
    if (!clean) return;
    const duplicate = draftEntries.some(
      ([cat, val]) => cat === activeCategory && val.trim() === clean
    );
    if (duplicate) {
      setNewValue("");
      return;
    }
    setDraftEntries((prev) => [...prev, [activeCategory, clean]]);
    setNewValue("");
  };

  const handleRemove = (targetIdx: number) => {
    setDraftEntries((prev) => prev.filter((_, idx) => idx !== targetIdx));
  };

  const handleSave = async () => {
    if (saving) return;
    setSaving(true);
    try {
      await onSave(draftEntries);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <StudioDialog
      open={open}
      className="studio-dialog"
      dir={dir}
      lang={locale}
      ariaLabelledBy="smarttype-modal-heading"
      onClose={onClose}
    >
      <div className="dialog-header">
        <h2 id="smarttype-modal-heading" className="dialog-title">
          {t.smartTypeTitle}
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
        <p className="view-subtitle">{t.smartTypeSubtitle}</p>

        <div className="segmented-control dialog-tabs" role="tablist" aria-label={t.smartTypeTitle}>
          {CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              role="tab"
              aria-selected={activeCategory === cat}
              className="segmented-btn"
              onClick={() => setActiveCategory(cat)}
            >
              {categoryLabels[cat]}
            </button>
          ))}
        </div>

        <form className="snapshot-create-form" onSubmit={handleAdd}>
          <label className="form-field snapshot-input-grow" htmlFor="smarttype-new-entry">
            <span className="form-label">{categoryLabels[activeCategory]}</span>
            <input
              id="smarttype-new-entry"
              type="text"
              dir={resolveTextDirection(newValue, dir)}
              className="form-input form-input--compact"
              value={newValue}
              placeholder={t.smartTypePlaceholder}
              onChange={(e) => setNewValue(e.target.value)}
            />
          </label>
          <button type="submit" className="modal-btn modal-btn--compact modal-btn--primary">
            <Plus size={14} aria-hidden="true" />
            <span>{t.addEntry}</span>
          </button>
        </form>

        {visibleEntries.length === 0 ? (
          <div className="empty-state-panel">
            <p>{t.smartTypeEmpty}</p>
          </div>
        ) : (
          <ul className="snapshot-list">
            {visibleEntries.map((item) => (
              <li key={`${item.cat}-${item.idx}`} className="snapshot-row">
                <div className="snapshot-row-main">
                  <span className="snapshot-row-label">
                    <bdi>{item.val}</bdi>
                  </span>
                  <button
                    type="button"
                    className="icon-action-btn"
                    aria-label={`${t.removeEntry}: ${item.val}`}
                    title={t.removeEntry}
                    onClick={() => handleRemove(item.idx)}
                  >
                    <Trash2 size={14} aria-hidden="true" />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="dialog-footer">
        <button type="button" className="modal-btn" onClick={onClose}>
          {t.cancel}
        </button>
        <button
          type="button"
          className="modal-btn modal-btn--primary"
          aria-busy={saving}
          onClick={() => void handleSave()}
        >
          {t.saveChanges}
        </button>
      </div>
    </StudioDialog>
  );
}
