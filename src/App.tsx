import { lazy, Suspense, useCallback, useEffect, useRef, useState } from "react";
import type { PaperSize } from "./ipc/types";
import type { Locale, ThemeMode, ViewMode } from "./i18n/messages";
import { MESSAGES } from "./i18n/messages";
import { useProjectSession } from "./hooks/useProjectSession";
import { ScriptEditor, type ScriptEditorHandle } from "./editor/ScriptEditor";
import { TopToolbar } from "./components/TopToolbar";
import { SceneNavigator } from "./components/SceneNavigator";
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

export function App() {
  const [locale, setLocale] = useState<Locale>("fa");
  const [theme, setTheme] = useState<ThemeMode>("light");
  const [viewMode, setViewMode] = useState<ViewMode>("paginated");
  const [showZwnjDots, setShowZwnjDots] = useState(false);
  const [navigatorOpen, setNavigatorOpen] = useState(() =>
    typeof window !== "undefined" ? window.innerWidth >= 840 : true
  );
  const [analyticsOpen, setAnalyticsOpen] = useState(false);
  const [titlePageOpen, setTitlePageOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [snapshotsOpen, setSnapshotsOpen] = useState(false);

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
    handleNewProject,
    handleOpenProject,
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

  // Sync document root attributes for RTL/LTR & Snap Theme
  useEffect(() => {
    document.documentElement.lang = locale;
    document.documentElement.dir = dir;
  }, [locale, dir]);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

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

  if (loading || !doc || !preset) {
    return (
      <main className="loading-state" dir={dir} lang={locale}>
        <div className="skeleton-sheet" aria-hidden="true" />
        <span>{t.loadingTitle}</span>
      </main>
    );
  }

  return (
    <div className="app-root" dir={dir} lang={locale}>
      <TopToolbar
        locale={locale}
        dir={dir}
        theme={theme}
        mode={doc.mode}
        layoutStyle={doc.layout_style}
        fontPreset={doc.font_preset}
        paperSize={doc.paper_size}
        viewMode={viewMode}
        activeElement={activeElement}
        showZwnjDots={showZwnjDots}
        navigatorOpen={navigatorOpen}
        analyticsOpen={analyticsOpen}
        navToggleRef={navToggleRef}
        onToggleNavigator={onToggleNavigator}
        onNewProject={(tpl) => void handleNewProject(tpl)}
        onOpenProject={() => void handleOpenProject()}
        onSaveProject={() => void flushSave(false)}
        onOpenTitlePage={() => setTitlePageOpen(true)}
        onOpenSnapshots={() => setSnapshotsOpen(true)}
        onOpenExport={() => setExportOpen(true)}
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
        onChangeMode={(mode) => handleMetaChange({ mode })}
        onChangeLayout={(layout_style) =>
          handleMetaChange({
            layout_style,
            font_preset: layout_style === "iranian_classic_inline" ? "parastoo" : "vazirmatn",
          })
        }
        onChangeFont={(font_preset) => handleMetaChange({ font_preset })}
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
          {viewMode === "paginated" || viewMode === "focus" ? (
            <ScriptEditor
              ref={editorRef}
              docVersion={docVersion}
              initialBlocks={doc.blocks}
              mode={doc.mode}
              preset={preset}
              fontPreset={doc.font_preset}
              pagination={pagination}
              paginatedMode={viewMode === "paginated"}
              showZwnjDots={showZwnjDots}
              locale={locale}
              dir={dir}
              onBlocksChange={handleBlocksChange}
              onActiveKindChange={setActiveElement}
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
        totalPages={pagination.total_pages}
        analytics={analytics}
        saveStatus={saveStatus}
        toastMessage={toastMsg}
        onOpenAnalytics={() => {
          setAnalyticsOpen(true);
          void refreshAnalytics();
        }}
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
    </div>
  );
}
