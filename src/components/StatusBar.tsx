import type { ElementKind, ScriptAnalytics, TemplateDefinition } from "../ipc/types";
import type { Locale } from "../i18n/messages";
import { ELEMENT_LABELS, formatNumber, MESSAGES } from "../i18n/messages";

export type SaveStatus = "saved" | "saving" | "unsaved";

export interface StatusBarProps {
  locale: Locale;
  dir: "rtl" | "ltr";
  activeElement: ElementKind;
  activeTemplate?: TemplateDefinition;
  zoomPercent?: number;
  totalPages: number;
  analytics: ScriptAnalytics | null;
  saveStatus: SaveStatus;
  toastMessage: string | null;
  onOpenAnalytics?: () => void;
  onOpenSettings?: () => void;
  onOpenShortcuts?: () => void;
}

export function StatusBar({
  locale,
  dir,
  activeElement,
  activeTemplate,
  zoomPercent = 100,
  totalPages,
  analytics,
  saveStatus,
  toastMessage,
  onOpenAnalytics,
  onOpenSettings,
  onOpenShortcuts,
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

  const templateName = activeTemplate
    ? locale === "fa"
      ? activeTemplate.name_fa
      : activeTemplate.name_en
    : null;

  return (
    <footer className="status-bar" dir={dir} lang={locale}>
      <div className="status-group">
        <span className="status-accent">{ELEMENT_LABELS[locale][activeElement]}</span>
        {templateName && (
          <button
            type="button"
            className="status-template-pill"
            title={t.settingsTitle}
            onClick={onOpenSettings}
          >
            {templateName}
          </button>
        )}
        <span dir="ltr" className="kbd-hint status-kbd-compact">
          Tab · Enter · Shift+Space
        </span>
        {onOpenShortcuts && (
          <button
            type="button"
            className="status-metric-btn"
            title={`${t.shortcutsTitle} (F1)`}
            onClick={onOpenShortcuts}
          >
            <span dir="ltr">F1</span>
          </button>
        )}
      </div>

      <div className="status-group">
        {toastMessage && (
          <span role="status" aria-live="polite" className="status-ok">
            {toastMessage}
          </span>
        )}
        <span className="status-kbd-compact">{formatNumber(zoomPercent, locale)}%</span>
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
