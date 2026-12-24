import { useEffect, useMemo, useRef, useState } from "react";
import { Check, Globe, GraduationCap, Moon, Settings, Sun } from "lucide-react";
import type {
  BlockDirection,
  ElementKind,
  InlineMark,
  PaperSize,
  ProjectTemplate,
  ScriptDirection,
  ScriptMode,
  SplitPaneMode,
  TemplateDefinition,
} from "../ipc/types";
import {
  ELEMENT_LABELS,
  formatNumber,
  MESSAGES,
  mirrorHorizontalInRTL,
  type Locale,
  type ThemeMode,
  type ViewMode,
} from "../i18n/messages";

export type SettingsTabKey =
  | "styles"
  | "page"
  | "templates"
  | "writing"
  | "shortcuts"
  | "autosave"
  | "web";

export interface TopMenuBarProps {
  templates: TemplateDefinition[];
  activeTemplateId: string;
  scriptDir: ScriptDirection;
  mode: ScriptMode;
  paperSize: PaperSize;
  viewMode: ViewMode;
  zoomPercent: number;
  showZwnjDots: boolean;
  theme: ThemeMode;
  locale: Locale;
  dir: "rtl" | "ltr";
  navigatorOpen: boolean;
  inspectorOpen?: boolean;
  storyMapOpen?: boolean;
  splitPaneMode?: SplitPaneMode;
  tagModeActive?: boolean;
  typewriterScroll?: boolean;
  scenesLocked?: boolean;
  activeElement?: ElementKind;
  onNewFromTemplate: (template: ProjectTemplate) => void;
  onOpen: () => void;
  onSave: () => void;
  onSaveAs: () => void;
  onOpenSnapshots: () => void;
  onOpenExport: () => void;
  onQuickPdf: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onOpenFind: () => void;
  onRunHygiene: () => void;
  onChangeView: (view: ViewMode) => void;
  onToggleNavigator: () => void;
  onToggleInspector?: () => void;
  onToggleStoryMap?: () => void;
  onSetSplitPaneMode?: (mode: SplitPaneMode) => void;
  onToggleTagMode?: () => void;
  onOpenBreakdownReport?: () => void;
  onOpenFormatAssistant?: () => void;
  onOpenDialogueTuner?: () => void;
  onStoreAlternate?: () => void;
  onToggleBookmark?: () => void;
  onSetBlockCheat?: (deltaOrReset: -1 | 0 | 1) => void;
  onToggleTypewriterScroll?: () => void;
  onOpenCommandPalette?: () => void;
  onToggleSceneLock?: () => void;
  onToggleOmitActiveScene?: () => void;
  onToggleZwnjDots: () => void;
  onZoomChange: (zoom: number) => void;
  onToggleTheme: () => void;
  onChangeLocale: (locale: Locale) => void;
  onInsertBlock: (kind: ElementKind) => void;
  onToggleDualDialogue: () => void;
  onToggleMark: (mark: InlineMark) => void;
  onSetBlockDir: (dir: BlockDirection) => void;
  onChangeElement: (kind: ElementKind) => void;
  onApplyTemplate: (templateId: string) => void;
  onOpenSettings: (tab?: SettingsTabKey) => void;
  onChangeMode: (mode: ScriptMode) => void;
  onChangeScriptDir: (dir: ScriptDirection) => void;
  onChangePaper: (paper: PaperSize) => void;
  onOpenTitlePage: () => void;
  onOpenSmartType: () => void;
  onOpenAnalytics: () => void;
  onOpenShortcuts: () => void;
  onCut?: () => void;
  onCopy?: () => void;
  onPaste?: () => void;
  onSelectAll?: () => void;
  onOpenAbout?: () => void;
  onOpenTutorial?: () => void;
}

type MenuId =
  | "file"
  | "edit"
  | "view"
  | "insert"
  | "format"
  | "document"
  | "tools"
  | "help";

type MenuEntry =
  | { kind: "separator"; id: string }
  | {
      kind: "item";
      id: string;
      label: string;
      shortcut?: string;
      checked?: boolean;
      onSelect: () => void;
    };

interface MenuSection {
  id: MenuId;
  label: string;
  entries: MenuEntry[];
}

