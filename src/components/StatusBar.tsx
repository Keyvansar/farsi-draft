import type { ElementKind, ScriptAnalytics } from "../ipc/types";
import type { Locale } from "../i18n/messages";
import { ELEMENT_LABELS, formatNumber, MESSAGES } from "../i18n/messages";

export type SaveStatus = "saved" | "saving" | "unsaved";

export interface StatusBarProps {
  locale: Locale;
  dir: "rtl" | "ltr";
  activeElement: ElementKind;
  totalPages: number;
  analytics: ScriptAnalytics | null;
  saveStatus: SaveStatus;
  toastMessage: string | null;
  onOpenAnalytics?: () => void;
}

export function StatusBar({
  locale,
  dir,
  activeElement,
  totalPages,
  analytics,
  saveStatus,
  toastMessage,
  onOpenAnalytics,
}: StatusBarProps) {
  const t = MESSAGES[locale];
  const durationText = analytics
    ? locale === "fa"
      ? analytics.formatted_duration_fa
      : analytics.formatted_duration_latin
    : locale === "fa"
    ? "۰۰:۰۰"
    : "00:00";

  const pagesText = analytics
    ? locale === "fa"
      ? analytics.formatted_page_eighths_fa
      : `${formatNumber(totalPages, locale)} ${totalPages === 1 ? "page" : "pages"}`
    : t.pageLabel(totalPages);

  return (
    <footer className="status-bar" dir={dir} lang={locale}>
      <div className="status-group">
        <span className="status-accent">{ELEMENT_LABELS[locale][activeElement]}</span>
        <span dir="ltr" className="kbd-hint">
          Tab / Shift+Tab / Enter / Shift+Space / Ctrl+B·I·U / Ctrl+D / Ctrl+F / Ctrl+\ / Ctrl+,
        </span>
      </div>

      <div className="status-group">
        {toastMessage && (
          <span role="status" aria-live="polite" className="status-ok">
            {toastMessage}
          </span>
        )}
        {onOpenAnalytics ? (
          <button
            type="button"
            className="status-metric-btn"
            title={t.analytics}
            onClick={onOpenAnalytics}
          >
            <span>{pagesText}</span>
            <span>{durationText}</span>
          </button>
        ) : (
          <>
            <span>{pagesText}</span>
            <span>{durationText}</span>
          </>
        )}
        <span
          className={
            saveStatus === "saved"
              ? "status-ok"
              : saveStatus === "unsaved"
              ? "status-dirty"
              : ""
          }
        >
          {saveStatus === "saved"
            ? t.saved
            : saveStatus === "saving"
            ? t.saving
            : t.unsaved}
        </span>
      </div>
    </footer>
  );
}
