import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { X } from "lucide-react";
import { ipc } from "./ipc/client";
import {
  DEFAULT_APP_SETTINGS,
  matchesShortcut,
  sanitizeAppSettings,
} from "./ipc/persianLocal";
import {
  DEFAULT_CONTINUATION_CONFIG,
  getActiveTagCategories,
} from "./ipc/studioTools";
import type {
  AppSettings,
  BlockDirection,
  InlineMark,
  PaperSize,
  SplitPaneMode,
} from "./ipc/types";
import type { Locale, ThemeMode, ViewMode } from "./i18n/messages";
import { MESSAGES } from "./i18n/messages";
import { useProjectSession } from "./hooks/useProjectSession";
import { ScriptEditor, type ScriptEditorHandle } from "./editor/ScriptEditor";
import { TopMenuBar, type SettingsTabKey } from "./components/TopMenuBar";
import { TopToolbar } from "./components/TopToolbar";
import { SceneNavigator } from "./components/SceneNavigator";
import { StoryMapBar } from "./components/StoryMapBar";
import { FindReplaceBar } from "./components/FindReplaceBar";
import { StatusBar } from "./components/StatusBar";
import { CommandPalette, type PaletteCommandItem } from "./components/CommandPalette";
import { StudioInspector, type InspectorTab } from "./components/StudioInspector";
import { InteractiveTutorial } from "./components/InteractiveTutorial";
import {
  clampStepIndex,
  loadTutorialProgress,
  saveTutorialProgress,
  TUTORIAL_STEPS,
  type TutorialTryActionId,
  type TutorialWorkspaceSetup,
} from "./tutorial/tutorialSteps";

const IndexCardsView = lazy(() =>
  import("./components/IndexCardsView").then((m) => ({ default: m.IndexCardsView }))
);
const BeatBoardView = lazy(() =>
  import("./components/BeatBoardView").then((m) => ({ default: m.BeatBoardView }))
);
const AnalyticsModal = lazy(() =>
  import("./components/AnalyticsModal").then((m) => ({ default: m.AnalyticsModal }))
);
const TitlePageModal = lazy(() =>
  import("./components/TitlePageModal").then((m) => ({ default: m.TitlePageModal }))
);
const ExportModal = lazy(() =>
  import("./components/ExportModal").then((m) => ({ default: m.ExportModal }))
);
const SnapshotsModal = lazy(() =>
  import("./components/SnapshotsModal").then((m) => ({ default: m.SnapshotsModal }))
);
const SettingsModal = lazy(() =>
  import("./components/SettingsModal").then((m) => ({ default: m.SettingsModal }))
);
const SmartTypeModal = lazy(() =>
  import("./components/SmartTypeModal").then((m) => ({ default: m.SmartTypeModal }))
);
const ShortcutsModal = lazy(() =>
  import("./components/ShortcutsModal").then((m) => ({ default: m.ShortcutsModal }))
);
const DialogueTunerDrawer = lazy(() =>
  import("./components/DialogueTunerDrawer").then((m) => ({
    default: m.DialogueTunerDrawer,
  }))
);
const BreakdownReportModal = lazy(() =>
  import("./components/BreakdownReportModal").then((m) => ({
    default: m.BreakdownReportModal,
  }))
);
const FormatAssistantModal = lazy(() =>
  import("./components/FormatAssistantModal").then((m) => ({
    default: m.FormatAssistantModal,
  }))
);

