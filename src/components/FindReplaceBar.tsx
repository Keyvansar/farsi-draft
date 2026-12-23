import { useEffect, useRef, useState } from "react";
import { ChevronDown, ChevronUp, Replace, X } from "lucide-react";
import { resolveTextDirection } from "../ipc/persianLocal";
import { MESSAGES, type Locale } from "../i18n/messages";

export type FindStepResult = void | number | { current: number; total: number };

export interface FindReplaceBarProps {
  open: boolean;
  locale: Locale;
  dir: "rtl" | "ltr";
  matchCount?: number;
  currentMatch?: number;
  onClose: () => void;
  onFindStep: (query: string, delta: 1 | -1) => FindStepResult;
  onReplaceCurrent: (query: string, replacement: string) => void;
  onReplaceAll: (query: string, replacement: string) => void;
}

export function FindReplaceBar({
  open,
  locale,
  dir,
  matchCount,
  currentMatch,
  onClose,
  onFindStep,
  onReplaceCurrent,
  onReplaceAll,
}: FindReplaceBarProps) {
  const t = MESSAGES[locale];
  const [query, setQuery] = useState("");
  const [replacement, setReplacement] = useState("");
  const [localTotal, setLocalTotal] = useState(0);
  const [localCurrent, setLocalCurrent] = useState(0);
  const findInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (open) {
      window.requestAnimationFrame(() => {
        findInputRef.current?.focus();
        findInputRef.current?.select();
      });
    }
  }, [open]);

  if (!open) return null;

  const displayedTotal = matchCount ?? localTotal;
  const displayedCurrent = currentMatch ?? localCurrent;

  const triggerStep = (delta: 1 | -1) => {
    const res = onFindStep(query, delta);
    if (typeof res === "number") {
      setLocalTotal(res);
    } else if (res && typeof res === "object") {
      setLocalCurrent(res.current);
      setLocalTotal(res.total);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      e.preventDefault();
      onClose();
    } else if (e.key === "Enter") {
      e.preventDefault();
      triggerStep(e.shiftKey ? -1 : 1);
    }
  };

  return (
    <div
      className="find-replace-bar"
      role="search"
      aria-label={t.findAndReplace}
      dir={dir}
      lang={locale}
      onKeyDown={handleKeyDown}
    >
      <div className="find-replace-row">
        <input
          ref={findInputRef}
          type="search"
          dir={resolveTextDirection(query, dir)}
          className="form-input form-input--compact find-input"
          value={query}
          placeholder={t.findPlaceholder}
          aria-label={t.findPlaceholder}
          onChange={(e) => setQuery(e.target.value)}
        />

        <span className="find-match-counter" aria-live="polite">
          {t.matchCountLabel(displayedCurrent, displayedTotal)}
        </span>

        <div className="find-actions">
          <button
            type="button"
            className="icon-action-btn"
            aria-label={t.findPrev}
            title={t.findPrev}
            onClick={() => triggerStep(-1)}
          >
            <ChevronUp size={16} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="icon-action-btn"
            aria-label={t.findNext}
            title={t.findNext}
            onClick={() => triggerStep(1)}
          >
            <ChevronDown size={16} aria-hidden="true" />
          </button>
        </div>

        <input
          type="text"
          dir={resolveTextDirection(replacement, dir)}
          className="form-input form-input--compact replace-input"
          value={replacement}
          placeholder={t.replacePlaceholder}
          aria-label={t.replacePlaceholder}
          onChange={(e) => setReplacement(e.target.value)}
        />

        <div className="find-actions">
          <button
            type="button"
            className="modal-btn modal-btn--compact"
            onClick={() => onReplaceCurrent(query, replacement)}
          >
            <Replace size={14} aria-hidden="true" />
            <span>{t.replaceOne}</span>
          </button>
          <button
            type="button"
            className="modal-btn modal-btn--compact"
            onClick={() => onReplaceAll(query, replacement)}
          >
            <span>{t.replaceAll}</span>
          </button>
        </div>

        <button
          type="button"
          className="icon-action-btn"
          aria-label={t.close}
          title={t.close}
          onClick={onClose}
        >
          <X size={16} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
