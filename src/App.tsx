import { lazy, Suspense, useCallback, useEffect, useRef, useState } from "react";
import type { BlockDirection, InlineMark, PaperSize } from "./ipc/types";
import type { Locale, ThemeMode, ViewMode } from "./i18n/messages";
import { MESSAGES } from "./i18n/messages";
import { useProjectSession } from "./hooks/useProjectSession";
import { ScriptEditor, type ScriptEditorHandle } from "./editor/ScriptEditor";
import { TopMenuBar, type SettingsTabKey } from "./components/TopMenuBar";
import { TopToolbar } from "./components/TopToolbar";
import { SceneNavigator } from "./components/SceneNavigator";
import { FindReplaceBar } from "./components/FindReplaceBar";
import { StatusBar } from "./components/StatusBar";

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

const UI_PREFS_STORAGE_KEY = "farsi-draft:ui-prefs:v1";

interface UiPreferences {
  locale: Locale;
  theme: ThemeMode;
  showZwnjDots: boolean;
  autoZwnjEnabled: boolean;
  normalizeEnabled: boolean;
  zoomPercent: number;
}

function loadUiPreferences(): UiPreferences {
  const defaults: UiPreferences = {
    locale: "fa",
    theme: "light",
    showZwnjDots: false,
    autoZwnjEnabled: true,
    normalizeEnabled: true,
    zoomPercent: 100,
  };
  if (typeof window === "undefined") return defaults;
  try {
    const raw = window.localStorage.getItem(UI_PREFS_STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<UiPreferences>;
    return {
      locale: parsed.locale === "en" ? "en" : "fa",
      theme: parsed.theme === "dark" ? "dark" : "light",
      showZwnjDots: typeof parsed.showZwnjDots === "boolean" ? parsed.showZwnjDots : false,
      autoZwnjEnabled:
        typeof parsed.autoZwnjEnabled === "boolean" ? parsed.autoZwnjEnabled : true,
      normalizeEnabled:
        typeof parsed.normalizeEnabled === "boolean" ? parsed.normalizeEnabled : true,
      zoomPercent:
        typeof parsed.zoomPercent === "number" &&
        parsed.zoomPercent >= 75 &&
        parsed.zoomPercent <= 150
          ? parsed.zoomPercent
          : 100,
    };
  } catch {
    return defaults;
  }
}

export function App() {
  const [initialPrefs] = useState<UiPreferences>(() => loadUiPreferences());
  const [locale, setLocale] = useState<Locale>(initialPrefs.locale);
  const [theme, setTheme] = useState<ThemeMode>(initialPrefs.theme);
  const [viewMode, setViewMode] = useState<ViewMode>("paginated");
  const [showZwnjDots, setShowZwnjDots] = useState(initialPrefs.showZwnjDots);
  const [autoZwnjEnabled, setAutoZwnjEnabled] = useState(initialPrefs.autoZwnjEnabled);
  const [normalizeEnabled, setNormalizeEnabled] = useState(initialPrefs.normalizeEnabled);
  const [zoomPercent, setZoomPercent] = useState(initialPrefs.zoomPercent);
  const [navigatorOpen, setNavigatorOpen] = useState(() =>
    typeof window !== "undefined" ? window.innerWidth >= 840 : true
  );
  const [findOpen, setFindOpen] = useState(false);
  const [analyticsOpen, setAnalyticsOpen] = useState(false);
  const [titlePageOpen, setTitlePageOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [snapshotsOpen, setSnapshotsOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsTab, setSettingsTab] = useState<SettingsTabKey>("styles");
  const [smartTypeOpen, setSmartTypeOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [activeMarks, setActiveMarks] = useState<InlineMark[]>([]);
  const [, setActiveBlockDir] = useState<BlockDirection | null>(null);

  const editorRef = useRef<ScriptEditorHandle | null>(null);
  const navToggleRef = useRef<HTMLButtonElement | null>(null);

  const dir: "rtl" | "ltr" = locale === "fa" ? "rtl" : "ltr";
  const t = MESSAGES[locale];

  const onResetViewMode = useCallback(() => setViewMode("paginated"), []);
  const onToggleNavigator = useCallback(() => setNavigatorOpen((o) => !o), []);

  const {
    loading,
    errorMsg,
    setErrorMsg,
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
  } = useProjectSession({
    t,
    onResetViewMode,
    onToggleNavigator,
  });

  // Sync document root attributes for UI chrome RTL/LTR & Snap Theme.
  // The script canvas itself is locked strictly to `doc.script_direction`.
  useEffect(() => {
    document.documentElement.lang = locale;
    document.documentElement.dir = dir;
  }, [locale, dir]);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  useEffect(() => {
    try {
      const prefs: UiPreferences = {
        locale,
        theme,
        showZwnjDots,
        autoZwnjEnabled,
        normalizeEnabled,
        zoomPercent,
      };
      window.localStorage.setItem(UI_PREFS_STORAGE_KEY, JSON.stringify(prefs));
    } catch {
      // Ignore storage quota or private-mode errors
    }
  }, [locale, theme, showZwnjDots, autoZwnjEnabled, normalizeEnabled, zoomPercent]);

  // Phase 6 global shortcuts (Find, Settings, Shortcuts, Quick PDF, Hygiene, Views, Zoom)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      if (mod && !e.shiftKey && (e.key.toLowerCase() === "f" || e.key.toLowerCase() === "h")) {
        e.preventDefault();
        setFindOpen(true);
      } else if (mod && e.key === ",") {
        e.preventDefault();
        setSettingsTab("styles");
        setSettingsOpen(true);
      } else if (e.key === "F1") {
        e.preventDefault();
        setShortcutsOpen(true);
      } else if (mod && !e.shiftKey && e.key.toLowerCase() === "p") {
        e.preventDefault();
        void handleQuickPdfExport();
      } else if (mod && e.shiftKey && e.key.toLowerCase() === "k") {
        e.preventDefault();
        void handleRunHygiene();
      } else if (mod && e.shiftKey && e.key.toLowerCase() === "e") {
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
      } else if (mod && e.key === "0") {
        e.preventDefault();
        setZoomPercent(100);
      } else if (mod && (e.key === "+" || e.key === "=")) {
        e.preventDefault();
        setZoomPercent((z) => Math.min(150, z + 15));
      } else if (mod && e.key === "-") {
        e.preventDefault();
        setZoomPercent((z) => Math.max(75, z - 15));
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handleQuickPdfExport, handleRunHygiene]);

  const handleToggleTheme = useCallback(() => {
    document.documentElement.classList.add("theme-switching");
    setTheme((prev) => (prev === "light" ? "dark" : "light"));
    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => {
        document.documentElement.classList.remove("theme-switching");
      });
    });
  }, []);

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

  if (loading || !doc || !preset) {
    return (
      <main className="loading-state" dir={dir} lang={locale}>
        <div className="skeleton-sheet" aria-hidden="true" />
        <span>{t.loadingTitle}</span>
      </main>
    );
  }

  const scriptDir = doc.script_direction ?? "rtl";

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
        onToggleZwnjDots={() => setShowZwnjDots((s) => !s)}
        onZoomChange={setZoomPercent}
        onToggleTheme={handleToggleTheme}
        onChangeLocale={setLocale}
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
        analyticsOpen={analyticsOpen}
        navToggleRef={navToggleRef}
        onToggleNavigator={onToggleNavigator}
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
        onToggleZwnjDots={() => setShowZwnjDots((s) => !s)}
        onToggleTheme={handleToggleTheme}
        onChangeLocale={setLocale}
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
        />

        <main className="workspace-main">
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
              zoomPercent={zoomPercent}
              locale={locale}
              dir={dir}
              scriptDir={scriptDir}
              onBlocksChange={handleBlocksChange}
              onActiveKindChange={setActiveElement}
              onSelectionMetaChange={handleSelectionMetaChange}
            />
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
      </div>

      <StatusBar
        locale={locale}
        dir={dir}
        activeElement={activeElement}
        activeTemplate={activeTemplate}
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
            onToggleAutoZwnj={setAutoZwnjEnabled}
            onToggleNormalize={setNormalizeEnabled}
            onChangeZoom={setZoomPercent}
            onChangeTheme={setTheme}
            onChangeLocale={setLocale}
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
    </div>
  );
}
