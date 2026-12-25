import { useMemo, useState } from "react";
import { Download, FileSpreadsheet, Printer, Tag, X } from "lucide-react";
import type { Locale } from "../i18n/messages";
import { formatNumber } from "../i18n/messages";
import {
  buildBreakdownReport,
  exportBreakdownCsv,
  exportBreakdownMarkdown,
  sanitizeFilenameSegment,
} from "../ipc/studioTools";
import type { ScriptDocument } from "../ipc/types";
import { StudioDialog } from "./StudioDialog";

export interface BreakdownReportModalProps {
  open: boolean;
  doc: ScriptDocument;
  locale: Locale;
  dir: "rtl" | "ltr";
  onJumpToBlock: (blockId: string) => void;
  onEnableTagMode: () => void;
  onNotify: (msg: string) => void;
  onClose: () => void;
}

function downloadBlob(content: string, filename: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function BreakdownReportModal({
  open,
  doc,
  locale,
  dir,
  onJumpToBlock,
  onEnableTagMode,
  onNotify,
  onClose,
}: BreakdownReportModalProps) {
  const isFa = locale === "fa";
  const [groupMode, setGroupMode] = useState<"department" | "scene">("department");
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>("all");
  const [query, setQuery] = useState("");

  const report = useMemo(() => buildBreakdownReport(doc), [doc]);

  const catMap = useMemo(() => {
    const map = new Map(report.categories.map((c) => [c.id, c]));
    return map;
  }, [report.categories]);

  const normQuery = query.trim().toLowerCase();

  const filteredCategories = useMemo(() => {
    return report.categories
      .filter((cat) => selectedCategoryId === "all" || cat.id === selectedCategoryId)
      .map((cat) => {
        const items = (report.by_category[cat.id] ?? []).filter((item) =>
          normQuery ? item.label.toLowerCase().includes(normQuery) : true
        );
        return { cat, items };
      })
      .filter((group) => group.items.length > 0);
  }, [report, selectedCategoryId, normQuery]);

  const filteredScenes = useMemo(() => {
    return report.by_scene
      .map((sc) => {
        const matchingTags = sc.tags.filter((tag) => {
          if (selectedCategoryId !== "all" && tag.category_id !== selectedCategoryId) {
            return false;
          }
          if (normQuery && !tag.label.toLowerCase().includes(normQuery)) {
            return false;
          }
          return true;
        });
        return { ...sc, tags: matchingTags };
      })
      .filter((sc) => sc.tags.length > 0);
  }, [report, selectedCategoryId, normQuery]);

  const baseName = sanitizeFilenameSegment(doc.title_page.title || "script");

  const handleExportCsv = () => {
    const csv = exportBreakdownCsv(report, locale);
    downloadBlob(csv, `${baseName}-breakdown.csv`, "text/csv;charset=utf-8");
    onNotify(isFa ? "فایل CSV فهرست عوامل و لوازم صحنه ذخیره شد." : "Breakdown CSV downloaded.");
  };

  const handleExportMd = () => {
    const md = exportBreakdownMarkdown(
      report,
      doc.title_page.title || (isFa ? "بدون عنوان" : "Untitled"),
      locale
    );
    downloadBlob(md, `${baseName}-breakdown.md`, "text/markdown;charset=utf-8");
    onNotify(isFa ? "گزارش Markdown فهرست عوامل و لوازم صحنه ذخیره شد." : "Breakdown Markdown downloaded.");
  };

  const handlePrintSheet = () => {
    window.print();
  };

  const modeLabel =
    doc.mode === "stage_play"
      ? isFa
        ? "تئاتر (نمایشنامه)"
        : "Theater Preset"
      : isFa
      ? "سینما (فیلمنامه)"
      : "Film Preset";

  return (
    <StudioDialog
      open={open}
      className="studio-dialog studio-dialog--wide"
      dir={dir}
      lang={locale}
      ariaLabelledBy="breakdown-modal-heading"
      onClose={onClose}
    >
      <div className="dialog-header">
        <h2 id="breakdown-modal-heading" className="dialog-title">
          {isFa ? "فهرست عوامل و لوازم صحنه" : "Production Breakdown Report"}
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
        <div className="breakdown-modal">
        <div className="breakdown-summary-bar">
          <span>{modeLabel}</span>
          <span aria-hidden="true">·</span>
          <span>
            {isFa
              ? `${formatNumber(report.total_tags, locale)} برچسب ثبت‌شده`
              : `${report.total_tags} tagged items`}
          </span>
          <span aria-hidden="true">·</span>
          <span>
            {isFa
              ? `${formatNumber(report.by_scene.length, locale)} صحنه`
              : `${report.by_scene.length} scenes`}
          </span>
        </div>

        {report.total_tags === 0 ? (
          <div className="breakdown-empty">
            <Tag size={24} aria-hidden="true" />
            <p>
              {isFa
                ? "هنوز هیچ عنصر تولیدی (نور، صدا، آکسسوار، لباس یا دکور) در متن برچسب‌گذاری نشده است."
                : "No production elements have been tagged yet. Enable Tag Mode and highlight any phrase in the script."}
            </p>
            <button
              type="button"
              className="btn btn--primary btn--sm"
              onClick={() => {
                onEnableTagMode();
                onClose();
              }}
            >
              <Tag size={14} aria-hidden="true" />
              <span>{isFa ? "فعال‌سازی حالت برچسب‌گذاری" : "Enable Tag Mode"}</span>
            </button>
          </div>
        ) : (
          <>
            <div className="breakdown-controls">
              <div className="segmented-control" role="tablist" aria-label={isFa ? "نحوه دسته‌بندی" : "Grouping"}>
                <button
                  type="button"
                  role="tab"
                  aria-selected={groupMode === "department"}
                  className="segmented-btn"
                  onClick={() => setGroupMode("department")}
                >
                  {isFa ? "بر اساس دپارتمان" : "By Department"}
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={groupMode === "scene"}
                  className="segmented-btn"
                  onClick={() => setGroupMode("scene")}
                >
                  {isFa ? "بر اساس صحنه" : "By Scene"}
                </button>
              </div>

              <input
                type="search"
                className="text-input text-input--sm breakdown-search"
                placeholder={isFa ? "جستجوی عنصر..." : "Filter items..."}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </div>

            <div className="breakdown-cat-filters" role="group" aria-label={isFa ? "فیلتر دپارتمان" : "Department filter"}>
              <button
                type="button"
                className={
                  selectedCategoryId === "all"
                    ? "btn btn--secondary btn--xs"
                    : "btn btn--ghost btn--xs"
                }
                aria-pressed={selectedCategoryId === "all"}
                onClick={() => setSelectedCategoryId("all")}
              >
                {isFa ? "همه دپارتمان‌ها" : "All Departments"}
              </button>
              {report.categories.map((cat) => {
                const count = (report.by_category[cat.id] ?? []).reduce(
                  (s, item) => s + item.count,
                  0
                );
                return (
                  <button
                    key={cat.id}
                    type="button"
                    className={
                      selectedCategoryId === cat.id
                        ? "btn btn--secondary btn--xs"
                        : "btn btn--ghost btn--xs"
                    }
                    aria-pressed={selectedCategoryId === cat.id}
                    onClick={() => setSelectedCategoryId(cat.id)}
                  >
                    <span className="tag-color-dot" data-tag-color={cat.color} aria-hidden="true" />
                    <span>{isFa ? cat.name_fa : cat.name_en}</span>
                    <span className="breakdown-cat-count">
                      ({formatNumber(count, locale)})
                    </span>
                  </button>
                );
              })}
            </div>

            {groupMode === "department" ? (
              <div className="breakdown-list">
                {filteredCategories.length === 0 ? (
                  <p className="inspector-empty">
                    {isFa ? "موردی با این فیلتر یافت نشد." : "No tagged items match this filter."}
                  </p>
                ) : (
                  filteredCategories.map(({ cat, items }) => (
                    <section key={cat.id} className="breakdown-group">
                      <header className="breakdown-group-header">
                        <span className="tag-color-dot" data-tag-color={cat.color} aria-hidden="true" />
                        <h3>{isFa ? cat.name_fa : cat.name_en}</h3>
                        <span className="breakdown-group-count">
                          {formatNumber(items.length, locale)}
                        </span>
                      </header>
                      <table className="breakdown-table">
                        <thead>
                          <tr>
                            <th>{isFa ? "عنصر" : "Item"}</th>
                            <th>{isFa ? "تکرار" : "Count"}</th>
                            <th>{isFa ? "صحنه‌ها" : "Scenes"}</th>
                          </tr>
                        </thead>
                        <tbody>
                          {items.map((item) => (
                            <tr key={`${cat.id}:${item.label}`}>
                              <td>{item.label}</td>
                              <td className="num-cell">{formatNumber(item.count, locale)}</td>
                              <td>{item.scenes.join(isFa ? "، " : ", ")}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </section>
                  ))
                )}
              </div>
            ) : (
              <div className="breakdown-list">
                {filteredScenes.length === 0 ? (
                  <p className="inspector-empty">
                    {isFa ? "موردی با این فیلتر یافت نشد." : "No scenes match this filter."}
                  </p>
                ) : (
                  filteredScenes.map((sc) => (
                    <section key={sc.scene_block_id} className="breakdown-group">
                      <header className="breakdown-group-header">
                        <button
                          type="button"
                          className="breakdown-scene-link"
                          onClick={() => {
                            onJumpToBlock(sc.scene_block_id);
                            onClose();
                          }}
                        >
                          {sc.scene_number ? `${isFa ? "صحنه" : "Sc"} ${sc.scene_number} — ` : ""}
                          {sc.scene_heading || (isFa ? "بدون عنوان" : "Untitled")}
                        </button>
                        <span className="breakdown-group-count">
                          {formatNumber(sc.tags.length, locale)}
                        </span>
                      </header>
                      <ul className="breakdown-scene-tags">
                        {sc.tags.map((tag) => {
                          const cat = catMap.get(tag.category_id);
                          return (
                            <li key={tag.id} className="breakdown-scene-tag-row">
                              <button
                                type="button"
                                className="breakdown-tag-jump"
                                onClick={() => {
                                  onJumpToBlock(tag.block_id);
                                  onClose();
                                }}
                              >
                                <span
                                  className="tag-color-dot"
                                  data-tag-color={cat?.color ?? "slate"}
                                  aria-hidden="true"
                                />
                                <strong>{tag.label}</strong>
                                <span className="breakdown-tag-dept">
                                  {cat ? (isFa ? cat.name_fa : cat.name_en) : tag.category_id}
                                </span>
                              </button>
                            </li>
                          );
                        })}
                      </ul>
                    </section>
                  ))
                )}
              </div>
            )}
          </>
        )}
        </div>
      </div>

      <div className="dialog-footer">
        <button type="button" className="modal-btn" onClick={onClose}>
          {isFa ? "بستن" : "Close"}
        </button>
        {report.total_tags > 0 && (
          <>
            <button type="button" className="modal-btn" onClick={handleExportCsv}>
              <FileSpreadsheet size={15} aria-hidden="true" />
              <span>{isFa ? "خروجی CSV" : "Export CSV"}</span>
            </button>
            <button type="button" className="modal-btn" onClick={handleExportMd}>
              <Download size={15} aria-hidden="true" />
              <span>{isFa ? "خروجی Markdown" : "Export Markdown"}</span>
            </button>
            <button
              type="button"
              className="modal-btn modal-btn--primary"
              onClick={handlePrintSheet}
            >
              <Printer size={15} aria-hidden="true" />
              <span>{isFa ? "چاپ برگ تفکیک" : "Print Sheet"}</span>
            </button>
          </>
        )}
      </div>
    </StudioDialog>
  );
}
