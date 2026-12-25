import { useCallback, useEffect, useRef, useState } from "react";
import { ipc, isTauriRuntime, pickOpenPath, pickSavePath } from "../ipc/client";
import { assignLockedSceneNumbers } from "../ipc/diff";
import { generateId, toPersianDigits } from "../ipc/persianLocal";
import {
  BUILTIN_TEMPLATES,
  resolveEffectiveTemplate,
  templateToLayoutPreset,
} from "../ipc/templates";
import {
  addBlockAlternate,
  applyFormatIssueFix,
  clampCheatLevel,
  cycleBlockAlternate,
  getBlockAlternates,
  remapBlockTagsAfterEdit,
  removeActiveAlternate,
  tagAllOccurrences,
} from "../ipc/studioTools";
import type {
  AutosavePolicy,
  BeatCard,
  ContinuationConfig,
  DocumentMetaPatch,
  ElementKind,
  FontCatalogEntry,
  FormatIssue,
  LayoutPreset,
  LayoutStyle,
  PaginationMap,
  ProductionTag,
  ProjectStateDto,
  ProjectTemplate,
  RecoverySlotInfo,
  RevisionSet,
  ScriptAnalytics,
  ScriptBlock,
  ScriptDirection,
  ScriptDocument,
  ScriptMode,
  ScriptNote,
  TagCategory,
  TemplateDefinition,
  TitlePage,
} from "../ipc/types";
import type { Messages } from "../i18n/messages";
import type { SaveStatus } from "../components/StatusBar";

const DEFAULT_AUTOSAVE_MS = 1500;
const PAGINATE_DEBOUNCE_MS = 120;

export interface UseProjectSessionOptions {
  t: Messages;
  autosavePolicy?: AutosavePolicy;
  onResetViewMode?: () => void;
  onToggleNavigator?: () => void;
}

