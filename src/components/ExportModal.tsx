import { useEffect, useRef, useState } from "react";
import { Download, FileJson, Printer, Upload, X } from "lucide-react";
import { ipc, isTauriRuntime, pickOpenPath, pickSavePath } from "../ipc/client";
import { resolveTextDirection } from "../ipc/persianLocal";
import {
  parseBatchRecipients,
  sanitizeFilenameSegment,
} from "../ipc/studioTools";
import type {
  ExportFormat,
  FontDiagnostics,
  ImportFormat,
  ProjectStateDto,
  ScriptDocument,
  TemplateDefinition,
} from "../ipc/types";
import { formatNumber, MESSAGES, type Locale } from "../i18n/messages";
import { StudioDialog } from "./StudioDialog";

export interface ExportModalProps {
  open: boolean;
  doc: ScriptDocument;
  activeTemplate?: TemplateDefinition;
  locale: Locale;
  dir: "rtl" | "ltr";
  onSyncWatermark: (watermark: string | null) => Promise<void>;
  onImportState: (state: ProjectStateDto) => void;
  onNotify: (msg: string) => void;
  onClose: () => void;
}

const EXPORT_FORMATS: readonly { id: ExportFormat; ext: string; label: string }[] = [
  { id: "pdf", ext: "pdf", label: "PDF (Typst)" },
  { id: "docx", ext: "docx", label: "Microsoft Word" },
  { id: "fdx", ext: "fdx", label: "Final Draft" },
  { id: "fountain", ext: "fountain", label: "Fountain" },
  { id: "md", ext: "md", label: "Markdown" },
];

const IMPORT_FORMATS: readonly { id: ImportFormat; ext: string; label: string }[] = [
  { id: "fdx", ext: "fdx", label: "Final Draft" },
  { id: "fountain", ext: "fountain", label: "Fountain" },
  { id: "docx", ext: "docx", label: "Microsoft Word" },
  { id: "md", ext: "md", label: "Markdown" },
];

