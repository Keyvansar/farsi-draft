import { useCallback, useEffect, useRef, useState } from "react";
import { ipc, isTauriRuntime, pickOpenPath, pickSavePath } from "../ipc/client";
import { generateId, toPersianDigits } from "../ipc/persianLocal";
import {
  BUILTIN_TEMPLATES,
  resolveEffectiveTemplate,
  templateToLayoutPreset,
} from "../ipc/templates";
import type {
  BeatCard,
  DocumentMetaPatch,
  ElementKind,
  FontCatalogEntry,
  LayoutPreset,
  LayoutStyle,
  PaginationMap,
  ProjectStateDto,
  ProjectTemplate,
  ScriptAnalytics,
  ScriptBlock,
  ScriptDirection,
  ScriptDocument,
  ScriptMode,
  TemplateDefinition,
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
  const [templates, setTemplates] = useState<TemplateDefinition[]>([...BUILTIN_TEMPLATES]);
  const [activeTemplate, setActiveTemplate] = useState<TemplateDefinition>(BUILTIN_TEMPLATES[0]);
  const [fonts, setFonts] = useState<FontCatalogEntry[]>([]);
  const [analytics, setAnalytics] = useState<ScriptAnalytics | null>(null);
  const [analyticsLoading, setAnalyticsLoading] = useState(false);
  const [analyticsError, setAnalyticsError] = useState<string | null>(null);
  const [activeElement, setActiveElement] = useState<ElementKind>("scene_heading");
  const [saveStatus, setSaveStatus] = useState<SaveStatus>("saved");
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const docRef = useRef<ScriptDocument | null>(null);
  const templatesRef = useRef<TemplateDefinition[]>(templates);
  const paginateTimerRef = useRef<number | null>(null);
  const autosaveTimerRef = useRef<number | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const pendingMetaRef = useRef<DocumentMetaPatch | null>(null);
  const syncSeqRef = useRef(0);
  const dirtyRef = useRef(false);

  docRef.current = doc;
  templatesRef.current = templates;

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
    (
      state: {
        document: ScriptDocument;
        pagination: PaginationMap;
        preset: LayoutPreset;
        template?: TemplateDefinition;
        dirty: boolean;
      },
      allTemplates?: TemplateDefinition[]
    ) => {
      setDoc(state.document);
      setPagination(state.pagination);
      setPreset(state.preset);
      const nextTpl =
        state.template ??
        resolveEffectiveTemplate(state.document, allTemplates ?? templatesRef.current);
      setActiveTemplate(nextTpl);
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
      const [state, tplList, fontList] = await Promise.all([
        ipc.getProjectState(),
        ipc.listTemplates().catch(() => [...BUILTIN_TEMPLATES]),
        ipc.listSystemFonts().catch(() => []),
      ]);
      setTemplates(tplList);
      templatesRef.current = tplList;
      setFonts(fontList);
      applyProjectState(state, tplList);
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
        if (!chosenPath && isTauriRuntime()) {
          setSaveStatus(dirtyRef.current ? "unsaved" : "saved");
          return;
        }
      }
      const next = await ipc.saveProject(chosenPath, currentDoc);
      setDoc(next.document);
      setPagination(next.pagination);
      setPreset(next.preset);
      if (next.template) setActiveTemplate(next.template);
      dirtyRef.current = false;
      setSaveStatus("saved");
      setErrorMsg(null);
    } catch (err) {
      setSaveStatus("unsaved");
      setErrorMsg(err instanceof Error ? err.message : String(err));
    }
  }, []);

  const runSyncNow = useCallback(
    async (blocks: ScriptBlock[], meta?: DocumentMetaPatch) => {
      const seq = ++syncSeqRef.current;
      try {
        const res = await ipc.syncBlocksAndPaginate(blocks, meta);
        if (seq !== syncSeqRef.current) return;
        setPagination(res.pagination);
        setPreset(res.preset);
        if (res.template) setActiveTemplate(res.template);
        void refreshAnalytics();
      } catch (err) {
        if (seq === syncSeqRef.current) {
          setErrorMsg(err instanceof Error ? err.message : String(err));
        }
      }
    },
    [refreshAnalytics]
  );

  const scheduleSyncAndSave = useCallback(
    (blocks: ScriptBlock[], meta?: DocumentMetaPatch, immediate = false) => {
      dirtyRef.current = true;
      setSaveStatus("unsaved");

      if (meta) {
        pendingMetaRef.current = {
          ...(pendingMetaRef.current ?? {}),
          ...meta,
        };
      }

      if (paginateTimerRef.current !== null) {
        window.clearTimeout(paginateTimerRef.current);
        paginateTimerRef.current = null;
      }

      if (immediate) {
        const mergedMeta = pendingMetaRef.current ?? undefined;
        pendingMetaRef.current = null;
        void runSyncNow(blocks, mergedMeta);
      } else {
        paginateTimerRef.current = window.setTimeout(() => {
          paginateTimerRef.current = null;
          const mergedMeta = pendingMetaRef.current ?? undefined;
          pendingMetaRef.current = null;
          void runSyncNow(blocks, mergedMeta);
        }, PAGINATE_DEBOUNCE_MS);
      }

      if (autosaveTimerRef.current !== null) window.clearTimeout(autosaveTimerRef.current);
      autosaveTimerRef.current = window.setTimeout(() => {
        void flushSave(false);
      }, AUTOSAVE_MS);
    },
    [flushSave, runSyncNow]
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
      const prev = docRef.current;
      if (!prev) return;
      let nextCustomTemplate =
        patch.custom_template !== undefined ? patch.custom_template : prev.custom_template;
      if (patch.paper_size && nextCustomTemplate) {
        nextCustomTemplate = {
          ...nextCustomTemplate,
          paper_size: patch.paper_size,
          page_width_mm: patch.paper_size === "a4" ? 210 : 215.9,
          page_height_mm: patch.paper_size === "a4" ? 297 : 279.4,
        };
      }
      const next: ScriptDocument = {
        ...prev,
        mode: patch.mode ?? prev.mode,
        layout_style: patch.layout_style ?? prev.layout_style,
        font_preset: patch.font_preset ?? prev.font_preset,
        paper_size: patch.paper_size ?? prev.paper_size,
        script_direction: patch.script_direction ?? prev.script_direction,
        template_id: patch.template_id ?? prev.template_id,
        custom_template: nextCustomTemplate,
      };
      docRef.current = next;
      const resolved = resolveEffectiveTemplate(next, templatesRef.current);
      setDoc(next);
      setActiveTemplate(resolved);
      setPreset(templateToLayoutPreset(resolved));
      scheduleSyncAndSave(
        next.blocks,
        nextCustomTemplate !== prev.custom_template && patch.custom_template === undefined
          ? { ...patch, custom_template: nextCustomTemplate }
          : patch,
        true
      );
    },
    [scheduleSyncAndSave]
  );

  const handleChangeScriptDir = useCallback(
    (scriptDir: ScriptDirection) => {
      handleMetaChange({ script_direction: scriptDir });
    },
    [handleMetaChange]
  );

  const handleApplyTemplateById = useCallback(
    (templateId: string) => {
      const found = templatesRef.current.find((tpl) => tpl.id === templateId);
      if (!found) return;
      const layoutStyle: LayoutStyle =
        found.dialogue_layout === "inline_hanging_column"
          ? "iranian_classic_inline"
          : "final_draft_rtl_block";
      const fontPreset = found.default_font_family.toLowerCase().includes("parastoo")
        ? "parastoo"
        : "vazirmatn";
      handleMetaChange({
        template_id: found.id,
        custom_template: found.is_builtin ? null : structuredClone(found),
        mode: found.base_mode,
        paper_size: found.paper_size,
        layout_style: layoutStyle,
        font_preset: fontPreset,
        script_direction: found.default_direction,
      });
    },
    [handleMetaChange]
  );

  const handleApplyTemplateDefinition = useCallback(
    (tpl: TemplateDefinition) => {
      const layoutStyle: LayoutStyle =
        tpl.dialogue_layout === "inline_hanging_column"
          ? "iranian_classic_inline"
          : "final_draft_rtl_block";
      const fontPreset = tpl.default_font_family.toLowerCase().includes("parastoo")
        ? "parastoo"
        : "vazirmatn";
      const cloned = structuredClone(tpl);
      handleMetaChange({
        template_id: cloned.id,
        custom_template: cloned,
        mode: cloned.base_mode,
        paper_size: cloned.paper_size,
        layout_style: layoutStyle,
        font_preset: fontPreset,
        script_direction: cloned.default_direction,
      });
    },
    [handleMetaChange]
  );

  const handleSaveCustomTemplate = useCallback(
    async (tpl: TemplateDefinition) => {
      const updatedList = await ipc.saveCustomTemplate(tpl);
      setTemplates(updatedList);
      templatesRef.current = updatedList;
      if (docRef.current?.template_id === tpl.id) {
        handleApplyTemplateDefinition(tpl);
      }
    },
    [handleApplyTemplateDefinition]
  );

  const handleDeleteCustomTemplate = useCallback(
    async (templateId: string) => {
      const updatedList = await ipc.deleteCustomTemplate(templateId);
      setTemplates(updatedList);
      templatesRef.current = updatedList;
      if (docRef.current?.template_id === templateId) {
        handleApplyTemplateById("final_draft_rtl_block");
      }
    },
    [handleApplyTemplateById]
  );

  const handleUpdateCustomSmartType = useCallback(
    async (entries: [string, string][]) => {
      const next = await ipc.updateCustomSmartType(entries);
      setDoc(next.document);
      setPagination(next.pagination);
      setPreset(next.preset);
      if (next.template) setActiveTemplate(next.template);
      dirtyRef.current = next.dirty;
      setSaveStatus(next.dirty ? "unsaved" : "saved");
      if (autosaveTimerRef.current !== null) window.clearTimeout(autosaveTimerRef.current);
      autosaveTimerRef.current = window.setTimeout(() => {
        void flushSave(false);
      }, AUTOSAVE_MS);
    },
    [flushSave]
  );

  // Flush autosave on window blur / beforeunload & create 10-min snapshots
  // Note: Ctrl+B is reserved for Bold text; Scene Navigator toggle uses Ctrl+\.
  useEffect(() => {
    const onBlur = () => {
      if (dirtyRef.current) void flushSave(false);
    };
    const onBeforeUnload = () => {
      if (dirtyRef.current) void flushSave(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      if (mod && !e.shiftKey && e.key.toLowerCase() === "s") {
        e.preventDefault();
        void flushSave(false);
      } else if (mod && e.shiftKey && e.key.toLowerCase() === "s") {
        e.preventDefault();
        void flushSave(true);
      } else if (onToggleNavigator && mod && (e.key === "\\" || e.code === "Backslash")) {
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
    async (template: ProjectTemplate, templateId?: string | null) => {
      try {
        const chosenTpl = templateId
          ? templatesRef.current.find((x) => x.id === templateId)
          : undefined;
        const mode: ScriptMode =
          chosenTpl?.base_mode ??
          (template === "sample_stage_play" ? "stage_play" : docRef.current?.mode ?? "screenplay");
        const style: LayoutStyle = chosenTpl
          ? chosenTpl.dialogue_layout === "inline_hanging_column"
            ? "iranian_classic_inline"
            : "final_draft_rtl_block"
          : template === "sample_stage_play"
          ? "iranian_classic_inline"
          : docRef.current?.layout_style ?? "final_draft_rtl_block";
        const next = await ipc.newProject(mode, style, template, templateId ?? null);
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

  const handleQuickPdfExport = useCallback(async () => {
    const current = docRef.current;
    if (!current) return;
    try {
      const baseName =
        (current.title_page.title || "script").replace(/[<>:"/\\|?*]+/g, "_").trim() || "script";
      const defaultFile = `${baseName}.pdf`;
      let targetPath: string | null = defaultFile;
      if (isTauriRuntime()) {
        targetPath = await pickSavePath(defaultFile, [{ name: "PDF (Typst)", extensions: ["pdf"] }]);
        if (!targetPath) return;
      }
      const res = await ipc.exportDocument("pdf", targetPath, {
        include_title_page: true,
        include_scene_numbers: true,
      });
      showToast(t.exportSuccess(res.byte_len));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    }
  }, [showToast, t]);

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
        if (next.template) setActiveTemplate(next.template);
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
    docRef,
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
  };
}
