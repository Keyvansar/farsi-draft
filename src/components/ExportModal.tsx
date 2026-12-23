import { useEffect, useState } from "react";
import { Download, Upload, X } from "lucide-react";
import { ipc, isTauriRuntime, pickOpenPath, pickSavePath } from "../ipc/client";
import { resolveTextDirection } from "../ipc/persianLocal";
import type {
  ExportFormat,
  ImportFormat,
  ProjectStateDto,
  ScriptDocument,
  TemplateDefinition,
} from "../ipc/types";
import { MESSAGES, type Locale } from "../i18n/messages";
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
  const [watermark, setWatermark] = useState(doc.watermark_text ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ path: string; byte_len: number } | null>(null);

  useEffect(() => {
    if (open) {
      setWatermark(doc.watermark_text ?? "");
      setError(null);
      setResult(null);
    }
  }, [open, doc.watermark_text]);

  const handleExport = async () => {
    setError(null);
    setResult(null);
    setBusy(true);
    try {
      const normalizedWatermark = watermark.trim().length > 0 ? watermark.trim() : null;
      if (exportFormat === "pdf" && normalizedWatermark !== (doc.watermark_text ?? null)) {
        await onSyncWatermark(normalizedWatermark);
      }

      const meta = EXPORT_FORMATS.find((f) => f.id === exportFormat)!;
      const baseName = (doc.title_page.title || "script").replace(/[<>:"/\\|?*]+/g, "_").trim() || "script";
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

  const handleImport = async () => {
    setError(null);
    setResult(null);
    if (!isTauriRuntime()) {
      setError(t.importBrowserNote);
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
                </div>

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
          </div>
        ) : (
          <div className="export-panel">
            <p className="view-subtitle">{t.importWarning}</p>
            {!isTauriRuntime() && <p className="analytics-note">{t.importBrowserNote}</p>}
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