export function ExportModal({
  open,
  doc,
  activeTemplate,
  locale,
  dir,
  onSyncWatermark,
  onImportState,
  onNotify,
  onClose,
}: ExportModalProps) {
  const t = MESSAGES[locale];

  const [activeTab, setActiveTab] = useState<"export" | "import">("export");
  const [exportFormat, setExportFormat] = useState<ExportFormat>("pdf");
  const [importFormat, setImportFormat] = useState<ImportFormat>("fdx");
  const [includeTitlePage, setIncludeTitlePage] = useState(true);
  const [includeSceneNumbers, setIncludeSceneNumbers] = useState(true);
  const [includeGhostBeats, setIncludeGhostBeats] = useState(false);
  const [watermarkMode, setWatermarkMode] = useState<"single" | "batch">("single");
  const [watermark, setWatermark] = useState(doc.watermark_text ?? "");
  const [batchRecipientsRaw, setBatchRecipientsRaw] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ path: string; byte_len: number } | null>(null);
  const [fontDiagnostics, setFontDiagnostics] = useState<FontDiagnostics | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const batchRecipients = parseBatchRecipients(batchRecipientsRaw);

  useEffect(() => {
    if (open) {
      setWatermark(doc.watermark_text ?? "");
      setError(null);
      setResult(null);
    }
  }, [open, doc.watermark_text]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    ipc
      .validateTemplateFonts(activeTemplate ?? null)
      .then((diag) => {
        if (!cancelled) setFontDiagnostics(diag);
      })
      .catch(() => {
        if (!cancelled) setFontDiagnostics(null);
      });
    return () => {
      cancelled = true;
    };
  }, [open, activeTemplate]);

  const handleExport = async () => {
    setError(null);
    setResult(null);
    setBusy(true);
    try {
      const isBatch = exportFormat === "pdf" && watermarkMode === "batch";
      if (isBatch && batchRecipients.length === 0) {
        setError(
          locale === "fa"
            ? "حداقل یک نام گیرنده در هر خط وارد کنید."
            : "Enter at least one recipient name (one per line)."
        );
        setBusy(false);
        return;
      }

      const meta = EXPORT_FORMATS.find((f) => f.id === exportFormat)!;
      const baseName = sanitizeFilenameSegment(doc.title_page.title || "script");

      if (isBatch) {
        const defaultFile = `${baseName}.${meta.ext}`;
        let targetPath: string | null = defaultFile;
        if (isTauriRuntime()) {
          targetPath = await pickSavePath(defaultFile, [
            { name: meta.label, extensions: [meta.ext] },
          ]);
          if (!targetPath) {
            setBusy(false);
            return;
          }
        }
        const res = await ipc.exportDocument("pdf", targetPath, {
          include_title_page: includeTitlePage,
          include_scene_numbers: includeSceneNumbers,
          include_ghost_beats: includeGhostBeats,
          batch_recipients: batchRecipients,
        });
        setResult({
          path:
            locale === "fa"
              ? `${formatNumber(batchRecipients.length, locale)} نسخه با واترمارک اختصاصی (${res.path})`
              : `${batchRecipients.length} watermarked copies (${res.path})`,
          byte_len: res.byte_len,
        });
        onNotify(
          locale === "fa"
            ? `${formatNumber(batchRecipients.length, locale)} نسخه با واترمارک اختصاصی آماده شد.`
            : `Generated ${batchRecipients.length} recipient-watermarked copies.`
        );
        return;
      }

      const normalizedWatermark = watermark.trim().length > 0 ? watermark.trim() : null;
      if (exportFormat === "pdf" && normalizedWatermark !== (doc.watermark_text ?? null)) {
        await onSyncWatermark(normalizedWatermark);
      }

      const defaultFile = `${baseName}.${meta.ext}`;

      let targetPath: string | null = defaultFile;
      if (isTauriRuntime()) {
        targetPath = await pickSavePath(defaultFile, [
          { name: meta.label, extensions: [meta.ext] },
        ]);
        if (!targetPath) {
          setBusy(false);
          return;
        }
      }

      const pdfOpts =
        exportFormat === "pdf"
          ? {
              include_title_page: includeTitlePage,
              include_scene_numbers: includeSceneNumbers,
              include_ghost_beats: includeGhostBeats,
            }
          : null;

      const res = await ipc.exportDocument(exportFormat, targetPath, pdfOpts);
      setResult(res);
      onNotify(t.exportSuccess(res.byte_len));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleDownloadProjectJson = () => {
    const baseName =
      (doc.title_page.title || "script").replace(/[<>:"/\\|?*]+/g, "_").trim() || "script";
    const json = JSON.stringify(doc, null, 2);
    const blob = new Blob([json], { type: "application/json;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${baseName}.fdrst.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    const byteLen = new TextEncoder().encode(json).byteLength;
    setResult({ path: `${baseName}.fdrst.json`, byte_len: byteLen });
    onNotify(t.exportSuccess(byteLen));
  };

  const handleBrowserPrint = () => {
    onClose();
    window.setTimeout(() => {
      window.print();
    }, 120);
  };

  const handleWebFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      const content = await file.text();
      const state = await ipc.importWebFile(file.name, content);
      onImportState(state);
      onNotify(t.importSuccess);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleImport = async () => {
    setError(null);
    setResult(null);
    if (!isTauriRuntime()) {
      fileInputRef.current?.click();
      return;
    }

    setBusy(true);
    try {
      const meta = IMPORT_FORMATS.find((f) => f.id === importFormat)!;
      const chosen = await pickOpenPath([{ name: meta.label, extensions: [meta.ext] }]);
      if (!chosen) {
        setBusy(false);
        return;
      }
      const state = await ipc.importDocument(importFormat, chosen);
      onImportState(state);
      onNotify(t.importSuccess);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const activeFontLabel = activeTemplate
    ? activeTemplate.default_font_family
    : doc.font_preset === "parastoo"
    ? t.fontParastoo
    : t.fontVazirmatn;
  const activeLayoutLabel = activeTemplate
    ? locale === "fa"
      ? activeTemplate.name_fa
      : activeTemplate.name_en
    : doc.layout_style === "iranian_classic_inline"
    ? t.layoutClassic
    : t.layoutModern;

  return (
    <StudioDialog
      open={open}
      className="studio-dialog studio-dialog--wide"
      dir={dir}
      lang={locale}
      ariaLabelledBy="export-modal-heading"
      onClose={onClose}
    >
      <div className="dialog-header">
        <h2 id="export-modal-heading" className="dialog-title">
          {t.exportImport}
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
        <div className="segmented-control dialog-tabs" role="tablist" aria-label={t.exportImport}>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "export"}
            className="segmented-btn"
            onClick={() => {
              setActiveTab("export");
              setError(null);
            }}
          >
            <Download size={14} aria-hidden="true" />
            <span>{t.exportTab}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "import"}
            className="segmented-btn"
            onClick={() => {
              setActiveTab("import");
              setError(null);
            }}
          >
            <Upload size={14} aria-hidden="true" />
            <span>{t.importTab}</span>
          </button>
        </div>

        {error && (
          <div className="error-summary" role="alert">
            <span>{error}</span>
          </div>
        )}

        {result && (
          <div className="success-summary" role="status" aria-live="polite">
            <span>{t.exportSuccess(result.byte_len)}</span>
            <span dir="ltr" className="path-pill">
              {result.path}
            </span>
          </div>
        )}

        {activeTab === "export" ? (
          <div className="export-panel">
            <fieldset className="form-fieldset">
              <legend className="form-legend">{t.exportFormatLabel}</legend>
              <div className="format-grid" role="radiogroup" aria-label={t.exportFormatLabel}>
                {EXPORT_FORMATS.map((fmt) => {
                  const selected = exportFormat === fmt.id;
                  return (
                    <button
                      key={fmt.id}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      className={
                        selected ? "format-card format-card--selected" : "format-card"
                      }
                      onClick={() => setExportFormat(fmt.id)}
                    >
                      <span className="format-card-head">
                        <strong>
                          <span dir="ltr">{fmt.label}</span>
                        </strong>
                        <span dir="ltr" className="format-ext">
                          .{fmt.ext}
                        </span>
                      </span>
                      <span className="format-card-desc">
                        {t.formatDescriptions[fmt.id]}
                      </span>
                    </button>
                  );
                })}
              </div>
            </fieldset>

            {exportFormat === "pdf" && (
              <fieldset className="form-fieldset">
                <legend className="form-legend">{t.exportPdfOptions}</legend>
                <div className="checkbox-row">
                  <label className="checkbox-label">
                    <input
                      type="checkbox"
                      checked={includeTitlePage}
                      onChange={(e) => setIncludeTitlePage(e.target.checked)}
                    />
                    <span>{t.includeTitlePage}</span>
                  </label>
                  <label className="checkbox-label">
                    <input
                      type="checkbox"
                      checked={includeSceneNumbers}
                      onChange={(e) => setIncludeSceneNumbers(e.target.checked)}
                    />
                    <span>{t.includeSceneNumbers}</span>
                  </label>
                  <label className="checkbox-label">
                    <input
                      type="checkbox"
                      checked={includeGhostBeats}
                      onChange={(e) => setIncludeGhostBeats(e.target.checked)}
                    />
                    <span>
                      {locale === "fa"
                        ? "شامل یادداشت‌های خطی (نسخه تمرین)"
                        : "Include Non-Printing Beat Lines (Rehearsal Copy)"}
                    </span>
                  </label>
                </div>

                <div className="watermark-mode-row">
                  <span className="form-label">
                    {locale === "fa" ? "حالت واترمارک:" : "Watermark Mode:"}
                  </span>
                  <div className="segmented-control" role="radiogroup" aria-label={t.watermarkLabel}>
                    <button
                      type="button"
                      role="radio"
                      aria-checked={watermarkMode === "single"}
                      className="segmented-btn"
                      onClick={() => setWatermarkMode("single")}
                    >
                      {locale === "fa" ? "تک‌نسخه" : "Single"}
                    </button>
                    <button
                      type="button"
                      role="radio"
                      aria-checked={watermarkMode === "batch"}
                      className="segmented-btn"
                      onClick={() => setWatermarkMode("batch")}
                    >
                      {locale === "fa" ? "گروهی (چند گیرنده)" : "Batch Recipients"}
                    </button>
                  </div>
                </div>

                {watermarkMode === "single" ? (
                  <label className="form-field" htmlFor="export-watermark">
                    <span className="form-label">{t.watermarkLabel}</span>
                    <input
                      id="export-watermark"
                      type="text"
                      dir={resolveTextDirection(watermark, dir)}
                      className="form-input"
                      value={watermark}
                      placeholder={t.watermarkPlaceholder}
                      onChange={(e) => setWatermark(e.target.value)}
                    />
                  </label>
                ) : (
                  <label className="form-field" htmlFor="export-batch-recipients">
                    <span className="form-label">
                      {locale === "fa"
                        ? `فهرست گیرندگان (هر خط یک نام · ${formatNumber(batchRecipients.length, locale)} نسخه)`
                        : `Recipients (one per line · ${batchRecipients.length} copies)`}
                    </span>
                    <textarea
                      id="export-batch-recipients"
                      rows={4}
                      dir={resolveTextDirection(batchRecipientsRaw, dir)}
                      className="form-input"
                      value={batchRecipientsRaw}
                      placeholder={
                        locale === "fa"
                          ? "نسخه کارگردان — محرمانه\nنسخه تهیه‌کننده\nنسخه طراح صحنه"
                          : "Director Copy — Confidential\nProducer Copy\nStage Manager"
                      }
                      onChange={(e) => setBatchRecipientsRaw(e.target.value)}
                    />
                  </label>
                )}
              </fieldset>
            )}

            <div className="export-summary-strip">
              <span className="export-summary-label">{t.exportSummary}:</span>
              <span>{doc.paper_size.toUpperCase()}</span>
              <span>{activeLayoutLabel}</span>
              <span>{activeFontLabel}</span>
              {exportFormat === "pdf" && watermark.trim() && (
                <span>
                  <bdi>{watermark.trim()}</bdi>
                </span>
              )}
            </div>

            {fontDiagnostics && !fontDiagnostics.all_available && (
              <div className="font-diagnostics-banner" role="status">
                <strong className="font-diagnostics-title">{t.fontDiagnosticsTitle}</strong>
                <div className="font-diagnostics-list">
                  {fontDiagnostics.missing_fonts.map((item) => (
                    <span
                      key={`${item.role}:${item.family}`}
                      className="font-diagnostics-chip"
                    >
                      <bdi>{item.family}</bdi>{" "}
                      {locale === "fa" ? "←" : "→"}{" "}
                      <bdi>{item.fallback}</bdi>
                    </span>
                  ))}
                </div>
              </div>
            )}

            <div className="export-web-actions">
              <button
                type="button"
                className="modal-btn modal-btn--compact"
                onClick={handleDownloadProjectJson}
              >
                <FileJson size={14} aria-hidden="true" />
                <span>
                  {locale === "fa"
                    ? "ذخیره نسخه پروژه (.fdrst.json)"
                    : "Save Project JSON (.fdrst.json)"}
                </span>
              </button>
              <button
                type="button"
                className="modal-btn modal-btn--compact"
                onClick={handleBrowserPrint}
              >
                <Printer size={14} aria-hidden="true" />
                <span>
                  {locale === "fa" ? "چاپ / PDF مرورگر" : "Print / Browser PDF"}
                </span>
              </button>
            </div>
          </div>
        ) : (
          <div className="export-panel">
            <p className="view-subtitle">{t.importWarning}</p>
            {!isTauriRuntime() && (
              <p className="analytics-note">
                {locale === "fa"
                  ? "در نسخه وب می‌توانید پرونده‌های ‎.fdrst.json، ‎.fountain و ‎.md را مستقیماً از رایانه بارگذاری کنید."
                  : "In web mode, you can directly import .fdrst.json, .fountain, and .md files from your computer."}
              </p>
            )}
            <input
              ref={fileInputRef}
              type="file"
              accept=".json,.fdrst.json,.fountain,.md,.txt"
              className="sr-only"
              onChange={(e) => void handleWebFileSelected(e)}
            />
            <fieldset className="form-fieldset">
              <legend className="form-legend">{t.importFormatLabel}</legend>
              <div className="format-grid" role="radiogroup" aria-label={t.importFormatLabel}>
                {IMPORT_FORMATS.map((fmt) => {
                  const selected = importFormat === fmt.id;
                  return (
                    <button
                      key={fmt.id}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      className={
                        selected ? "format-card format-card--selected" : "format-card"
                      }
                      onClick={() => setImportFormat(fmt.id)}
                    >
                      <span className="format-card-head">
                        <strong>
                          <span dir="ltr">{fmt.label}</span>
                        </strong>
                        <span dir="ltr" className="format-ext">
                          .{fmt.ext}
                        </span>
                      </span>
                      <span className="format-card-desc">
                        {t.formatDescriptions[fmt.id]}
                      </span>
                    </button>
                  );
                })}
              </div>
            </fieldset>
          </div>
        )}
      </div>

      <div className="dialog-footer">
        <button type="button" className="modal-btn" onClick={onClose}>
          {t.close}
        </button>
        {activeTab === "export" ? (
          <button
            type="button"
            className="modal-btn modal-btn--primary"
            disabled={busy}
            onClick={() => void handleExport()}
          >
            <Download size={15} aria-hidden="true" />
            <span>{busy ? t.exporting : t.exportAction}</span>
          </button>
        ) : (
          <button
            type="button"
            className="modal-btn modal-btn--primary"
            disabled={busy}
            onClick={() => void handleImport()}
          >
            <Upload size={15} aria-hidden="true" />
            <span>{t.importAction}</span>
          </button>
        )}
      </div>
    </StudioDialog>
  );
}
