import { invoke } from "@tauri-apps/api/core";
import { open, save } from "@tauri-apps/plugin-dialog";
import type {
  AppSettings,
  BeatCard,
  DiffReport,
  DocumentMetaPatch,
  ExportFormat,
  ExportResultDto,
  FontCatalogEntry,
  FontDiagnostics,
  HygieneResponseDto,
  ImportFormat,
  LayoutStyle,
  PagePreviewSvg,
  PdfExportOptions,
  ProjectStateDto,
  ProjectTemplate,
  RecoverySlotInfo,
  ScriptAnalytics,
  ScriptBlock,
  ScriptDocument,
  ScriptMode,
  SmartTypeCategory,
  SnapshotMeta,
  SyncResponseDto,
  TemplateDefinition,
  ZwnjSuggestion,
} from "./types";

let fallbackPromise: Promise<typeof import("./browserFallback")> | null = null;
function getFallback() {
  if (!fallbackPromise) fallbackPromise = import("./browserFallback");
  return fallbackPromise.then((m) => m.browserFallback);
}

export function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

export interface FileFilter {
  name: string;
  extensions: string[];
}

export async function pickOpenPath(filters: FileFilter[]): Promise<string | null> {
  if (!isTauriRuntime()) return null;
  const selected = await open({ multiple: false, directory: false, filters });
  return typeof selected === "string" ? selected : null;
}

export async function pickSavePath(
  defaultPath: string,
  filters: FileFilter[]
): Promise<string | null> {
  if (!isTauriRuntime()) return null;
  const selected = await save({ defaultPath, filters });
  return typeof selected === "string" ? selected : null;
}

