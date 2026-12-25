import { X } from "lucide-react";
import type { ScriptAnalytics } from "../ipc/types";
import { formatNumber, MESSAGES, toPersianDigits, type Locale } from "../i18n/messages";
import { StudioDialog } from "./StudioDialog";

export interface AnalyticsModalProps {
  open: boolean;
  analytics: ScriptAnalytics | null;
  loading: boolean;
  error: string | null;
  locale: Locale;
  dir: "rtl" | "ltr";
  onClose: () => void;
  onRetry: () => void;
}

function formatSeconds(secs: number, locale: Locale): string {
  const mins = Math.floor(secs / 60);
  const rem = secs % 60;
  const raw = `${String(mins).padStart(2, "0")}:${String(rem).padStart(2, "0")}`;
  return locale === "fa" ? toPersianDigits(raw) : raw;
}

export function AnalyticsModal({
  open,
  analytics,
  loading,
  error,
  locale,
  dir,
  onClose,
  onRetry,
}: AnalyticsModalProps) {
  const t = MESSAGES[locale];

  const isEmpty =
    analytics !== null &&
    analytics.total_scenes === 0 &&
    analytics.dialogue_words === 0 &&
    analytics.action_words === 0;

  return (
    <StudioDialog
      open={open}
      className="studio-drawer"
      dir={dir}
      lang={locale}
      ariaLabelledBy="analytics-dialog-title"
      onClose={onClose}
    >
      <div className="dialog-header">
        <h2 id="analytics-dialog-title" className="dialog-title">
          {t.analyticsTitle}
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

      <div className="dialog-body analytics-body">
        {error && (
          <div className="error-summary" role="alert">
            <span>{error}</span>
            <button type="button" className="modal-btn modal-btn--compact" onClick={onRetry}>
              {t.retry}
            </button>
          </div>
        )}

        {loading && !analytics ? (
          <div className="analytics-skeleton" aria-busy="true">
            <div className="skeleton-row" />
            <div className="skeleton-row" />
            <div className="skeleton-row" />
          </div>
        ) : !analytics || isEmpty ? (
          <p className="view-subtitle">{t.analyticsEmpty}</p>
        ) : (
          <>
            <div className="analytics-kpis">
              <div className="kpi-card">
                <span className="kpi-label">{t.estimatedRuntime}</span>
                <strong className="kpi-value">
                  {locale === "fa"
                    ? analytics.formatted_duration_fa
                    : analytics.formatted_duration_latin}
                </strong>
              </div>
              <div className="kpi-card">
                <span className="kpi-label">
                  {t.formattedPages(analytics.paper_size)}
                </span>
                <strong className="kpi-value">
                  {locale === "fa"
                    ? analytics.formatted_page_eighths_fa
                    : formatNumber(analytics.total_pages, locale)}
                </strong>
              </div>
              <div className="kpi-card">
                <span className="kpi-label">{t.totalScenes}</span>
                <strong className="kpi-value">
                  {formatNumber(analytics.total_scenes, locale)}
                </strong>
              </div>
              <div className="kpi-card">
                <span className="kpi-label">
                  {t.dialogueWords} / {t.actionWords}
                </span>
                <strong className="kpi-value">
                  {formatNumber(analytics.dialogue_words, locale)} /{" "}
                  {formatNumber(analytics.action_words, locale)}
                </strong>
              </div>
            </div>

            <p className="analytics-note">{t.timingFormulaNote}</p>

            <section className="analytics-section" aria-labelledby="analytics-scenes-heading">
              <h3 id="analytics-scenes-heading" className="analytics-section-title">
                {t.sceneBreakdown}
              </h3>
              <div className="breakdown-chips">
                <span className="breakdown-chip">
                  {t.interior}: <strong>{formatNumber(analytics.interior_count, locale)}</strong>
                </span>
                <span className="breakdown-chip">
                  {t.exterior}: <strong>{formatNumber(analytics.exterior_count, locale)}</strong>
                </span>
                <span className="breakdown-chip">
                  {t.intExt}: <strong>{formatNumber(analytics.int_ext_count, locale)}</strong>
                </span>
                <span className="breakdown-chip">
                  {t.day}: <strong>{formatNumber(analytics.day_count, locale)}</strong>
                </span>
                <span className="breakdown-chip">
                  {t.night}: <strong>{formatNumber(analytics.night_count, locale)}</strong>
                </span>
                <span className="breakdown-chip">
                  {t.otherTime}: <strong>{formatNumber(analytics.other_time_count, locale)}</strong>
                </span>
              </div>
            </section>

            <section className="analytics-section" aria-labelledby="analytics-chars-heading">
              <h3 id="analytics-chars-heading" className="analytics-section-title">
                {t.characterReport}
              </h3>
              {analytics.characters.length === 0 ? (
                <p className="view-subtitle">{t.noCharacters}</p>
              ) : (
                <div
                  className="table-scroll"
                  tabIndex={0}
                  role="region"
                  aria-labelledby="analytics-chars-heading"
                >
                  <table className="analytics-table">
                    <thead>
                      <tr>
                        <th scope="col">{t.colCharacter}</th>
                        <th scope="col">{t.colBlocks}</th>
                        <th scope="col">{t.colWords}</th>
                        <th scope="col">{t.colSpeakingTime}</th>
                        <th scope="col">{t.colShare}</th>
                        <th scope="col">{t.colLongest}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {analytics.characters.map((ch) => (
                        <tr key={ch.name}>
                          <td>
                            <bdi>{ch.name}</bdi>
                          </td>
                          <td>{formatNumber(ch.dialogue_blocks, locale)}</td>
                          <td>{formatNumber(ch.word_count, locale)}</td>
                          <td>{formatSeconds(ch.speaking_seconds, locale)}</td>
                          <td>
                            <div className="share-cell">
                              <span>{formatNumber(Math.round(ch.dialogue_share_percent), locale)}%</span>
                              <div className="share-bar" aria-hidden="true">
                                <div
                                  className="share-bar-fill"
                                  style={{
                                    inlineSize: `${Math.min(100, Math.max(2, ch.dialogue_share_percent))}%`,
                                  }}
                                />
                              </div>
                            </div>
                          </td>
                          <td>{formatNumber(ch.longest_monologue_words, locale)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            <section className="analytics-section" aria-labelledby="analytics-locs-heading">
              <h3 id="analytics-locs-heading" className="analytics-section-title">
                {t.locationReport}
              </h3>
              {analytics.locations.length === 0 ? (
                <p className="view-subtitle">{t.noLocations}</p>
              ) : (
                <div
                  className="table-scroll"
                  tabIndex={0}
                  role="region"
                  aria-labelledby="analytics-locs-heading"
                >
                  <table className="analytics-table">
                    <thead>
                      <tr>
                        <th scope="col">{t.colLocation}</th>
                        <th scope="col">{t.colSceneCount}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {analytics.locations.map((loc) => (
                        <tr key={loc.name}>
                          <td>
                            <bdi>{loc.name}</bdi>
                          </td>
                          <td>{formatNumber(loc.scene_count, locale)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </>
        )}
      </div>
    </StudioDialog>
  );
}