export function useProjectSession({
  t,
  autosavePolicy,
  onResetViewMode,
  onToggleNavigator,
}: UseProjectSessionOptions) {
  const autosaveEnabled = autosavePolicy?.enabled ?? true;
  const autosaveDebounceMs = Math.max(
    400,
    Math.min(15000, autosavePolicy?.debounce_ms ?? DEFAULT_AUTOSAVE_MS)
  );
  const autoSnapshotMinutes = autosavePolicy?.auto_snapshot_interval_min ?? 10;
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
  const [recoveryInfo, setRecoveryInfo] = useState<RecoverySlotInfo | null>(null);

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
      const [state, tplList, fontList, pendingRecovery] = await Promise.all([
        ipc.getProjectState(),
        ipc.listTemplates().catch(() => [...BUILTIN_TEMPLATES]),
        ipc.listSystemFonts().catch(() => []),
        ipc.checkRecovery().catch(() => null),
      ]);
      setTemplates(tplList);
      templatesRef.current = tplList;
      setFonts(fontList);
      setRecoveryInfo(pendingRecovery);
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
      dirtyRef.current = next.dirty;
      setSaveStatus(next.dirty ? "draft" : "saved");
      if (!next.dirty) setRecoveryInfo(null);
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
      if (autosaveEnabled) {
        autosaveTimerRef.current = window.setTimeout(() => {
          void flushSave(false);
        }, autosaveDebounceMs);
      }
    },
    [autosaveDebounceMs, autosaveEnabled, flushSave, runSyncNow]
  );

  const handleBlocksChange = useCallback(
    (blocks: ScriptBlock[]) => {
      const prevDoc = docRef.current;
      let nextTags = prevDoc?.tags;
      let tagsChanged = false;
      if (prevDoc && prevDoc.tags && prevDoc.tags.length > 0) {
        const prevTextById = new Map<string, string>();
        for (const b of prevDoc.blocks) prevTextById.set(b.id, b.text);
        let workingTags = prevDoc.tags;
        const taggedBlockIds = new Set(workingTags.map((tg) => tg.block_id));
        for (const b of blocks) {
          if (taggedBlockIds.has(b.id) && prevTextById.get(b.id) !== b.text) {
            workingTags = remapBlockTagsAfterEdit(workingTags, b.id, b.text);
            tagsChanged = true;
          }
        }
        if (tagsChanged) nextTags = workingTags;
      }

      if (prevDoc) {
        docRef.current = tagsChanged
          ? { ...prevDoc, blocks, tags: nextTags }
          : { ...prevDoc, blocks };
      }
      setDoc((prev) =>
        prev ? (tagsChanged ? { ...prev, blocks, tags: nextTags } : { ...prev, blocks }) : prev
      );
      scheduleSyncAndSave(blocks, tagsChanged ? { tags: nextTags } : undefined);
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
        notes: patch.notes ?? prev.notes,
        revisions: patch.revisions ?? prev.revisions,
        active_revision_id:
          patch.active_revision_id !== undefined
            ? patch.active_revision_id
            : prev.active_revision_id,
        scenes_locked:
          patch.scenes_locked !== undefined ? patch.scenes_locked : prev.scenes_locked,
        tags: patch.tags !== undefined ? patch.tags : prev.tags,
        tag_categories:
          patch.tag_categories !== undefined ? patch.tag_categories : prev.tag_categories,
        continuation_config:
          patch.continuation_config !== undefined
            ? patch.continuation_config
            : prev.continuation_config,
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
      if (autosaveEnabled) {
        autosaveTimerRef.current = window.setTimeout(() => {
          void flushSave(false);
        }, autosaveDebounceMs);
      }
    },
    [autosaveDebounceMs, autosaveEnabled, flushSave]
  );

  // Flush autosave on window blur / beforeunload & create periodic snapshots
  useEffect(() => {
    const onBlur = () => {
      if (autosaveEnabled && dirtyRef.current) void flushSave(false);
    };
    const onBeforeUnload = () => {
      if (autosaveEnabled && dirtyRef.current) void flushSave(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      if (mod && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "s") {
        e.preventDefault();
        void flushSave(false);
      } else if (mod && !e.altKey && e.shiftKey && e.key.toLowerCase() === "s") {
        e.preventDefault();
        void flushSave(true);
      }
    };
    window.addEventListener("blur", onBlur);
    window.addEventListener("beforeunload", onBeforeUnload);
    window.addEventListener("keydown", onKeyDown);

    const snapId =
      autoSnapshotMinutes > 0
        ? window.setInterval(async () => {
            try {
              await ipc.createSnapshot("پشتیبان خودکار");
              showToast(t.snapshotCreated);
            } catch {
              // Ignore transient background snapshot error.
            }
          }, autoSnapshotMinutes * 60 * 1000)
        : null;

    return () => {
      window.removeEventListener("blur", onBlur);
      window.removeEventListener("beforeunload", onBeforeUnload);
      window.removeEventListener("keydown", onKeyDown);
      if (snapId !== null) window.clearInterval(snapId);
    };
  }, [autoSnapshotMinutes, autosaveEnabled, flushSave, onToggleNavigator, showToast, t.snapshotCreated]);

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
        if (autosaveEnabled) {
          autosaveTimerRef.current = window.setTimeout(() => {
            void flushSave(false);
          }, autosaveDebounceMs);
        }
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : String(err));
        throw err;
      }
    },
    [autosaveDebounceMs, autosaveEnabled, flushSave]
  );

  const handleSendBeatToScene = useCallback(
    async (beatId: string) => {
      try {
        const next = await ipc.linkBeatToScene(beatId, null, true);
        applyProjectState(next);
        showToast(t.beatSentToast);
        if (autosaveTimerRef.current !== null) window.clearTimeout(autosaveTimerRef.current);
        if (autosaveEnabled) {
          autosaveTimerRef.current = window.setTimeout(() => {
            void flushSave(false);
          }, autosaveDebounceMs);
        }
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : String(err));
      }
    },
    [applyProjectState, autosaveDebounceMs, autosaveEnabled, flushSave, showToast, t.beatSentToast]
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

  const handleUpdateNotes = useCallback(
    (notes: ScriptNote[]) => {
      handleMetaChange({ notes });
    },
    [handleMetaChange]
  );

  const handleUpdateRevisions = useCallback(
    (revisions: RevisionSet[], activeRevisionId: string | null) => {
      handleMetaChange({ revisions, active_revision_id: activeRevisionId });
    },
    [handleMetaChange]
  );

  const handleClearRevisionMarks = useCallback(() => {
    const current = docRef.current;
    if (!current) return;
    const nextBlocks = current.blocks.map((b) =>
      b.revision_id ? { ...b, revision_id: null } : b
    );
    const next: ScriptDocument = { ...current, blocks: nextBlocks };
    docRef.current = next;
    setDoc(next);
    setDocVersion((v) => v + 1);
    scheduleSyncAndSave(nextBlocks, undefined, true);
  }, [scheduleSyncAndSave]);

  const handleToggleSceneLock = useCallback(() => {
    const current = docRef.current;
    if (!current) return;
    const nextLocked = !current.scenes_locked;
    const numbered = assignLockedSceneNumbers(
      current.blocks,
      nextLocked,
      current.script_direction ?? "rtl"
    );
    const next: ScriptDocument = {
      ...current,
      scenes_locked: nextLocked,
      blocks: numbered,
    };
    docRef.current = next;
    setDoc(next);
    setDocVersion((v) => v + 1);
    scheduleSyncAndSave(numbered, { scenes_locked: nextLocked }, true);
  }, [scheduleSyncAndSave]);

  const handleToggleOmitScene = useCallback(
    (activeBlockId: string | null) => {
      const current = docRef.current;
      if (!current) return;
      let targetSceneIdx = -1;
      if (activeBlockId) {
        const activeIdx = current.blocks.findIndex((b) => b.id === activeBlockId);
        for (let i = activeIdx >= 0 ? activeIdx : 0; i >= 0; i -= 1) {
          if (current.blocks[i]?.kind === "scene_heading") {
            targetSceneIdx = i;
            break;
          }
        }
      }
      if (targetSceneIdx === -1) {
        targetSceneIdx = current.blocks.findIndex((b) => b.kind === "scene_heading");
      }
      if (targetSceneIdx === -1) return;

      const nextBlocks = current.blocks.map((b, i) =>
        i === targetSceneIdx ? { ...b, omitted: !b.omitted } : b
      );
      const next: ScriptDocument = { ...current, blocks: nextBlocks };
      docRef.current = next;
      setDoc(next);
      setDocVersion((v) => v + 1);
      scheduleSyncAndSave(nextBlocks, undefined, true);
    },
    [scheduleSyncAndSave]
  );

  const commitBlocksTransform = useCallback(
    (nextBlocks: ScriptBlock[], bumpVersion = true, immediate = true) => {
      const current = docRef.current;
      if (!current) return;
      const next: ScriptDocument = { ...current, blocks: nextBlocks };
      docRef.current = next;
      setDoc(next);
      if (bumpVersion) setDocVersion((v) => v + 1);
      scheduleSyncAndSave(nextBlocks, undefined, immediate);
    },
    [scheduleSyncAndSave]
  );

  const handleStoreAlternate = useCallback(
    (blockId: string | null) => {
      const current = docRef.current;
      if (!current || !blockId) return;
      const nextBlocks = current.blocks.map((b) =>
        b.id === blockId ? addBlockAlternate(b) : b
      );
      commitBlocksTransform(nextBlocks, true, true);
    },
    [commitBlocksTransform]
  );

  const handleCycleAlternate = useCallback(
    (blockId: string, delta: 1 | -1) => {
      const current = docRef.current;
      if (!current) return;
      const nextBlocks = current.blocks.map((b) =>
        b.id === blockId ? cycleBlockAlternate(b, delta) : b
      );
      commitBlocksTransform(nextBlocks, true, true);
    },
    [commitBlocksTransform]
  );

  const handleRemoveAlternate = useCallback(
    (blockId: string) => {
      const current = docRef.current;
      if (!current) return;
      const nextBlocks = current.blocks.map((b) =>
        b.id === blockId ? removeActiveAlternate(b) : b
      );
      commitBlocksTransform(nextBlocks, true, true);
    },
    [commitBlocksTransform]
  );

  const handleSetBlockCheat = useCallback(
    (blockId: string | null, deltaOrReset: -1 | 0 | 1) => {
      const current = docRef.current;
      if (!current || !blockId) return;
      const nextBlocks = current.blocks.map((b) => {
        if (b.id !== blockId) return b;
        const nextLevel =
          deltaOrReset === 0 ? 0 : clampCheatLevel((b.cheat_level ?? 0) + deltaOrReset);
        return { ...b, cheat_level: nextLevel === 0 ? null : nextLevel };
      });
      commitBlocksTransform(nextBlocks, true, true);
    },
    [commitBlocksTransform]
  );

  const handleToggleBookmark = useCallback(
    (blockId: string | null, customLabel?: string) => {
      const current = docRef.current;
      if (!current || !blockId) return;
      const nextBlocks = current.blocks.map((b) => {
        if (b.id !== blockId) return b;
        if (customLabel !== undefined) {
          const clean = customLabel.trim();
          return { ...b, bookmark_label: clean || null };
        }
        if (b.bookmark_label && b.bookmark_label.trim()) {
          return { ...b, bookmark_label: null };
        }
        const fallback = b.text.trim().slice(0, 36) || "نشانک";
        return { ...b, bookmark_label: fallback };
      });
      commitBlocksTransform(nextBlocks, true, true);
    },
    [commitBlocksTransform]
  );

  const handleUpdateBlockText = useCallback(
    (blockId: string, nextText: string) => {
      const current = docRef.current;
      if (!current) return;
      const updateOne = (b: ScriptBlock): ScriptBlock => {
        if (b.id !== blockId) return b;
        const { takes, activeIndex } = getBlockAlternates(b);
        const updatedAlternates =
          takes.length > 1
            ? takes.map((take, idx) => (idx === activeIndex ? nextText : take))
            : b.alternates;
        return {
          ...b,
          text: nextText,
          spans: null,
          alternates: updatedAlternates ?? null,
        };
      };
      const nextBlocks = current.blocks.map((b) => {
        if (b.id === blockId) return updateOne(b);
        if (b.kind === "dual_dialogue" && b.dual_columns) {
          return {
            ...b,
            dual_columns: [
              b.dual_columns[0].map(updateOne),
              b.dual_columns[1].map(updateOne),
            ] as [ScriptBlock[], ScriptBlock[]],
          };
        }
        return b;
      });
      commitBlocksTransform(nextBlocks, true, false);
    },
    [commitBlocksTransform]
  );

  const handleUpdateTags = useCallback(
    (tags: ProductionTag[]) => {
      handleMetaChange({ tags });
    },
    [handleMetaChange]
  );

  const handleAddTag = useCallback(
    (tag: Omit<ProductionTag, "id">) => {
      const current = docRef.current;
      if (!current) return;
      const existing = current.tags ?? [];
      const dup = existing.some(
        (tItem) =>
          tItem.block_id === tag.block_id &&
          tItem.category_id === tag.category_id &&
          tItem.start_char === tag.start_char &&
          tItem.end_char === tag.end_char
      );
      if (dup) return;
      handleMetaChange({
        tags: [...existing, { ...tag, id: generateId("tag") }],
      });
    },
    [handleMetaChange]
  );

  const handleTagAllOccurrences = useCallback(
    (categoryId: string, phrase: string) => {
      const current = docRef.current;
      if (!current) return;
      const nextTags = tagAllOccurrences(
        current.blocks,
        categoryId,
        phrase,
        current.tags ?? []
      );
      handleMetaChange({ tags: nextTags });
    },
    [handleMetaChange]
  );

  const handleRemoveTag = useCallback(
    (tagId: string) => {
      const current = docRef.current;
      if (!current) return;
      handleMetaChange({
        tags: (current.tags ?? []).filter((tItem) => tItem.id !== tagId),
      });
    },
    [handleMetaChange]
  );

  const handleUpdateTagCategories = useCallback(
    (tag_categories: TagCategory[]) => {
      handleMetaChange({ tag_categories });
    },
    [handleMetaChange]
  );

  const handleUpdateContinuationConfig = useCallback(
    (continuation_config: ContinuationConfig) => {
      handleMetaChange({ continuation_config });
    },
    [handleMetaChange]
  );

  const handleApplyFormatFix = useCallback(
    (issue: FormatIssue) => {
      const current = docRef.current;
      if (!current) return;
      const nextBlocks = applyFormatIssueFix(current.blocks, issue);
      commitBlocksTransform(nextBlocks, true, true);
    },
    [commitBlocksTransform]
  );

  const handleApplyAllFormatFixes = useCallback(
    (issues: FormatIssue[]) => {
      const current = docRef.current;
      if (!current) return;
      let nextBlocks = current.blocks;
      for (const issue of issues) {
        if (issue.auto_fixable) {
          nextBlocks = applyFormatIssueFix(nextBlocks, issue);
        }
      }
      commitBlocksTransform(nextBlocks, true, true);
    },
    [commitBlocksTransform]
  );

  const handleRestoreRecovery = useCallback(async () => {
    try {
      const next = await ipc.restoreRecovery(recoveryInfo?.slot_id ?? null);
      setRecoveryInfo(null);
      applyProjectState(next);
      showToast(t.recoveryRestoredToast);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    }
  }, [applyProjectState, recoveryInfo, showToast, t.recoveryRestoredToast]);

  const handleDiscardRecovery = useCallback(async () => {
    try {
      await ipc.discardRecovery();
      setRecoveryInfo(null);
      showToast(t.recoveryDiscardedToast);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : String(err));
    }
  }, [showToast, t.recoveryDiscardedToast]);

  return {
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
    handleUpdateTags,
    handleAddTag,
    handleTagAllOccurrences,
    handleRemoveTag,
    handleUpdateTagCategories,
    handleUpdateContinuationConfig,
    handleApplyFormatFix,
    handleApplyAllFormatFixes,
  };
}