export const ipc = {
  appHealth(): Promise<string> {
    return isTauriRuntime()
      ? invoke<string>("app_health")
      : getFallback().then((fb) => fb.appHealth());
  },

  getProjectState(): Promise<ProjectStateDto> {
    return isTauriRuntime()
      ? invoke<ProjectStateDto>("get_project_state")
      : getFallback().then((fb) => fb.getProjectState());
  },

  newProject(
    mode: ScriptMode,
    layoutStyle: LayoutStyle,
    template: ProjectTemplate = "blank",
    templateId?: string | null
  ): Promise<ProjectStateDto> {
    return isTauriRuntime()
      ? invoke<ProjectStateDto>("new_project", {
          mode,
          layout_style: layoutStyle,
          template,
          template_id: templateId ?? null,
        })
      : getFallback().then((fb) => fb.newProject(mode, layoutStyle, template, templateId));
  },

  openProject(path: string): Promise<ProjectStateDto> {
    return isTauriRuntime()
      ? invoke<ProjectStateDto>("open_project", { path })
      : getFallback().then((fb) => fb.openProject(path));
  },

  saveProject(
    path?: string | null,
    document?: ScriptDocument | null
  ): Promise<ProjectStateDto> {
    return isTauriRuntime()
      ? invoke<ProjectStateDto>("save_project", {
          path: path ?? null,
          document: document ?? null,
        })
      : getFallback().then((fb) => fb.saveProject(path, document));
  },

  listSnapshots(): Promise<SnapshotMeta[]> {
    return isTauriRuntime()
      ? invoke<SnapshotMeta[]>("list_snapshots")
      : getFallback().then((fb) => fb.listSnapshots());
  },

  createSnapshot(label: string): Promise<SnapshotMeta> {
    return isTauriRuntime()
      ? invoke<SnapshotMeta>("create_snapshot", { label })
      : getFallback().then((fb) => fb.createSnapshot(label));
  },

  restoreSnapshot(snapshotId: string): Promise<ProjectStateDto> {
    return isTauriRuntime()
      ? invoke<ProjectStateDto>("restore_snapshot", { snapshot_id: snapshotId })
      : getFallback().then((fb) => fb.restoreSnapshot(snapshotId));
  },

  compareSnapshot(snapshotId: string): Promise<DiffReport> {
    return isTauriRuntime()
      ? invoke<DiffReport>("compare_snapshot", { snapshot_id: snapshotId })
      : getFallback().then((fb) => fb.compareSnapshot(snapshotId));
  },

  syncBlocksAndPaginate(
    blocks: ScriptBlock[],
    meta?: DocumentMetaPatch | null
  ): Promise<SyncResponseDto> {
    return isTauriRuntime()
      ? invoke<SyncResponseDto>("sync_blocks_and_paginate", {
          blocks,
          meta: meta ?? null,
        })
      : getFallback().then((fb) => fb.syncBlocksAndPaginate(blocks, meta));
  },

  querySmartType(
    category: SmartTypeCategory,
    prefix: string,
    currentSceneIdx: number,
    limit = 10
  ): Promise<string[]> {
    return isTauriRuntime()
      ? invoke<string[]>("query_smart_type", {
          category,
          prefix,
          current_scene_idx: currentSceneIdx,
          limit,
        })
      : getFallback().then((fb) => fb.querySmartType(category, prefix, currentSceneIdx, limit));
  },

  applyAutoZwnj(textBeforeCursor: string): Promise<ZwnjSuggestion | null> {
    return isTauriRuntime()
      ? invoke<ZwnjSuggestion | null>("apply_auto_zwnj", {
          text_before_cursor: textBeforeCursor,
        })
      : getFallback().then((fb) => fb.applyAutoZwnj(textBeforeCursor));
  },

  runDocumentHygiene(): Promise<HygieneResponseDto> {
    return isTauriRuntime()
      ? invoke<HygieneResponseDto>("run_document_hygiene")
      : getFallback().then((fb) => fb.runDocumentHygiene());
  },

  saveBeatBoard(beats: BeatCard[]): Promise<ProjectStateDto> {
    return isTauriRuntime()
      ? invoke<ProjectStateDto>("save_beat_board", { beats })
      : getFallback().then((fb) => fb.saveBeatBoard(beats));
  },

  linkBeatToScene(
    beatId: string,
    sceneId: string | null,
    createSceneIfNone: boolean
  ): Promise<ProjectStateDto> {
    return isTauriRuntime()
      ? invoke<ProjectStateDto>("link_beat_to_scene", {
          beat_id: beatId,
          scene_id: sceneId,
          create_scene_if_none: createSceneIfNone,
        })
      : getFallback().then((fb) => fb.linkBeatToScene(beatId, sceneId, createSceneIfNone));
  },

  reorderScenes(sceneIds: string[]): Promise<ProjectStateDto> {
    return isTauriRuntime()
      ? invoke<ProjectStateDto>("reorder_scenes", { scene_ids: sceneIds })
      : getFallback().then((fb) => fb.reorderScenes(sceneIds));
  },

  getScriptAnalytics(): Promise<ScriptAnalytics> {
    return isTauriRuntime()
      ? invoke<ScriptAnalytics>("get_script_analytics")
      : getFallback().then((fb) => fb.getScriptAnalytics());
  },

  exportDocument(
    format: ExportFormat,
    path: string,
    pdfOptions?: PdfExportOptions | null
  ): Promise<ExportResultDto> {
    return isTauriRuntime()
      ? invoke<ExportResultDto>("export_document", {
          format,
          path,
          pdf_options: pdfOptions ?? null,
        })
      : getFallback().then((fb) => fb.exportDocument(format, path, pdfOptions ?? null));
  },

  importDocument(format: ImportFormat, path: string): Promise<ProjectStateDto> {
    return isTauriRuntime()
      ? invoke<ProjectStateDto>("import_document", { format, path })
      : getFallback().then((fb) => fb.importDocument());
  },

  listSystemFonts(): Promise<FontCatalogEntry[]> {
    return isTauriRuntime()
      ? invoke<FontCatalogEntry[]>("list_system_fonts")
      : getFallback().then((fb) => fb.listSystemFonts());
  },

  listTemplates(): Promise<TemplateDefinition[]> {
    return isTauriRuntime()
      ? invoke<TemplateDefinition[]>("list_templates")
      : getFallback().then((fb) => fb.listTemplates());
  },

  saveCustomTemplate(template: TemplateDefinition): Promise<TemplateDefinition[]> {
    return isTauriRuntime()
      ? invoke<TemplateDefinition[]>("save_custom_template", { template })
      : getFallback().then((fb) => fb.saveCustomTemplate(template));
  },

  deleteCustomTemplate(templateId: string): Promise<TemplateDefinition[]> {
    return isTauriRuntime()
      ? invoke<TemplateDefinition[]>("delete_custom_template", {
          template_id: templateId,
        })
      : getFallback().then((fb) => fb.deleteCustomTemplate(templateId));
  },

  updateCustomSmartType(entries: [string, string][]): Promise<ProjectStateDto> {
    return isTauriRuntime()
      ? invoke<ProjectStateDto>("update_custom_smart_type", { entries })
      : getFallback().then((fb) => fb.updateCustomSmartType(entries));
  },

  getAppSettings(): Promise<AppSettings> {
    return isTauriRuntime()
      ? invoke<AppSettings>("get_app_settings")
      : getFallback().then((fb) => fb.getAppSettings());
  },

  updateAppSettings(settings: AppSettings): Promise<AppSettings> {
    return isTauriRuntime()
      ? invoke<AppSettings>("update_app_settings", { settings })
      : getFallback().then((fb) => fb.updateAppSettings(settings));
  },

  resetAppSettings(): Promise<AppSettings> {
    return isTauriRuntime()
      ? invoke<AppSettings>("reset_app_settings")
      : getFallback().then((fb) => fb.resetAppSettings());
  },

  checkRecovery(): Promise<RecoverySlotInfo | null> {
    return isTauriRuntime()
      ? invoke<RecoverySlotInfo | null>("check_recovery")
      : getFallback().then((fb) => fb.checkRecovery());
  },

  restoreRecovery(slotId?: string | null): Promise<ProjectStateDto> {
    return isTauriRuntime()
      ? invoke<ProjectStateDto>("restore_recovery", { slot_id: slotId ?? null })
      : getFallback().then((fb) => fb.restoreRecovery(slotId));
  },

  discardRecovery(): Promise<void> {
    return isTauriRuntime()
      ? invoke<void>("discard_recovery")
      : getFallback().then((fb) => fb.discardRecovery());
  },

  importWebFile(filename: string, content: string): Promise<ProjectStateDto> {
    return getFallback().then((fb) => fb.importWebFile(filename, content));
  },

  validateTemplateFonts(template?: TemplateDefinition | null): Promise<FontDiagnostics> {
    return isTauriRuntime()
      ? invoke<FontDiagnostics>("validate_template_fonts", {
          template: template ?? null,
        })
      : getFallback().then((fb) => fb.validateTemplateFonts(template));
  },

  renderPagePreviewSvg(
    pageIndex: number,
    options?: Partial<PdfExportOptions> | null
  ): Promise<PagePreviewSvg> {
    const opts: PdfExportOptions = {
      include_title_page: options?.include_title_page ?? true,
      include_scene_numbers: options?.include_scene_numbers ?? true,
      include_ghost_beats: options?.include_ghost_beats ?? false,
      batch_recipients: options?.batch_recipients ?? [],
    };
    return isTauriRuntime()
      ? invoke<PagePreviewSvg>("render_page_preview_svg", {
          page_index: pageIndex,
          options: opts,
        })
      : getFallback().then((fb) => fb.renderPagePreviewSvg(pageIndex, opts));
  },
};
