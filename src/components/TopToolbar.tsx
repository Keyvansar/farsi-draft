import { useEffect, useState } from "react";
import {
  BarChart3,
  Bold,
  Columns2,
  Command,
  Download,
  FilePlus2,
  FileText,
  FolderOpen,
  Highlighter,
  History,
  Italic,
  Map as MapIcon,
  MessageSquareText,
  NotebookPen,
  PanelLeft,
  PanelRight,
  Pilcrow,
  Save,
  Sparkles,
  Tag,
  Underline,
} from "lucide-react";
import type {
  ElementKind,
  InlineMark,
  PaperSize,
  ProjectTemplate,
  ScriptMode,
  SplitPaneMode,
  TemplateDefinition,
} from "../ipc/types";
import type { Locale, ThemeMode, ViewMode } from "../i18n/messages";
import { ELEMENT_LABELS, MESSAGES } from "../i18n/messages";

const SELECTABLE_ELEMENTS: readonly ElementKind[] = [
  "act_heading",
  "scene_heading",
  "action",
  "character",
  "parenthetical",
  "dialogue",
  "stage_direction",
  "transition",
  "shot",
  "ghost_beat",
];

export interface TopToolbarProps {
  locale: Locale;
  dir: "rtl" | "ltr";
  theme: ThemeMode;
  mode: ScriptMode;
  templates: TemplateDefinition[];
  activeTemplateId: string;
  paperSize: PaperSize;
  viewMode: ViewMode;
  activeElement: ElementKind;
  activeMarks: InlineMark[];
  showZwnjDots: boolean;
  navigatorOpen: boolean;
  inspectorOpen?: boolean;
  storyMapOpen?: boolean;
  splitPaneMode?: SplitPaneMode;
  tagModeActive?: boolean;
  analyticsOpen: boolean;
  navToggleRef?: React.RefObject<HTMLButtonElement | null>;
  onToggleNavigator: () => void;
  onToggleInspector?: () => void;
  onToggleStoryMap?: () => void;
  onCycleSplitPane?: () => void;
  onToggleTagMode?: () => void;
  onOpenCommandPalette?: () => void;
  onNewProject: (template: ProjectTemplate, templateId?: string | null) => void;
  onOpenProject: () => void;
  onSaveProject: () => void;
  onOpenTitlePage: () => void;
  onOpenSnapshots: () => void;
  onOpenExport: () => void;
  onOpenSettings: () => void;
  onToggleAnalytics: () => void;
  onRunHygiene: () => void;
  onChangeElement: (kind: ElementKind) => void;
  onToggleMark: (mark: InlineMark) => void;
  onChangeMode: (mode: ScriptMode) => void;
  onApplyTemplate: (templateId: string) => void;
  onChangePaper: (paper: PaperSize) => void;
  onChangeView: (view: ViewMode) => void;
  onToggleZwnjDots: () => void;
  onToggleTheme: () => void;
  onChangeLocale: (locale: Locale) => void;
}

