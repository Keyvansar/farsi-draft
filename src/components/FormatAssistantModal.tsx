import { useMemo } from "react";
import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  Info,
  Sparkles,
  Wrench,
  X,
} from "lucide-react";
import type { Locale } from "../i18n/messages";
import { formatNumber } from "../i18n/messages";
import { runFormatAssistant } from "../ipc/studioTools";
import type { FormatIssue, ScriptDocument } from "../ipc/types";
import { StudioDialog } from "./StudioDialog";

export interface FormatAssistantModalProps {
  open: boolean;
  doc: ScriptDocument;
  locale: Locale;
  dir: "rtl" | "ltr";
  onJumpToBlock: (blockId: string) => void;
  onApplyFix: (issue: FormatIssue) => void;
  onApplyAllFixes: (issues: FormatIssue[]) => void;
  onNotify: (msg: string) => void;
  onClose: () => void;
}

export function FormatAssistantModal({
  open,
  doc,
  locale,
  dir,
  onJumpToBlock,
  onApplyFix,
  onApplyAllFixes,
  onNotify,
  onClose,
}: FormatAssistantModalProps) {
  const isFa = locale === "fa";

  const report = useMemo(() => runFormatAssistant(doc), [doc]);

  const handleFixOne = (issue: FormatIssue) => {
    onApplyFix(issue);
    onNotify(isFa ? "اصلاح با موفقیت اعمال شد." : "Format issue fixed.");
  };

  const handleFixAll = () => {
    const fixable = report.issues.filter((i) => i.auto_fixable);
    if (fixable.length === 0) return;
    onApplyAllFixes(fixable);
    onNotify(
      isFa
        ? `${formatNumber(fixable.length, locale)} مورد به صورت خودکار اصلاح شد.`
        : `Auto-fixed ${fixable.length} format issues.`
    );
  };

  return (
    <StudioDialog
      open={open}
      className="studio-dialog studio-dialog--wide"
      dir={dir}
      lang={locale}
      ariaLabelledBy="format-assistant-heading"
      onClose={onClose}
    >
      <div className="dialog-header">
        <h2 id="format-assistant-heading" className="dialog-title">
          {isFa ? "دستیار قالب‌بندی و بازبینی خودکار" : "Format Assistant"}
        </h2>
        <button
          type="button"
          className="icon-action-btn"
          aria-label={isFa ? "بستن" : "Close"}
          onClick={onClose}
        >
          <X size={18} aria-hidden="true" />
        </button>
      </div>

      <div className="dialog-body">
        <div className="format-assistant-modal">
          <div className="breakdown-summary-bar">
            <span>
              {isFa
                ? `${formatNumber(report.warning_count, locale)} هشدار`
                : `${report.warning_count} warnings`}
            </span>
            <span aria-hidden="true">·</span>
            <span>
              {isFa
                ? `${formatNumber(report.info_count, locale)} نکته پیشنهادی`
                : `${report.info_count} notes`}
            </span>
            <span aria-hidden="true">·</span>
            <span>
              {isFa
                ? `${formatNumber(report.auto_fixable_count, locale)} قابل اصلاح خودکار`
                : `${report.auto_fixable_count} auto-fixable`}
            </span>
          </div>

          {report.issues.length === 0 ? (
            <div className="format-clean-state">
              <CheckCircle2 size={28} aria-hidden="true" />
              <h3>{isFa ? "متن کاملاً تمیز و استاندارد است" : "Script formatting looks clean"}</h3>
              <p>
                {isFa
                  ? "هیچ شخصیت بدون دیالوگ، پرانتز ناقص، ناهماهنگی املای نام شخصیت یا خطای تایپوگرافی فارسی یافت نشد."
                  : "No orphan character cues, unclosed parentheticals, character spelling drift, or Persian hygiene issues found."}
              </p>
            </div>
          ) : (
            <ul className="format-issue-list">
              {report.issues.map((issue) => (
                <li
                  key={issue.id}
                  className={`format-issue-row format-issue-row--${issue.severity}`}
                >
                  <div className="format-issue-main">
                    <div className="format-issue-head">
                      <span className={`format-severity format-severity--${issue.severity}`}>
                        {issue.severity === "warning" ? (
                          <AlertTriangle size={13} aria-hidden="true" />
                        ) : (
                          <Info size={13} aria-hidden="true" />
                        )}
                        <span>
                          {issue.severity === "warning"
                            ? isFa
                              ? "هشدار"
                              : "Warning"
                            : isFa
                            ? "نکته"
                            : "Note"}
                        </span>
                      </span>
                      <strong className="format-issue-title">
                        {isFa ? issue.title_fa : issue.title_en}
                      </strong>
                      <span className="format-issue-scene">{issue.scene_label}</span>
                    </div>
                    <p className="format-issue-detail">
                      {isFa ? issue.detail_fa : issue.detail_en}
                    </p>
                    {issue.suggested_text !== undefined && (
                      <div className="format-issue-preview">
                        <span>{isFa ? "پیشنهاد:" : "Suggested:"}</span>{" "}
                        <code>{issue.suggested_text}</code>
                      </div>
                    )}
                  </div>

                  <div className="format-issue-actions">
                    <button
                      type="button"
                      className="btn btn--ghost btn--xs"
                      onClick={() => {
                        onJumpToBlock(issue.block_id);
                        onClose();
                      }}
                    >
                      <ArrowUpRight size={13} aria-hidden="true" />
                      <span>{isFa ? "پرش" : "Jump"}</span>
                    </button>
                    {issue.auto_fixable && (
                      <button
                        type="button"
                        className="btn btn--primary btn--xs"
                        onClick={() => handleFixOne(issue)}
                      >
                        <Wrench size={12} aria-hidden="true" />
                        <span>{isFa ? "اصلاح" : "Fix"}</span>
                      </button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      <div className="dialog-footer">
        <button type="button" className="modal-btn" onClick={onClose}>
          {isFa ? "بستن" : "Close"}
        </button>
        {report.auto_fixable_count > 0 && (
          <button
            type="button"
            className="modal-btn modal-btn--primary"
            onClick={handleFixAll}
          >
            <Sparkles size={15} aria-hidden="true" />
            <span>
              {isFa
                ? `اصلاح خودکار همه (${formatNumber(report.auto_fixable_count, locale)})`
                : `Fix All Safe (${report.auto_fixable_count})`}
            </span>
          </button>
        )}
      </div>
    </StudioDialog>
  );
}
