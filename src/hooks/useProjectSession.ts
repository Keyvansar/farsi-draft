import { useCallback, useEffect, useRef, useState } from "react";
import { ipc, pickOpenPath, pickSavePath } from "../ipc/client";
import { generateId, toPersianDigits } from "../ipc/persianLocal";
import type {
  BeatCard,
  DocumentMetaPatch,
  ElementKind,
  LayoutPreset,
  LayoutStyle,
  PaginationMap,
  ProjectStateDto,
  ProjectTemplate,
  ScriptAnalytics,
  ScriptBlock,
  ScriptDocument,
  ScriptMode,
  TitlePage,
} from "../ipc/types";
import type { Messages } from "../i18n/messages";
import type { SaveStatus } from "../components/StatusBar";

const AUTOSAVE_MS = 1500;
const PAGINATE_DEBOUNCE_MS = 120;
const SNAPSHOT_INTERVAL_MS = 10 * 60 * 1000;

export interface UseProjectSessionOptions {
  t: Messages;
  onResetViewMode?: () => void;
  onToggleNavigator?: () => void;
}

export function useProjectSession({
  t,
  onResetViewMode,
  onToggleNavigator,
}: UseProjectSessionOptions) {
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [doc, setDoc] = useState<ScriptDocument | null>(null);
  const [docVersion, setDocVersion] = useState(1);
  const [pagination, setPagination] = useState<PaginationMap>({
    pages: [],
    total_pages: 1,
    block_locations: [],
  });
  const [preset, setPreset] = useState<LayoutPreset | null>(null);
  const [analytics, setAnalytics] = useState<ScriptAnalytics | null>(null);
  const [analyticsLoading, setAnalyticsLoading] = useState(false);
  const [analyticsError, setAnalyticsError] = useState<string | null>(null);
  const [activeElement, setActiveElement] = useState<ElementKind>("scene_heading");
  const [saveStatus, setSaveStatus] = useState<SaveStatus>("saved");
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const docRef = useRef<ScriptDocument | null>(null);
  const paginateTimerRef = useRef<number | null>(null);
  const autosaveTimerRef = useRef<number | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const dirtyRef = useRef(false);

  docRef.current = doc;

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToastMsg(null), 3500);
  }, []);

  const refreshAnalytics = useCallback(async () => {
    setAnalyticsLoading(true);
    setAnalyticsError(null);
    try {
      const next = await ipc.getScriptAnalytics();
      setAnalytics(next);
    } catch (err) {
      // Preserve last valid analytics calculation.
      setAnalyticsError(err instanceof Error ? err.message : String(err));
    } finally {
      setAnalyticsLoading(false);
    }
  }, []);

  const applyProjectState = useCallback(
    (state: {
      document: ScriptDocument;
      pagination: PaginationMap;
      preset: LayoutPreset;
      dirty: boolean;
    }) => {
      setDoc(state.document);
      setPagination(state.pagination);
      setPreset(state.preset);
      dirtyRef.current = state.dirty;
      setSaveStatus(state.dirty ? "unsaved" : "saved");
      setDocVersion((v) => v + 1);
      void refreshAnalytics();
    },
    [refreshAnalytics]
  );

  const loadInitialState = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const state = await ipc.getProjectState();
      applyProjectState(state);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, [applyProjectState]);

  useEffect(() => {
    void loadInitialState();
  }, [loadInitialState]);

  const flushSave = useCallback(async (promptIfNoPath = false) => {
    const currentDoc = docRef.current;
    if (!currentDoc) return;
    try {
      setSaveStatus("saving");
      let chosenPath: string | null = null;
      if (promptIfNoPath) {
        chosenPath = await pickSavePath(`${currentDoc.title_page.title || "script"}.fdrst`, [
          { name: "Farsi Draft", extensions: ["fdrst"] },
        ]);
      }
      const next = await ipc.saveProject(chosenPath, currentDoc);
      setDoc(next.document);
      setPagination(next.pagination);
      setPreset(next.preset);
      dirtyRef.current = false;
      setSaveStatus("saved");
      setErrorMsg(null);
    } catch (err) {
      setSaveStatus("unsaved");
      setErrorMsg(err instanceof Error ? err.message : String(err));
    }
  }, []);

  const scheduleSyncAndSave = useCallback(
    (blocks: ScriptBlock[], meta?: DocumentMetaPatch) => {
      dirtyRef.current = true;
      setSaveStatus("unsaved");

      if (paginateTimerRef.current !== null) window.clearTimeout(paginateTimerRef.current);
      paginateTimerRef.current = window.setTimeout(async () => {
        try {
          const res = await ipc.syncBlocksAndPaginate(blocks, meta);
          setPagination(res.pagination);
          setPreset(res.preset);
          void refreshAnalytics();
        } catch (err) {
          setErrorMsg(err instanceof Error ? err.message : String(err));
        }
      }, PAGINATE_DEBOUNCE_MS);

      if (autosaveTimerRef.current !== null) window.clearTimeout(autosaveTimerRef.current);
      autosaveTimerRef.current = window.setTimeout(() => {
        void flushSave(false);
      }, AUTOSAVE_MS);
    },
    [flushSave, refreshAnalytics]
  );

  const handleBlocksChange = useCallback(
    (blocks: ScriptBlock[]) => {
      if (docRef.current) {
        docRef.current = { ...docRef.current, blocks };
      }
      setDoc((prev) => (prev ? { ...prev, blocks } : prev));
      scheduleSyncAndSave(blocks);
    },
    [scheduleSyncAndSave]
  );

  const handleMetaChange = useCallback(
    (patch: DocumentMetaPatch) => {
      setDoc((prev) => {
        if (!prev) return prev;
        const next: ScriptDocument = {
          ...prev,
          mode: patch.mode ?? prev.mode,
          layout_style: patch.layout_style ?? prev.layout_style,
          font_preset: patch.font_preset ?? prev.font_preset,
          paper_size: patch.paper_size ?? prev.paper_size,
        };
        scheduleSyncAndSave(next.blocks, patch);
        return next;
      });
    },
    [scheduleSyncAndSave]
  );

  // Flush autosave on window blur / beforeunload & create 10-min snapshots
  useEffect(() => {
    const onBlur = () => {
      if (dirtyRef.current) void flushSave(false);
    };
    const onBeforeUnload = () => {
      if (dirtyRef.current) void flushSave(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        void flushSave(false);
      } else if (onToggleNavigator && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "b") {
        e.preventDefault();
        onToggleNavigator();
      }
    };
    window.addEventListener("blur", onBlur);
    window.addEventListener("beforeunload", onBeforeUnload);
    window.addEventListener("keydown", onKeyDown);

    const snapId = window.setInterval(async () => {
      try {
        await ipc.createSnapshot("پشتیبان خودکار");
        showToast(t.snapshotCreated);
      } catch {
        // Ignore transient background snapshot error.
      }
    }, SNAPSHOT_INTERVAL_MS);

    return () => {
      window.removeEventListener("blur", onBlur);
      window.removeEventListener("beforeunload", onBeforeUnload);
      window.removeEventListener("keydown", onKeyDown);
      window.clearInterval(snapId);
    };
  }, [flushSave, onToggleNavigator, showToast, t.snapshotCreated]);

  const handleNewProject = useCallback(
    async (template: ProjectTemplate) => {
      try {
        const mode: ScriptMode =
          template === "sample_stage_play" ? "stage_play" : docRef.current?.mode ?? "screenplay";
        const style: LayoutStyle =
          template === "sample_stage_play"
            ? "iranian_classic_inline"
            : docRef.current?.layout_style ?? "final_draft_rtl_block";
        const next = await ipc.newProject(mode, style, template);
        applyProjectState(next);
        onResetViewMode?.();
        setErrorMsg(null);
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : String(err));
      }
    },
    [applyProjectState, onResetViewMode]
  );

  const handleOpenProject = useCallback(async () => {
    try {
      const path = await pickOpenPath([{ name: "Farsi Draft", extensions: ["fdrst"] }]);
      if (!path) {
        showToast(t.browserOpenHint);
        return;
      }
      const next = await ipc.openProject(path);
      applyProjectState(next);
      setErrorMsg(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    }
  }, [applyProjectState, showToast, t.browserOpenHint]);

  const handleRunHygiene = useCallback(async () => {
    try {
      const currentDoc = docRef.current;
      if (currentDoc) {
        await ipc.syncBlocksAndPaginate(currentDoc.blocks);
      }
      const res = await ipc.runDocumentHygiene();
      applyProjectState({
        document: res.document,
        pagination: res.pagination,
        preset: res.preset,
        dirty: res.dirty,
      });
      const r = res.report;
      const total = r.yeh_kaf_normalized + r.zwnj_inserted + r.guillemets_converted;
      showToast(
        total > 0
          ? t.hygieneSummary(r.yeh_kaf_normalized, r.zwnj_inserted, r.guillemets_converted)
          : t.hygieneClean
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    }
  }, [applyProjectState, showToast, t]);

  const handleReorderScenes = useCallback(
    async (sceneIds: string[]) => {
      try {
        if (paginateTimerRef.current !== null) {
          window.clearTimeout(paginateTimerRef.current);
          paginateTimerRef.current = null;
        }
        const currentDoc = docRef.current;
        if (currentDoc) {
          await ipc.syncBlocksAndPaginate(currentDoc.blocks);
        }
        const next = await ipc.reorderScenes(sceneIds);
        applyProjectState(next);
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : String(err));
      }
    },
    [applyProjectState]
  );

  const handleAddFirstScene = useCallback(() => {
    if (!docRef.current) return;
    const newSceneId = generateId("sc");
    const nextBlocks: ScriptBlock[] = [
      {
        id: newSceneId,
        kind: "scene_heading",
        text: "داخلی. ",
        scene_number: "۱",
        synopsis: null,
        color_tag: null,
        dual_columns: null,
      },
      ...docRef.current.blocks,
    ];
    handleBlocksChange(nextBlocks);
    setDocVersion((v) => v + 1);
    onResetViewMode?.();
  }, [handleBlocksChange, onResetViewMode]);

  const handleAddSceneCard = useCallback(() => {
    const current = docRef.current;
    if (!current) return;
    const nextNum = current.blocks.filter((b) => b.kind === "scene_heading").length + 1;
    const newBlock: ScriptBlock = {
      id: generateId("sc"),
      kind: "scene_heading",
      text: "داخلی. صحنه جدید - روز",
      scene_number: toPersianDigits(String(nextNum)),
      synopsis: null,
      color_tag: null,
      dual_columns: null,
    };
    const nextBlocks = [...current.blocks, newBlock];
    handleBlocksChange(nextBlocks);
    setDocVersion((v) => v + 1);
  }, [handleBlocksChange]);

  const handleUpdateSceneCard = useCallback(
    (
      sceneId: string,
      patch: { text?: string; synopsis?: string | null; color_tag?: string | null }
    ) => {
      const current = docRef.current;
      if (!current) return;
      const nextBlocks = current.blocks.map((b) => {
        if (b.id !== sceneId) return b;
        return {
          ...b,
          text: patch.text !== undefined ? patch.text : b.text,
          synopsis: patch.synopsis !== undefined ? patch.synopsis : b.synopsis,
          color_tag: patch.color_tag !== undefined ? patch.color_tag : b.color_tag,
        };
      });
      handleBlocksChange(nextBlocks);
      setDocVersion((v) => v + 1);
    },
    [handleBlocksChange]
  );

  const handleSaveBeats = useCallback(
    async (beats: BeatCard[]) => {
      try {
        const next = await ipc.saveBeatBoard(beats);
        setDoc(next.document);
        setPagination(next.pagination);
        setPreset(next.preset);
        dirtyRef.current = next.dirty;
        setSaveStatus(next.dirty ? "unsaved" : "saved");
        setErrorMsg(null);
        if (autosaveTimerRef.current !== null) window.clearTimeout(autosaveTimerRef.current);
        autosaveTimerRef.current = window.setTimeout(() => {
          void flushSave(false);
        }, AUTOSAVE_MS);
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : String(err));
        throw err;
      }
    },
    [flushSave]
  );

  const handleSendBeatToScene = useCallback(
    async (beatId: string) => {
      try {
        const next = await ipc.linkBeatToScene(beatId, null, true);
        applyProjectState(next);
        showToast(t.beatSentToast);
        if (autosaveTimerRef.current !== null) window.clearTimeout(autosaveTimerRef.current);
        autosaveTimerRef.current = window.setTimeout(() => {
          void flushSave(false);
        }, AUTOSAVE_MS);
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : String(err));
      }
    },
    [applyProjectState, flushSave, showToast, t.beatSentToast]
  );

  const handleSaveTitlePage = useCallback(
    async (titlePage: TitlePage) => {
      const current = docRef.current;
      if (!current) return;
      const updatedDoc: ScriptDocument = { ...current, title_page: titlePage };
      docRef.current = updatedDoc;
      setDoc(updatedDoc);
      await ipc.syncBlocksAndPaginate(updatedDoc.blocks, { title_page: titlePage });
      await flushSave(false);
      showToast(t.tpSavedToast);
    },
    [flushSave, showToast, t.tpSavedToast]
  );

  const handleSyncWatermark = useCallback(async (watermark: string | null) => {
    const current = docRef.current;
    if (!current) return;
    const updatedDoc: ScriptDocument = { ...current, watermark_text: watermark };
    docRef.current = updatedDoc;
    setDoc(updatedDoc);
    await ipc.syncBlocksAndPaginate(updatedDoc.blocks, { watermark_text: watermark });
  }, []);

  const handleRestoreSnapshotState = useCallback(
    (next: ProjectStateDto) => {
      applyProjectState(next);
      setErrorMsg(null);
    },
    [applyProjectState]
  );

  const handleImportState = useCallback(
    (next: ProjectStateDto) => {
      applyProjectState(next);
      onResetViewMode?.();
      setErrorMsg(null);
    },
    [applyProjectState, onResetViewMode]
  );

  return {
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
    docRef,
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
  };
}
