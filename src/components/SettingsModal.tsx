import { useEffect, useMemo, useRef, useState } from "react";
import {
  Bold,
  Check,
  Copy,
  Download,
  FileJson,
  FileText,
  Globe,
  HardDrive,
  Italic,
  Keyboard,
  LayoutTemplate,
  Pencil,
  Plus,
  Printer,
  RotateCcw,
  Sliders,
  Sparkles,
  Trash2,
  Type,
  Underline,
  Upload,
  X,
} from "lucide-react";
import {
  DEFAULT_KEYBINDINGS,
  formatKeyboardEventToBinding,
  generateId,
  resolveTextDirection,
  sanitizeAppSettings,
} from "../ipc/persianLocal";
import { DEFAULT_CONTINUATION_CONFIG } from "../ipc/studioTools";
import type {
  AppSettings,
  ContinuationConfig,
  DialogueLayout,
  ElementStyleSpec,
  FontCatalogEntry,
  PaperSize,
  ScriptDirection,
  ShortcutActionId,
  TemplateDefinition,
  TextAlign,
} from "../ipc/types";
import {
  ELEMENT_LABELS,
  formatNumber,
  MESSAGES,
  type Locale,
  type ThemeMode,
} from "../i18n/messages";
import { StudioDialog } from "./StudioDialog";

export type SettingsTab =
  | "styles"
  | "page"
  | "templates"
  | "writing"
  | "shortcuts"
  | "autosave"
  | "web";
type DimUnit = "cm" | "mm";

export type StyleElementKey =
  | "act_heading"
  | "scene_heading"
  | "action"
  | "character"
  | "parenthetical"
  | "inline_parenthetical"
  | "dialogue"
  | "stage_direction"
  | "transition"
  | "shot";

const STYLE_KEYS: readonly StyleElementKey[] = [
  "act_heading",
  "scene_heading",
  "action",
  "character",
  "parenthetical",
  "inline_parenthetical",
  "dialogue",
  "stage_direction",
  "transition",
  "shot",
];

const FALLBACK_SYSTEM_FONTS = ["B Lotus", "B Nazanin", "Calibri"];
const ZOOM_OPTIONS = [75, 85, 100, 115, 125, 140, 150] as const;

const SHORTCUT_ACTION_META: readonly {
  id: ShortcutActionId;
  fa: string;
  en: string;
}[] = [
  { id: "commandPalette", fa: "پالت دستورها", en: "Command Palette" },
  { id: "toggleInspector", fa: "بازرس استودیو (یادداشت و بازبینی)", en: "Toggle Studio Inspector" },
  { id: "addNote", fa: "افزودن یادداشت روی بند فعال", en: "Add Note on Active Block" },
  { id: "toggleTypewriter", fa: "اسکرول تایپ‌رایتر", en: "Toggle Typewriter Scroll" },
  { id: "findReplace", fa: "جستجو و جایگزینی", en: "Find & Replace" },
  { id: "runHygiene", fa: "بهداشت متن فارسی", en: "Run Persian Hygiene" },
  { id: "openSettings", fa: "تنظیمات و قالب‌ها", en: "Open Preferences" },
  { id: "quickPdf", fa: "چاپ / PDF سریع", en: "Quick PDF / Print" },
  { id: "storeAlternate", fa: "ذخیره برداشت جایگزین (Alternate)", en: "Store Alternate Take" },
  { id: "toggleBookmark", fa: "نشانک‌گذاری / حذف نشانک بند", en: "Toggle Block Bookmark" },
  { id: "toggleSplitPane", fa: "نمای دوپنجره‌ای (Split-Screen)", en: "Toggle Split-Screen View" },
  { id: "toggleStoryMap", fa: "نوار نقشه داستان (Story Map)", en: "Toggle Story Map Bar" },
  { id: "openFormatAssistant", fa: "دستیار قالب‌بندی خودکار", en: "Open Format Assistant" },
];

export interface SettingsModalProps {
  open: boolean;
  initialTab?: SettingsTab;
  template: TemplateDefinition;
  templates: TemplateDefinition[];
  fonts: FontCatalogEntry[];
  scriptDir: ScriptDirection;
  appSettings: AppSettings;
  onUpdateAppSettings: (patch: Partial<AppSettings>) => void;
  onResetAppSettings: () => void;
  onOpenExportModal?: () => void;
  autoZwnjEnabled: boolean;
  normalizeEnabled: boolean;
  zoomPercent: number;
  theme: ThemeMode;
  locale: Locale;
  dir: "rtl" | "ltr";
  onApplyTemplateToDoc: (tpl: TemplateDefinition) => void;
  onSaveCustomTemplate: (tpl: TemplateDefinition) => Promise<void>;
  onDeleteCustomTemplate: (id: string) => Promise<void>;
  onChangeScriptDir: (dir: ScriptDirection) => void;
  onToggleAutoZwnj: (v: boolean) => void;
  onToggleNormalize: (v: boolean) => void;
  onChangeZoom: (z: number) => void;
  onChangeTheme: (t: ThemeMode) => void;
  onChangeLocale: (l: Locale) => void;
  continuationConfig?: ContinuationConfig;
  onUpdateContinuationConfig?: (cfg: ContinuationConfig) => void;
  onNotify: (msg: string) => void;
  onClose: () => void;
}

function mmToUnit(mm: number, unit: DimUnit): number {
  return unit === "cm" ? Number((mm / 10).toFixed(2)) : Number(mm.toFixed(1));
}

function unitToMm(val: number, unit: DimUnit): number {
  if (!Number.isFinite(val)) return 0;
  return unit === "cm" ? Number((val * 10).toFixed(2)) : Number(val.toFixed(2));
}

function specPreviewStyle(
  spec: ElementStyleSpec,
  defaultFont: string,
  defaultLatinFont: string,
  isLtr = false
): React.CSSProperties {
  const persian = spec.font_family || defaultFont;
  const latin = spec.latin_font_family || defaultLatinFont;
  return {
    fontFamily: isLtr
      ? `"${latin}", "IBM Plex Sans", "${persian}", sans-serif`
      : `"${persian}", "${latin}", "Parastoo", "Vazirmatn", "IBM Plex Sans", sans-serif`,
    fontSize: `${Math.max(8, Math.min(20, spec.font_size_pt * 0.85))}px`,
    fontWeight: spec.bold ? 700 : 400,
    fontStyle: spec.italic ? "italic" : "normal",
    textDecoration: spec.underline ? "underline" : "none",
    textAlign: spec.align,
    color: spec.muted ? "var(--color-text-secondary)" : undefined,
    paddingInlineStart: `${Math.max(0, spec.indent_start_mm * 0.65)}px`,
    paddingInlineEnd: `${Math.max(0, spec.indent_end_mm * 0.65)}px`,
    marginBlockStart: `${Math.max(0, spec.space_before_pt * 0.5)}px`,
    marginBlockEnd: `${Math.max(0, spec.space_after_pt * 0.5)}px`,
    lineHeight: spec.line_height_ratio,
  };
}

function clampNum(v: unknown, min: number, max: number, fallback: number): number {
  return typeof v === "number" && Number.isFinite(v)
    ? Math.max(min, Math.min(max, v))
    : fallback;
}

function sanitizeElementSpec(spec: ElementStyleSpec): ElementStyleSpec {
  return {
    ...spec,
    font_size_pt: clampNum(spec.font_size_pt, 6, 48, 12),
    indent_start_mm: clampNum(spec.indent_start_mm, 0, 150, 0),
    indent_end_mm: clampNum(spec.indent_end_mm, 0, 150, 0),
    space_before_pt: clampNum(spec.space_before_pt, 0, 72, 0),
    space_after_pt: clampNum(spec.space_after_pt, 0, 72, 0),
    line_height_ratio: clampNum(spec.line_height_ratio, 1, 3, 1.6),
  };
}

function sanitizeImportedTemplate(raw: TemplateDefinition): TemplateDefinition {
  return {
    ...raw,
    page_width_mm: clampNum(raw.page_width_mm, 100, 420, 210),
    page_height_mm: clampNum(raw.page_height_mm, 140, 594, 297),
    margin_top_mm: clampNum(raw.margin_top_mm, 5, 80, 20),
    margin_bottom_mm: clampNum(raw.margin_bottom_mm, 5, 80, 20),
    margin_inline_start_mm: clampNum(raw.margin_inline_start_mm, 5, 80, 25),
    margin_inline_end_mm: clampNum(raw.margin_inline_end_mm, 5, 80, 20),
    speaker_column_mm: clampNum(raw.speaker_column_mm, 0, 100, 34),
    speaker_gutter_mm: clampNum(raw.speaker_gutter_mm, 0, 30, 4),
    act_heading: sanitizeElementSpec(raw.act_heading),
    scene_heading: sanitizeElementSpec(raw.scene_heading),
    action: sanitizeElementSpec(raw.action),
    character: sanitizeElementSpec(raw.character),
    parenthetical: sanitizeElementSpec(raw.parenthetical),
    inline_parenthetical: sanitizeElementSpec(raw.inline_parenthetical),
    dialogue: sanitizeElementSpec(raw.dialogue),
    stage_direction: sanitizeElementSpec(raw.stage_direction),
    transition: sanitizeElementSpec(raw.transition),
    shot: sanitizeElementSpec(raw.shot),
  };
}