export function App() {
  const [appSettings, setAppSettings] = useState<AppSettings>(() =>
    sanitizeAppSettings(DEFAULT_APP_SETTINGS)
  );
  const [viewMode, setViewMode] = useState<ViewMode>("paginated");
  const [navigatorOpen, setNavigatorOpen] = useState(() =>
    typeof window !== "undefined" ? window.innerWidth >= 840 : true
  );
  const [isDesktopWide, setIsDesktopWide] = useState(() =>
    typeof window !== "undefined" ? window.innerWidth >= 1024 : true
  );
  const [inspectorOpen, setInspectorOpen] = useState(false);
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>("notes");
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [highlightedCharacter, setHighlightedCharacter] = useState<string | null>(null);
  const [activeBlockId, setActiveBlockId] = useState<string | null>(null);

  const [tagModeActive, setTagModeActive] = useState(false);
  const [breakdownOpen, setBreakdownOpen] = useState(false);
  const [formatAssistantOpen, setFormatAssistantOpen] = useState(false);
  const [tunerOpen, setTunerOpen] = useState(false);
  const [tunerCharacter, setTunerCharacter] = useState<string | null>(null);

  const [findOpen, setFindOpen] = useState(false);
  const [analyticsOpen, setAnalyticsOpen] = useState(false);
  const [titlePageOpen, setTitlePageOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [snapshotsOpen, setSnapshotsOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsTab, setSettingsTab] = useState<SettingsTabKey>("styles");
  const [smartTypeOpen, setSmartTypeOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [tutorialOpen, setTutorialOpen] = useState(false);
  const [tutorialStepIndex, setTutorialStepIndex] = useState(() =>
    loadTutorialProgress().lastStepIndex
  );
  const [tutorialCompletedIds, setTutorialCompletedIds] = useState<string[]>(
    () => loadTutorialProgress().completedStepIds
  );
  const [activeMarks, setActiveMarks] = useState<InlineMark[]>([]);
  const [, setActiveBlockDir] = useState<BlockDirection | null>(null);

  const editorRef = useRef<ScriptEditorHandle | null>(null);
  const navToggleRef = useRef<HTMLButtonElement | null>(null);
  const splitContainerRef = useRef<HTMLDivElement | null>(null);
  const savedTourWorkspaceRef = useRef<TutorialWorkspaceSetup | null>(null);

  const locale: Locale = appSettings.locale;
  const theme: ThemeMode = appSettings.theme;
  const showZwnjDots = appSettings.show_zwnj_dots;
  const autoZwnjEnabled = appSettings.auto_zwnj_enabled;
  const normalizeEnabled = appSettings.normalize_enabled;
  const zoomPercent = appSettings.zoom_percent;
  const typewriterScroll = appSettings.typewriter_scroll;
  const storyMapOpen = appSettings.story_map_open;
  const splitPaneMode = appSettings.split_pane_mode;
  const splitRatio = appSettings.split_ratio;

  useEffect(() => {
    const onResize = () => setIsDesktopWide(window.innerWidth >= 1024);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  const dir: "rtl" | "ltr" = locale === "fa" ? "rtl" : "ltr";
  const t = MESSAGES[locale];

  // Hydrate persistent AppSettings from Rust/Tauri or localStorage backend
  useEffect(() => {
    let mounted = true;
    void ipc
      .getAppSettings()
      .then((loaded) => {
        if (mounted) setAppSettings(sanitizeAppSettings(loaded));
      })
      .catch(() => {
        // Keep defaults on error
      });
    return () => {
      mounted = false;
    };
  }, []);

  const updateAppSettings = useCallback((patch: Partial<AppSettings>) => {
    setAppSettings((prev) => {
      const next = sanitizeAppSettings({
        ...prev,
        ...patch,
        zwnj_lexicon: patch.zwnj_lexicon ?? prev.zwnj_lexicon,
        autosave: patch.autosave ?? prev.autosave,
        keybindings: patch.keybindings ?? prev.keybindings,
      });
      void ipc.updateAppSettings(next).catch(() => {});
      return next;
    });
  }, []);

  const resetAppSettings = useCallback(() => {
    void ipc
      .resetAppSettings()
      .then((fresh) => setAppSettings(sanitizeAppSettings(fresh)))
      .catch(() => setAppSettings(sanitizeAppSettings(DEFAULT_APP_SETTINGS)));
  }, []);

  const onResetViewMode = useCallback(() => setViewMode("paginated"), []);
  const onToggleNavigator = useCallback(() => setNavigatorOpen((o) => !o), []);
  const onToggleInspector = useCallback(() => {
    setInspectorOpen((o) => {
      const next = !o;
      if (next && typeof window !== "undefined" && window.innerWidth < 1680) {
        setTunerOpen(false);
      }
      return next;
    });
  }, []);

  const {
    loading,
    errorMsg,
    setErrorMsg,
    recoveryInfo,
    handleRestoreRecovery,
    handleDiscardRecovery,
    doc,
    docVersion,
    pagination,
    preset,
    templates,
    activeTemplate,
    fonts,
    analytics,
    analyticsLoading,
    analyticsError,
    activeElement,
    setActiveElement,
    saveStatus,
    toastMsg,
    showToast,
    refreshAnalytics,
    loadInitialState,
    flushSave,
    handleBlocksChange,
    handleMetaChange,
    handleChangeScriptDir,
    handleApplyTemplateById,
    handleApplyTemplateDefinition,
    handleSaveCustomTemplate,
    handleDeleteCustomTemplate,
    handleUpdateCustomSmartType,
    handleNewProject,
    handleOpenProject,
    handleQuickPdfExport,
    handleRunHygiene,
    handleReorderScenes,
    handleAddFirstScene,
    handleAddSceneCard,
    handleUpdateSceneCard,
    handleSaveBeats,
    handleSendBeatToScene,
    handleSaveTitlePage,
    handleSyncWatermark,
    handleRestoreSnapshotState,
    handleImportState,
    handleUpdateNotes,
    handleUpdateRevisions,
    handleClearRevisionMarks,
    handleToggleSceneLock,
    handleToggleOmitScene,
    handleStoreAlternate,
    handleCycleAlternate,
    handleRemoveAlternate,
    handleSetBlockCheat,
    handleToggleBookmark,
    handleUpdateBlockText,
    handleAddTag,
    handleTagAllOccurrences,
    handleRemoveTag,
    handleUpdateContinuationConfig,
    handleApplyFormatFix,
    handleApplyAllFormatFixes,
  } = useProjectSession({
    t,
    autosavePolicy: appSettings.autosave,
    onResetViewMode,
    onToggleNavigator,
  });

  // Sync document root attributes for UI chrome RTL/LTR & Snap Theme.
  useEffect(() => {
    document.documentElement.lang = locale;
    document.documentElement.dir = dir;
  }, [locale, dir]);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  const openInspectorAt = useCallback((tab: InspectorTab) => {
    if (typeof window !== "undefined" && window.innerWidth < 1680) {
      setTunerOpen(false);
    }
    setInspectorTab(tab);
    setInspectorOpen(true);
  }, []);

  const handleToggleStoryMap = useCallback(() => {
    updateAppSettings({ story_map_open: !storyMapOpen });
  }, [storyMapOpen, updateAppSettings]);

  const handleSetSplitPaneMode = useCallback(
    (nextMode: SplitPaneMode) => {
      if (nextMode !== "none") {
        setViewMode((prev) => (prev === "focus" ? "focus" : "paginated"));
      }
      updateAppSettings({ split_pane_mode: nextMode });
    },
    [updateAppSettings]
  );

  const handleCycleSplitPane = useCallback(() => {
    const next: SplitPaneMode =
      splitPaneMode === "none"
        ? "beat_board"
        : splitPaneMode === "beat_board"
        ? "index_cards"
        : "none";
    handleSetSplitPaneMode(next);
  }, [handleSetSplitPaneMode, splitPaneMode]);

  const handleOpenDialogueTuner = useCallback(
    (charName?: string) => {
      if (charName) {
        setTunerCharacter(charName);
      } else if (!tunerCharacter && analytics?.characters[0]?.name) {
        setTunerCharacter(analytics.characters[0].name);
      }
      if (typeof window !== "undefined" && window.innerWidth < 1680) {
        setInspectorOpen(false);
      }
      setTunerOpen(true);
    },
    [analytics, tunerCharacter]
  );

  const handleSplitResizeStart = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const container = splitContainerRef.current;
      if (!container) return;
      e.preventDefault();
      const rect = container.getBoundingClientRect();
      if (rect.width <= 0) return;

      const onMove = (ev: PointerEvent) => {
        const raw =
          dir === "rtl"
            ? ((rect.right - ev.clientX) / rect.width) * 100
            : ((ev.clientX - rect.left) / rect.width) * 100;
        const clamped = Math.round(Math.max(32, Math.min(68, raw)));
        updateAppSettings({ split_ratio: clamped });
      };
      const onUp = () => {
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
      };
      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
    },
    [dir, updateAppSettings]
  );

  // Global shortcuts driven by persistent remappable keybindings
  useEffect(() => {
    const kb = appSettings.keybindings;
    const onKeyDown = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      if (matchesShortcut(e, kb.commandPalette)) {
        e.preventDefault();
        setCommandPaletteOpen((o) => !o);
      } else if (matchesShortcut(e, kb.toggleInspector)) {
        e.preventDefault();
        setInspectorOpen((o) => !o);
      } else if (matchesShortcut(e, kb.toggleTypewriter)) {
        e.preventDefault();
        updateAppSettings({ typewriter_scroll: !typewriterScroll });
      } else if (matchesShortcut(e, kb.storeAlternate)) {
        e.preventDefault();
        handleStoreAlternate(activeBlockId);
        showToast(
          locale === "fa"
            ? "متن جایگزین ذخیره شد."
            : "Alternate take stored."
        );
      } else if (matchesShortcut(e, kb.toggleBookmark)) {
        e.preventDefault();
        handleToggleBookmark(activeBlockId);
      } else if (matchesShortcut(e, kb.toggleSplitPane)) {
        e.preventDefault();
        handleCycleSplitPane();
      } else if (matchesShortcut(e, kb.toggleStoryMap)) {
        e.preventDefault();
        handleToggleStoryMap();
      } else if (matchesShortcut(e, kb.openFormatAssistant)) {
        e.preventDefault();
        setFormatAssistantOpen(true);
      } else if (mod && !e.altKey && (e.key === "\\" || e.code === "Backslash")) {
        e.preventDefault();
        onToggleNavigator();
      } else if (matchesShortcut(e, kb.addNote)) {
        e.preventDefault();
        openInspectorAt("notes");
      } else if (
        matchesShortcut(e, kb.findReplace) ||
        (mod && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "h")
      ) {
        e.preventDefault();
        setFindOpen(true);
      } else if (matchesShortcut(e, kb.openSettings) || (mod && !e.altKey && e.key === ",")) {
        e.preventDefault();
        setSettingsTab("styles");
        setSettingsOpen(true);
      } else if (e.key === "F1") {
        e.preventDefault();
        setShortcutsOpen(true);
      } else if (matchesShortcut(e, kb.quickPdf)) {
        e.preventDefault();
        void handleQuickPdfExport();
      } else if (matchesShortcut(e, kb.runHygiene)) {
        e.preventDefault();
        void handleRunHygiene();
      } else if (mod && !e.altKey && e.shiftKey && e.key.toLowerCase() === "e") {
        e.preventDefault();
        setExportOpen(true);
      } else if (e.altKey && !mod) {
        if (e.key === "1") {
          e.preventDefault();
          setViewMode("paginated");
        } else if (e.key === "2") {
          e.preventDefault();
          setViewMode("focus");
        } else if (e.key === "3") {
          e.preventDefault();
          setViewMode("index_cards");
        } else if (e.key === "4") {
          e.preventDefault();
          setViewMode("beat_board");
        }
      } else if (mod && !e.altKey && e.key === "0") {
        e.preventDefault();
        updateAppSettings({ zoom_percent: 100 });
      } else if (mod && !e.altKey && (e.key === "+" || e.key === "=")) {
        e.preventDefault();
        updateAppSettings({ zoom_percent: Math.min(150, zoomPercent + 15) });
      } else if (mod && !e.altKey && e.key === "-") {
        e.preventDefault();
        updateAppSettings({ zoom_percent: Math.max(75, zoomPercent - 15) });
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    activeBlockId,
    appSettings.keybindings,
    handleCycleSplitPane,
    handleQuickPdfExport,
    handleRunHygiene,
    handleStoreAlternate,
    handleToggleBookmark,
    handleToggleStoryMap,
    locale,
    onToggleNavigator,
    openInspectorAt,
    showToast,
    typewriterScroll,
    updateAppSettings,
    zoomPercent,
  ]);

  const handleToggleTheme = useCallback(() => {
    document.documentElement.classList.add("theme-switching");
    updateAppSettings({ theme: theme === "light" ? "dark" : "light" });
    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => {
        document.documentElement.classList.remove("theme-switching");
      });
    });
  }, [theme, updateAppSettings]);

  const handleJumpToBlock = useCallback((blockId: string) => {
    setViewMode((prev) => (prev === "focus" ? "focus" : "paginated"));
    window.requestAnimationFrame(() => {
      editorRef.current?.focusBlockById(blockId);
    });
  }, []);

  const handleCloseDrawer = useCallback((restoreFocus?: boolean) => {
    setNavigatorOpen(false);
    if (restoreFocus) {
      navToggleRef.current?.focus();
    }
  }, []);

  const openSettings = useCallback((tab: SettingsTabKey = "styles") => {
    setSettingsTab(tab);
    setSettingsOpen(true);
  }, []);

  const handleSelectionMetaChange = useCallback(
    (meta: { activeMarks: InlineMark[]; activeBlockDir: BlockDirection | null }) => {
      setActiveMarks(meta.activeMarks);
      setActiveBlockDir(meta.activeBlockDir);
    },
    []
  );

  const activeSceneOmitted = useMemo(() => {
    if (!doc) return false;
    const idx = activeBlockId ? doc.blocks.findIndex((b) => b.id === activeBlockId) : 0;
    for (let i = idx >= 0 ? idx : 0; i >= 0; i -= 1) {
      if (doc.blocks[i]?.kind === "scene_heading") {
        return Boolean(doc.blocks[i].omitted);
      }
    }
    return false;
  }, [activeBlockId, doc]);

  const restoreTourWorkspace = useCallback(() => {
    const saved = savedTourWorkspaceRef.current;
    savedTourWorkspaceRef.current = null;
    if (!saved) return;
    if (saved.viewMode) setViewMode(saved.viewMode);
    if (typeof saved.navigatorOpen === "boolean") setNavigatorOpen(saved.navigatorOpen);
    if (typeof saved.inspectorOpen === "boolean") setInspectorOpen(saved.inspectorOpen);
    if (saved.inspectorTab) setInspectorTab(saved.inspectorTab);
    if (typeof saved.tagModeActive === "boolean") setTagModeActive(saved.tagModeActive);
    const settingsPatch: Partial<AppSettings> = {};
    if (typeof saved.storyMapOpen === "boolean") {
      settingsPatch.story_map_open = saved.storyMapOpen;
    }
    if (saved.splitPaneMode) {
      settingsPatch.split_pane_mode = saved.splitPaneMode;
    }
    if (Object.keys(settingsPatch).length > 0) {
      updateAppSettings(settingsPatch);
    }
  }, [updateAppSettings]);

  const handleOpenTutorial = useCallback(
    (startIndex?: number) => {
      if (!savedTourWorkspaceRef.current) {
        savedTourWorkspaceRef.current = {
          viewMode,
          navigatorOpen,
          storyMapOpen,
          splitPaneMode,
          inspectorOpen,
          inspectorTab,
          tagModeActive,
        };
      }
      setCommandPaletteOpen(false);
      setSettingsOpen(false);
      setShortcutsOpen(false);
      setExportOpen(false);
      setFormatAssistantOpen(false);
      setAnalyticsOpen(false);

      const saved = loadTutorialProgress();
      const initialIdx =
        typeof startIndex === "number"
          ? clampStepIndex(startIndex)
          : saved.completed
          ? 0
          : clampStepIndex(saved.lastStepIndex);
      const firstId = TUTORIAL_STEPS[initialIdx]?.id;
      const nextCompleted = firstId
        ? Array.from(new Set([...saved.completedStepIds, firstId]))
        : saved.completedStepIds;
      setTutorialStepIndex(initialIdx);
      setTutorialCompletedIds(nextCompleted);
      saveTutorialProgress({
        completed: saved.completed,
        lastStepIndex: initialIdx,
        completedStepIds: nextCompleted,
      });
      setTutorialOpen(true);
    },
    [
      inspectorOpen,
      inspectorTab,
      navigatorOpen,
      splitPaneMode,
      storyMapOpen,
      tagModeActive,
      viewMode,
    ]
  );

  const handleTutorialStepChange = useCallback((nextIndex: number) => {
    const clamped = clampStepIndex(nextIndex);
    const stepId = TUTORIAL_STEPS[clamped]?.id;
    setTutorialStepIndex(clamped);
    setTutorialCompletedIds((prev) => {
      const merged = stepId ? Array.from(new Set([...prev, stepId])) : prev;
      const existing = loadTutorialProgress();
      saveTutorialProgress({
        completed: existing.completed,
        lastStepIndex: clamped,
        completedStepIds: merged,
      });
      return merged;
    });
  }, []);

  const handleTutorialWorkspaceSetup = useCallback(
    (setup: TutorialWorkspaceSetup) => {
      if (setup.viewMode) setViewMode(setup.viewMode);
      if (typeof setup.navigatorOpen === "boolean") setNavigatorOpen(setup.navigatorOpen);
      if (typeof setup.inspectorOpen === "boolean") setInspectorOpen(setup.inspectorOpen);
      if (setup.inspectorTab) setInspectorTab(setup.inspectorTab);
      if (typeof setup.tagModeActive === "boolean") setTagModeActive(setup.tagModeActive);
      const patch: Partial<AppSettings> = {};
      if (typeof setup.storyMapOpen === "boolean") patch.story_map_open = setup.storyMapOpen;
      if (setup.splitPaneMode) patch.split_pane_mode = setup.splitPaneMode;
      if (Object.keys(patch).length > 0) updateAppSettings(patch);
    },
    [updateAppSettings]
  );

  const handleCloseTutorial = useCallback(() => {
    setTutorialOpen(false);
    restoreTourWorkspace();
  }, [restoreTourWorkspace]);

  const handleCompleteTutorial = useCallback(() => {
    const allIds = TUTORIAL_STEPS.map((s) => s.id);
    setTutorialCompletedIds(allIds);
    saveTutorialProgress({
      completed: true,
      lastStepIndex: 0,
      completedStepIds: allIds,
    });
    setTutorialOpen(false);
    restoreTourWorkspace();
    showToast(
      locale === "fa"
        ? "راهنمای تعاملی با موفقیت کامل شد. هر زمان خواستید از منوی راهنما دوباره باز کنید."
        : "Interactive tour completed. Replay anytime from the Help menu."
    );
  }, [locale, restoreTourWorkspace, showToast]);

  const handleTutorialTryAction = useCallback(
    (actionId: TutorialTryActionId) => {
      if (actionId === "focus-editor") {
        setViewMode("paginated");
        const firstEditable = doc?.blocks.find(
          (b) => b.kind === "dialogue" || b.kind === "action"
        );
        if (firstEditable) {
          editorRef.current?.focusBlockById(firstEditable.id);
        }
      } else if (actionId === "open-beat-board") {
        setViewMode("beat_board");
      } else if (actionId === "toggle-story-map") {
        updateAppSettings({ story_map_open: true });
      } else if (actionId === "open-inspector-revisions") {
        setInspectorOpen(true);
        setInspectorTab("revisions");
      } else if (actionId === "open-format-assistant") {
        setTutorialOpen(false);
        restoreTourWorkspace();
        setFormatAssistantOpen(true);
      } else if (actionId === "open-command-palette") {
        setTutorialOpen(false);
        restoreTourWorkspace();
        setCommandPaletteOpen(true);
      } else if (actionId === "open-export") {
        setTutorialOpen(false);
        restoreTourWorkspace();
        setExportOpen(true);
      }
    },
    [doc, restoreTourWorkspace, updateAppSettings]
  );

  const paletteCommands = useMemo<PaletteCommandItem[]>(() => {
    const isFa = locale === "fa";
    const kb = appSettings.keybindings;
    return [
      {
        id: "cmd-inspector-notes",
        group: "command",
        label: isFa ? "باز کردن یادداشت‌های متن" : "Open Script Notes",
        shortcut: kb.addNote,
        keywords: "notes marginalia یادداشت",
        action: () => openInspectorAt("notes"),
      },
      {
        id: "cmd-inspector-cast",
        group: "command",
        label: isFa ? "فیلتر خوانش نقش (شخصیت‌ها)" : "Table-Read Cast Filter",
        keywords: "cast character filter شخصیت میزخوانی",
        action: () => openInspectorAt("cast"),
      },
      {
        id: "cmd-inspector-revisions",
        group: "command",
        label: isFa ? "حالت بازبینی و قفل صحنه‌ها" : "Revision Mode & Scene Locking",
        keywords: "revision change bar lock omit بازبینی قفل حذف",
        action: () => openInspectorAt("revisions"),
      },
      {
        id: "cmd-inspector-goals",
        group: "command",
        label: isFa ? "هدف روزانه و تایمر اسپرینت" : "Daily Word Goal & Sprint Timer",
        keywords: "goal sprint timer هدف تایمر",
        action: () => openInspectorAt("goals"),
      },
      {
        id: "cmd-typewriter",
        group: "command",
        label: isFa
          ? typewriterScroll
            ? "خاموش کردن حالت ماشین‌تحریر"
            : "روشن کردن حالت ماشین‌تحریر"
          : typewriterScroll
          ? "Disable Typewriter Scroll"
          : "Enable Typewriter Scroll",
        shortcut: kb.toggleTypewriter,
        keywords: "typewriter scroll center تایپ‌رایتر",
        action: () => updateAppSettings({ typewriter_scroll: !typewriterScroll }),
      },
      {
        id: "cmd-lock-scenes",
        group: "command",
        label: isFa ? "تغییر قفل شماره صحنه‌ها" : "Toggle Scene Number Locking",
        keywords: "lock scenes قفل صحنه",
        action: handleToggleSceneLock,
      },
      {
        id: "cmd-omit-scene",
        group: "command",
        label: isFa ? "حذف / بازگردانی صحنه فعال" : "Omit / Restore Active Scene",
        keywords: "omit scene حذف صحنه",
        action: () => handleToggleOmitScene(activeBlockId),
      },
      {
        id: "cmd-snapshots",
        group: "command",
        label: isFa ? "پشتیبان‌ها و مقایسه تغییرات (Redline)" : "Snapshots & Redline Diff",
        keywords: "snapshot diff compare redline پشتیبان مقایسه",
        action: () => setSnapshotsOpen(true),
      },
      {
        id: "cmd-hygiene",
        group: "command",
        label: t.runHygiene,
        shortcut: kb.runHygiene,
        keywords: "hygiene zwnj بهداشت نیم‌فاصله",
        action: () => void handleRunHygiene(),
      },
      {
        id: "cmd-export",
        group: "command",
        label: t.exportImport,
        shortcut: "Ctrl+Shift+E",
        keywords: "export import pdf docx fountain json خروجی وارد کردن",
        action: () => setExportOpen(true),
      },
      {
        id: "cmd-prefs-zwnj",
        group: "command",
        label: isFa ? "ویرایشگر واژه‌نامه نیم‌فاصله" : "Custom ZWNJ Lexicon Preferences",
        keywords: "zwnj lexicon settings نیم‌فاصله تنظیمات",
        action: () => openSettings("writing"),
      },
      {
        id: "cmd-prefs-shortcuts",
        group: "command",
        label: isFa ? "سفارشی‌سازی میان‌برهای کیبورد" : "Shortcut Remapper",
        keywords: "shortcuts keybindings میانبر",
        action: () => openSettings("shortcuts"),
      },
      {
        id: "cmd-story-map",
        group: "command",
        label: isFa
          ? storyMapOpen
            ? "پنهان کردن نقشه داستان"
            : "نمایش نقشه داستان"
          : storyMapOpen
          ? "Hide Story Map Bar"
          : "Show Story Map Bar",
        shortcut: kb.toggleStoryMap,
        keywords: "story map pacing strip نقشه داستان ریتم",
        action: handleToggleStoryMap,
      },
      {
        id: "cmd-split-beat",
        group: "command",
        label: isFa ? "نمای دوپنجره‌ای: متن + تخته ساختار داستان" : "Split View: Script + Beat Board",
        shortcut: kb.toggleSplitPane,
        keywords: "split screen beat board دوپنجره تخته ساختار داستان",
        action: () => handleSetSplitPaneMode("beat_board"),
      },
      {
        id: "cmd-split-cards",
        group: "command",
        label: isFa ? "نمای دوپنجره‌ای: متن + کارت‌های صحنه" : "Split View: Script + Index Cards",
        keywords: "split screen index cards دوپنجره کارت صحنه",
        action: () => handleSetSplitPaneMode("index_cards"),
      },
      {
        id: "cmd-split-off",
        group: "command",
        label: isFa ? "بستن نمای دوپنجره‌ای" : "Close Split View",
        keywords: "split off close بستن دوپنجره",
        action: () => handleSetSplitPaneMode("none"),
      },
      {
        id: "cmd-dialogue-tuner",
        group: "command",
        label: isFa ? "باز کردن بازبینی دیالوگ‌های شخصیت" : "Open Dialogue Tuner",
        keywords: "dialogue tuner character voice لحن دیالوگ شخصیت",
        action: () => handleOpenDialogueTuner(),
      },
      {
        id: "cmd-store-alt",
        group: "command",
        label: isFa ? "افزودن متن جایگزین" : "Store Alternate Take",
        shortcut: kb.storeAlternate,
        keywords: "alternate take version متن جایگزین",
        action: () => handleStoreAlternate(activeBlockId),
      },
      {
        id: "cmd-bookmark-toggle",
        group: "command",
        label: isFa ? "نشانک‌گذاری / حذف نشانک پاراگراف فعال" : "Toggle Bookmark on Active Block",
        shortcut: kb.toggleBookmark,
        keywords: "bookmark pin نشانک",
        action: () => handleToggleBookmark(activeBlockId),
      },
      {
        id: "cmd-insert-ghost-beat",
        group: "command",
        label: isFa ? "درج یادداشت خطی (در چاپ نمی‌آید)" : "Insert Non-Printing Beat Line",
        keywords: "ghost beat line non-printing یادداشت خطی غیرچاپی",
        action: () => editorRef.current?.insertBlockAfter("ghost_beat"),
      },
      {
        id: "cmd-tag-mode",
        group: "command",
        label: isFa
          ? tagModeActive
            ? "خاموش کردن حالت برچسب‌گذاری تولید"
            : "روشن کردن حالت برچسب‌گذاری تولید"
          : tagModeActive
          ? "Disable Production Tag Mode"
          : "Enable Production Tag Mode",
        keywords: "tag production props lighting sound برچسب تفکیک تولید",
        action: () => {
          setTagModeActive((v) => !v);
          openInspectorAt("tags");
        },
      },
      {
        id: "cmd-breakdown-report",
        group: "command",
        label: isFa ? "فهرست عوامل و لوازم صحنه" : "Production Breakdown Report",
        keywords: "breakdown report csv department تفکیک تولید گزارش",
        action: () => setBreakdownOpen(true),
      },
      {
        id: "cmd-format-assistant",
        group: "command",
        label: isFa ? "بازبینی خودکار ساختار" : "Format Assistant Linter",
        shortcut: kb.openFormatAssistant,
        keywords: "format assistant lint fix دستیار قالب خطایاب",
        action: () => setFormatAssistantOpen(true),
      },
      {
        id: "cmd-continuations",
        group: "command",
        label: isFa ? "تنظیم متن (ادامه) و (ادامه دارد)" : "Customize Continuation Labels",
        keywords: "continued more ادامه دارد صفحه",
        action: () => openSettings("page"),
      },
      {
        id: "cmd-view-paginated",
        group: "command",
        label: t.viewPaginated,
        shortcut: "Alt+1",
        action: () => setViewMode("paginated"),
      },
      {
        id: "cmd-view-focus",
        group: "command",
        label: t.viewFocus,
        shortcut: "Alt+2",
        action: () => setViewMode("focus"),
      },
      {
        id: "cmd-view-cards",
        group: "command",
        label: t.viewIndexCards,
        shortcut: "Alt+3",
        action: () => setViewMode("index_cards"),
      },
      {
        id: "cmd-view-beats",
        group: "command",
        label: t.viewBeatBoard,
        shortcut: "Alt+4",
        action: () => setViewMode("beat_board"),
      },
      {
        id: "cmd-interactive-tutorial",
        group: "command",
        label: isFa ? "شروع راهنمای تعاملی فارسی‌درفت" : "Start Interactive Tutorial",
        keywords: "tutorial tour guide onboarding help راهنما آموزش تور آشنایی",
        action: () => handleOpenTutorial(),
      },
    ];
  }, [
    activeBlockId,
    appSettings.keybindings,
    handleOpenDialogueTuner,
    handleOpenTutorial,
    handleRunHygiene,
    handleSetSplitPaneMode,
    handleStoreAlternate,
    handleToggleBookmark,
    handleToggleOmitScene,
    handleToggleSceneLock,
    handleToggleStoryMap,
    locale,
    openInspectorAt,
    openSettings,
    storyMapOpen,
    t.exportImport,
    t.runHygiene,
    t.viewBeatBoard,
    t.viewFocus,
    t.viewIndexCards,
    t.viewPaginated,
    tagModeActive,
    typewriterScroll,
    updateAppSettings,
  ]);

  if (loading || !doc || !preset) {
    return (
      <main className="loading-state" dir={dir} lang={locale}>
        <div className="skeleton-sheet" aria-hidden="true" />
        <span>{t.loadingTitle}</span>
      </main>
    );
  }

  const scriptDir = doc.script_direction ?? "rtl";
  const docNotes = doc.notes ?? [];
  const docTags = doc.tags ?? [];
  const activeTagCategories = getActiveTagCategories(doc);
  const docRevisions = doc.revisions ?? [];
  const docActiveRevisionId = doc.active_revision_id ?? null;
  const activeRevision = docRevisions.find((r) => r.id === docActiveRevisionId) ?? null;
  const castNames = (analytics?.characters ?? []).map((c) => c.name);
  const splitActive =
    (viewMode === "paginated" || viewMode === "focus") &&
    splitPaneMode !== "none" &&
    isDesktopWide;

  return (
    <div className="app-root" dir={dir} lang={locale}>
      <TopMenuBar
        templates={templates}
        activeTemplateId={activeTemplate.id}
        scriptDir={scriptDir}
        mode={doc.mode}
        paperSize={doc.paper_size}
        viewMode={viewMode}
        zoomPercent={zoomPercent}
        showZwnjDots={showZwnjDots}
        theme={theme}
        locale={locale}
        dir={dir}
        navigatorOpen={navigatorOpen}
        inspectorOpen={inspectorOpen}
        storyMapOpen={storyMapOpen}
        splitPaneMode={splitPaneMode}
        tagModeActive={tagModeActive}
        typewriterScroll={typewriterScroll}
        scenesLocked={Boolean(doc.scenes_locked)}
        activeElement={activeElement}
        onNewFromTemplate={(tpl) => void handleNewProject(tpl)}
        onOpen={() => void handleOpenProject()}
        onSave={() => void flushSave(false)}
        onSaveAs={() => void flushSave(true)}
        onOpenSnapshots={() => setSnapshotsOpen(true)}
        onOpenExport={() => setExportOpen(true)}
        onQuickPdf={() => void handleQuickPdfExport()}
        onUndo={() => editorRef.current?.undo()}
        onRedo={() => editorRef.current?.redo()}
        onSelectAll={() => editorRef.current?.selectAll()}
        onOpenFind={() => setFindOpen(true)}
        onRunHygiene={() => void handleRunHygiene()}
        onChangeView={setViewMode}
        onToggleNavigator={onToggleNavigator}
        onToggleInspector={onToggleInspector}
        onToggleStoryMap={handleToggleStoryMap}
        onSetSplitPaneMode={handleSetSplitPaneMode}
        onToggleTagMode={() => {
          setTagModeActive((v) => !v);
          openInspectorAt("tags");
        }}
        onOpenBreakdownReport={() => setBreakdownOpen(true)}
        onOpenFormatAssistant={() => setFormatAssistantOpen(true)}
        onOpenDialogueTuner={() => handleOpenDialogueTuner()}
        onStoreAlternate={() => handleStoreAlternate(activeBlockId)}
        onToggleBookmark={() => handleToggleBookmark(activeBlockId)}
        onSetBlockCheat={(delta) => handleSetBlockCheat(activeBlockId, delta)}
        onToggleTypewriterScroll={() =>
          updateAppSettings({ typewriter_scroll: !typewriterScroll })
        }
        onOpenCommandPalette={() => setCommandPaletteOpen(true)}
        onToggleSceneLock={handleToggleSceneLock}
        onToggleOmitActiveScene={() => handleToggleOmitScene(activeBlockId)}
        onToggleZwnjDots={() => updateAppSettings({ show_zwnj_dots: !showZwnjDots })}
        onZoomChange={(z) => updateAppSettings({ zoom_percent: z })}
        onToggleTheme={handleToggleTheme}
        onChangeLocale={(nextLocale) => updateAppSettings({ locale: nextLocale })}
        onInsertBlock={(kind) => editorRef.current?.insertBlockAfter(kind)}
        onToggleDualDialogue={() => editorRef.current?.toggleDualDialogue()}
        onToggleMark={(mark) => editorRef.current?.toggleMark(mark)}
        onSetBlockDir={(blockDir) => editorRef.current?.setBlockDir(blockDir)}
        onChangeElement={(kind) => {
          setActiveElement(kind);
          editorRef.current?.setActiveElementKind(kind);
        }}
        onApplyTemplate={handleApplyTemplateById}
        onOpenSettings={openSettings}
        onChangeMode={(mode) => handleMetaChange({ mode })}
        onChangeScriptDir={handleChangeScriptDir}
        onChangePaper={(paper_size: PaperSize) => handleMetaChange({ paper_size })}
        onOpenTitlePage={() => setTitlePageOpen(true)}
        onOpenSmartType={() => setSmartTypeOpen(true)}
        onOpenAnalytics={() => {
          setAnalyticsOpen(true);
          void refreshAnalytics();
        }}
        onOpenShortcuts={() => setShortcutsOpen(true)}
        onOpenAbout={() => setShortcutsOpen(true)}
        onOpenTutorial={() => handleOpenTutorial()}
      />

      <TopToolbar
        locale={locale}
        dir={dir}
        theme={theme}
        mode={doc.mode}
        templates={templates}
        activeTemplateId={activeTemplate.id}
        paperSize={doc.paper_size}
        viewMode={viewMode}
        activeElement={activeElement}
        activeMarks={activeMarks}
        showZwnjDots={showZwnjDots}
        navigatorOpen={navigatorOpen}
        inspectorOpen={inspectorOpen}
        storyMapOpen={storyMapOpen}
        splitPaneMode={splitPaneMode}
        tagModeActive={tagModeActive}
        analyticsOpen={analyticsOpen}
        navToggleRef={navToggleRef}
        onToggleNavigator={onToggleNavigator}
        onToggleInspector={onToggleInspector}
        onToggleStoryMap={handleToggleStoryMap}
        onCycleSplitPane={handleCycleSplitPane}
        onToggleTagMode={() => {
          setTagModeActive((v) => !v);
          openInspectorAt("tags");
        }}
        onOpenCommandPalette={() => setCommandPaletteOpen(true)}
        onNewProject={(tpl, tplId) => void handleNewProject(tpl, tplId)}
        onOpenProject={() => void handleOpenProject()}
        onSaveProject={() => void flushSave(false)}
        onOpenTitlePage={() => setTitlePageOpen(true)}
        onOpenSnapshots={() => setSnapshotsOpen(true)}
        onOpenExport={() => setExportOpen(true)}
        onOpenSettings={() => openSettings("styles")}
        onToggleAnalytics={() => {
          setAnalyticsOpen((prev) => {
            const next = !prev;
            if (next) void refreshAnalytics();
            return next;
          });
        }}
        onRunHygiene={() => void handleRunHygiene()}
        onChangeElement={(kind) => {
          setActiveElement(kind);
          editorRef.current?.setActiveElementKind(kind);
        }}
        onToggleMark={(mark) => editorRef.current?.toggleMark(mark)}
        onChangeMode={(mode) => handleMetaChange({ mode })}
        onApplyTemplate={handleApplyTemplateById}
        onChangePaper={(paper_size: PaperSize) => handleMetaChange({ paper_size })}
        onChangeView={setViewMode}
        onToggleZwnjDots={() => updateAppSettings({ show_zwnj_dots: !showZwnjDots })}
        onToggleTheme={handleToggleTheme}
        onChangeLocale={(nextLocale) => updateAppSettings({ locale: nextLocale })}
      />

      {errorMsg && (
        <div className="error-banner" role="alert">
          <span>
            {t.errorTitle} ({errorMsg})
          </span>
          <div className="toolbar-group">
            <button
              type="button"
              className="tool-btn"
              onClick={() => void loadInitialState()}
            >
              {t.retry}
            </button>
            <button
              type="button"
              className="tool-btn"
              onClick={() => setErrorMsg(null)}
            >
              {t.dismiss}
            </button>
          </div>
        </div>
      )}

      {recoveryInfo && (
        <div
          className="recovery-banner"
          role="region"
          aria-label={t.recoveryBannerTitle}
        >
          <div className="recovery-banner-copy">
            <strong>{t.recoveryBannerTitle}</strong>
            <span>
              {t.recoveryBannerMeta(recoveryInfo.title, recoveryInfo.block_count)}
            </span>
          </div>
          <div className="toolbar-group">
            <button
              type="button"
              className="tool-btn tool-btn--primary"
              onClick={() => void handleRestoreRecovery()}
            >
              {t.recoveryRestoreBtn}
            </button>
            <button
              type="button"
              className="tool-btn"
              onClick={() => void handleDiscardRecovery()}
            >
              {t.recoveryDiscardBtn}
            </button>
          </div>
        </div>
      )}

      <div className="workspace-body">
        <SceneNavigator
          open={navigatorOpen}
          blocks={doc.blocks}
          pagination={pagination}
          locale={locale}
          dir={dir}
          onCloseDrawer={handleCloseDrawer}
          onJumpToBlock={handleJumpToBlock}
          onReorderScenes={(ids) => void handleReorderScenes(ids)}
          onAddFirstScene={handleAddFirstScene}
          onRemoveBookmark={(blockId) => handleToggleBookmark(blockId, "")}
        />

        <main className="workspace-main">
          <StoryMapBar
            open={storyMapOpen}
            blocks={doc.blocks}
            pagination={pagination}
            activeBlockId={activeBlockId}
            locale={locale}
            dir={dir}
            onJumpToScene={handleJumpToBlock}
            onClose={() => updateAppSettings({ story_map_open: false })}
          />

          {findOpen && (
            <FindReplaceBar
              open={findOpen}
              locale={locale}
              dir={dir}
              onClose={() => {
                setFindOpen(false);
                editorRef.current?.findAll("");
              }}
              onFindStep={(query, delta) =>
                editorRef.current?.findStep(query, delta) ?? { current: 0, total: 0 }
              }
              onReplaceCurrent={(query, replacement) => {
                editorRef.current?.replaceCurrent(query, replacement);
              }}
              onReplaceAll={(query, replacement) => {
                editorRef.current?.replaceAll(query, replacement);
              }}
            />
          )}

          {viewMode === "paginated" || viewMode === "focus" ? (
            splitActive ? (
              <div ref={splitContainerRef} className="split-workspace">
                <div
                  className="split-pane split-pane-primary"
                  style={{ flexBasis: `${splitRatio}%` }}
                >
                  <ScriptEditor
                    ref={editorRef}
                    docVersion={docVersion}
                    initialBlocks={doc.blocks}
                    mode={doc.mode}
                    preset={preset}
                    template={activeTemplate}
                    fontPreset={doc.font_preset}
                    pagination={pagination}
                    paginatedMode={viewMode === "paginated"}
                    showZwnjDots={showZwnjDots}
                    autoZwnjEnabled={autoZwnjEnabled}
                    normalizeEnabled={normalizeEnabled}
                    zwnjLexicon={appSettings.zwnj_lexicon}
                    typewriterScroll={typewriterScroll}
                    notes={docNotes}
                    revisions={docRevisions}
                    activeRevisionId={docActiveRevisionId}
                    highlightedCharacter={highlightedCharacter}
                    tags={docTags}
                    tagCategories={activeTagCategories}
                    tagModeActive={tagModeActive}
                    zoomPercent={zoomPercent}
                    scriptTitle={doc.title_page.title}
                    draftDate={doc.title_page.draft_date}
                    locale={locale}
                    dir={dir}
                    scriptDir={scriptDir}
                    onBlocksChange={handleBlocksChange}
                    onActiveKindChange={setActiveElement}
                    onActiveBlockChange={setActiveBlockId}
                    onSelectionMetaChange={handleSelectionMetaChange}
                    onRequestAddNote={(blockId) => {
                      setActiveBlockId(blockId);
                      openInspectorAt("notes");
                    }}
                    onStoreAlternate={handleStoreAlternate}
                    onCycleAlternate={handleCycleAlternate}
                    onRemoveAlternate={handleRemoveAlternate}
                    onSetBlockCheat={handleSetBlockCheat}
                    onToggleBookmark={handleToggleBookmark}
                    onAddTag={handleAddTag}
                    onTagAllOccurrences={handleTagAllOccurrences}
                  />
                </div>

                <div
                  role="separator"
                  tabIndex={0}
                  aria-orientation="vertical"
                  aria-label={
                    locale === "fa" ? "تغییر عرض پنجره‌های دوگانه" : "Resize split panes"
                  }
                  aria-valuenow={splitRatio}
                  aria-valuemin={32}
                  aria-valuemax={68}
                  className="split-resizer"
                  onPointerDown={handleSplitResizeStart}
                  onKeyDown={(e) => {
                    if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
                      e.preventDefault();
                      const step = (e.key === "ArrowRight" ? 4 : -4) * (dir === "rtl" ? -1 : 1);
                      updateAppSettings({
                        split_ratio: Math.max(32, Math.min(68, splitRatio + step)),
                      });
                    }
                  }}
                />

                <div
                  className="split-pane split-pane-secondary"
                  data-tour="split-pane"
                  style={{ flexBasis: `${100 - splitRatio}%` }}
                >
                  <div className="split-pane-header">
                    <div className="segmented-control" role="tablist">
                      <button
                        type="button"
                        role="tab"
                        aria-selected={splitPaneMode === "beat_board"}
                        className="segmented-btn"
                        onClick={() => handleSetSplitPaneMode("beat_board")}
                      >
                        {t.viewBeatBoard}
                      </button>
                      <button
                        type="button"
                        role="tab"
                        aria-selected={splitPaneMode === "index_cards"}
                        className="segmented-btn"
                        onClick={() => handleSetSplitPaneMode("index_cards")}
                      >
                        {t.viewIndexCards}
                      </button>
                    </div>
                    <button
                      type="button"
                      className="icon-btn icon-btn--xs"
                      aria-label={locale === "fa" ? "بستن پنجره دوم" : "Close split pane"}
                      onClick={() => handleSetSplitPaneMode("none")}
                    >
                      <X size={14} aria-hidden="true" />
                    </button>
                  </div>
                  <div className="split-pane-content">
                    <Suspense
                      fallback={
                        <div className="loading-state">
                          <span>{t.loadingTitle}</span>
                        </div>
                      }
                    >
                      {splitPaneMode === "index_cards" ? (
                        <IndexCardsView
                          blocks={doc.blocks}
                          pagination={pagination}
                          locale={locale}
                          dir={dir}
                          onUpdateScene={handleUpdateSceneCard}
                          onReorderScenes={(ids) => void handleReorderScenes(ids)}
                          onJumpToScene={handleJumpToBlock}
                          onAddScene={handleAddSceneCard}
                        />
                      ) : (
                        <BeatBoardView
                          beats={doc.beats}
                          blocks={doc.blocks}
                          locale={locale}
                          dir={dir}
                          onSaveBeats={handleSaveBeats}
                          onSendBeatToScene={handleSendBeatToScene}
                          onJumpToScene={handleJumpToBlock}
                        />
                      )}
                    </Suspense>
                  </div>
                </div>
              </div>
            ) : (
              <ScriptEditor
                ref={editorRef}
                docVersion={docVersion}
                initialBlocks={doc.blocks}
                mode={doc.mode}
                preset={preset}
                template={activeTemplate}
                fontPreset={doc.font_preset}
                pagination={pagination}
                paginatedMode={viewMode === "paginated"}
                showZwnjDots={showZwnjDots}
                autoZwnjEnabled={autoZwnjEnabled}
                normalizeEnabled={normalizeEnabled}
                zwnjLexicon={appSettings.zwnj_lexicon}
                typewriterScroll={typewriterScroll}
                notes={docNotes}
                revisions={docRevisions}
                activeRevisionId={docActiveRevisionId}
                highlightedCharacter={highlightedCharacter}
                tags={docTags}
                tagCategories={activeTagCategories}
                tagModeActive={tagModeActive}
                zoomPercent={zoomPercent}
                scriptTitle={doc.title_page.title}
                draftDate={doc.title_page.draft_date}
                locale={locale}
                dir={dir}
                scriptDir={scriptDir}
                onBlocksChange={handleBlocksChange}
                onActiveKindChange={setActiveElement}
                onActiveBlockChange={setActiveBlockId}
                onSelectionMetaChange={handleSelectionMetaChange}
                onRequestAddNote={(blockId) => {
                  setActiveBlockId(blockId);
                  openInspectorAt("notes");
                }}
                onStoreAlternate={handleStoreAlternate}
                onCycleAlternate={handleCycleAlternate}
                onRemoveAlternate={handleRemoveAlternate}
                onSetBlockCheat={handleSetBlockCheat}
                onToggleBookmark={handleToggleBookmark}
                onAddTag={handleAddTag}
                onTagAllOccurrences={handleTagAllOccurrences}
              />
            )
          ) : (
            <Suspense
              fallback={
                <div className="loading-state">
                  <span>{t.loadingTitle}</span>
                </div>
              }
            >
              {viewMode === "index_cards" ? (
                <IndexCardsView
                  blocks={doc.blocks}
                  pagination={pagination}
                  locale={locale}
                  dir={dir}
                  onUpdateScene={handleUpdateSceneCard}
                  onReorderScenes={(ids) => void handleReorderScenes(ids)}
                  onJumpToScene={handleJumpToBlock}
                  onAddScene={handleAddSceneCard}
                />
              ) : (
                <BeatBoardView
                  beats={doc.beats}
                  blocks={doc.blocks}
                  locale={locale}
                  dir={dir}
                  onSaveBeats={handleSaveBeats}
                  onSendBeatToScene={handleSendBeatToScene}
                  onJumpToScene={handleJumpToBlock}
                />
              )}
            </Suspense>
          )}
        </main>

        {tunerOpen && (
          <Suspense fallback={null}>
            <DialogueTunerDrawer
              open={tunerOpen}
              characterName={tunerCharacter}
              availableCharacters={castNames}
              blocks={doc.blocks}
              pagination={pagination}
              locale={locale}
              dir={dir}
              scriptDir={scriptDir}
              onSelectCharacter={setTunerCharacter}
              onUpdateDialogueText={handleUpdateBlockText}
              onJumpToBlock={handleJumpToBlock}
              onClose={() => setTunerOpen(false)}
            />
          </Suspense>
        )}

        <StudioInspector
          open={inspectorOpen}
          activeTab={inspectorTab}
          onTabChange={setInspectorTab}
          onClose={() => setInspectorOpen(false)}
          locale={locale}
          dir={dir}
          mode={doc.mode}
          blocks={doc.blocks}
          activeBlockId={activeBlockId}
          analytics={analytics}
          notes={docNotes}
          onUpdateNotes={handleUpdateNotes}
          highlightedCharacter={highlightedCharacter}
          onHighlightCharacter={setHighlightedCharacter}
          onOpenDialogueTuner={handleOpenDialogueTuner}
          tags={docTags}
          tagCategories={activeTagCategories}
          tagModeActive={tagModeActive}
          onToggleTagMode={() => setTagModeActive((v) => !v)}
          onRemoveTag={handleRemoveTag}
          onOpenBreakdownReport={() => setBreakdownOpen(true)}
          revisions={docRevisions}
          activeRevisionId={docActiveRevisionId}
          onUpdateRevisions={handleUpdateRevisions}
          onClearRevisionMarks={handleClearRevisionMarks}
          scenesLocked={Boolean(doc.scenes_locked)}
          onToggleSceneLock={handleToggleSceneLock}
          onToggleOmitActiveScene={() => handleToggleOmitScene(activeBlockId)}
          activeSceneOmitted={activeSceneOmitted}
          dailyWordGoal={appSettings.daily_word_goal}
          defaultSprintMinutes={appSettings.default_sprint_minutes}
          onUpdateDailyWordGoal={(goal) => updateAppSettings({ daily_word_goal: goal })}
          onJumpToBlock={handleJumpToBlock}
          previewRefreshKey={`${docVersion}:${doc.paper_size}:${doc.template_id ?? ""}:${doc.title_page.title}:${doc.title_page.author}:${pagination.total_pages}:${doc.blocks.length}`}
          onSprintComplete={() =>
            showToast(
              locale === "fa"
                ? "اسپرینت نوشتن به پایان رسید! خسته نباشید."
                : "Writing sprint completed!"
            )
          }
        />
      </div>

      <StatusBar
        locale={locale}
        dir={dir}
        activeElement={activeElement}
        activeTemplate={activeTemplate}
        activeRevision={activeRevision}
        highlightedCharacter={highlightedCharacter}
        dailyWordGoal={appSettings.daily_word_goal}
        zoomPercent={zoomPercent}
        totalPages={pagination.total_pages}
        analytics={analytics}
        saveStatus={saveStatus}
        toastMessage={toastMsg}
        onOpenAnalytics={() => {
          setAnalyticsOpen(true);
          void refreshAnalytics();
        }}
        onOpenSettings={() => openSettings("styles")}
        onOpenShortcuts={() => setShortcutsOpen(true)}
        onOpenInspectorTab={openInspectorAt}
      />

      <CommandPalette
        open={commandPaletteOpen}
        locale={locale}
        dir={dir}
        commands={paletteCommands}
        templates={templates}
        blocks={doc.blocks}
        characters={castNames}
        onApplyTemplate={handleApplyTemplateById}
        onJumpToBlock={handleJumpToBlock}
        onHighlightCharacter={(name) => {
          setHighlightedCharacter((prev) => (prev === name ? null : name));
          openInspectorAt("cast");
        }}
        onClose={() => setCommandPaletteOpen(false)}
      />

      {analyticsOpen && (
        <Suspense fallback={null}>
          <AnalyticsModal
            open={analyticsOpen}
            analytics={analytics}
            loading={analyticsLoading}
            error={analyticsError}
            locale={locale}
            dir={dir}
            onClose={() => setAnalyticsOpen(false)}
            onRetry={() => void refreshAnalytics()}
          />
        </Suspense>
      )}

      {titlePageOpen && (
        <Suspense fallback={null}>
          <TitlePageModal
            open={titlePageOpen}
            titlePage={doc.title_page}
            locale={locale}
            dir={dir}
            onSave={handleSaveTitlePage}
            onClose={() => setTitlePageOpen(false)}
          />
        </Suspense>
      )}

      {exportOpen && (
        <Suspense fallback={null}>
          <ExportModal
            open={exportOpen}
            doc={doc}
            activeTemplate={activeTemplate}
            locale={locale}
            dir={dir}
            onSyncWatermark={handleSyncWatermark}
            onImportState={handleImportState}
            onNotify={showToast}
            onClose={() => setExportOpen(false)}
          />
        </Suspense>
      )}

      {snapshotsOpen && (
        <Suspense fallback={null}>
          <SnapshotsModal
            open={snapshotsOpen}
            locale={locale}
            dir={dir}
            onRestoreState={handleRestoreSnapshotState}
            onNotify={showToast}
            onClose={() => setSnapshotsOpen(false)}
          />
        </Suspense>
      )}

      {settingsOpen && (
        <Suspense fallback={null}>
          <SettingsModal
            open={settingsOpen}
            initialTab={settingsTab}
            template={activeTemplate}
            templates={templates}
            fonts={fonts}
            scriptDir={scriptDir}
            appSettings={appSettings}
            onUpdateAppSettings={updateAppSettings}
            onResetAppSettings={resetAppSettings}
            onOpenExportModal={() => setExportOpen(true)}
            autoZwnjEnabled={autoZwnjEnabled}
            normalizeEnabled={normalizeEnabled}
            zoomPercent={zoomPercent}
            theme={theme}
            locale={locale}
            dir={dir}
            onApplyTemplateToDoc={handleApplyTemplateDefinition}
            onSaveCustomTemplate={handleSaveCustomTemplate}
            onDeleteCustomTemplate={handleDeleteCustomTemplate}
            onChangeScriptDir={handleChangeScriptDir}
            onToggleAutoZwnj={(v) => updateAppSettings({ auto_zwnj_enabled: v })}
            onToggleNormalize={(v) => updateAppSettings({ normalize_enabled: v })}
            onChangeZoom={(z) => updateAppSettings({ zoom_percent: z })}
            onChangeTheme={(nextTheme) => updateAppSettings({ theme: nextTheme })}
            onChangeLocale={(nextLocale) => updateAppSettings({ locale: nextLocale })}
            continuationConfig={doc.continuation_config ?? DEFAULT_CONTINUATION_CONFIG}
            onUpdateContinuationConfig={handleUpdateContinuationConfig}
            onNotify={showToast}
            onClose={() => setSettingsOpen(false)}
          />
        </Suspense>
      )}

      {smartTypeOpen && (
        <Suspense fallback={null}>
          <SmartTypeModal
            open={smartTypeOpen}
            entries={doc.custom_smart_type}
            locale={locale}
            dir={dir}
            onSave={handleUpdateCustomSmartType}
            onClose={() => setSmartTypeOpen(false)}
          />
        </Suspense>
      )}

      {shortcutsOpen && (
        <Suspense fallback={null}>
          <ShortcutsModal
            open={shortcutsOpen}
            locale={locale}
            dir={dir}
            onClose={() => setShortcutsOpen(false)}
          />
        </Suspense>
      )}

      {breakdownOpen && (
        <Suspense fallback={null}>
          <BreakdownReportModal
            open={breakdownOpen}
            doc={doc}
            locale={locale}
            dir={dir}
            onJumpToBlock={handleJumpToBlock}
            onEnableTagMode={() => {
              setTagModeActive(true);
              openInspectorAt("tags");
            }}
            onNotify={showToast}
            onClose={() => setBreakdownOpen(false)}
          />
        </Suspense>
      )}

      {formatAssistantOpen && (
        <Suspense fallback={null}>
          <FormatAssistantModal
            open={formatAssistantOpen}
            doc={doc}
            locale={locale}
            dir={dir}
            onJumpToBlock={handleJumpToBlock}
            onApplyFix={handleApplyFormatFix}
            onApplyAllFixes={handleApplyAllFormatFixes}
            onNotify={showToast}
            onClose={() => setFormatAssistantOpen(false)}
          />
        </Suspense>
      )}

      <InteractiveTutorial
        open={tutorialOpen}
        stepIndex={tutorialStepIndex}
        completedStepIds={tutorialCompletedIds}
        locale={locale}
        dir={dir}
        onStepChange={handleTutorialStepChange}
        onApplyWorkspaceSetup={handleTutorialWorkspaceSetup}
        onTryAction={handleTutorialTryAction}
        onComplete={handleCompleteTutorial}
        onClose={handleCloseTutorial}
      />
    </div>
  );
}