function runClipboardFallback(cmd: "cut" | "copy" | "paste" | "selectAll") {
  try {
    if (cmd === "paste" && navigator.clipboard?.readText) {
      void navigator.clipboard.readText().then((txt) => {
        if (txt) document.execCommand("insertText", false, txt);
      });
      return;
    }
    document.execCommand(cmd);
  } catch {
    // Ignore unsupported browser execCommand calls
  }
}

export function TopMenuBar(props: TopMenuBarProps) {
  const { locale, dir } = props;
  const t = MESSAGES[locale];
  const elLabels = ELEMENT_LABELS[locale];

  const [openMenu, setOpenMenu] = useState<MenuId | null>(null);
  const [langMenuOpen, setLangMenuOpen] = useState(false);
  const [focusedTopIdx, setFocusedTopIdx] = useState(0);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const triggerRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const menuListRef = useRef<HTMLDivElement | null>(null);

  const menus = useMemo<MenuSection[]>(
    () => [
      {
        id: "file",
        label: t.menuFile,
        entries: [
          {
            kind: "item",
            id: "new-screenplay",
            label: `${t.newFromTemplate}: ${t.templateScreenplay}`,
            onSelect: () => props.onNewFromTemplate("sample_screenplay"),
          },
          {
            kind: "item",
            id: "new-stage",
            label: `${t.newFromTemplate}: ${t.templateStagePlay}`,
            onSelect: () => props.onNewFromTemplate("sample_stage_play"),
          },
          {
            kind: "item",
            id: "new-blank",
            label: `${t.newFromTemplate}: ${t.templateBlank}`,
            shortcut: "Ctrl+N",
            onSelect: () => props.onNewFromTemplate("blank"),
          },
          { kind: "separator", id: "sep-file-1" },
          {
            kind: "item",
            id: "open",
            label: t.openProject,
            shortcut: "Ctrl+O",
            onSelect: props.onOpen,
          },
          {
            kind: "item",
            id: "save",
            label: t.saveProject,
            shortcut: "Ctrl+S",
            onSelect: props.onSave,
          },
          {
            kind: "item",
            id: "save-as",
            label: t.saveAs,
            shortcut: "Ctrl+Shift+S",
            onSelect: props.onSaveAs,
          },
          { kind: "separator", id: "sep-file-2" },
          {
            kind: "item",
            id: "snapshots",
            label: t.snapshots,
            onSelect: props.onOpenSnapshots,
          },
          {
            kind: "item",
            id: "quick-pdf",
            label: t.quickPdf,
            shortcut: "Ctrl+P",
            onSelect: props.onQuickPdf,
          },
          {
            kind: "item",
            id: "export-import",
            label: t.exportImport,
            shortcut: "Ctrl+Shift+E",
            onSelect: props.onOpenExport,
          },
        ],
      },
      {
        id: "edit",
        label: t.menuEdit,
        entries: [
          {
            kind: "item",
            id: "undo",
            label: t.undo,
            shortcut: "Ctrl+Z",
            onSelect: props.onUndo,
          },
          {
            kind: "item",
            id: "redo",
            label: t.redo,
            shortcut: "Ctrl+Y",
            onSelect: props.onRedo,
          },
          { kind: "separator", id: "sep-edit-1" },
          {
            kind: "item",
            id: "cut",
            label: t.cut,
            shortcut: "Ctrl+X",
            onSelect: () => (props.onCut ? props.onCut() : runClipboardFallback("cut")),
          },
          {
            kind: "item",
            id: "copy",
            label: t.copy,
            shortcut: "Ctrl+C",
            onSelect: () => (props.onCopy ? props.onCopy() : runClipboardFallback("copy")),
          },
          {
            kind: "item",
            id: "paste",
            label: t.paste,
            shortcut: "Ctrl+V",
            onSelect: () => (props.onPaste ? props.onPaste() : runClipboardFallback("paste")),
          },
          {
            kind: "item",
            id: "select-all",
            label: t.selectAll,
            shortcut: "Ctrl+A",
            onSelect: () =>
              props.onSelectAll ? props.onSelectAll() : runClipboardFallback("selectAll"),
          },
          { kind: "separator", id: "sep-edit-2" },
          {
            kind: "item",
            id: "find-replace",
            label: t.findAndReplace,
            shortcut: "Ctrl+F",
            onSelect: props.onOpenFind,
          },
          {
            kind: "item",
            id: "hygiene",
            label: t.runHygiene,
            onSelect: props.onRunHygiene,
          },
        ],
      },
      {
        id: "view",
        label: t.menuView,
        entries: [
          {
            kind: "item",
            id: "view-paginated",
            label: t.viewPaginated,
            checked: props.viewMode === "paginated",
            onSelect: () => props.onChangeView("paginated"),
          },
          {
            kind: "item",
            id: "view-focus",
            label: t.viewFocus,
            checked: props.viewMode === "focus",
            onSelect: () => props.onChangeView("focus"),
          },
          {
            kind: "item",
            id: "view-cards",
            label: t.viewIndexCards,
            checked: props.viewMode === "index_cards",
            onSelect: () => props.onChangeView("index_cards"),
          },
          {
            kind: "item",
            id: "view-beats",
            label: t.viewBeatBoard,
            checked: props.viewMode === "beat_board",
            onSelect: () => props.onChangeView("beat_board"),
          },
          { kind: "separator", id: "sep-view-1" },
          {
            kind: "item",
            id: "toggle-nav",
            label: t.navigatorTitle,
            shortcut: "Ctrl+\\",
            checked: props.navigatorOpen,
            onSelect: props.onToggleNavigator,
          },
          ...(props.onToggleInspector
            ? [
                {
                  kind: "item" as const,
                  id: "toggle-inspector",
                  label: locale === "fa" ? "بازرس استودیو" : "Studio Inspector",
                  shortcut: "Ctrl+Shift+I",
                  checked: Boolean(props.inspectorOpen),
                  onSelect: props.onToggleInspector,
                },
              ]
            : []),
          ...(props.onToggleStoryMap
            ? [
                {
                  kind: "item" as const,
                  id: "toggle-story-map",
                  label: locale === "fa" ? "نوار نقشه داستان" : "Story Map Bar",
                  shortcut: "Ctrl+Shift+Y",
                  checked: Boolean(props.storyMapOpen),
                  onSelect: props.onToggleStoryMap,
                },
              ]
            : []),
          ...(props.onSetSplitPaneMode
            ? [
                { kind: "separator" as const, id: "sep-view-split" },
                {
                  kind: "item" as const,
                  id: "split-none",
                  label: locale === "fa" ? "نمای دوپنجره‌ای: خاموش" : "Split View: Off",
                  checked: !props.splitPaneMode || props.splitPaneMode === "none",
                  onSelect: () => props.onSetSplitPaneMode?.("none"),
                },
                {
                  kind: "item" as const,
                  id: "split-beat-board",
                  label:
                    locale === "fa"
                      ? "دوپنجره‌ای: متن + تخته ضرباهنگ"
                      : "Split View: Script + Beat Board",
                  shortcut: "Ctrl+Alt+S",
                  checked: props.splitPaneMode === "beat_board",
                  onSelect: () => props.onSetSplitPaneMode?.("beat_board"),
                },
                {
                  kind: "item" as const,
                  id: "split-index-cards",
                  label:
                    locale === "fa"
                      ? "دوپنجره‌ای: متن + کارت‌های صحنه"
                      : "Split View: Script + Index Cards",
                  checked: props.splitPaneMode === "index_cards",
                  onSelect: () => props.onSetSplitPaneMode?.("index_cards"),
                },
              ]
            : []),
          ...(props.onToggleTypewriterScroll
            ? [
                {
                  kind: "item" as const,
                  id: "toggle-typewriter",
                  label: locale === "fa" ? "اسکرول تایپ‌رایتر" : "Typewriter Scroll",
                  checked: Boolean(props.typewriterScroll),
                  onSelect: props.onToggleTypewriterScroll,
                },
              ]
            : []),
          ...(props.onOpenCommandPalette
            ? [
                {
                  kind: "item" as const,
                  id: "open-palette",
                  label: locale === "fa" ? "پالت دستورها" : "Command Palette",
                  shortcut: "Ctrl+K",
                  onSelect: props.onOpenCommandPalette,
                },
              ]
            : []),
          {
            kind: "item",
            id: "toggle-zwnj",
            label: t.zwnjDots,
            checked: props.showZwnjDots,
            onSelect: props.onToggleZwnjDots,
          },
          { kind: "separator", id: "sep-view-2" },
          {
            kind: "item",
            id: "zoom-in",
            label: t.zoomIn,
            shortcut: "Ctrl+=",
            onSelect: () => props.onZoomChange(Math.min(150, props.zoomPercent + 15)),
          },
          {
            kind: "item",
            id: "zoom-out",
            label: t.zoomOut,
            shortcut: "Ctrl+-",
            onSelect: () => props.onZoomChange(Math.max(75, props.zoomPercent - 15)),
          },
          {
            kind: "item",
            id: "zoom-reset",
            label: `${t.zoomReset} (${formatNumber(props.zoomPercent, locale)}%)`,
            shortcut: "Ctrl+0",
            checked: props.zoomPercent === 100,
            onSelect: () => props.onZoomChange(100),
          },
          { kind: "separator", id: "sep-view-3" },
          {
            kind: "item",
            id: "theme-toggle",
            label: `${t.themeLabel}: ${props.theme === "light" ? t.themeLight : t.themeDark}`,
            onSelect: props.onToggleTheme,
          },
          {
            kind: "item",
            id: "locale-fa",
            label: "فارسی",
            checked: props.locale === "fa",
            onSelect: () => props.onChangeLocale("fa"),
          },
          {
            kind: "item",
            id: "locale-en",
            label: "English",
            checked: props.locale === "en",
            onSelect: () => props.onChangeLocale("en"),
          },
        ],
      },
      {
        id: "insert",
        label: t.menuInsert,
        entries: [
          {
            kind: "item",
            id: "ins-scene",
            label: t.insertScene,
            onSelect: () => props.onInsertBlock("scene_heading"),
          },
          {
            kind: "item",
            id: "ins-act",
            label: t.insertAct,
            onSelect: () => props.onInsertBlock("act_heading"),
          },
          {
            kind: "item",
            id: "ins-action",
            label: t.insertAction,
            onSelect: () => props.onInsertBlock("action"),
          },
          {
            kind: "item",
            id: "ins-character",
            label: t.insertCharacter,
            onSelect: () => props.onInsertBlock("character"),
          },
          {
            kind: "item",
            id: "ins-dialogue",
            label: t.insertDialogue,
            onSelect: () => props.onInsertBlock("dialogue"),
          },
          {
            kind: "item",
            id: "ins-paren",
            label: t.insertParenthetical,
            onSelect: () => props.onInsertBlock("parenthetical"),
          },
          {
            kind: "item",
            id: "ins-stage",
            label: t.insertStageDirection,
            onSelect: () => props.onInsertBlock("stage_direction"),
          },
          {
            kind: "item",
            id: "ins-transition",
            label: t.insertTransition,
            onSelect: () => props.onInsertBlock("transition"),
          },
          {
            kind: "item",
            id: "ins-shot",
            label: t.insertShot,
            onSelect: () => props.onInsertBlock("shot"),
          },
          {
            kind: "item",
            id: "ins-ghost-beat",
            label:
              locale === "fa"
                ? "خط ضرباهنگ (غیرچاپی)"
                : "Beat Line (Non-Printing)",
            onSelect: () => props.onInsertBlock("ghost_beat"),
          },
          { kind: "separator", id: "sep-ins-1" },
          {
            kind: "item",
            id: "ins-dual",
            label: t.insertDualDialogue,
            shortcut: "Ctrl+D",
            onSelect: props.onToggleDualDialogue,
          },
        ],
      },
      {
        id: "format",
        label: t.menuFormat,
        entries: [
          {
            kind: "item",
            id: "mark-bold",
            label: t.bold,
            shortcut: "Ctrl+B",
            onSelect: () => props.onToggleMark("bold"),
          },
          {
            kind: "item",
            id: "mark-italic",
            label: t.italic,
            shortcut: "Ctrl+I",
            onSelect: () => props.onToggleMark("italic"),
          },
          {
            kind: "item",
            id: "mark-underline",
            label: t.underline,
            shortcut: "Ctrl+U",
            onSelect: () => props.onToggleMark("underline"),
          },
          {
            kind: "item",
            id: "mark-highlight",
            label: t.highlight,
            shortcut: "Ctrl+Shift+M",
            onSelect: () => props.onToggleMark("highlight"),
          },
          {
            kind: "item",
            id: "mark-paren",
            label: t.inlineParenthetical,
            onSelect: () => props.onToggleMark("inline_parenthetical"),
          },
          { kind: "separator", id: "sep-fmt-1" },
          {
            kind: "item",
            id: "dir-auto",
            label: `${t.blockDirection}: ${t.dirAuto}`,
            onSelect: () => props.onSetBlockDir("auto"),
          },
          {
            kind: "item",
            id: "dir-rtl",
            label: `${t.blockDirection}: ${t.dirRtl}`,
            shortcut: "Ctrl+Shift+R",
            onSelect: () => props.onSetBlockDir("rtl"),
          },
          {
            kind: "item",
            id: "dir-ltr",
            label: `${t.blockDirection}: ${t.dirLtr}`,
            shortcut: "Ctrl+Shift+L",
            onSelect: () => props.onSetBlockDir("ltr"),
          },
          { kind: "separator", id: "sep-fmt-2" },
          ...(
            [
              "scene_heading",
              "action",
              "character",
              "dialogue",
              "parenthetical",
              "transition",
            ] as const
          ).map((el) => ({
            kind: "item" as const,
            id: `el-${el}`,
            label: elLabels[el],
            checked: props.activeElement === el,
            onSelect: () => props.onChangeElement(el),
          })),
          { kind: "separator", id: "sep-fmt-3" },
          ...props.templates.map((tpl) => ({
            kind: "item" as const,
            id: `tpl-${tpl.id}`,
            label: locale === "fa" ? tpl.name_fa : tpl.name_en,
            checked: props.activeTemplateId === tpl.id,
            onSelect: () => props.onApplyTemplate(tpl.id),
          })),
          { kind: "separator", id: "sep-fmt-4" },
          ...(props.onStoreAlternate
            ? [
                {
                  kind: "item" as const,
                  id: "fmt-store-alt",
                  label:
                    locale === "fa"
                      ? "ذخیره برداشت جایگزین (Alternate)"
                      : "Store Alternate Take",
                  shortcut: "Ctrl+Alt+A",
                  onSelect: props.onStoreAlternate,
                },
              ]
            : []),
          ...(props.onToggleBookmark
            ? [
                {
                  kind: "item" as const,
                  id: "fmt-bookmark",
                  label:
                    locale === "fa"
                      ? "نشانک‌گذاری / حذف نشانک بند"
                      : "Toggle Block Bookmark",
                  shortcut: "Ctrl+Alt+B",
                  onSelect: props.onToggleBookmark,
                },
              ]
            : []),
          ...(props.onSetBlockCheat
            ? [
                {
                  kind: "item" as const,
                  id: "fmt-cheat-tight",
                  label:
                    locale === "fa"
                      ? "فشرده‌سازی فاصله بند (Cheat -)"
                      : "Tighten Block Spacing (-)",
                  onSelect: () => props.onSetBlockCheat?.(-1),
                },
                {
                  kind: "item" as const,
                  id: "fmt-cheat-loose",
                  label:
                    locale === "fa"
                      ? "باز کردن فاصله بند (Cheat +)"
                      : "Loosen Block Spacing (+)",
                  onSelect: () => props.onSetBlockCheat?.(1),
                },
                {
                  kind: "item" as const,
                  id: "fmt-cheat-reset",
                  label:
                    locale === "fa"
                      ? "بازنشانی فاصله بند"
                      : "Reset Block Spacing",
                  onSelect: () => props.onSetBlockCheat?.(0),
                },
              ]
            : []),
          { kind: "separator", id: "sep-fmt-5" },
          {
            kind: "item",
            id: "fmt-settings",
            label: t.settingsTabStyles,
            onSelect: () => props.onOpenSettings("styles"),
          },
        ],
      },
      {
        id: "document",
        label: t.menuDocument,
        entries: [
          {
            kind: "item",
            id: "mode-screenplay",
            label: t.modeScreenplay,
            checked: props.mode === "screenplay",
            onSelect: () => props.onChangeMode("screenplay"),
          },
          {
            kind: "item",
            id: "mode-stage",
            label: t.modeStagePlay,
            checked: props.mode === "stage_play",
            onSelect: () => props.onChangeMode("stage_play"),
          },
          { kind: "separator", id: "sep-doc-1" },
          {
            kind: "item",
            id: "script-dir-rtl",
            label: `${t.scriptDirection}: ${t.dirRtl}`,
            checked: props.scriptDir === "rtl",
            onSelect: () => props.onChangeScriptDir("rtl"),
          },
          {
            kind: "item",
            id: "script-dir-ltr",
            label: `${t.scriptDirection}: ${t.dirLtr}`,
            checked: props.scriptDir === "ltr",
            onSelect: () => props.onChangeScriptDir("ltr"),
          },
          { kind: "separator", id: "sep-doc-2" },
          {
            kind: "item",
            id: "paper-a4",
            label: `${t.paperSize}: ${t.paperA4}`,
            checked: props.paperSize === "a4",
            onSelect: () => props.onChangePaper("a4"),
          },
          {
            kind: "item",
            id: "paper-letter",
            label: `${t.paperSize}: ${t.paperLetter}`,
            checked: props.paperSize === "letter",
            onSelect: () => props.onChangePaper("letter"),
          },
          { kind: "separator", id: "sep-doc-3" },
          {
            kind: "item",
            id: "doc-title-page",
            label: t.castListTitlePage,
            onSelect: props.onOpenTitlePage,
          },
          {
            kind: "item",
            id: "doc-page-setup",
            label: t.settingsTabPage,
            onSelect: () => props.onOpenSettings("page"),
          },
          ...(props.onToggleSceneLock || props.onToggleOmitActiveScene
            ? [{ kind: "separator" as const, id: "sep-doc-4" }]
            : []),
          ...(props.onToggleSceneLock
            ? [
                {
                  kind: "item" as const,
                  id: "doc-lock-scenes",
                  label: locale === "fa" ? "قفل شماره صحنه‌ها" : "Lock Scene Numbers",
                  checked: Boolean(props.scenesLocked),
                  onSelect: props.onToggleSceneLock,
                },
              ]
            : []),
          ...(props.onToggleOmitActiveScene
            ? [
                {
                  kind: "item" as const,
                  id: "doc-omit-scene",
                  label:
                    locale === "fa"
                      ? "حذف / بازگردانی صحنه فعال"
                      : "Omit / Restore Active Scene",
                  onSelect: props.onToggleOmitActiveScene,
                },
              ]
            : []),
        ],
      },
      {
        id: "tools",
        label: t.menuTools,
        entries: [
          {
            kind: "item",
            id: "tools-smarttype",
            label: t.smartTypeTitle,
            onSelect: props.onOpenSmartType,
          },
          {
            kind: "item",
            id: "tools-analytics",
            label: t.analytics,
            onSelect: props.onOpenAnalytics,
          },
          {
            kind: "item",
            id: "tools-hygiene",
            label: t.runHygiene,
            onSelect: props.onRunHygiene,
          },
          ...(props.onOpenDialogueTuner ||
          props.onToggleTagMode ||
          props.onOpenBreakdownReport ||
          props.onOpenFormatAssistant
            ? [{ kind: "separator" as const, id: "sep-tools-studio" }]
            : []),
          ...(props.onOpenDialogueTuner
            ? [
                {
                  kind: "item" as const,
                  id: "tools-dialogue-tuner",
                  label: locale === "fa" ? "تنظیم‌کننده لحن دیالوگ" : "Dialogue Tuner",
                  onSelect: props.onOpenDialogueTuner,
                },
              ]
            : []),
          ...(props.onToggleTagMode
            ? [
                {
                  kind: "item" as const,
                  id: "tools-tag-mode",
                  label:
                    locale === "fa"
                      ? "حالت برچسب‌گذاری تولید"
                      : "Production Tag Mode",
                  checked: Boolean(props.tagModeActive),
                  onSelect: props.onToggleTagMode,
                },
              ]
            : []),
          ...(props.onOpenBreakdownReport
            ? [
                {
                  kind: "item" as const,
                  id: "tools-breakdown",
                  label:
                    locale === "fa"
                      ? "گزارش تفکیک تولید (Breakdown)"
                      : "Production Breakdown Report",
                  onSelect: props.onOpenBreakdownReport,
                },
              ]
            : []),
          ...(props.onOpenFormatAssistant
            ? [
                {
                  kind: "item" as const,
                  id: "tools-format-assistant",
                  label:
                    locale === "fa"
                      ? "دستیار قالب‌بندی خودکار"
                      : "Format Assistant",
                  shortcut: "Ctrl+Alt+F",
                  onSelect: props.onOpenFormatAssistant,
                },
              ]
            : []),
          { kind: "separator", id: "sep-tools-1" },
          {
            kind: "item",
            id: "tools-shortcuts-remap",
            label: locale === "fa" ? "سفارشی‌سازی میان‌برها" : "Remap Shortcuts",
            onSelect: () => props.onOpenSettings("shortcuts"),
          },
          {
            kind: "item",
            id: "tools-autosave",
            label: locale === "fa" ? "ذخیره خودکار و پشتیبان‌ها" : "Autosave & Backups",
            onSelect: () => props.onOpenSettings("autosave"),
          },
          {
            kind: "item",
            id: "tools-settings",
            label: t.settingsTitle,
            shortcut: "Ctrl+,",
            onSelect: () => props.onOpenSettings("writing"),
          },
        ],
      },
      {
        id: "help",
        label: t.menuHelp,
        entries: [
          ...(props.onOpenTutorial
            ? [
                {
                  kind: "item" as const,
                  id: "help-tutorial",
                  label:
                    locale === "fa"
                      ? "راهنمای تعاملی (تور آشنایی)"
                      : "Interactive Tutorial",
                  onSelect: props.onOpenTutorial,
                },
                { kind: "separator" as const, id: "sep-help-1" },
              ]
            : []),
          {
            kind: "item",
            id: "help-shortcuts",
            label: t.shortcutsTitle,
            shortcut: "F1",
            onSelect: props.onOpenShortcuts,
          },
          {
            kind: "item",
            id: "help-about",
            label: t.aboutTitle,
            onSelect: () => (props.onOpenAbout ? props.onOpenAbout() : props.onOpenShortcuts()),
          },
        ],
      },
    ],
    [t, elLabels, locale, props]
  );

  useEffect(() => {
    if (!openMenu && !langMenuOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpenMenu(null);
        setLangMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        const currentIdx = openMenu ? menus.findIndex((m) => m.id === openMenu) : -1;
        setOpenMenu(null);
        setLangMenuOpen(false);
        if (currentIdx >= 0) triggerRefs.current[currentIdx]?.focus();
      }
    };
    window.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [openMenu, langMenuOpen, menus]);

  const focusFirstMenuItem = () => {
    window.requestAnimationFrame(() => {
      const first = menuListRef.current?.querySelector<HTMLButtonElement>('[role="menuitem"]');
      first?.focus();
    });
  };

  const stepMenu = (currentIdx: number, delta: 1 | -1, keepOpen: boolean) => {
    const nextIdx = (currentIdx + delta + menus.length) % menus.length;
    setFocusedTopIdx(nextIdx);
    if (keepOpen) {
      setOpenMenu(menus[nextIdx].id);
      focusFirstMenuItem();
    } else {
      triggerRefs.current[nextIdx]?.focus();
    }
  };

  const handleTriggerKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>, idx: number) => {
    const logicalKey = mirrorHorizontalInRTL(e.key, dir);
    if (logicalKey === "ArrowRight") {
      e.preventDefault();
      stepMenu(idx, 1, openMenu !== null);
    } else if (logicalKey === "ArrowLeft") {
      e.preventDefault();
      stepMenu(idx, -1, openMenu !== null);
    } else if (e.key === "ArrowDown" || e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      setFocusedTopIdx(idx);
      setOpenMenu(menus[idx].id);
      focusFirstMenuItem();
    } else if (e.key === "Escape" && openMenu) {
      e.preventDefault();
      setOpenMenu(null);
    }
  };

  const handleDropdownKeyDown = (e: React.KeyboardEvent<HTMLDivElement>, menuIdx: number) => {
    const logicalKey = mirrorHorizontalInRTL(e.key, dir);
    if (logicalKey === "ArrowRight") {
      e.preventDefault();
      stepMenu(menuIdx, 1, true);
      return;
    }
    if (logicalKey === "ArrowLeft") {
      e.preventDefault();
      stepMenu(menuIdx, -1, true);
      return;
    }
    const items = Array.from(
      e.currentTarget.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')
    );
    if (items.length === 0) return;
    const activeIdx = items.indexOf(document.activeElement as HTMLButtonElement);

    if (e.key === "ArrowDown") {
      e.preventDefault();
      items[(activeIdx + 1) % items.length]?.focus();
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      items[(activeIdx - 1 + items.length) % items.length]?.focus();
    } else if (e.key === "Home") {
      e.preventDefault();
      items[0]?.focus();
    } else if (e.key === "End") {
      e.preventDefault();
      items[items.length - 1]?.focus();
    } else if (e.key === "Escape") {
      e.preventDefault();
      setOpenMenu(null);
      triggerRefs.current[menuIdx]?.focus();
    }
  };

  return (
    <div ref={rootRef} className="top-menu-bar" data-tour="menu-bar" dir={dir} lang={locale}>
      <div className="menu-bar-menus">
        <span className="brand-mark">{t.appName}</span>
        <span className="toolbar-divider" aria-hidden="true" />
        <nav
          className="menu-bar-menus"
          role="menubar"
          aria-label={t.menuBarLabel}
        >
          {menus.map((menu, idx) => {
            const isOpen = openMenu === menu.id;
            return (
              <div key={menu.id} className="menu-bar-item">
                <button
                  ref={(el) => {
                    triggerRefs.current[idx] = el;
                  }}
                  type="button"
                  role="menuitem"
                  aria-haspopup="menu"
                  aria-expanded={isOpen}
                  tabIndex={focusedTopIdx === idx ? 0 : -1}
                  className={isOpen ? "menu-trigger menu-trigger--open" : "menu-trigger"}
                  onClick={() => {
                    setFocusedTopIdx(idx);
                    setLangMenuOpen(false);
                    setOpenMenu((prev) => (prev === menu.id ? null : menu.id));
                  }}
                  onMouseEnter={() => {
                    if (openMenu !== null && openMenu !== menu.id) {
                      setFocusedTopIdx(idx);
                      setOpenMenu(menu.id);
                    }
                  }}
                  onKeyDown={(e) => handleTriggerKeyDown(e, idx)}
                >
                  {menu.label}
                </button>

                {isOpen && (
                  <div
                    ref={menuListRef}
                    role="menu"
                    aria-label={menu.label}
                    className="menu-dropdown"
                    onKeyDown={(e) => handleDropdownKeyDown(e, idx)}
                  >
                    {menu.entries.map((entry) => {
                      if (entry.kind === "separator") {
                        return <div key={entry.id} role="separator" className="menu-separator" />;
                      }
                      return (
                        <button
                          key={entry.id}
                          type="button"
                          role="menuitem"
                          tabIndex={-1}
                          className="menu-dropdown-item"
                          onClick={() => {
                            setOpenMenu(null);
                            entry.onSelect();
                          }}
                        >
                          <span className="menu-item-check" aria-hidden="true">
                            {entry.checked ? <Check size={14} /> : null}
                          </span>
                          <span className="menu-item-label">{entry.label}</span>
                          {entry.shortcut && (
                            <kbd dir="ltr" className="menu-shortcut">
                              {entry.shortcut}
                            </kbd>
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </nav>
      </div>

      <div className="menu-bar-utilities">
        {props.onOpenTutorial && (
          <button
            type="button"
            className="tool-btn"
            aria-label={locale === "fa" ? "راهنمای تعاملی" : "Interactive Tour"}
            title={
              locale === "fa"
                ? "شروع راهنمای تعاملی بخش‌های برنامه"
                : "Start interactive feature tour"
            }
            onClick={props.onOpenTutorial}
          >
            <GraduationCap size={14} aria-hidden="true" />
            <span>{locale === "fa" ? "راهنما" : "Tour"}</span>
          </button>
        )}

        <button
          type="button"
          className="tool-btn tool-btn--icon"
          aria-label={t.settingsTitle}
          title={`${t.settingsTitle} (Ctrl+,)`}
          onClick={() => props.onOpenSettings("styles")}
        >
          <Settings size={14} aria-hidden="true" />
        </button>

        <button
          type="button"
          className="tool-btn tool-btn--icon"
          aria-label={props.theme === "light" ? t.themeDark : t.themeLight}
          title={props.theme === "light" ? t.themeDark : t.themeLight}
          onClick={props.onToggleTheme}
        >
          {props.theme === "light" ? (
            <Moon size={14} aria-hidden="true" />
          ) : (
            <Sun size={14} aria-hidden="true" />
          )}
        </button>

        <div className="menu-anchor" data-menu-anchor="lang">
          <button
            type="button"
            className="tool-btn"
            aria-haspopup="listbox"
            aria-expanded={langMenuOpen}
            aria-label={`${t.languageLabel}: ${locale === "fa" ? "فارسی" : "English"}`}
            onClick={() => {
              setOpenMenu(null);
              setLangMenuOpen((o) => !o);
            }}
          >
            <Globe size={14} aria-hidden="true" />
            <span>{locale === "fa" ? "فارسی" : "English"}</span>
          </button>
          {langMenuOpen && (
            <ul
              className="dropdown-menu dropdown-menu--end"
              role="listbox"
              aria-label={t.languageLabel}
            >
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
    </div>
  );
}