function isValidTemplatePayload(raw: unknown): raw is TemplateDefinition {
  if (!raw || typeof raw !== "object") return false;
  const obj = raw as Record<string, unknown>;
  return (
    typeof obj.id === "string" &&
    typeof obj.name_fa === "string" &&
    typeof obj.name_en === "string" &&
    typeof obj.scene_heading === "object" &&
    typeof obj.dialogue === "object" &&
    typeof obj.action === "object"
  );
}

export function SettingsModal({
  open,
  initialTab = "styles",
  template,
  templates,
  fonts,
  scriptDir,
  appSettings,
  onUpdateAppSettings,
  onResetAppSettings,
  onOpenExportModal,
  autoZwnjEnabled,
  normalizeEnabled,
  zoomPercent,
  theme,
  locale,
  dir,
  onApplyTemplateToDoc,
  onSaveCustomTemplate,
  onDeleteCustomTemplate,
  onChangeScriptDir,
  onToggleAutoZwnj,
  onToggleNormalize,
  onChangeZoom,
  onChangeTheme,
  onChangeLocale,
  continuationConfig,
  onUpdateContinuationConfig,
  onNotify,
  onClose,
}: SettingsModalProps) {
  const t = MESSAGES[locale];
  const isFa = locale === "fa";
  const effectiveCont = continuationConfig ?? DEFAULT_CONTINUATION_CONFIG;

  const [activeTab, setActiveTab] = useState<SettingsTab>(initialTab);
  const [draft, setDraft] = useState<TemplateDefinition>(template);
  const [selectedElement, setSelectedElement] = useState<StyleElementKey>("scene_heading");
  const [unit, setUnit] = useState<DimUnit>("cm");
  const [newTemplateName, setNewTemplateName] = useState("");
  const [saveError, setSaveError] = useState<string | null>(null);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameText, setRenameText] = useState("");
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [templateError, setTemplateError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // ZWNJ lexicon editor state
  const [denyDraft, setDenyDraft] = useState("");
  const [joinFirstDraft, setJoinFirstDraft] = useState("");
  const [joinSecondDraft, setJoinSecondDraft] = useState("");

  // Shortcut remapper state
  const [capturingAction, setCapturingAction] = useState<ShortcutActionId | null>(null);
  const [shortcutConflict, setShortcutConflict] = useState<string | null>(null);

  const importInputRef = useRef<HTMLInputElement | null>(null);
  const importBundleRef = useRef<HTMLInputElement | null>(null);
  const wasOpenRef = useRef(false);

  useEffect(() => {
    if (open && !wasOpenRef.current) {
      setActiveTab(initialTab);
      setDraft(template);
      setSaveError(null);
      setTemplateError(null);
      setConfirmDeleteId(null);
      setRenamingId(null);
      setCapturingAction(null);
      setShortcutConflict(null);
    }
    wasOpenRef.current = open;
  }, [open, initialTab, template]);

  useEffect(() => {
    if (!capturingAction) return;
    const onCapture = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.key === "Escape") {
        setCapturingAction(null);
        return;
      }
      const binding = formatKeyboardEventToBinding(e);
      if (!binding) return;
      const conflictAction = (
        Object.entries(appSettings.keybindings) as [ShortcutActionId, string][]
      ).find(([act, b]) => act !== capturingAction && b.toLowerCase() === binding.toLowerCase());
      if (conflictAction) {
        const meta = SHORTCUT_ACTION_META.find((m) => m.id === conflictAction[0]);
        setShortcutConflict(
          isFa
            ? `تداخل با «${meta?.fa ?? conflictAction[0]}» (${binding})`
            : `Conflicts with "${meta?.en ?? conflictAction[0]}" (${binding})`
        );
      } else {
        setShortcutConflict(null);
      }
      onUpdateAppSettings({
        keybindings: {
          ...appSettings.keybindings,
          [capturingAction]: binding,
        },
      });
      setCapturingAction(null);
    };
    window.addEventListener("keydown", onCapture, true);
    return () => window.removeEventListener("keydown", onCapture, true);
  }, [appSettings.keybindings, capturingAction, isFa, onUpdateAppSettings]);

  const { bundledFonts, systemFonts } = useMemo(() => {
    const bundled = fonts.filter((f) => f.is_bundled).map((f) => f.family);
    const sysSet = new Set(fonts.filter((f) => !f.is_bundled).map((f) => f.family));
    for (const fallback of FALLBACK_SYSTEM_FONTS) {
      if (!bundled.includes(fallback)) sysSet.add(fallback);
    }
    return {
      bundledFonts: bundled.length > 0 ? bundled : ["Vazirmatn", "Parastoo", "IBM Plex Sans"],
      systemFonts: Array.from(sysSet),
    };
  }, [fonts]);

  const elementStyleLabel = (key: StyleElementKey): string => {
    if (key === "inline_parenthetical") return t.inlineParenthetical;
    return ELEMENT_LABELS[locale][key];
  };

  const activeSpec = draft[selectedElement];

  const updateSpec = (patch: Partial<ElementStyleSpec>) => {
    setDraft((prev) => ({
      ...prev,
      [selectedElement]: {
        ...prev[selectedElement],
        ...patch,
      },
    }));
  };

  const handlePaperChange = (paper: PaperSize) => {
    setDraft((prev) => ({
      ...prev,
      paper_size: paper,
      page_width_mm: paper === "a4" ? 210 : 215.9,
      page_height_mm: paper === "a4" ? 297 : 279.4,
    }));
  };

  const handleApplyToDocument = () => {
    onApplyTemplateToDoc(draft);
    onNotify(t.templateAppliedToast);
    onClose();
  };

  const handleSaveExistingCustom = async () => {
    if (draft.is_builtin || busy) return;
    setBusy(true);
    try {
      await onSaveCustomTemplate(draft);
      onApplyTemplateToDoc(draft);
      onNotify(t.templateSavedToast);
    } finally {
      setBusy(false);
    }
  };

  const handleSaveAsNew = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const trimmed = newTemplateName.trim();
    if (!trimmed) {
      setSaveError(t.templateNameRequired);
      return;
    }
    setSaveError(null);
    setBusy(true);
    try {
      const customTpl: TemplateDefinition = {
        ...draft,
        id: generateId("tpl"),
        name_fa: trimmed,
        name_en: trimmed,
        is_builtin: false,
      };
      await onSaveCustomTemplate(customTpl);
      setDraft(customTpl);
      onApplyTemplateToDoc(customTpl);
      setNewTemplateName("");
      onNotify(t.templateSavedToast);
    } finally {
      setBusy(false);
    }
  };

  const handleDuplicateTemplate = async (tpl: TemplateDefinition) => {
    if (busy) return;
    setBusy(true);
    try {
      const copy: TemplateDefinition = {
        ...tpl,
        id: generateId("tpl"),
        name_fa: `${tpl.name_fa} (${t.customBadge})`,
        name_en: `${tpl.name_en} (${t.customBadge})`,
        is_builtin: false,
      };
      await onSaveCustomTemplate(copy);
      onNotify(t.templateSavedToast);
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmRename = async (tpl: TemplateDefinition) => {
    const clean = renameText.trim();
    if (!clean || busy) return;
    setBusy(true);
    try {
      const updated: TemplateDefinition = {
        ...tpl,
        name_fa: clean,
        name_en: clean,
        is_builtin: false,
      };
      await onSaveCustomTemplate(updated);
      if (draft.id === tpl.id) setDraft(updated);
      setRenamingId(null);
      onNotify(t.templateSavedToast);
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteTemplate = async (id: string) => {
    if (busy) return;
    setBusy(true);
    try {
      await onDeleteCustomTemplate(id);
      setConfirmDeleteId(null);
    } finally {
      setBusy(false);
    }
  };

  const handleExportTemplate = (tpl: TemplateDefinition) => {
    const blob = new Blob([JSON.stringify(tpl, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${tpl.id}.fdtpl.json`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setTemplateError(null);
    try {
      const text = await file.text();
      const parsed: unknown = JSON.parse(text);
      if (!isValidTemplatePayload(parsed)) {
        setTemplateError(t.templateImportError);
        return;
      }
      const imported: TemplateDefinition = sanitizeImportedTemplate({
        ...parsed,
        id: parsed.is_builtin ? generateId("tpl") : parsed.id || generateId("tpl"),
        is_builtin: false,
      });
      await onSaveCustomTemplate(imported);
      onNotify(t.templateImportedToast);
    } catch {
      setTemplateError(t.templateImportError);
    }
  };

  const handleExportSettingsBundle = () => {
    const bundle = {
      schema: "farsi-draft-settings-v1",
      exported_at: new Date().toISOString(),
      settings: appSettings,
    };
    const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "farsi-draft-preferences.json";
    link.click();
    URL.revokeObjectURL(url);
    onNotify(isFa ? "تنظیمات ذخیره شد." : "Preferences bundle exported.");
  };

  const handleImportSettingsBundle = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text()) as { settings?: Partial<AppSettings> } & Partial<AppSettings>;
      const raw = parsed.settings ?? parsed;
      const sanitized = sanitizeAppSettings(raw);
      onUpdateAppSettings(sanitized);
      onNotify(isFa ? "تنظیمات با موفقیت بارگذاری شد." : "Preferences imported.");
    } catch {
      onNotify(isFa ? "فایل تنظیمات معتبر نیست." : "Invalid preferences file.");
    }
  };

  const handleAddDenyWord = () => {
    const word = denyDraft.trim();
    if (!word) return;
    const prev = appSettings.zwnj_lexicon.deny_words;
    if (prev.includes(word)) {
      setDenyDraft("");
      return;
    }
    onUpdateAppSettings({
      zwnj_lexicon: {
        ...appSettings.zwnj_lexicon,
        deny_words: [...prev, word],
      },
    });
    setDenyDraft("");
  };

  const handleRemoveDenyWord = (word: string) => {
    onUpdateAppSettings({
      zwnj_lexicon: {
        ...appSettings.zwnj_lexicon,
        deny_words: appSettings.zwnj_lexicon.deny_words.filter((w) => w !== word),
      },
    });
  };

  const handleAddCustomJoin = () => {
    const first = joinFirstDraft.trim();
    const second = joinSecondDraft.trim();
    if (!first || !second) return;
    const rule = `${first} ${second}`;
    const prev = appSettings.zwnj_lexicon.custom_joins;
    if (prev.includes(rule)) {
      setJoinFirstDraft("");
      setJoinSecondDraft("");
      return;
    }
    onUpdateAppSettings({
      zwnj_lexicon: {
        ...appSettings.zwnj_lexicon,
        custom_joins: [...prev, rule],
      },
    });
    setJoinFirstDraft("");
    setJoinSecondDraft("");
  };

  const handleRemoveCustomJoin = (idx: number) => {
    onUpdateAppSettings({
      zwnj_lexicon: {
        ...appSettings.zwnj_lexicon,
        custom_joins: appSettings.zwnj_lexicon.custom_joins.filter((_, i) => i !== idx),
      },
    });
  };

  const renderFontSelect = (
    id: string,
    label: string,
    value: string | null | undefined,
    onChange: (val: string | null) => void,
    options?: { allowDefault?: boolean; defaultFontHint?: string }
  ) => {
    const allowDefault = options?.allowDefault ?? true;
    const defaultLabel = options?.defaultFontHint
      ? `${t.templateDefaultOption} (${options.defaultFontHint})`
      : t.templateDefaultOption;
    return (
      <label className="form-field" htmlFor={id}>
        <span className="form-label">{label}</span>
        <select
          id={id}
          className="form-input form-input--compact"
          value={value ?? ""}
          onChange={(e) => onChange(e.target.value || null)}
        >
          {allowDefault && <option value="">{defaultLabel}</option>}
          <optgroup label={t.bundledFontsGroup}>
            {bundledFonts.map((f) => (
              <option key={`b-${f}`} value={f}>
                {f}
              </option>
            ))}
          </optgroup>
          <optgroup label={t.systemFontsGroup}>
            {systemFonts.map((f) => (
              <option key={`s-${f}`} value={f}>
                {f}
              </option>
            ))}
          </optgroup>
        </select>
      </label>
    );
  };

  return (
    <StudioDialog
      open={open}
      className="studio-dialog studio-dialog--settings"
      dir={dir}
      lang={locale}
      ariaLabelledBy="settings-modal-heading"
      onClose={onClose}
    >
      <div className="dialog-header">
        <h2 id="settings-modal-heading" className="dialog-title">
          {t.settingsTitle}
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

      <div className="dialog-body dialog-body--prefs">
        <div className="prefs-shell">
          <nav className="prefs-rail" role="tablist" aria-label={t.settingsTitle}>
            {(
              [
                ["styles", t.settingsTabStyles, Type],
                ["page", t.settingsTabPage, Sliders],
                ["templates", t.settingsTabTemplates, LayoutTemplate],
                ["writing", t.settingsTabWriting, Sparkles],
                ["shortcuts", isFa ? "میان‌برهای کیبورد" : "Shortcuts", Keyboard],
                ["autosave", isFa ? "ذخیره و پشتیبان" : "Autosave & Backups", HardDrive],
                ["web", isFa ? "خروجی و وب" : "Export & Web", Globe],
              ] as const
            ).map(([tabKey, tabLabel, Icon]) => (
              <button
                key={tabKey}
                type="button"
                role="tab"
                aria-selected={activeTab === tabKey}
                className={
                  activeTab === tabKey
                    ? "prefs-nav-btn prefs-nav-btn--active"
                    : "prefs-nav-btn"
                }
                onClick={() => setActiveTab(tabKey)}
              >
                <Icon size={14} aria-hidden="true" />
                <span>{tabLabel}</span>
              </button>
            ))}
          </nav>

          <div className="prefs-content">

        {activeTab === "styles" && (
          <div className="settings-styles-layout">
            <div className="settings-controls-col">
              <div className="form-two-col">
                <label className="form-field" htmlFor="style-element-select">
                  <span className="form-label">{t.elementStyleLabel}</span>
                  <select
                    id="style-element-select"
                    className="form-input form-input--compact"
                    value={selectedElement}
                    onChange={(e) => setSelectedElement(e.target.value as StyleElementKey)}
                  >
                    {STYLE_KEYS.map((key) => (
                      <option key={key} value={key}>
                        {elementStyleLabel(key)}
                      </option>
                    ))}
                  </select>
                </label>

                <div className="form-field">
                  <span className="form-label">{t.unitCm} / {t.unitMm}</span>
                  <div className="segmented-control" role="group" aria-label={t.unitCm}>
                    <button
                      type="button"
                      className="segmented-btn"
                      aria-pressed={unit === "cm"}
                      onClick={() => setUnit("cm")}
                    >
                      cm
                    </button>
                    <button
                      type="button"
                      className="segmented-btn"
                      aria-pressed={unit === "mm"}
                      onClick={() => setUnit("mm")}
                    >
                      mm
                    </button>
                  </div>
                </div>
              </div>

              <div className="form-two-col">
                {renderFontSelect(
                  "style-font-fa",
                  t.fontFamily,
                  activeSpec.font_family,
                  (v) => updateSpec({ font_family: v }),
                  { defaultFontHint: draft.default_font_family }
                )}
                {renderFontSelect(
                  "style-font-en",
                  t.latinFontFamily,
                  activeSpec.latin_font_family,
                  (v) => updateSpec({ latin_font_family: v }),
                  { defaultFontHint: draft.default_latin_font_family }
                )}
              </div>

              <div className="form-two-col">
                <label className="form-field" htmlFor="style-font-size">
                  <span className="form-label">{t.fontSizePt}</span>
                  <input
                    id="style-font-size"
                    type="number"
                    min={6}
                    max={48}
                    step={0.5}
                    className="form-input form-input--compact"
                    value={activeSpec.font_size_pt}
                    onChange={(e) =>
                      updateSpec({
                        font_size_pt: Math.max(6, Math.min(48, Number(e.target.value) || 12)),
                      })
                    }
                  />
                </label>

                <div className="form-field">
                  <span className="form-label">{t.bold} / {t.italic} / {t.underline}</span>
                  <div className="style-toggle-row">
                    <button
                      type="button"
                      className="tool-btn"
                      aria-label={t.bold}
                      aria-pressed={activeSpec.bold}
                      onClick={() => updateSpec({ bold: !activeSpec.bold })}
                    >
                      <Bold size={15} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      className="tool-btn"
                      aria-label={t.italic}
                      aria-pressed={activeSpec.italic}
                      onClick={() => updateSpec({ italic: !activeSpec.italic })}
                    >
                      <Italic size={15} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      className="tool-btn"
                      aria-label={t.underline}
                      aria-pressed={activeSpec.underline}
                      onClick={() => updateSpec({ underline: !activeSpec.underline })}
                    >
                      <Underline size={15} aria-hidden="true" />
                    </button>
                  </div>
                </div>
              </div>

              <div className="form-two-col">
                <label className="form-field" htmlFor="style-align">
                  <span className="form-label">{t.alignment}</span>
                  <select
                    id="style-align"
                    className="form-input form-input--compact"
                    value={activeSpec.align}
                    onChange={(e) => updateSpec({ align: e.target.value as TextAlign })}
                  >
                    <option value="start">{t.alignStart}</option>
                    <option value="center">{t.alignCenter}</option>
                    <option value="end">{t.alignEnd}</option>
                    <option value="justify">{t.alignJustify}</option>
                  </select>
                </label>

                <label className="form-field" htmlFor="style-line-height">
                  <span className="form-label">{t.lineHeight}</span>
                  <input
                    id="style-line-height"
                    type="number"
                    min={1}
                    max={3}
                    step={0.05}
                    className="form-input form-input--compact"
                    value={activeSpec.line_height_ratio}
                    onChange={(e) =>
                      updateSpec({
                        line_height_ratio: Math.max(
                          1,
                          Math.min(3, Number(e.target.value) || 1.5)
                        ),
                      })
                    }
                  />
                </label>
              </div>

              <div className="form-two-col">
                <label className="form-field" htmlFor="style-indent-start">
                  <span className="form-label">
                    {t.indentStart} ({unit})
                  </span>
                  <input
                    id="style-indent-start"
                    type="number"
                    min={0}
                    max={unit === "cm" ? 15 : 150}
                    step={unit === "cm" ? 0.1 : 1}
                    className="form-input form-input--compact"
                    value={mmToUnit(activeSpec.indent_start_mm, unit)}
                    onChange={(e) =>
                      updateSpec({ indent_start_mm: unitToMm(Number(e.target.value), unit) })
                    }
                  />
                </label>

                <label className="form-field" htmlFor="style-indent-end">
                  <span className="form-label">
                    {t.indentEnd} ({unit})
                  </span>
                  <input
                    id="style-indent-end"
                    type="number"
                    min={0}
                    max={unit === "cm" ? 15 : 150}
                    step={unit === "cm" ? 0.1 : 1}
                    className="form-input form-input--compact"
                    value={mmToUnit(activeSpec.indent_end_mm, unit)}
                    onChange={(e) =>
                      updateSpec({ indent_end_mm: unitToMm(Number(e.target.value), unit) })
                    }
                  />
                </label>
              </div>

              <div className="form-two-col">
                <label className="form-field" htmlFor="style-space-before">
                  <span className="form-label">{t.spaceBefore}</span>
                  <input
                    id="style-space-before"
                    type="number"
                    min={0}
                    max={72}
                    step={0.5}
                    className="form-input form-input--compact"
                    value={activeSpec.space_before_pt}
                    onChange={(e) =>
                      updateSpec({ space_before_pt: Math.max(0, Number(e.target.value) || 0) })
                    }
                  />
                </label>

                <label className="form-field" htmlFor="style-space-after">
                  <span className="form-label">{t.spaceAfter}</span>
                  <input
                    id="style-space-after"
                    type="number"
                    min={0}
                    max={72}
                    step={0.5}
                    className="form-input form-input--compact"
                    value={activeSpec.space_after_pt}
                    onChange={(e) =>
                      updateSpec({ space_after_pt: Math.max(0, Number(e.target.value) || 0) })
                    }
                  />
                </label>
              </div>

              <div className="checkbox-row">
                <label className="checkbox-label">
                  <input
                    type="checkbox"
                    checked={activeSpec.keep_with_next}
                    onChange={(e) => updateSpec({ keep_with_next: e.target.checked })}
                  />
                  <span>{t.keepWithNext}</span>
                </label>

                <label className="checkbox-label">
                  <input
                    type="checkbox"
                    checked={activeSpec.muted}
                    onChange={(e) => updateSpec({ muted: e.target.checked })}
                  />
                  <span>{t.mutedStyle}</span>
                </label>
              </div>
            </div>

            <div className="settings-preview-col" aria-label={t.livePreview}>
              <h3 className="analytics-section-title">{t.livePreview}</h3>
              <div className="settings-live-preview" dir={draft.default_direction}>
                <div
                  className={
                    selectedElement === "act_heading"
                      ? "settings-preview-item settings-preview-active"
                      : "settings-preview-item"
                  }
                  onClick={() => setSelectedElement("act_heading")}
                  style={specPreviewStyle(
                    draft.act_heading,
                    draft.default_font_family,
                    draft.default_latin_font_family
                  )}
                >
                  پرده اول
                </div>
                <div
                  className={
                    selectedElement === "scene_heading"
                      ? "settings-preview-item settings-preview-active"
                      : "settings-preview-item"
                  }
                  onClick={() => setSelectedElement("scene_heading")}
                  style={specPreviewStyle(
                    draft.scene_heading,
                    draft.default_font_family,
                    draft.default_latin_font_family
                  )}
                >
                  ۱. داخلی - ایستگاه قطار - شب
                </div>
                <div
                  className={
                    selectedElement === "action"
                      ? "settings-preview-item settings-preview-active"
                      : "settings-preview-item"
                  }
                  onClick={() => setSelectedElement("action")}
                  style={specPreviewStyle(
                    draft.action,
                    draft.default_font_family,
                    draft.default_latin_font_family
                  )}
                >
                  سارا چمدانش را روی سکو می‌گذارد و به ساعت قدیمی ایستگاه نگاه می‌کند.
                </div>
                <div
                  className={
                    selectedElement === "shot"
                      ? "settings-preview-item settings-preview-active"
                      : "settings-preview-item"
                  }
                  onClick={() => setSelectedElement("shot")}
                  style={specPreviewStyle(
                    draft.shot,
                    draft.default_font_family,
                    draft.default_latin_font_family
                  )}
                >
                  نمای نزدیک — عقربه‌های ساعت
                </div>

                {draft.dialogue_layout === "inline_hanging_column" ? (
                  <div className="settings-preview-hanging-row">
                    <div
                      className={
                        selectedElement === "character"
                          ? "settings-preview-item settings-preview-hanging-speaker settings-preview-active"
                          : "settings-preview-item settings-preview-hanging-speaker"
                      }
                      onClick={() => setSelectedElement("character")}
                      style={{
                        ...specPreviewStyle(
                          draft.character,
                          draft.default_font_family,
                          draft.default_latin_font_family
                        ),
                        inlineSize: `${Math.max(24, draft.speaker_column_mm * 1.4)}px`,
                        paddingInlineStart: 0,
                        paddingInlineEnd: 0,
                      }}
                    >
                      سارا{draft.speaker_suffix}
                    </div>
                    <div className="settings-preview-hanging-body">
                      <div
                        className={
                          selectedElement === "parenthetical"
                            ? "settings-preview-item settings-preview-active"
                            : "settings-preview-item"
                        }
                        onClick={() => setSelectedElement("parenthetical")}
                        style={{
                          ...specPreviewStyle(
                            draft.parenthetical,
                            draft.default_font_family,
                            draft.default_latin_font_family
                          ),
                          paddingInlineStart: 0,
                        }}
                      >
                        (با مکث کوتاه)
                      </div>
                      <div
                        className={
                          selectedElement === "dialogue"
                            ? "settings-preview-item settings-preview-active"
                            : "settings-preview-item"
                        }
                        onClick={() => setSelectedElement("dialogue")}
                        style={{
                          ...specPreviewStyle(
                            draft.dialogue,
                            draft.default_font_family,
                            draft.default_latin_font_family
                          ),
                          paddingInlineStart: 0,
                        }}
                      >
                        فکر می‌کردم قطار ساعت نه حرکت می‌کند،{" "}
                        <span
                          className={
                            selectedElement === "inline_parenthetical"
                              ? "settings-preview-active"
                              : undefined
                          }
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedElement("inline_parenthetical");
                          }}
                          style={specPreviewStyle(
                            draft.inline_parenthetical,
                            draft.default_font_family,
                            draft.default_latin_font_family
                          )}
                        >
                          (لبخند تلخ)
                        </span>{" "}
                        اما مثل اینکه دیر رسیدم.
                      </div>
                    </div>
                  </div>
                ) : (
                  <>
                    <div
                      className={
                        selectedElement === "character"
                          ? "settings-preview-item settings-preview-active"
                          : "settings-preview-item"
                      }
                      onClick={() => setSelectedElement("character")}
                      style={specPreviewStyle(
                        draft.character,
                        draft.default_font_family,
                        draft.default_latin_font_family
                      )}
                    >
                      سارا{draft.speaker_suffix}
                    </div>
                    <div
                      className={
                        selectedElement === "parenthetical"
                          ? "settings-preview-item settings-preview-active"
                          : "settings-preview-item"
                      }
                      onClick={() => setSelectedElement("parenthetical")}
                      style={specPreviewStyle(
                        draft.parenthetical,
                        draft.default_font_family,
                        draft.default_latin_font_family
                      )}
                    >
                      (با مکث کوتاه)
                    </div>
                    <div
                      className={
                        selectedElement === "dialogue"
                          ? "settings-preview-item settings-preview-active"
                          : "settings-preview-item"
                      }
                      onClick={() => setSelectedElement("dialogue")}
                      style={specPreviewStyle(
                        draft.dialogue,
                        draft.default_font_family,
                        draft.default_latin_font_family
                      )}
                    >
                      فکر می‌کردم قطار ساعت نه حرکت می‌کند،{" "}
                      <span
                        className={
                          selectedElement === "inline_parenthetical"
                            ? "settings-preview-active"
                            : undefined
                        }
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedElement("inline_parenthetical");
                        }}
                        style={specPreviewStyle(
                          draft.inline_parenthetical,
                          draft.default_font_family,
                          draft.default_latin_font_family
                        )}
                      >
                        (لبخند تلخ)
                      </span>{" "}
                      اما مثل اینکه دیر رسیدم.
                    </div>
                  </>
                )}

                <div
                  className={
                    selectedElement === "stage_direction"
                      ? "settings-preview-item settings-preview-active"
                      : "settings-preview-item"
                  }
                  onClick={() => setSelectedElement("stage_direction")}
                  style={specPreviewStyle(
                    draft.stage_direction,
                    draft.default_font_family,
                    draft.default_latin_font_family
                  )}
                >
                  (صدای سوت قطار از دور می‌آید و نور سکو کم می‌شود.)
                </div>
                <div
                  dir="ltr"
                  className="settings-preview-item"
                  onClick={() => setSelectedElement("action")}
                  style={specPreviewStyle(
                    draft.action,
                    draft.default_font_family,
                    draft.default_latin_font_family,
                    true
                  )}
                >
                  EXT. PLATFORM - NIGHT — Train whistle fades.
                </div>
                <div
                  className={
                    selectedElement === "transition"
                      ? "settings-preview-item settings-preview-active"
                      : "settings-preview-item"
                  }
                  onClick={() => setSelectedElement("transition")}
                  style={specPreviewStyle(
                    draft.transition,
                    draft.default_font_family,
                    draft.default_latin_font_family
                  )}
                >
                  برش به:
                </div>
              </div>
            </div>
          </div>
        )}

        {activeTab === "page" && (
          <div className="export-panel">
            <div className="form-two-col">
              <label className="form-field" htmlFor="page-paper-size">
                <span className="form-label">{t.paperSize}</span>
                <select
                  id="page-paper-size"
                  className="form-input form-input--compact"
                  value={draft.paper_size}
                  onChange={(e) => handlePaperChange(e.target.value as PaperSize)}
                >
                  <option value="a4">{t.paperA4}</option>
                  <option value="letter">{t.paperLetter}</option>
                </select>
              </label>

              <div className="form-field">
                <span className="form-label">{t.unitCm} / {t.unitMm}</span>
                <div className="segmented-control" role="group" aria-label={t.margins}>
                  <button
                    type="button"
                    className="segmented-btn"
                    aria-pressed={unit === "cm"}
                    onClick={() => setUnit("cm")}
                  >
                    cm
                  </button>
                  <button
                    type="button"
                    className="segmented-btn"
                    aria-pressed={unit === "mm"}
                    onClick={() => setUnit("mm")}
                  >
                    mm
                  </button>
                </div>
              </div>
            </div>

            <div className="form-two-col">
              {renderFontSelect(
                "page-default-font-fa",
                t.defaultFontFamily,
                draft.default_font_family,
                (v) => {
                  if (v) setDraft((p) => ({ ...p, default_font_family: v }));
                },
                { allowDefault: false }
              )}
              {renderFontSelect(
                "page-default-font-en",
                t.defaultLatinFontFamily,
                draft.default_latin_font_family,
                (v) => {
                  if (v) setDraft((p) => ({ ...p, default_latin_font_family: v }));
                },
                { allowDefault: false }
              )}
            </div>

            <fieldset className="form-fieldset">
              <legend className="form-legend">
                {t.margins} ({unit})
              </legend>
              <div className="form-two-col">
                <label className="form-field" htmlFor="margin-top">
                  <span className="form-label">{t.marginTop}</span>
                  <input
                    id="margin-top"
                    type="number"
                    min={0}
                    step={unit === "cm" ? 0.1 : 1}
                    className="form-input form-input--compact"
                    value={mmToUnit(draft.margin_top_mm, unit)}
                    onChange={(e) =>
                      setDraft((p) => ({
                        ...p,
                        margin_top_mm: unitToMm(Number(e.target.value), unit),
                      }))
                    }
                  />
                </label>

                <label className="form-field" htmlFor="margin-bottom">
                  <span className="form-label">{t.marginBottom}</span>
                  <input
                    id="margin-bottom"
                    type="number"
                    min={0}
                    step={unit === "cm" ? 0.1 : 1}
                    className="form-input form-input--compact"
                    value={mmToUnit(draft.margin_bottom_mm, unit)}
                    onChange={(e) =>
                      setDraft((p) => ({
                        ...p,
                        margin_bottom_mm: unitToMm(Number(e.target.value), unit),
                      }))
                    }
                  />
                </label>

                <label className="form-field" htmlFor="margin-start">
                  <span className="form-label">{t.marginStart}</span>
                  <input
                    id="margin-start"
                    type="number"
                    min={0}
                    step={unit === "cm" ? 0.1 : 1}
                    className="form-input form-input--compact"
                    value={mmToUnit(draft.margin_inline_start_mm, unit)}
                    onChange={(e) =>
                      setDraft((p) => ({
                        ...p,
                        margin_inline_start_mm: unitToMm(Number(e.target.value), unit),
                      }))
                    }
                  />
                </label>

                <label className="form-field" htmlFor="margin-end">
                  <span className="form-label">{t.marginEnd}</span>
                  <input
                    id="margin-end"
                    type="number"
                    min={0}
                    step={unit === "cm" ? 0.1 : 1}
                    className="form-input form-input--compact"
                    value={mmToUnit(draft.margin_inline_end_mm, unit)}
                    onChange={(e) =>
                      setDraft((p) => ({
                        ...p,
                        margin_inline_end_mm: unitToMm(Number(e.target.value), unit),
                      }))
                    }
                  />
                </label>
              </div>
            </fieldset>

            <fieldset className="form-fieldset">
              <legend className="form-legend">{t.dialogueLayout}</legend>
              <div className="form-two-col">
                <label className="form-field" htmlFor="dialogue-layout-select">
                  <span className="form-label">{t.dialogueLayout}</span>
                  <select
                    id="dialogue-layout-select"
                    className="form-input form-input--compact"
                    value={draft.dialogue_layout}
                    onChange={(e) => {
                      const nextLayout = e.target.value as DialogueLayout;
                      setDraft((p) => {
                        if (nextLayout === "inline_hanging_column") {
                          const col = p.speaker_column_mm > 0 ? p.speaker_column_mm : 36;
                          const gutter = p.speaker_gutter_mm > 0 ? p.speaker_gutter_mm : 4;
                          const hang = Number((col + gutter).toFixed(2));
                          return {
                            ...p,
                            dialogue_layout: nextLayout,
                            speaker_column_mm: col,
                            speaker_gutter_mm: gutter,
                            dialogue: {
                              ...p.dialogue,
                              indent_start_mm: hang,
                            },
                            parenthetical: {
                              ...p.parenthetical,
                              indent_start_mm: hang,
                            },
                          };
                        }
                        return {
                          ...p,
                          dialogue_layout: nextLayout,
                        };
                      });
                    }}
                  >
                    <option value="stacked_block">{t.layoutStacked}</option>
                    <option value="inline_hanging_column">{t.layoutHanging}</option>
                  </select>
                </label>

                <label className="form-field" htmlFor="speaker-suffix-select">
                  <span className="form-label">{t.speakerSuffix}</span>
                  <select
                    id="speaker-suffix-select"
                    className="form-input form-input--compact"
                    value={draft.speaker_suffix}
                    onChange={(e) =>
                      setDraft((p) => ({ ...p, speaker_suffix: e.target.value }))
                    }
                  >
                    <option value="">{t.suffixNone}</option>
                    <option value=":">{t.suffixColon}</option>
                  </select>
                </label>
              </div>

              <div className="form-two-col">
                <label className="form-field" htmlFor="speaker-col-width">
                  <span className="form-label">
                    {t.speakerColumnWidth} ({unit})
                  </span>
                  <input
                    id="speaker-col-width"
                    type="number"
                    min={0}
                    step={unit === "cm" ? 0.1 : 1}
                    className="form-input form-input--compact"
                    value={mmToUnit(draft.speaker_column_mm, unit)}
                    onChange={(e) => {
                      const nextCol = Math.max(0, unitToMm(Number(e.target.value), unit));
                      setDraft((p) => {
                        const prevTotal = Number(
                          (p.speaker_column_mm + p.speaker_gutter_mm).toFixed(2)
                        );
                        const nextTotal = Number((nextCol + p.speaker_gutter_mm).toFixed(2));
                        const syncDial =
                          p.dialogue_layout === "inline_hanging_column" &&
                          Math.abs(p.dialogue.indent_start_mm - prevTotal) < 0.25;
                        const syncParen =
                          p.dialogue_layout === "inline_hanging_column" &&
                          Math.abs(p.parenthetical.indent_start_mm - prevTotal) < 0.25;
                        return {
                          ...p,
                          speaker_column_mm: nextCol,
                          dialogue: syncDial
                            ? { ...p.dialogue, indent_start_mm: nextTotal }
                            : p.dialogue,
                          parenthetical: syncParen
                            ? { ...p.parenthetical, indent_start_mm: nextTotal }
                            : p.parenthetical,
                        };
                      });
                    }}
                  />
                </label>

                <label className="form-field" htmlFor="speaker-gutter">
                  <span className="form-label">
                    {t.speakerGutter} ({unit})
                  </span>
                  <input
                    id="speaker-gutter"
                    type="number"
                    min={0}
                    step={unit === "cm" ? 0.1 : 1}
                    className="form-input form-input--compact"
                    value={mmToUnit(draft.speaker_gutter_mm, unit)}
                    onChange={(e) => {
                      const nextGutter = Math.max(0, unitToMm(Number(e.target.value), unit));
                      setDraft((p) => {
                        const prevTotal = Number(
                          (p.speaker_column_mm + p.speaker_gutter_mm).toFixed(2)
                        );
                        const nextTotal = Number((p.speaker_column_mm + nextGutter).toFixed(2));
                        const syncDial =
                          p.dialogue_layout === "inline_hanging_column" &&
                          Math.abs(p.dialogue.indent_start_mm - prevTotal) < 0.25;
                        const syncParen =
                          p.dialogue_layout === "inline_hanging_column" &&
                          Math.abs(p.parenthetical.indent_start_mm - prevTotal) < 0.25;
                        return {
                          ...p,
                          speaker_gutter_mm: nextGutter,
                          dialogue: syncDial
                            ? { ...p.dialogue, indent_start_mm: nextTotal }
                            : p.dialogue,
                          parenthetical: syncParen
                            ? { ...p.parenthetical, indent_start_mm: nextTotal }
                            : p.parenthetical,
                        };
                      });
                    }}
                  />
                </label>
              </div>

              <div className="checkbox-row">
                <label className="checkbox-label">
                  <input
                    type="checkbox"
                    checked={draft.per_block_auto_dir}
                    onChange={(e) =>
                      setDraft((p) => ({ ...p, per_block_auto_dir: e.target.checked }))
                    }
                  />
                  <span>{t.perBlockAutoDir}</span>
                </label>

                <label className="checkbox-label">
                  <input
                    type="checkbox"
                    checked={draft.auto_inline_parenthetical}
                    onChange={(e) =>
                      setDraft((p) => ({
                        ...p,
                        auto_inline_parenthetical: e.target.checked,
                      }))
                    }
                  />
                  <span>{t.autoInlineParen}</span>
                </label>
              </div>
            </fieldset>

            {onUpdateContinuationConfig && (
              <fieldset className="form-fieldset">
                <legend className="form-legend">
                  {isFa
                    ? "برچسب‌های ادامه دیالوگ و صحنه (More / Cont'd)"
                    : "Dialogue & Scene Continuations (More / Cont'd)"}
                </legend>
                <div className="form-two-col">
                  <label className="form-field" htmlFor="cont-more-fa">
                    <span className="form-label">
                      {isFa ? "برچسب انتهای صفحه (فارسی)" : "Bottom-of-Page More (FA)"}
                    </span>
                    <input
                      id="cont-more-fa"
                      type="text"
                      dir="rtl"
                      className="form-input form-input--compact"
                      value={effectiveCont.more_label_fa}
                      onChange={(e) =>
                        onUpdateContinuationConfig({
                          ...effectiveCont,
                          more_label_fa: e.target.value,
                        })
                      }
                    />
                  </label>
                  <label className="form-field" htmlFor="cont-contd-fa">
                    <span className="form-label">
                      {isFa ? "برچسب ادامه گوینده (فارسی)" : "Speaker Cont'd (FA)"}
                    </span>
                    <input
                      id="cont-contd-fa"
                      type="text"
                      dir="rtl"
                      className="form-input form-input--compact"
                      value={effectiveCont.contd_label_fa}
                      onChange={(e) =>
                        onUpdateContinuationConfig({
                          ...effectiveCont,
                          contd_label_fa: e.target.value,
                        })
                      }
                    />
                  </label>
                </div>

                <div className="form-two-col">
                  <label className="form-field" htmlFor="cont-more-en">
                    <span className="form-label">
                      {isFa ? "برچسب انتهای صفحه (لاتین)" : "Bottom-of-Page More (EN)"}
                    </span>
                    <input
                      id="cont-more-en"
                      type="text"
                      dir="ltr"
                      className="form-input form-input--compact"
                      value={effectiveCont.more_label_en}
                      onChange={(e) =>
                        onUpdateContinuationConfig({
                          ...effectiveCont,
                          more_label_en: e.target.value,
                        })
                      }
                    />
                  </label>
                  <label className="form-field" htmlFor="cont-contd-en">
                    <span className="form-label">
                      {isFa ? "برچسب ادامه گوینده (لاتین)" : "Speaker Cont'd (EN)"}
                    </span>
                    <input
                      id="cont-contd-en"
                      type="text"
                      dir="ltr"
                      className="form-input form-input--compact"
                      value={effectiveCont.contd_label_en}
                      onChange={(e) =>
                        onUpdateContinuationConfig({
                          ...effectiveCont,
                          contd_label_en: e.target.value,
                        })
                      }
                    />
                  </label>
                </div>

                <div className="checkbox-row">
                  <label className="checkbox-label">
                    <input
                      type="checkbox"
                      checked={effectiveCont.auto_contd_after_action}
                      onChange={(e) =>
                        onUpdateContinuationConfig({
                          ...effectiveCont,
                          auto_contd_after_action: e.target.checked,
                        })
                      }
                    />
                    <span>
                      {isFa
                        ? "درج خودکار «(ادامه)» پس از وقفه کنش کوتاه"
                        : "Auto-insert (CONT'D) after interrupted dialogue"}
                    </span>
                  </label>
                  <label className="checkbox-label">
                    <input
                      type="checkbox"
                      checked={effectiveCont.show_scene_continued}
                      onChange={(e) =>
                        onUpdateContinuationConfig({
                          ...effectiveCont,
                          show_scene_continued: e.target.checked,
                        })
                      }
                    />
                    <span>
                      {isFa
                        ? "نمایش نشانه ادامه صحنه در شکست صفحه"
                        : "Show scene CONTINUED markers across page breaks"}
                    </span>
                  </label>
                </div>
              </fieldset>
            )}
          </div>
        )}

        {activeTab === "templates" && (
          <div className="export-panel">
            <div className="templates-toolbar">
              <input
                ref={importInputRef}
                type="file"
                accept=".json,.fdtpl.json"
                hidden
                onChange={(e) => void handleImportFile(e)}
              />
              <button
                type="button"
                className="modal-btn modal-btn--compact"
                onClick={() => importInputRef.current?.click()}
              >
                <Upload size={14} aria-hidden="true" />
                <span>{t.importTemplate}</span>
              </button>
            </div>

            {templateError && (
              <div className="error-summary" role="alert">
                <span>{templateError}</span>
              </div>
            )}

            <ul className="snapshot-list">
              {templates.map((tpl) => {
                const displayName = locale === "fa" ? tpl.name_fa : tpl.name_en;
                const isActive = tpl.id === draft.id;
                return (
                  <li key={tpl.id} className="snapshot-row">
                    <div className="snapshot-row-main">
                      <div className="snapshot-row-meta">
                        <div className="template-name-row">
                          {renamingId === tpl.id ? (
                            <div className="template-rename-inline">
                              <input
                                type="text"
                                dir={resolveTextDirection(renameText, dir)}
                                className="form-input form-input--compact"
                                value={renameText}
                                aria-label={t.renameTemplate}
                                onChange={(e) => setRenameText(e.target.value)}
                              />
                              <button
                                type="button"
                                className="modal-btn modal-btn--compact modal-btn--primary"
                                onClick={() => void handleConfirmRename(tpl)}
                              >
                                <Check size={14} aria-hidden="true" />
                              </button>
                              <button
                                type="button"
                                className="modal-btn modal-btn--compact"
                                onClick={() => setRenamingId(null)}
                              >
                                {t.cancel}
                              </button>
                            </div>
                          ) : (
                            <strong className="snapshot-row-label">
                              <bdi>{displayName}</bdi>
                            </strong>
                          )}
                          <span className="meta-badge">
                            {tpl.is_builtin ? t.builtinBadge : t.customBadge}
                          </span>
                          {isActive && <Check size={14} aria-hidden="true" />}
                        </div>
                      </div>

                      <div className="template-actions-row">
                        <button
                          type="button"
                          className="modal-btn modal-btn--compact modal-btn--primary"
                          onClick={() => {
                            setDraft(tpl);
                            onApplyTemplateToDoc(tpl);
                            onNotify(t.templateAppliedToast);
                          }}
                        >
                          {t.applyToDocument}
                        </button>
                        <button
                          type="button"
                          className="icon-action-btn"
                          aria-label={t.duplicateTemplate}
                          title={t.duplicateTemplate}
                          onClick={() => void handleDuplicateTemplate(tpl)}
                        >
                          <Copy size={14} aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          className="icon-action-btn"
                          aria-label={t.exportTemplate}
                          title={t.exportTemplate}
                          onClick={() => handleExportTemplate(tpl)}
                        >
                          <Download size={14} aria-hidden="true" />
                        </button>
                        {!tpl.is_builtin && (
                          <>
                            <button
                              type="button"
                              className="icon-action-btn"
                              aria-label={t.renameTemplate}
                              title={t.renameTemplate}
                              onClick={() => {
                                setRenamingId(tpl.id);
                                setRenameText(displayName);
                              }}
                            >
                              <Pencil size={14} aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              className="icon-action-btn"
                              aria-label={t.deleteTemplate}
                              title={t.deleteTemplate}
                              onClick={() =>
                                setConfirmDeleteId((prev) =>
                                  prev === tpl.id ? null : tpl.id
                                )
                              }
                            >
                              <Trash2 size={14} aria-hidden="true" />
                            </button>
                          </>
                        )}
                      </div>
                    </div>

                    {confirmDeleteId === tpl.id && (
                      <div className="snapshot-confirm" role="group" aria-label={t.deleteTemplate}>
                        <p>{t.confirmDeleteTemplate}</p>
                        <div className="snapshot-confirm-actions">
                          <button
                            type="button"
                            className="modal-btn modal-btn--compact"
                            onClick={() => setConfirmDeleteId(null)}
                          >
                            {t.cancel}
                          </button>
                          <button
                            type="button"
                            className="modal-btn modal-btn--compact modal-btn--primary"
                            disabled={busy}
                            onClick={() => void handleDeleteTemplate(tpl.id)}
                          >
                            {t.delete}
                          </button>
                        </div>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        )}

        {activeTab === "writing" && (
          <div className="export-panel">
            <fieldset className="form-fieldset">
              <legend className="form-legend">{t.settingsTabWriting}</legend>

              <label className="form-field" htmlFor="writing-script-dir">
                <span className="form-label">{t.scriptDirection}</span>
                <select
                  id="writing-script-dir"
                  className="form-input form-input--compact"
                  value={scriptDir}
                  onChange={(e) => onChangeScriptDir(e.target.value as ScriptDirection)}
                >
                  <option value="rtl">{t.dirRtl}</option>
                  <option value="ltr">{t.dirLtr}</option>
                </select>
              </label>

              <label className="checkbox-label">
                <input
                  type="checkbox"
                  checked={autoZwnjEnabled}
                  onChange={(e) => onToggleAutoZwnj(e.target.checked)}
                />
                <span>{t.autoZwnj}</span>
              </label>

              <label className="checkbox-label">
                <input
                  type="checkbox"
                  checked={normalizeEnabled}
                  onChange={(e) => onToggleNormalize(e.target.checked)}
                />
                <span>{t.liveNormalize}</span>
              </label>

              <label className="checkbox-label">
                <input
                  type="checkbox"
                  checked={appSettings.typewriter_scroll}
                  onChange={(e) =>
                    onUpdateAppSettings({ typewriter_scroll: e.target.checked })
                  }
                />
                <span>
                  {isFa
                    ? "اسکرول تایپ‌رایتر (نگه‌داشتن مکان‌نما در مرکز صفحه)"
                    : "Typewriter Scroll (keep caret vertically centered)"}
                </span>
              </label>
            </fieldset>

            <fieldset className="form-fieldset">
              <legend className="form-legend">
                {isFa ? "واژه‌نامه سفارشی نیم‌فاصله (ZWNJ)" : "Custom ZWNJ Lexicon"}
              </legend>
              <p className="analytics-note">
                {isFa
                  ? "واژه‌هایی که نباید نیم‌فاصله بگیرند (استثناها) یا جفت‌واژه‌هایی که باید با نیم‌فاصله به هم بچسبند را اینجا تعریف کنید."
                  : "Manage exception words that should never auto-join with ZWNJ, plus custom two-word pairs that always join."}
              </p>

              <div className="lexicon-block">
                <span className="form-label">
                  {isFa ? "فهرست استثناها (جلوگیری از نیم‌فاصله)" : "Exception Deny-List"}
                </span>
                <div className="lexicon-input-row">
                  <input
                    type="text"
                    className="form-input form-input--compact"
                    value={denyDraft}
                    onChange={(e) => setDenyDraft(e.target.value)}
                    placeholder={isFa ? "مثلاً: میانه" : "e.g. میانه"}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        handleAddDenyWord();
                      }
                    }}
                  />
                  <button
                    type="button"
                    className="modal-btn modal-btn--compact"
                    onClick={handleAddDenyWord}
                  >
                    <Plus size={14} aria-hidden="true" />
                    <span>{isFa ? "افزودن" : "Add"}</span>
                  </button>
                </div>
                <div className="lexicon-chips">
                  {appSettings.zwnj_lexicon.deny_words.length === 0 ? (
                    <span className="analytics-note">
                      {isFa ? "استثنای سفارشی ثبت نشده است." : "No custom deny words."}
                    </span>
                  ) : (
                    appSettings.zwnj_lexicon.deny_words.map((w) => (
                      <span key={w} className="lexicon-chip">
                        <span>{w}</span>
                        <button
                          type="button"
                          className="lexicon-chip-remove"
                          aria-label={`${isFa ? "حذف" : "Remove"} ${w}`}
                          onClick={() => handleRemoveDenyWord(w)}
                        >
                          <X size={11} aria-hidden="true" />
                        </button>
                      </span>
                    ))
                  )}
                </div>
              </div>

              <div className="lexicon-block">
                <span className="form-label">
                  {isFa
                    ? "جفت‌واژه‌های سفارشی نیم‌فاصله (اول + دوم)"
                    : "Custom Join Pairs (first + second)"}
                </span>
                <div className="lexicon-input-row">
                  <input
                    type="text"
                    className="form-input form-input--compact"
                    value={joinFirstDraft}
                    onChange={(e) => setJoinFirstDraft(e.target.value)}
                    placeholder={isFa ? "واژه اول (مثلاً: فیلم)" : "First word"}
                  />
                  <input
                    type="text"
                    className="form-input form-input--compact"
                    value={joinSecondDraft}
                    onChange={(e) => setJoinSecondDraft(e.target.value)}
                    placeholder={isFa ? "واژه دوم (مثلاً: نامه)" : "Second word"}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        handleAddCustomJoin();
                      }
                    }}
                  />
                  <button
                    type="button"
                    className="modal-btn modal-btn--compact"
                    onClick={handleAddCustomJoin}
                  >
                    <Plus size={14} aria-hidden="true" />
                    <span>{isFa ? "افزودن" : "Add"}</span>
                  </button>
                </div>
                <div className="lexicon-chips">
                  {appSettings.zwnj_lexicon.custom_joins.length === 0 ? (
                    <span className="analytics-note">
                      {isFa ? "جفت‌واژه سفارشی ثبت نشده است." : "No custom join pairs."}
                    </span>
                  ) : (
                    appSettings.zwnj_lexicon.custom_joins.map((rule, idx) => {
                      const [a = "", b = ""] = rule.trim().split(/\s+/);
                      return (
                        <span key={`${rule}-${idx}`} className="lexicon-chip">
                          <span>
                            {a} + {b} → {a}‌{b}
                          </span>
                          <button
                            type="button"
                            className="lexicon-chip-remove"
                            aria-label={`${isFa ? "حذف" : "Remove"} ${rule}`}
                            onClick={() => handleRemoveCustomJoin(idx)}
                          >
                            <X size={11} aria-hidden="true" />
                          </button>
                        </span>
                      );
                    })
                  )}
                </div>
              </div>
            </fieldset>

            <div className="form-two-col">
              <label className="form-field" htmlFor="writing-daily-goal">
                <span className="form-label">
                  {isFa ? "هدف واژگان روزانه" : "Daily Word Goal"}
                </span>
                <input
                  id="writing-daily-goal"
                  type="number"
                  min={100}
                  max={25000}
                  step={100}
                  className="form-input form-input--compact"
                  value={appSettings.daily_word_goal}
                  onChange={(e) =>
                    onUpdateAppSettings({
                      daily_word_goal: Math.max(100, Number(e.target.value) || 1000),
                    })
                  }
                />
              </label>

              <label className="form-field" htmlFor="writing-sprint-min">
                <span className="form-label">
                  {isFa ? "مدت پیش‌فرض اسپرینت (دقیقه)" : "Default Sprint (minutes)"}
                </span>
                <input
                  id="writing-sprint-min"
                  type="number"
                  min={5}
                  max={120}
                  step={5}
                  className="form-input form-input--compact"
                  value={appSettings.default_sprint_minutes}
                  onChange={(e) =>
                    onUpdateAppSettings({
                      default_sprint_minutes: Math.max(5, Number(e.target.value) || 25),
                    })
                  }
                />
              </label>
            </div>

            <div className="form-two-col">
              <label className="form-field" htmlFor="writing-zoom">
                <span className="form-label">{t.zoomLabel}</span>
                <select
                  id="writing-zoom"
                  className="form-input form-input--compact"
                  value={zoomPercent}
                  onChange={(e) => onChangeZoom(Number(e.target.value))}
                >
                  {ZOOM_OPTIONS.map((z) => (
                    <option key={z} value={z}>
                      {formatNumber(z, locale)}%
                    </option>
                  ))}
                </select>
              </label>

              <label className="form-field" htmlFor="writing-theme">
                <span className="form-label">{t.themeLabel}</span>
                <select
                  id="writing-theme"
                  className="form-input form-input--compact"
                  value={theme}
                  onChange={(e) => onChangeTheme(e.target.value as ThemeMode)}
                >
                  <option value="light">{t.themeLight}</option>
                  <option value="dark">{t.themeDark}</option>
                </select>
              </label>
            </div>

            <label className="form-field" htmlFor="writing-locale">
              <span className="form-label">{t.languageLabel}</span>
              <select
                id="writing-locale"
                className="form-input form-input--compact"
                value={locale}
                onChange={(e) => onChangeLocale(e.target.value as Locale)}
              >
                <option value="fa">فارسی</option>
                <option value="en">English</option>
              </select>
            </label>
          </div>
        )}

        {activeTab === "shortcuts" && (
          <div className="export-panel">
            <fieldset className="form-fieldset">
              <legend className="form-legend">
                {isFa ? "سفارشی‌سازی میان‌برهای کیبورد" : "Interactive Shortcut Remapper"}
              </legend>
              <p className="analytics-note">
                {isFa
                  ? "روی هر کلید بزنید و ترکیب کلید دلخواه خود را فشار دهید (برای لغو، Esc بزنید)."
                  : "Click any binding button and press your preferred key combination (press Esc to cancel)."}
              </p>

              {shortcutConflict && (
                <div className="error-summary" role="alert">
                  <span>{shortcutConflict}</span>
                </div>
              )}

              <div className="shortcut-remap-list">
                {SHORTCUT_ACTION_META.map((item) => {
                  const isCapturing = capturingAction === item.id;
                  const currentBinding =
                    appSettings.keybindings[item.id] ?? DEFAULT_KEYBINDINGS[item.id];
                  return (
                    <div key={item.id} className="shortcut-remap-row">
                      <span>{isFa ? item.fa : item.en}</span>
                      <button
                        type="button"
                        className={
                          isCapturing
                            ? "modal-btn modal-btn--compact modal-btn--primary"
                            : "modal-btn modal-btn--compact"
                        }
                        onClick={() =>
                          setCapturingAction(isCapturing ? null : item.id)
                        }
                      >
                        <kbd dir="ltr">
                          {isCapturing
                            ? isFa
                              ? "کلیدها را بزنید..."
                              : "Press keys..."
                            : currentBinding}
                        </kbd>
                      </button>
                    </div>
                  );
                })}
              </div>

              <div className="settings-inline-actions">
                <button
                  type="button"
                  className="modal-btn modal-btn--compact"
                  onClick={() => {
                    setShortcutConflict(null);
                    onUpdateAppSettings({ keybindings: { ...DEFAULT_KEYBINDINGS } });
                    onNotify(
                      isFa ? "میان‌برها به حالت پیش‌فرض بازگشت." : "Shortcuts reset to defaults."
                    );
                  }}
                >
                  <RotateCcw size={13} aria-hidden="true" />
                  <span>{isFa ? "بازنشانی میان‌برها" : "Reset Shortcuts"}</span>
                </button>
              </div>
            </fieldset>
          </div>
        )}

        {activeTab === "autosave" && (
          <div className="export-panel">
            <fieldset className="form-fieldset">
              <legend className="form-legend">
                {isFa ? "سیاست ذخیره خودکار و پشتیبان‌گیری" : "Autosave & Backup Policy"}
              </legend>

              <label className="checkbox-label">
                <input
                  type="checkbox"
                  checked={appSettings.autosave.enabled}
                  onChange={(e) =>
                    onUpdateAppSettings({
                      autosave: { ...appSettings.autosave, enabled: e.target.checked },
                    })
                  }
                />
                <span>{isFa ? "فعال‌بودن ذخیره خودکار" : "Enable automatic saving"}</span>
              </label>

              <div className="form-two-col">
                <label className="form-field" htmlFor="autosave-debounce">
                  <span className="form-label">
                    {isFa ? "تاخیر ذخیره خودکار (میلی‌ثانیه)" : "Autosave delay (ms)"}
                  </span>
                  <input
                    id="autosave-debounce"
                    type="number"
                    min={400}
                    max={15000}
                    step={250}
                    className="form-input form-input--compact"
                    value={appSettings.autosave.debounce_ms}
                    onChange={(e) =>
                      onUpdateAppSettings({
                        autosave: {
                          ...appSettings.autosave,
                          debounce_ms: Math.max(400, Number(e.target.value) || 1500),
                        },
                      })
                    }
                  />
                </label>

                <label className="form-field" htmlFor="autosave-snapshot-interval">
                  <span className="form-label">
                    {isFa
                      ? "فاصله پشتیبان خودکار (دقیقه، ۰ = خاموش)"
                      : "Auto-snapshot interval (min, 0 = off)"}
                  </span>
                  <input
                    id="autosave-snapshot-interval"
                    type="number"
                    min={0}
                    max={120}
                    step={5}
                    className="form-input form-input--compact"
                    value={appSettings.autosave.auto_snapshot_interval_min}
                    onChange={(e) =>
                      onUpdateAppSettings({
                        autosave: {
                          ...appSettings.autosave,
                          auto_snapshot_interval_min: Math.max(0, Number(e.target.value) || 0),
                        },
                      })
                    }
                  />
                </label>
              </div>

              <label className="form-field" htmlFor="autosave-max-snaps">
                <span className="form-label">
                  {isFa ? "حداکثر تعداد پشتیبان‌های نگهداری‌شده" : "Max retained snapshots"}
                </span>
                <input
                  id="autosave-max-snaps"
                  type="number"
                  min={5}
                  max={200}
                  step={5}
                  className="form-input form-input--compact"
                  value={appSettings.autosave.max_snapshots}
                  onChange={(e) =>
                    onUpdateAppSettings({
                      autosave: {
                        ...appSettings.autosave,
                        max_snapshots: Math.max(5, Number(e.target.value) || 40),
                      },
                    })
                  }
                />
              </label>
            </fieldset>

            <fieldset className="form-fieldset">
              <legend className="form-legend">
                {isFa ? "پشتیبان‌گیری و بازیابی تنظیمات" : "Preferences Bundle"}
              </legend>
              <input
                ref={importBundleRef}
                type="file"
                accept=".json"
                hidden
                onChange={(e) => void handleImportSettingsBundle(e)}
              />
              <div className="settings-inline-actions">
                <button
                  type="button"
                  className="modal-btn modal-btn--compact"
                  onClick={handleExportSettingsBundle}
                >
                  <Download size={14} aria-hidden="true" />
                  <span>{isFa ? "برون‌ریزی بسته تنظیمات" : "Export Settings Bundle"}</span>
                </button>
                <button
                  type="button"
                  className="modal-btn modal-btn--compact"
                  onClick={() => importBundleRef.current?.click()}
                >
                  <Upload size={14} aria-hidden="true" />
                  <span>{isFa ? "درون‌ریزی بسته تنظیمات" : "Import Settings Bundle"}</span>
                </button>
                <button
                  type="button"
                  className="modal-btn modal-btn--compact"
                  onClick={() => {
                    onResetAppSettings();
                    onNotify(
                      isFa ? "تنظیمات به پیش‌فرض بازنشانی شد." : "All preferences reset to default."
                    );
                  }}
                >
                  <RotateCcw size={14} aria-hidden="true" />
                  <span>{isFa ? "بازنشانی کل تنظیمات" : "Reset All Settings"}</span>
                </button>
              </div>
            </fieldset>
          </div>
        )}

        {activeTab === "web" && (
          <div className="export-panel">
            <fieldset className="form-fieldset">
              <legend className="form-legend">
                {isFa ? "ابزارهای نسخه وب و چاپ مستقیم" : "Web Parity & Direct Print"}
              </legend>
              <p className="analytics-note">
                {isFa
                  ? "در حالت مرورگر می‌توانید پرونده کامل پروژه (.fdrst.json) را ذخیره یا باز کنید، متن‌های Fountain و Markdown را درون‌ریزی کنید، و با صفحه‌بندی چاپی مرورگر خروجی PDF بگیرید."
                  : "In browser mode, save/open complete .fdrst.json project bundles, import Fountain or Markdown scripts, and print directly with manuscript print CSS."}
              </p>
              <div className="settings-inline-actions">
                {onOpenExportModal && (
                  <button
                    type="button"
                    className="modal-btn modal-btn--compact modal-btn--primary"
                    onClick={() => {
                      onClose();
                      onOpenExportModal();
                    }}
                  >
                    <FileJson size={14} aria-hidden="true" />
                    <span>{isFa ? "باز کردن پنجره خروجی / درون‌ریزی" : "Open Export / Import"}</span>
                  </button>
                )}
                <button
                  type="button"
                  className="modal-btn modal-btn--compact"
                  onClick={() => {
                    onClose();
                    window.setTimeout(() => window.print(), 120);
                  }}
                >
                  <Printer size={14} aria-hidden="true" />
                  <span>{isFa ? "چاپ / ذخیره PDF مرورگر" : "Print / Save Browser PDF"}</span>
                </button>
              </div>
            </fieldset>
            <div className="export-summary-strip">
              <FileText size={14} aria-hidden="true" />
              <span>
                {isFa
                  ? "موتور صفحه‌بندی و خروجی بومی Typst / DOCX / SQLite WAL روی دسکتاپ نیز هم‌زمان به‌روزرسانی شده‌اند."
                  : "Desktop Typst PDF, lossless DOCX hanging-column round-trip, and SQLite WAL incremental saves are synchronized."}
              </span>
            </div>
          </div>
        )}
          </div>
        </div>
      </div>

      <div className="dialog-footer dialog-footer--settings">
        {activeTab === "styles" || activeTab === "page" || activeTab === "templates" ? (
          <>
            <form
              className="save-new-template-form"
              onSubmit={(e) => void handleSaveAsNew(e)}
              noValidate
            >
              <input
                type="text"
                dir={resolveTextDirection(newTemplateName, dir)}
                className="form-input form-input--compact"
                value={newTemplateName}
                placeholder={t.newTemplateName}
                aria-label={t.newTemplateName}
                aria-invalid={saveError !== null}
                onChange={(e) => {
                  setNewTemplateName(e.target.value);
                  if (saveError) setSaveError(null);
                }}
              />
              <button type="submit" className="modal-btn modal-btn--compact">
                {t.saveAsNewTemplate}
              </button>
              {saveError && (
                <span role="alert" className="field-error">
                  {saveError}
                </span>
              )}
            </form>

            <div className="settings-footer-actions">
              <button type="button" className="modal-btn" onClick={onClose}>
                {t.close}
              </button>
              {!draft.is_builtin && (
                <button
                  type="button"
                  className="modal-btn"
                  disabled={busy}
                  onClick={() => void handleSaveExistingCustom()}
                >
                  {t.saveTemplateChanges}
                </button>
              )}
              <button
                type="button"
                className="modal-btn modal-btn--primary"
                onClick={handleApplyToDocument}
              >
                {t.applyToDocument}
              </button>
            </div>
          </>
        ) : (
          <>
            <span className="settings-hint">
              {isFa
                ? "تنظیمات این بخش بلافاصله و به صورت خودکار ذخیره می‌شوند."
                : "Changes in this section are saved automatically."}
            </span>
            <div className="settings-footer-actions">
              <button type="button" className="modal-btn modal-btn--primary" onClick={onClose}>
                {t.close}
              </button>
            </div>
          </>
        )}
      </div>
    </StudioDialog>
  );
}