export function TopToolbar(props: TopToolbarProps) {
  const { locale, dir, activeMarks } = props;
  const t = MESSAGES[locale];
  const [newMenuOpen, setNewMenuOpen] = useState(false);

  useEffect(() => {
    if (!newMenuOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target?.closest("[data-menu-anchor='new']")) setNewMenuOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setNewMenuOpen(false);
      }
    };
    window.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [newMenuOpen]);

  return (
    <header className="top-toolbar" dir={dir} lang={locale}>
      {/* Group 1: Navigator & Quick File Actions */}
      <div className="toolbar-group" role="group" aria-label={t.toolbarLabel}>
        <button
          ref={props.navToggleRef}
          type="button"
          className="tool-btn tool-btn--icon"
          aria-pressed={props.navigatorOpen}
          aria-label={t.toggleNavigator}
          title={`${t.toggleNavigator} (Ctrl+\\)`}
          onClick={props.onToggleNavigator}
        >
          {dir === "rtl" ? (
            <PanelRight size={15} aria-hidden="true" />
          ) : (
            <PanelLeft size={15} aria-hidden="true" />
          )}
        </button>

        <span className="toolbar-divider" aria-hidden="true" />

        <div className="menu-anchor" data-menu-anchor="new">
          <button
            type="button"
            className="tool-btn tool-btn--icon"
            aria-label={t.newProject}
            title={t.newProject}
            aria-haspopup="menu"
            aria-expanded={newMenuOpen}
            onClick={() => setNewMenuOpen((o) => !o)}
          >
            <FilePlus2 size={15} aria-hidden="true" />
            <span className="toolbar-btn-label toolbar-btn-label--wide">{t.newProject}</span>
          </button>
          {newMenuOpen && (
            <ul className="dropdown-menu" role="menu">
              <li role="none">
                <button
                  type="button"
                  role="menuitem"
                  className="dropdown-item"
                  onClick={() => {
                    setNewMenuOpen(false);
                    props.onNewProject("sample_screenplay");
                  }}
                >
                  {t.templateScreenplay}
                </button>
              </li>
              <li role="none">
                <button
                  type="button"
                  role="menuitem"
                  className="dropdown-item"
                  onClick={() => {
                    setNewMenuOpen(false);
                    props.onNewProject("sample_stage_play");
                  }}
                >
                  {t.templateStagePlay}
                </button>
              </li>
              <li role="none">
                <button
                  type="button"
                  role="menuitem"
                  className="dropdown-item"
                  onClick={() => {
                    setNewMenuOpen(false);
                    props.onNewProject("blank");
                  }}
                >
                  {t.templateBlank}
                </button>
              </li>
            </ul>
          )}
        </div>

        <button
          type="button"
          className="tool-btn tool-btn--icon"
          aria-label={t.openProject}
          title={`${t.openProject} (Ctrl+O)`}
          onClick={props.onOpenProject}
        >
          <FolderOpen size={15} aria-hidden="true" />
        </button>

        <button
          type="button"
          className="tool-btn tool-btn--primary"
          aria-label={t.saveProject}
          title={`${t.saveProject} (Ctrl+S)`}
          onClick={props.onSaveProject}
        >
          <Save size={14} aria-hidden="true" />
          <span>{t.saveProject}</span>
        </button>

        <button
          type="button"
          className="tool-btn tool-btn--icon"
          aria-label={t.titlePage}
          title={t.titlePage}
          onClick={props.onOpenTitlePage}
        >
          <FileText size={15} aria-hidden="true" />
        </button>

        <button
          type="button"
          className="tool-btn tool-btn--icon"
          aria-label={t.snapshots}
          title={t.snapshots}
          onClick={props.onOpenSnapshots}
        >
          <History size={15} aria-hidden="true" />
        </button>

        <button
          type="button"
          className="tool-btn tool-btn--icon"
          aria-label={t.exportImport}
          title={`${t.exportImport} (Ctrl+Shift+E)`}
          onClick={props.onOpenExport}
        >
          <Download size={15} aria-hidden="true" />
          <span className="toolbar-btn-label toolbar-btn-label--wide">
            {locale === "fa" ? "خروجی" : "Export"}
          </span>
        </button>
      </div>

      {/* Group 2: Element, Mode, Template, Inline Marks & Paper */}
      <div className="toolbar-group toolbar-group--grow" data-tour="toolbar-format">
        <select
          aria-label={t.elementSelectLabel}
          className="tool-select tool-select--element"
          value={props.activeElement}
          onChange={(e) => props.onChangeElement(e.target.value as ElementKind)}
        >
          {SELECTABLE_ELEMENTS.map((kind) => (
            <option key={kind} value={kind}>
              {ELEMENT_LABELS[locale][kind]}
            </option>
          ))}
        </select>

        <div className="segmented-control" role="group" aria-label={t.modeScreenplay}>
          <button
            type="button"
            className="segmented-btn"
            aria-pressed={props.mode === "screenplay"}
            onClick={() => props.onChangeMode("screenplay")}
          >
            {t.modeScreenplay}
          </button>
          <button
            type="button"
            className="segmented-btn"
            aria-pressed={props.mode === "stage_play"}
            onClick={() => props.onChangeMode("stage_play")}
          >
            {t.modeStagePlay}
          </button>
        </div>

        <select
          aria-label={t.templatesLabel}
          className="tool-select tool-select--template"
          value={props.activeTemplateId}
          onChange={(e) => props.onApplyTemplate(e.target.value)}
        >
          {props.templates.map((tpl) => (
            <option key={tpl.id} value={tpl.id}>
              {locale === "fa" ? tpl.name_fa : tpl.name_en}
            </option>
          ))}
        </select>

        <div className="toolbar-group toolbar-marks" role="group" aria-label={t.menuFormat}>
          <button
            type="button"
            className="tool-btn tool-btn--icon"
            aria-pressed={activeMarks.includes("bold")}
            aria-label={t.bold}
            title={`${t.bold} (Ctrl+B)`}
            onClick={() => props.onToggleMark("bold")}
          >
            <Bold size={14} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="tool-btn tool-btn--icon"
            aria-pressed={activeMarks.includes("italic")}
            aria-label={t.italic}
            title={`${t.italic} (Ctrl+I)`}
            onClick={() => props.onToggleMark("italic")}
          >
            <Italic size={14} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="tool-btn tool-btn--icon"
            aria-pressed={activeMarks.includes("underline")}
            aria-label={t.underline}
            title={`${t.underline} (Ctrl+U)`}
            onClick={() => props.onToggleMark("underline")}
          >
            <Underline size={14} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="tool-btn tool-btn--icon"
            aria-pressed={activeMarks.includes("highlight")}
            aria-label={t.highlight}
            title={`${t.highlight} (Ctrl+Shift+M)`}
            onClick={() => props.onToggleMark("highlight")}
          >
            <Highlighter size={14} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="tool-btn tool-btn--icon"
            aria-pressed={activeMarks.includes("inline_parenthetical")}
            aria-label={t.inlineParenthetical}
            title={`${t.inlineParenthetical} (Ctrl+Shift+P)`}
            onClick={() => props.onToggleMark("inline_parenthetical")}
          >
            <MessageSquareText size={14} aria-hidden="true" />
          </button>
        </div>

        <select
          aria-label={t.paperSize}
          className="tool-select tool-select--paper"
          value={props.paperSize}
          onChange={(e) => props.onChangePaper(e.target.value as PaperSize)}
        >
          <option value="a4">{t.paperA4}</option>
          <option value="letter">{t.paperLetter}</option>
        </select>
      </div>

      {/* Group 3: View Switcher & Writing Utilities */}
      <div className="toolbar-group">
        <div
          className="segmented-control"
          role="tablist"
          aria-label={t.viewPaginated}
          data-tour="view-switcher"
        >
          {(
            [
              ["paginated", t.viewPaginated],
              ["focus", t.viewFocus],
              ["index_cards", t.viewIndexCards],
              ["beat_board", t.viewBeatBoard],
            ] as const
          ).map(([view, label]) => (
            <button
              key={view}
              type="button"
              role="tab"
              aria-selected={props.viewMode === view}
              className="segmented-btn"
              onClick={() => props.onChangeView(view)}
            >
              {label}
            </button>
          ))}
        </div>

        <span className="toolbar-divider" aria-hidden="true" />

        <div className="toolbar-group" data-tour="production-tools">

        <button
          type="button"
          className="tool-btn tool-btn--icon"
          aria-pressed={props.showZwnjDots}
          aria-label={t.zwnjDots}
          title={t.zwnjDots}
          onClick={props.onToggleZwnjDots}
        >
          <Pilcrow size={14} aria-hidden="true" />
          <span className="toolbar-btn-label toolbar-btn-label--wide">{t.zwnjDots}</span>
        </button>

        <button
          type="button"
          className="tool-btn tool-btn--icon"
          aria-label={t.runHygiene}
          title={`${t.runHygiene} (Ctrl+Shift+K)`}
          onClick={props.onRunHygiene}
        >
          <Sparkles size={14} aria-hidden="true" />
          <span className="toolbar-btn-label toolbar-btn-label--wide">{t.runHygiene}</span>
        </button>

        <button
          type="button"
          className="tool-btn tool-btn--icon"
          aria-pressed={props.analyticsOpen}
          aria-label={t.analytics}
          title={t.analytics}
          onClick={props.onToggleAnalytics}
        >
          <BarChart3 size={14} aria-hidden="true" />
          <span className="toolbar-btn-label toolbar-btn-label--wide">
            {locale === "fa" ? "آمار" : "Analytics"}
          </span>
        </button>

        {props.onToggleStoryMap && (
          <button
            type="button"
            className="tool-btn tool-btn--icon"
            aria-pressed={Boolean(props.storyMapOpen)}
            aria-label={locale === "fa" ? "نوار نقشه داستان" : "Story Map"}
            title={
              locale === "fa"
                ? "نوار نقشه داستان (Ctrl+Shift+Y)"
                : "Story Map Pacing Strip (Ctrl+Shift+Y)"
            }
            onClick={props.onToggleStoryMap}
          >
            <MapIcon size={14} aria-hidden="true" />
          </button>
        )}

        {props.onCycleSplitPane && (
          <button
            type="button"
            className="tool-btn tool-btn--icon"
            aria-pressed={Boolean(props.splitPaneMode && props.splitPaneMode !== "none")}
            aria-label={locale === "fa" ? "نمای دوپنجره‌ای" : "Split-Screen View"}
            title={
              locale === "fa"
                ? "نمای دوپنجره‌ای (Ctrl+Alt+S)"
                : "Split-Screen View (Ctrl+Alt+S)"
            }
            onClick={props.onCycleSplitPane}
          >
            <Columns2 size={14} aria-hidden="true" />
          </button>
        )}

        {props.onToggleTagMode && (
          <button
            type="button"
            className="tool-btn tool-btn--icon"
            aria-pressed={Boolean(props.tagModeActive)}
            aria-label={locale === "fa" ? "حالت برچسب‌گذاری تولید" : "Production Tag Mode"}
            title={
              locale === "fa"
                ? "حالت برچسب‌گذاری تفکیک تولید (نور، صدا، آکسسوار)"
                : "Production Tag Mode"
            }
            onClick={props.onToggleTagMode}
          >
            <Tag size={14} aria-hidden="true" />
          </button>
        )}

        {props.onOpenCommandPalette && (
          <button
            type="button"
            className="tool-btn tool-btn--icon"
            aria-label={locale === "fa" ? "پالت دستورها" : "Command Palette"}
            title={locale === "fa" ? "پالت دستورها (Ctrl+K)" : "Command Palette (Ctrl+K)"}
            onClick={props.onOpenCommandPalette}
          >
            <Command size={14} aria-hidden="true" />
          </button>
        )}

        {props.onToggleInspector && (
          <button
            type="button"
            className="tool-btn tool-btn--icon"
            aria-pressed={Boolean(props.inspectorOpen)}
            aria-label={locale === "fa" ? "بازرس استودیو" : "Studio Inspector"}
            title={
              locale === "fa"
                ? "بازرس یادداشت، شخصیت و بازبینی (Ctrl+Shift+I)"
                : "Studio Inspector (Ctrl+Shift+I)"
            }
            onClick={props.onToggleInspector}
          >
            <NotebookPen size={14} aria-hidden="true" />
          </button>
        )}
        </div>
      </div>
    </header>
  );
}
