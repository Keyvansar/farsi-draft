import type {
  ElementKind,
  RevisionSet,
  ScriptAnalytics,
  TemplateDefinition,
} from "../ipc/types";
import type { Locale } from "../i18n/messages";
import { ELEMENT_LABELS, formatNumber, MESSAGES } from "../i18n/messages";

export type SaveStatus = "saved" | "saving" | "unsaved" | "draft";

export interface StatusBarProps {
  locale: Locale;
  dir: "rtl" | "ltr";
  activeElement: ElementKind;
  activeTemplate?: TemplateDefinition;
  activeRevision?: RevisionSet | null;
  highlightedCharacter?: string | null;
  dailyWordGoal?: number;
  zoomPercent?: number;
  totalPages: number;
  analytics: ScriptAnalytics | null;
  saveStatus: SaveStatus;
  toastMessage: string | null;
  onOpenAnalytics?: () => void;
  onOpenSettings?: () => void;
  onOpenShortcuts?: () => void;
  onOpenInspectorTab?: (tab: "notes" | "cast" | "revisions" | "goals") => void;
}

export function StatusBar({
  locale,
  dir,
  activeElement,
  activeTemplate,
  activeRevision,
  highlightedCharacter,
  dailyWordGoal,
  zoomPercent = 100,
  totalPages,
  analytics,
  saveStatus,
  toastMessage,
  onOpenAnalytics,
  onOpenSettings,
  onOpenShortcuts,
  onOpenInspectorTab,
}: StatusBarProps) {
  const t = MESSAGES[locale];
  const isFa = locale === "fa";
  const durationText = analytics
    ? isFa
      ? analytics.formatted_duration_fa
      : analytics.formatted_duration_latin
    : isFa
    ? "۰۰:۰۰"
    : "00:00";

  const pagesText = analytics
    ? isFa
      ? analytics.formatted_page_eighths_fa
      : `${formatNumber(totalPages, locale)} ${totalPages === 1 ? "page" : "pages"}`
    : t.pageLabel(totalPages);

  const templateName = activeTemplate
    ? isFa
      ? activeTemplate.name_fa
      : activeTemplate.name_en
    : null;

  const wordCount = analytics
    ? analytics.dialogue_words + analytics.action_words
    : 0;

  return (
    <footer className="status-bar" data-tour="status-bar" dir={dir} lang={locale}>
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
        {activeRevision && (
          <button
            type="button"
            className="status-revision-badge"
            onClick={() => onOpenInspectorTab?.("revisions")}
            title={isFa ? "حالت بازبینی فعال" : "Active Revision Set"}
          >
            <span className={`revision-dot revision-dot--${activeRevision.color}`} />
            <span>{activeRevision.name}</span>
          </button>
        )}
        {highlightedCharacter && (
          <button
            type="button"
            className="status-char-badge"
            onClick={() => onOpenInspectorTab?.("cast")}
            title={isFa ? "فیلتر خوانش نقش فعال" : "Table-Read Character Highlight"}
          >
            {isFa ? `نقش: ${highlightedCharacter}` : `Cast: ${highlightedCharacter}`}
          </button>
        )}
        <span dir="ltr" className="kbd-hint status-kbd-compact">
          Ctrl+K · Tab · Enter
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
        {dailyWordGoal && dailyWordGoal > 0 && (
          <button
            type="button"
            className="status-metric-btn status-kbd-compact"
            title={isFa ? "هدف واژگان روزانه" : "Daily Word Goal"}
            onClick={() => onOpenInspectorTab?.("goals")}
          >
            <span>
              {formatNumber(wordCount, locale)}/{formatNumber(dailyWordGoal, locale)}
            </span>
          </button>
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
            : saveStatus === "draft"
            ? t.saveStatusDraft
            : t.unsaved}
        </span>
      </div>
    </footer>
  );
}
