import { useEffect, useState } from "react";
import {
  BarChart3,
  Bold,
  Download,
  FilePlus2,
  FileText,
  FolderOpen,
  Globe,
  Highlighter,
  History,
  Italic,
  MessageSquareText,
  Moon,
  PanelLeft,
  PanelRight,
  Save,
  Settings,
  Sparkles,
  Sun,
  Underline,
} from "lucide-react";
import type {
  ElementKind,
  InlineMark,
  PaperSize,
  ProjectTemplate,
  ScriptMode,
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
  analyticsOpen: boolean;
  navToggleRef?: React.RefObject<HTMLButtonElement | null>;
  onToggleNavigator: () => void;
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
  const { locale, dir, theme, activeMarks } = props;
  const t = MESSAGES[locale];
  const [newMenuOpen, setNewMenuOpen] = useState(false);
  const [langMenuOpen, setLangMenuOpen] = useState(false);

  useEffect(() => {
    if (!newMenuOpen && !langMenuOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target?.closest("[data-menu-anchor='new']")) setNewMenuOpen(false);
      if (!target?.closest("[data-menu-anchor='lang']")) setLangMenuOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setNewMenuOpen(false);
        setLangMenuOpen(false);
      }
    };
    window.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [newMenuOpen, langMenuOpen]);

  return (
    <header className="top-toolbar" dir={dir} lang={locale}>
      {/* Group 1: Project / File */}
      <div className="toolbar-group" role="group" aria-label={t.toolbarLabel}>
        <button
          ref={props.navToggleRef}
          type="button"
          className="tool-btn"
          aria-pressed={props.navigatorOpen}
          aria-label={t.toggleNavigator}
          title={t.toggleNavigator}
          onClick={props.onToggleNavigator}
        >
          {dir === "rtl" ? (
            <PanelRight size={16} aria-hidden="true" />
          ) : (
            <PanelLeft size={16} aria-hidden="true" />
          )}
        </button>

        <span className="brand-mark">{t.appName}</span>
        <span className="toolbar-divider" aria-hidden="true" />

        <div className="menu-anchor" data-menu-anchor="new">
          <button
            type="button"
            className="tool-btn"
            aria-haspopup="menu"
            aria-expanded={newMenuOpen}
            onClick={() => setNewMenuOpen((o) => !o)}
          >
            <FilePlus2 size={15} aria-hidden="true" />
            <span>{t.newProject}</span>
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

        <button type="button" className="tool-btn" onClick={props.onOpenProject}>
          <FolderOpen size={15} aria-hidden="true" />
          <span>{t.openProject}</span>
        </button>

        <button
          type="button"
          className="tool-btn tool-btn--primary"
          onClick={props.onSaveProject}
        >
          <Save size={15} aria-hidden="true" />
          <span>{t.saveProject}</span>
        </button>

        <button
          type="button"
          className="tool-btn"
          aria-label={t.titlePage}
          title={t.titlePage}
          onClick={props.onOpenTitlePage}
        >
          <FileText size={15} aria-hidden="true" />
        </button>

        <button
          type="button"
          className="tool-btn"
          aria-label={t.snapshots}
          title={t.snapshots}
          onClick={props.onOpenSnapshots}
        >
          <History size={15} aria-hidden="true" />
        </button>

        <button
          type="button"
          className="tool-btn"
          aria-label={t.exportImport}
          title={t.exportImport}
          onClick={props.onOpenExport}
        >
          <Download size={15} aria-hidden="true" />
          <span>{locale === "fa" ? "خروجی" : "Export"}</span>
        </button>
      </div>

      {/* Group 2: Element, Mode, Template & Inline Marks */}
      <div className="toolbar-group">
        <select
          aria-label={t.elementSelectLabel}
          className="tool-select"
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
          className="tool-select"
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
          className="tool-select"
          value={props.paperSize}
          onChange={(e) => props.onChangePaper(e.target.value as PaperSize)}
        >
          <option value="a4">{t.paperA4}</option>
          <option value="letter">{t.paperLetter}</option>
        </select>
      </div>

      {/* Group 3: View Switcher */}
      <div className="segmented-control" role="tablist" aria-label={t.viewPaginated}>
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

      {/* Group 4: Utilities, Settings, Theme & Endonym Language Switcher */}
      <div className="toolbar-group">
        <button
          type="button"
          className="tool-btn"
          aria-pressed={props.showZwnjDots}
          onClick={props.onToggleZwnjDots}
        >
          {t.zwnjDots}
        </button>

        <button type="button" className="tool-btn" onClick={props.onRunHygiene}>
          <Sparkles size={15} aria-hidden="true" />
          <span>{t.runHygiene}</span>
        </button>

        <button
          type="button"
          className="tool-btn"
          aria-pressed={props.analyticsOpen}
          aria-label={t.analytics}
          title={t.analytics}
          onClick={props.onToggleAnalytics}
        >
          <BarChart3 size={15} aria-hidden="true" />
          <span>{locale === "fa" ? "آمار" : "Analytics"}</span>
        </button>

        <button
          type="button"
          className="tool-btn"
          aria-label={t.settingsTitle}
          title={`${t.settingsTitle} (Ctrl+,)`}
          onClick={props.onOpenSettings}
        >
          <Settings size={15} aria-hidden="true" />
        </button>

        <button
          type="button"
          className="tool-btn"
          aria-label={theme === "light" ? t.themeDark : t.themeLight}
          title={theme === "light" ? t.themeDark : t.themeLight}
          onClick={props.onToggleTheme}
        >
          {theme === "light" ? (
            <Moon size={16} aria-hidden="true" />
          ) : (
            <Sun size={16} aria-hidden="true" />
          )}
        </button>

        <div className="menu-anchor" data-menu-anchor="lang">
          <button
            type="button"
            className="tool-btn"
            aria-haspopup="listbox"
            aria-expanded={langMenuOpen}
            aria-label={`${t.languageLabel}: ${locale === "fa" ? "فارسی" : "English"}`}
            onClick={() => setLangMenuOpen((o) => !o)}
          >
            <Globe size={15} aria-hidden="true" />
            <span>{locale === "fa" ? "فارسی" : "English"}</span>
          </button>
          {langMenuOpen && (
            <ul className="dropdown-menu dropdown-menu--end" role="listbox" aria-label={t.languageLabel}>
              <li role="option" aria-selected={locale === "fa"}>
                <button
                  type="button"
                  className={
                    locale === "fa" ? "dropdown-item dropdown-item--selected" : "dropdown-item"
                  }
                  onClick={() => {
                    setLangMenuOpen(false);
                    props.onChangeLocale("fa");
                  }}
                >
                  <span lang="fa">فارسی</span>
                </button>
              </li>
              <li role="option" aria-selected={locale === "en"}>
                <button
                  type="button"
                  className={
                    locale === "en" ? "dropdown-item dropdown-item--selected" : "dropdown-item"
                  }
                  onClick={() => {
                    setLangMenuOpen(false);
                    props.onChangeLocale("en");
                  }}
                >
                  <span lang="en">English</span>
                </button>
              </li>
            </ul>
          )}
        </div>
      </div>
    </header>
  );
}
