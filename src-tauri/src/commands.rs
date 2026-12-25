//! Typed Tauri v2 IPC commands and session management over `farsi-draft-core`.
//!
//! All file system access stays strictly inside Rust (frontend holds dialog-only permissions).

use std::collections::{HashMap, HashSet};
use std::path::{Component, Path, PathBuf};
use std::sync::Mutex;

use serde::{Deserialize, Serialize};
use tauri::State;

use farsi_draft_core::analytics::{compute_analytics, ScriptAnalytics};
use farsi_draft_core::codecs::docx::{export_docx, import_docx};
use farsi_draft_core::codecs::fdx::{export_fdx, import_fdx};
use farsi_draft_core::codecs::fountain::{export_fountain, import_fountain};
use farsi_draft_core::codecs::markdown::{export_markdown, import_markdown};
use farsi_draft_core::codecs::pdf_typst::{
    export_batch_watermarked_pdfs, export_pdf_with_options, render_page_preview_svg as core_render_page_preview_svg,
    PagePreviewSvg, PdfExportOptions,
};
use farsi_draft_core::diff::{diff_blocks, DiffReport};
use farsi_draft_core::fonts::{
    list_available_fonts, validate_template_fonts as core_validate_template_fonts,
    FontCatalogEntry, FontDiagnostics,
};
use farsi_draft_core::model::{
    blank_document, default_template_id_for_layout, new_id, starter_screenplay, starter_stage_play,
    BeatCard, ContinuationConfig, DialogueLayout, ElementKind, LayoutPreset, LayoutStyle,
    PaperSize, ProductionTag, RevisionSet, ScriptBlock, ScriptDirection, ScriptDocument,
    ScriptMode, ScriptNote, TagCategory, TemplateDefinition, TitlePage,
};
use farsi_draft_core::pagination::{paginate_document, PaginationMap};
use farsi_draft_core::persian::{
    apply_space_boundary_zwnj, clean_document_hygiene, HygieneReport, ZwnjSuggestion,
};
use farsi_draft_core::settings::AppSettings;
use farsi_draft_core::smart_type::{SmartTypeCategory, SmartTypeIndex};
use farsi_draft_core::storage::{ProjectStore, RecoverySlotInfo, RecoveryStore, SnapshotMeta};

use crate::templates::TemplateStore;

const MAX_IMPORT_BYTES: u64 = 20 * 1024 * 1024; // 20 MB guard aligned with codecs

pub struct ProjectSession {
    pub document: ScriptDocument,
    pub store: ProjectStore,
    pub templates: TemplateStore,
    pub settings: AppSettings,
    pub settings_path: Option<PathBuf>,
    pub recovery: Option<RecoveryStore>,
    pub file_path: Option<PathBuf>,
    pub smart_type: SmartTypeIndex,
    pub pagination: PaginationMap,
    pub dirty: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ProjectStateDto {
    pub document: ScriptDocument,
    pub pagination: PaginationMap,
    pub preset: LayoutPreset,
    pub template: TemplateDefinition,
    pub file_path: Option<String>,
    pub dirty: bool,
}

fn deserialize_double_option<'de, T, D>(deserializer: D) -> Result<Option<Option<T>>, D::Error>
where
    T: Deserialize<'de>,
    D: serde::Deserializer<'de>,
{
    Option::<T>::deserialize(deserializer).map(Some)
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct DocumentMetaPatch {
    pub mode: Option<ScriptMode>,
    pub layout_style: Option<LayoutStyle>,
    pub font_preset: Option<String>,
    pub paper_size: Option<PaperSize>,
    pub title_page: Option<TitlePage>,
    #[serde(default, deserialize_with = "deserialize_double_option")]
    pub watermark_text: Option<Option<String>>,
    pub custom_smart_type: Option<Vec<(String, String)>>,
    pub script_direction: Option<ScriptDirection>,
    pub template_id: Option<String>,
    pub custom_template: Option<TemplateDefinition>,
    pub notes: Option<Vec<ScriptNote>>,
    pub revisions: Option<Vec<RevisionSet>>,
    #[serde(default, deserialize_with = "deserialize_double_option")]
    pub active_revision_id: Option<Option<String>>,
    pub scenes_locked: Option<bool>,
    pub tags: Option<Vec<ProductionTag>>,
    #[serde(default, deserialize_with = "deserialize_double_option")]
    pub tag_categories: Option<Option<Vec<TagCategory>>>,
    #[serde(default, deserialize_with = "deserialize_double_option")]
    pub continuation_config: Option<Option<ContinuationConfig>>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SyncResponseDto {
    pub pagination: PaginationMap,
    pub preset: LayoutPreset,
    pub template: TemplateDefinition,
    pub dirty: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct HygieneResponseDto {
    pub document: ScriptDocument,
    pub pagination: PaginationMap,
    pub preset: LayoutPreset,
    pub report: HygieneReport,
    pub dirty: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ExportResultDto {
    pub path: String,
    pub byte_len: usize,
}

fn validate_path(raw: &str, allowed_exts: &[&str]) -> Result<PathBuf, String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() || trimmed.contains('\0') {
        return Err("invalid file path".to_string());
    }
    let path = PathBuf::from(trimmed);
    if path.components().any(|c| matches!(c, Component::ParentDir)) {
        return Err("path traversal ('..') is not allowed".to_string());
    }
    if !allowed_exts.is_empty() {
        let ext = path
            .extension()
            .and_then(|e| e.to_str())
            .map(|e| e.to_ascii_lowercase())
            .ok_or_else(|| "missing file extension".to_string())?;
        if !allowed_exts.iter().any(|allowed| *allowed == ext) {
            return Err(format!("unexpected file extension '.{ext}'"));
        }
    }
    Ok(path)
}

fn lock_session<'a>(
    state: &'a State<'_, Mutex<ProjectSession>>,
) -> Result<std::sync::MutexGuard<'a, ProjectSession>, String> {
    state
        .lock()
        .map_err(|_| "project session mutex poisoned".to_string())
}

fn layout_style_for_template(tpl: &TemplateDefinition) -> LayoutStyle {
    match tpl.dialogue_layout {
        DialogueLayout::StackedBlock => LayoutStyle::FinalDraftRtlBlock,
        DialogueLayout::InlineHangingColumn => LayoutStyle::IranianClassicInline,
    }
}

fn font_preset_for_template(tpl: &TemplateDefinition) -> String {
    if tpl.default_font_family.eq_ignore_ascii_case("parastoo") {
        "parastoo".to_string()
    } else if tpl.default_font_family.eq_ignore_ascii_case("vazirmatn") {
        "vazirmatn".to_string()
    } else {
        tpl.default_font_family.clone()
    }
}

impl ProjectSession {
    pub fn new() -> Self {
        Self::with_template_store(TemplateStore::in_memory())
    }

    pub fn with_template_store(templates: TemplateStore) -> Self {
        Self::with_stores(templates, None)
    }

    pub fn with_stores(templates: TemplateStore, settings_path: Option<PathBuf>) -> Self {
        Self::with_app_stores(templates, settings_path, None)
    }

    pub fn with_app_stores(
        templates: TemplateStore,
        settings_path: Option<PathBuf>,
        recovery_dir: Option<PathBuf>,
    ) -> Self {
        let document = starter_screenplay();
        let store = ProjectStore::open_in_memory().expect("in-memory SQLite store must initialize");
        let settings = settings_path
            .as_deref()
            .map(AppSettings::load_or_default)
            .unwrap_or_default();
        let smart_type = SmartTypeIndex::from_document(&document);
        let pagination = paginate_document(&document);
        Self {
            document,
            store,
            templates,
            settings,
            settings_path,
            recovery: recovery_dir.map(RecoveryStore::new),
            file_path: None,
            smart_type,
            pagination,
            dirty: false,
        }
    }

    pub fn refresh_derived(&mut self) {
        self.smart_type = SmartTypeIndex::from_document(&self.document);
        self.pagination = paginate_document(&self.document);
    }

    pub fn state_dto(&self) -> ProjectStateDto {
        let template = self.document.effective_template();
        let preset = LayoutPreset::from_template(&template);
        ProjectStateDto {
            document: self.document.clone(),
            pagination: self.pagination.clone(),
            preset,
            template,
            file_path: self
                .file_path
                .as_ref()
                .map(|p| p.to_string_lossy().to_string()),
            dirty: self.dirty,
        }
    }

    pub fn new_project(
        &mut self,
        mode: ScriptMode,
        layout_style: LayoutStyle,
        template: Option<&str>,
        template_id: Option<&str>,
    ) -> Result<ProjectStateDto, String> {
        let mut doc = match template.unwrap_or("blank") {
            "sample_screenplay" => starter_screenplay(),
            "sample_stage_play" => starter_stage_play(),
            _ => blank_document(mode, layout_style),
        };
        if template == Some("sample_screenplay") || template == Some("sample_stage_play") {
            // Preserve starter defaults unless caller explicitly selects a blank template.
            doc.id = new_id();
        }
        if let Some(tid) = template_id {
            if let Some(tpl) = self.templates.find_by_id(tid) {
                doc.template_id = tpl.id.clone();
                doc.script_direction = tpl.default_direction;
                doc.mode = tpl.base_mode;
                doc.paper_size = tpl.paper_size;
                doc.layout_style = layout_style_for_template(&tpl);
                doc.font_preset = font_preset_for_template(&tpl);
                doc.custom_template = if tpl.is_builtin { None } else { Some(tpl) };
            }
        }
        self.document = doc;
        self.store = ProjectStore::open_in_memory().map_err(|e| e.to_string())?;
        self.file_path = None;
        self.dirty = false;
        self.refresh_derived();
        Ok(self.state_dto())
    }

    pub fn open_project(&mut self, raw_path: &str) -> Result<ProjectStateDto, String> {
        let path = validate_path(raw_path, &["fdrst"])?;
        let store = ProjectStore::open_existing(&path).map_err(|e| e.to_string())?;
        let doc = store.load_document().map_err(|e| e.to_string())?;
        self.store = store;
        self.document = doc;
        self.file_path = Some(path);
        self.dirty = false;
        self.refresh_derived();
        Ok(self.state_dto())
    }

    pub fn save_project(
        &mut self,
        raw_path: Option<&str>,
        document: Option<ScriptDocument>,
    ) -> Result<ProjectStateDto, String> {
        if let Some(doc) = document {
            self.document = doc;
            self.refresh_derived();
        }

        if let Some(p) = raw_path {
            let path = validate_path(p, &["fdrst"])?;
            ensure_existing_parent_dir(&path)?;
            let mut disk_store = ProjectStore::open(&path).map_err(|e| e.to_string())?;
            disk_store
                .save_document(&self.document)
                .map_err(|e| e.to_string())?;
            self.store = disk_store;
            self.file_path = Some(path);
            self.dirty = false;
            if let Some(ref rec) = self.recovery {
                let _ = rec.clear_all();
            }
        } else if self.file_path.is_some() {
            self.store
                .save_document(&self.document)
                .map_err(|e| e.to_string())?;
            self.dirty = false;
            if let Some(ref rec) = self.recovery {
                let _ = rec.clear_all();
            }
        } else {
            self.store
                .save_document(&self.document)
                .map_err(|e| e.to_string())?;
            if let Some(ref rec) = self.recovery {
                rec.write_checkpoint(&self.document, None)
                    .map_err(|e| e.to_string())?;
            }
            // Untitled in-memory draft is backed up to rolling recovery, not yet saved to a user .fdrst path.
            self.dirty = true;
        }

        Ok(self.state_dto())
    }

    pub fn check_recovery(&self) -> Result<Option<RecoverySlotInfo>, String> {
        let Some(ref rec) = self.recovery else {
            return Ok(None);
        };
        rec.latest_checkpoint().map_err(|e| e.to_string())
    }

    pub fn restore_recovery(&mut self, slot_id: Option<&str>) -> Result<ProjectStateDto, String> {
        let (_info, doc) = {
            let Some(ref rec) = self.recovery else {
                return Err("recovery store unavailable".to_string());
            };
            let loaded = rec.load_checkpoint(slot_id).map_err(|e| e.to_string())?;
            let _ = rec.clear_all();
            loaded
        };
        self.document = doc;
        self.store = ProjectStore::open_in_memory().map_err(|e| e.to_string())?;
        self.file_path = None;
        self.dirty = true;
        self.refresh_derived();
        Ok(self.state_dto())
    }

    pub fn discard_recovery(&mut self) -> Result<(), String> {
        if let Some(ref rec) = self.recovery {
            rec.clear_all().map_err(|e| e.to_string())?;
        }
        Ok(())
    }

    pub fn list_snapshots(&self) -> Result<Vec<SnapshotMeta>, String> {
        self.store.list_snapshots().map_err(|e| e.to_string())
    }

    pub fn create_snapshot(&mut self, label: &str) -> Result<SnapshotMeta, String> {
        let effective_label = if label.trim().is_empty() {
            "نسخه پشتیبان"
        } else {
            label.trim()
        };
        self.store
            .create_snapshot(effective_label, &self.document)
            .map_err(|e| e.to_string())
    }

    pub fn restore_snapshot(&mut self, snapshot_id: &str) -> Result<ProjectStateDto, String> {
        let restored = self
            .store
            .restore_snapshot(snapshot_id)
            .map_err(|e| e.to_string())?;
        self.document = restored;
        self.dirty = true;
        self.refresh_derived();
        Ok(self.state_dto())
    }

    pub fn sync_blocks_and_paginate(
        &mut self,
        blocks: Vec<ScriptBlock>,
        meta: Option<DocumentMetaPatch>,
    ) -> SyncResponseDto {
        self.document.blocks = blocks;
        if let Some(patch) = meta {
            let has_template_override =
                patch.custom_template.is_some() || patch.template_id.is_some();
            if let Some(tpl) = patch.custom_template {
                self.document.template_id =
                    patch.template_id.clone().unwrap_or_else(|| tpl.id.clone());
                self.document.custom_template = Some(tpl);
            } else if let Some(id) = patch.template_id {
                self.document.template_id = id.clone();
                if let Some(found) = self.templates.find_by_id(&id) {
                    if found.is_builtin {
                        self.document.custom_template = None;
                        self.document.layout_style = layout_style_for_template(&found);
                        self.document.paper_size = found.paper_size;
                        self.document.font_preset = font_preset_for_template(&found);
                    } else {
                        self.document.custom_template = Some(found);
                    }
                }
            }
            if let Some(dir) = patch.script_direction {
                self.document.script_direction = dir;
            }
            if let Some(mode) = patch.mode {
                self.document.mode = mode;
            }
            if let Some(layout_style) = patch.layout_style {
                self.document.layout_style = layout_style;
                if !has_template_override && self.document.custom_template.is_none() {
                    self.document.template_id =
                        default_template_id_for_layout(layout_style).to_string();
                }
            }
            if let Some(font_preset) = patch.font_preset {
                self.document.font_preset = font_preset;
            }
            if let Some(paper_size) = patch.paper_size {
                self.document.paper_size = paper_size;
                if let Some(ref mut custom) = self.document.custom_template {
                    custom.paper_size = paper_size;
                    custom.page_width_mm = match paper_size {
                        PaperSize::A4 => 210.0,
                        PaperSize::Letter => 215.9,
                    };
                    custom.page_height_mm = match paper_size {
                        PaperSize::A4 => 297.0,
                        PaperSize::Letter => 279.4,
                    };
                }
            }
            if let Some(title_page) = patch.title_page {
                self.document.title_page = title_page;
            }
            if let Some(watermark_text) = patch.watermark_text {
                self.document.watermark_text = watermark_text;
            }
            if let Some(custom_smart_type) = patch.custom_smart_type {
                self.document.custom_smart_type = custom_smart_type;
            }
            if let Some(notes) = patch.notes {
                self.document.notes = notes;
            }
            if let Some(revisions) = patch.revisions {
                self.document.revisions = revisions;
            }
            if let Some(active_revision_id) = patch.active_revision_id {
                self.document.active_revision_id = active_revision_id;
            }
            if let Some(scenes_locked) = patch.scenes_locked {
                self.document.scenes_locked = scenes_locked;
            }
            if let Some(tags) = patch.tags {
                self.document.tags = tags;
            }
            if let Some(tag_categories) = patch.tag_categories {
                self.document.tag_categories = tag_categories;
            }
            if let Some(continuation_config) = patch.continuation_config {
                self.document.continuation_config = continuation_config;
            }
        }
        self.dirty = true;
        self.refresh_derived();
        let template = self.document.effective_template();
        let preset = LayoutPreset::from_template(&template);
        SyncResponseDto {
            pagination: self.pagination.clone(),
            preset,
            template,
            dirty: self.dirty,
        }
    }

    pub fn query_smart_type(
        &self,
        category: SmartTypeCategory,
        prefix: &str,
        current_scene_idx: usize,
        limit: Option<usize>,
    ) -> Vec<String> {
        self.smart_type
            .query(category, prefix, current_scene_idx, limit.unwrap_or(10))
    }

    pub fn run_document_hygiene(&mut self) -> HygieneResponseDto {
        let report = clean_document_hygiene(&mut self.document);
        let changed = report.yeh_kaf_normalized > 0
            || report.guillemets_converted > 0
            || report.zwnj_inserted > 0
            || report.duplicate_zwnj_collapsed > 0;
        if changed {
            self.dirty = true;
        }
        self.refresh_derived();
        let preset = LayoutPreset::from_template(&self.document.effective_template());
        HygieneResponseDto {
            document: self.document.clone(),
            pagination: self.pagination.clone(),
            preset,
            report,
            dirty: self.dirty,
        }
    }

    pub fn save_beat_board(&mut self, beats: Vec<BeatCard>) -> ProjectStateDto {
        self.document.beats = beats;
        self.dirty = true;
        self.state_dto()
    }

    pub fn link_beat_to_scene(
        &mut self,
        beat_id: &str,
        scene_id: Option<String>,
        create_scene_if_none: bool,
    ) -> Result<ProjectStateDto, String> {
        let beat_idx = self
            .document
            .beats
            .iter()
            .position(|b| b.id == beat_id)
            .ok_or_else(|| format!("beat not found: {beat_id}"))?;

        let target_scene_id = match scene_id {
            Some(id) => Some(id),
            None if create_scene_if_none => {
                let beat = &self.document.beats[beat_idx];
                let new_scene_id = new_id();
                let heading_text = if beat.title.trim().is_empty() {
                    "داخلی. صحنه جدید - روز".to_string()
                } else {
                    format!("داخلی. {} - روز", beat.title.trim())
                };
                let scene_num = self
                    .document
                    .blocks
                    .iter()
                    .filter(|b| b.kind == ElementKind::SceneHeading)
                    .count()
                    + 1;
                self.document.blocks.push(ScriptBlock {
                    id: new_scene_id.clone(),
                    kind: ElementKind::SceneHeading,
                    text: heading_text,
                    scene_number: Some(farsi_draft_core::persian::to_persian_digits(
                        &scene_num.to_string(),
                    )),
                    synopsis: if beat.body.trim().is_empty() {
                        None
                    } else {
                        Some(beat.body.trim().to_string())
                    },
                    color_tag: Some(beat.color.clone()),
                    ..Default::default()
                });
                if !beat.body.trim().is_empty() {
                    self.document.blocks.push(ScriptBlock {
                        id: new_id(),
                        kind: ElementKind::Action,
                        text: beat.body.trim().to_string(),
                        ..Default::default()
                    });
                }
                self.refresh_derived();
                Some(new_scene_id)
            }
            None => None,
        };

        self.document.beats[beat_idx].linked_scene_id = target_scene_id;
        self.dirty = true;
        Ok(self.state_dto())
    }

    pub fn reorder_scenes(&mut self, scene_ids: Vec<String>) -> ProjectStateDto {
        let mut preamble: Vec<ScriptBlock> = Vec::new();
        let mut chunks: Vec<(String, Vec<ScriptBlock>)> = Vec::new();
        let mut current: Option<(String, Vec<ScriptBlock>)> = None;
        let mut trailing_acts: Vec<ScriptBlock> = Vec::new();

        for block in self.document.blocks.drain(..) {
            match block.kind {
                ElementKind::SceneHeading => {
                    if let Some(done) = current.take() {
                        chunks.push(done);
                    }
                    let id = block.id.clone();
                    current = Some((id, vec![block]));
                }
                ElementKind::ActHeading => {
                    if let Some(done) = current.take() {
                        chunks.push(done);
                    }
                    if chunks.is_empty() {
                        preamble.push(block);
                    } else {
                        trailing_acts.push(block);
                    }
                }
                _ => {
                    if let Some((_, ref mut list)) = current {
                        list.push(block);
                    } else {
                        preamble.push(block);
                    }
                }
            }
        }
        if let Some(done) = current.take() {
            chunks.push(done);
        }

        let order_backup: Vec<String> = chunks.iter().map(|(id, _)| id.clone()).collect();
        let mut map: HashMap<String, Vec<ScriptBlock>> = chunks.into_iter().collect();
        let mut placed: HashSet<String> = HashSet::new();
        let mut result: Vec<ScriptBlock> = preamble;

        for id in scene_ids {
            if let Some(chunk) = map.remove(&id) {
                placed.insert(id);
                result.extend(chunk);
            }
        }
        for id in order_backup {
            if !placed.contains(&id) {
                if let Some(chunk) = map.remove(&id) {
                    result.extend(chunk);
                }
            }
        }
        result.extend(trailing_acts);

        self.document.blocks = result;
        self.dirty = true;
        self.refresh_derived();
        self.state_dto()
    }

    pub fn get_script_analytics(&self) -> ScriptAnalytics {
        compute_analytics(&self.document)
    }

    pub fn export_document(
        &self,
        format: &str,
        raw_path: &str,
        pdf_options: Option<PdfExportOptions>,
    ) -> Result<ExportResultDto, String> {
        let normalized_fmt = format.trim().to_ascii_lowercase();
        let allowed_exts: &[&str] = match normalized_fmt.as_str() {
            "pdf" => &["pdf"],
            "fdx" => &["fdx"],
            "docx" => &["docx"],
            "fountain" => &["fountain"],
            "md" | "markdown" => &["md", "markdown"],
            other => return Err(format!("unsupported export format: {other}")),
        };
        let path = validate_path(raw_path, allowed_exts)?;
        if normalized_fmt == "pdf" {
            let opts = pdf_options.unwrap_or_default();
            let recipients: Vec<String> = opts
                .batch_recipients
                .iter()
                .map(|s| s.trim().to_string())
                .filter(|s| !s.is_empty())
                .collect();
            if !recipients.is_empty() {
                let batch_opts = PdfExportOptions {
                    batch_recipients: recipients,
                    ..opts
                };
                let outputs = export_batch_watermarked_pdfs(&self.document, &batch_opts)
                    .map_err(|e| e.to_string())?;
                let stem = path
                    .file_stem()
                    .and_then(|s| s.to_str())
                    .unwrap_or("script");
                let parent = path.parent().unwrap_or_else(|| Path::new(""));
                let mut total_bytes = 0usize;
                let mut first_path: Option<PathBuf> = None;
                for (idx, (recipient, bytes)) in outputs.into_iter().enumerate() {
                    let slug = sanitize_filename_slug(&recipient, idx + 1);
                    let out_path = parent.join(format!("{stem}-{slug}.pdf"));
                    validate_path(&out_path.to_string_lossy(), &["pdf"])?;
                    write_bytes_safely(&out_path, &bytes)?;
                    total_bytes += bytes.len();
                    if first_path.is_none() {
                        first_path = Some(out_path);
                    }
                }
                return Ok(ExportResultDto {
                    path: first_path
                        .unwrap_or(path)
                        .to_string_lossy()
                        .to_string(),
                    byte_len: total_bytes,
                });
            }
            let bytes = export_pdf_with_options(&self.document, opts)
                .map_err(|e| e.to_string())?;
            write_bytes_safely(&path, &bytes)?;
            return Ok(ExportResultDto {
                path: path.to_string_lossy().to_string(),
                byte_len: bytes.len(),
            });
        }
        let bytes: Vec<u8> = match normalized_fmt.as_str() {
            "fdx" => export_fdx(&self.document)
                .map_err(|e| e.to_string())?
                .into_bytes(),
            "docx" => export_docx(&self.document).map_err(|e| e.to_string())?,
            "fountain" => export_fountain(&self.document).into_bytes(),
            "md" | "markdown" => export_markdown(&self.document).into_bytes(),
            other => return Err(format!("unsupported export format: {other}")),
        };
        write_bytes_safely(&path, &bytes)?;
        Ok(ExportResultDto {
            path: path.to_string_lossy().to_string(),
            byte_len: bytes.len(),
        })
    }

    pub fn import_document(
        &mut self,
        format: &str,
        raw_path: &str,
    ) -> Result<ProjectStateDto, String> {
        let normalized_fmt = format.trim().to_ascii_lowercase();
        let allowed_exts: &[&str] = match normalized_fmt.as_str() {
            "fdx" => &["fdx"],
            "fountain" => &["fountain"],
            "docx" => &["docx"],
            "md" | "markdown" => &["md", "markdown"],
            other => return Err(format!("unsupported import format: {other}")),
        };
        let path = validate_path(raw_path, allowed_exts)?;
        let meta = std::fs::metadata(&path).map_err(|e| e.to_string())?;
        if meta.len() > MAX_IMPORT_BYTES {
            return Err(format!(
                "import file exceeds maximum size of {} MB",
                MAX_IMPORT_BYTES / (1024 * 1024)
            ));
        }

        let doc = match normalized_fmt.as_str() {
            "fdx" => {
                let text = std::fs::read_to_string(&path).map_err(|e| e.to_string())?;
                import_fdx(&text).map_err(|e| e.to_string())?
            }
            "fountain" => {
                let text = std::fs::read_to_string(&path).map_err(|e| e.to_string())?;
                import_fountain(&text).map_err(|e| e.to_string())?
            }
            "docx" => {
                let bytes = std::fs::read(&path).map_err(|e| e.to_string())?;
                import_docx(&bytes).map_err(|e| e.to_string())?
            }
            "md" | "markdown" => {
                let text = std::fs::read_to_string(&path).map_err(|e| e.to_string())?;
                import_markdown(&text).map_err(|e| e.to_string())?
            }
            other => return Err(format!("unsupported import format: {other}")),
        };

        self.document = doc;
        self.store = ProjectStore::open_in_memory().map_err(|e| e.to_string())?;
        self.file_path = None;
        self.dirty = true;
        self.refresh_derived();
        Ok(self.state_dto())
    }

    pub fn save_custom_template(
        &mut self,
        template: TemplateDefinition,
    ) -> Result<Vec<TemplateDefinition>, String> {
        let target_id = template.id.trim().to_string();
        let all = self.templates.save_custom(template)?;
        let matches_active = self.document.template_id == target_id
            || self
                .document
                .custom_template
                .as_ref()
                .is_some_and(|c| c.id == target_id);
        if matches_active {
            self.document.custom_template = self.templates.find_by_id(&target_id);
            self.refresh_derived();
        }
        Ok(all)
    }

    pub fn delete_custom_template(
        &mut self,
        template_id: &str,
    ) -> Result<Vec<TemplateDefinition>, String> {
        self.templates.delete_custom(template_id)
    }

    pub fn update_custom_smart_type(&mut self, entries: Vec<(String, String)>) -> ProjectStateDto {
        self.document.custom_smart_type = entries;
        self.dirty = true;
        self.refresh_derived();
        self.state_dto()
    }

    pub fn compare_snapshot(&self, snapshot_id: &str) -> Result<DiffReport, String> {
        let snap_doc = self
            .store
            .load_snapshot_document(snapshot_id)
            .map_err(|e| e.to_string())?;
        Ok(diff_blocks(&snap_doc.blocks, &self.document.blocks))
    }

    pub fn get_app_settings(&self) -> AppSettings {
        self.settings.clone()
    }

    pub fn update_app_settings(&mut self, next: AppSettings) -> Result<AppSettings, String> {
        let clean = next.sanitized();
        if let Some(ref path) = self.settings_path {
            clean.save_atomic(path)?;
        }
        self.settings = clean.clone();
        Ok(clean)
    }

    pub fn reset_app_settings(&mut self) -> Result<AppSettings, String> {
        self.update_app_settings(AppSettings::default())
    }

    pub fn validate_template_fonts(
        &self,
        template: Option<TemplateDefinition>,
    ) -> FontDiagnostics {
        let tpl = template.unwrap_or_else(|| self.document.effective_template());
        core_validate_template_fonts(&tpl)
    }

    pub fn render_page_preview_svg(
        &self,
        page_index: usize,
        options: Option<PdfExportOptions>,
    ) -> Result<PagePreviewSvg, String> {
        core_render_page_preview_svg(&self.document, page_index, options.unwrap_or_default())
            .map_err(|e| e.to_string())
    }
}

impl Default for ProjectSession {
    fn default() -> Self {
        Self::new()
    }
}

fn ensure_existing_parent_dir(path: &Path) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        if !parent.as_os_str().is_empty() && !parent.is_dir() {
            return Err("target directory does not exist".to_string());
        }
    }
    Ok(())
}

fn sanitize_filename_slug(raw: &str, fallback_index: usize) -> String {
    let mut slug = String::new();
    let mut prev_sep = false;
    for ch in raw.trim().chars() {
        let is_bad = ch.is_control()
            || matches!(
                ch,
                '/' | '\\' | ':' | '*' | '?' | '"' | '<' | '>' | '|' | '.'
            );
        if is_bad || ch.is_whitespace() {
            if !slug.is_empty() && !prev_sep {
                slug.push('_');
                prev_sep = true;
            }
        } else {
            slug.push(ch);
            prev_sep = false;
            if slug.chars().count() >= 40 {
                break;
            }
        }
    }
    let trimmed = slug.trim_matches('_');
    if trimmed.is_empty() {
        format!("copy-{fallback_index}")
    } else {
        trimmed.to_string()
    }
}

fn write_bytes_safely(path: &Path, bytes: &[u8]) -> Result<(), String> {
    ensure_existing_parent_dir(path)?;
    std::fs::write(path, bytes).map_err(|e| e.to_string())
}

// ============================================================================
// Tauri v2 IPC Commands (`rename_all = "snake_case"` matches TS payload keys)
// ============================================================================

#[tauri::command(rename_all = "snake_case")]
pub fn app_health() -> &'static str {
    "ok"
}

#[tauri::command(rename_all = "snake_case")]
pub fn get_project_state(
    state: State<'_, Mutex<ProjectSession>>,
) -> Result<ProjectStateDto, String> {
    Ok(lock_session(&state)?.state_dto())
}

#[tauri::command(rename_all = "snake_case")]
pub fn new_project(
    state: State<'_, Mutex<ProjectSession>>,
    mode: ScriptMode,
    layout_style: LayoutStyle,
    template: Option<String>,
    template_id: Option<String>,
) -> Result<ProjectStateDto, String> {
    lock_session(&state)?.new_project(
        mode,
        layout_style,
        template.as_deref(),
        template_id.as_deref(),
    )
}

#[tauri::command(rename_all = "snake_case")]
pub fn open_project(
    state: State<'_, Mutex<ProjectSession>>,
    path: String,
) -> Result<ProjectStateDto, String> {
    lock_session(&state)?.open_project(&path)
}

#[tauri::command(rename_all = "snake_case")]
pub fn save_project(
    state: State<'_, Mutex<ProjectSession>>,
    path: Option<String>,
    document: Option<ScriptDocument>,
) -> Result<ProjectStateDto, String> {
    lock_session(&state)?.save_project(path.as_deref(), document)
}

#[tauri::command(rename_all = "snake_case")]
pub fn list_snapshots(
    state: State<'_, Mutex<ProjectSession>>,
) -> Result<Vec<SnapshotMeta>, String> {
    lock_session(&state)?.list_snapshots()
}

#[tauri::command(rename_all = "snake_case")]
pub fn create_snapshot(
    state: State<'_, Mutex<ProjectSession>>,
    label: String,
) -> Result<SnapshotMeta, String> {
    lock_session(&state)?.create_snapshot(&label)
}

#[tauri::command(rename_all = "snake_case")]
pub fn restore_snapshot(
    state: State<'_, Mutex<ProjectSession>>,
    snapshot_id: String,
) -> Result<ProjectStateDto, String> {
    lock_session(&state)?.restore_snapshot(&snapshot_id)
}

#[tauri::command(rename_all = "snake_case")]
pub fn sync_blocks_and_paginate(
    state: State<'_, Mutex<ProjectSession>>,
    blocks: Vec<ScriptBlock>,
    meta: Option<DocumentMetaPatch>,
) -> Result<SyncResponseDto, String> {
    Ok(lock_session(&state)?.sync_blocks_and_paginate(blocks, meta))
}

#[tauri::command(rename_all = "snake_case")]
pub fn query_smart_type(
    state: State<'_, Mutex<ProjectSession>>,
    category: SmartTypeCategory,
    prefix: String,
    current_scene_idx: usize,
    limit: Option<usize>,
) -> Result<Vec<String>, String> {
    Ok(lock_session(&state)?.query_smart_type(category, &prefix, current_scene_idx, limit))
}

#[tauri::command(rename_all = "snake_case")]
pub fn apply_auto_zwnj(text_before_cursor: String) -> Option<ZwnjSuggestion> {
    apply_space_boundary_zwnj(&text_before_cursor)
}

#[tauri::command(rename_all = "snake_case")]
pub fn run_document_hygiene(
    state: State<'_, Mutex<ProjectSession>>,
) -> Result<HygieneResponseDto, String> {
    Ok(lock_session(&state)?.run_document_hygiene())
}

#[tauri::command(rename_all = "snake_case")]
pub fn save_beat_board(
    state: State<'_, Mutex<ProjectSession>>,
    beats: Vec<BeatCard>,
) -> Result<ProjectStateDto, String> {
    Ok(lock_session(&state)?.save_beat_board(beats))
}

#[tauri::command(rename_all = "snake_case")]
pub fn link_beat_to_scene(
    state: State<'_, Mutex<ProjectSession>>,
    beat_id: String,
    scene_id: Option<String>,
    create_scene_if_none: bool,
) -> Result<ProjectStateDto, String> {
    lock_session(&state)?.link_beat_to_scene(&beat_id, scene_id, create_scene_if_none)
}

#[tauri::command(rename_all = "snake_case")]
pub fn reorder_scenes(
    state: State<'_, Mutex<ProjectSession>>,
    scene_ids: Vec<String>,
) -> Result<ProjectStateDto, String> {
    Ok(lock_session(&state)?.reorder_scenes(scene_ids))
}

#[tauri::command(rename_all = "snake_case")]
pub fn get_script_analytics(
    state: State<'_, Mutex<ProjectSession>>,
) -> Result<ScriptAnalytics, String> {
    Ok(lock_session(&state)?.get_script_analytics())
}

#[tauri::command(rename_all = "snake_case")]
pub fn export_document(
    state: State<'_, Mutex<ProjectSession>>,
    format: String,
    path: String,
    pdf_options: Option<PdfExportOptions>,
) -> Result<ExportResultDto, String> {
    lock_session(&state)?.export_document(&format, &path, pdf_options)
}

#[tauri::command(rename_all = "snake_case")]
pub fn import_document(
    state: State<'_, Mutex<ProjectSession>>,
    format: String,
    path: String,
) -> Result<ProjectStateDto, String> {
    lock_session(&state)?.import_document(&format, &path)
}

#[tauri::command(rename_all = "snake_case")]
pub fn list_system_fonts() -> Vec<FontCatalogEntry> {
    list_available_fonts()
}

#[tauri::command(rename_all = "snake_case")]
pub fn list_templates(
    state: State<'_, Mutex<ProjectSession>>,
) -> Result<Vec<TemplateDefinition>, String> {
    Ok(lock_session(&state)?.templates.list_all())
}

#[tauri::command(rename_all = "snake_case")]
pub fn save_custom_template(
    state: State<'_, Mutex<ProjectSession>>,
    template: TemplateDefinition,
) -> Result<Vec<TemplateDefinition>, String> {
    lock_session(&state)?.save_custom_template(template)
}

#[tauri::command(rename_all = "snake_case")]
pub fn delete_custom_template(
    state: State<'_, Mutex<ProjectSession>>,
    template_id: String,
) -> Result<Vec<TemplateDefinition>, String> {
    lock_session(&state)?.delete_custom_template(&template_id)
}

#[tauri::command(rename_all = "snake_case")]
pub fn compare_snapshot(
    state: State<'_, Mutex<ProjectSession>>,
    snapshot_id: String,
) -> Result<DiffReport, String> {
    lock_session(&state)?.compare_snapshot(&snapshot_id)
}

#[tauri::command(rename_all = "snake_case")]
pub fn get_app_settings(state: State<'_, Mutex<ProjectSession>>) -> Result<AppSettings, String> {
    Ok(lock_session(&state)?.get_app_settings())
}

#[tauri::command(rename_all = "snake_case")]
pub fn update_app_settings(
    state: State<'_, Mutex<ProjectSession>>,
    settings: AppSettings,
) -> Result<AppSettings, String> {
    lock_session(&state)?.update_app_settings(settings)
}

#[tauri::command(rename_all = "snake_case")]
pub fn reset_app_settings(state: State<'_, Mutex<ProjectSession>>) -> Result<AppSettings, String> {
    lock_session(&state)?.reset_app_settings()
}

#[tauri::command(rename_all = "snake_case")]
pub fn update_custom_smart_type(
    state: State<'_, Mutex<ProjectSession>>,
    entries: Vec<(String, String)>,
) -> Result<ProjectStateDto, String> {
    Ok(lock_session(&state)?.update_custom_smart_type(entries))
}

#[tauri::command(rename_all = "snake_case")]
pub fn check_recovery(
    state: State<'_, Mutex<ProjectSession>>,
) -> Result<Option<RecoverySlotInfo>, String> {
    lock_session(&state)?.check_recovery()
}

#[tauri::command(rename_all = "snake_case")]
pub fn restore_recovery(
    state: State<'_, Mutex<ProjectSession>>,
    slot_id: Option<String>,
) -> Result<ProjectStateDto, String> {
    lock_session(&state)?.restore_recovery(slot_id.as_deref())
}

#[tauri::command(rename_all = "snake_case")]
pub fn discard_recovery(state: State<'_, Mutex<ProjectSession>>) -> Result<(), String> {
    lock_session(&state)?.discard_recovery()
}

#[tauri::command(rename_all = "snake_case")]
pub fn validate_template_fonts(
    state: State<'_, Mutex<ProjectSession>>,
    template: Option<TemplateDefinition>,
) -> Result<FontDiagnostics, String> {
    Ok(lock_session(&state)?.validate_template_fonts(template))
}

#[tauri::command(rename_all = "snake_case")]
pub fn render_page_preview_svg(
    state: State<'_, Mutex<ProjectSession>>,
    page_index: usize,
    options: Option<PdfExportOptions>,
) -> Result<PagePreviewSvg, String> {
    lock_session(&state)?.render_page_preview_svg(page_index, options)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_file(name: &str) -> PathBuf {
        std::env::temp_dir().join(format!("farsi_draft_cmd_{}_{}", new_id(), name))
    }

    #[test]
    fn new_project_templates_and_defaults() {
        let mut session = ProjectSession::new();
        assert_eq!(session.document.mode, ScriptMode::Screenplay);
        assert!(!session.document.blocks.is_empty());

        let blank = session
            .new_project(
                ScriptMode::StagePlay,
                LayoutStyle::IranianClassicInline,
                Some("blank"),
                None,
            )
            .expect("blank project");
        assert_eq!(blank.document.mode, ScriptMode::StagePlay);
        assert_eq!(blank.document.layout_style, LayoutStyle::IranianClassicInline);
        assert_eq!(blank.document.blocks.len(), 1);
        assert_eq!(blank.document.blocks[0].kind, ElementKind::SceneHeading);

        let stage = session
            .new_project(
                ScriptMode::StagePlay,
                LayoutStyle::IranianClassicInline,
                Some("sample_stage_play"),
                None,
            )
            .expect("sample stage play");
        assert_eq!(stage.document.mode, ScriptMode::StagePlay);
        assert!(stage
            .document
            .blocks
            .iter()
            .any(|b| b.kind == ElementKind::ActHeading));

        let moscow = session
            .new_project(
                ScriptMode::Screenplay,
                LayoutStyle::FinalDraftRtlBlock,
                Some("blank"),
                Some("moscow_stage_play"),
            )
            .expect("moscow template project");
        assert_eq!(moscow.document.template_id, "moscow_stage_play");
        assert_eq!(moscow.document.mode, ScriptMode::StagePlay);
        assert_eq!(moscow.template.default_font_family, "B Lotus");
    }

    #[test]
    fn sync_smart_type_and_hygiene() {
        let mut session = ProjectSession::new();
        let mut blocks = session.document.blocks.clone();
        blocks.push(ScriptBlock {
            id: "dirty-1".into(),
            kind: ElementKind::Dialogue,
            text: "كافه مي روم \"سلام\" يار".into(),
            ..Default::default()
        });
        let sync = session.sync_blocks_and_paginate(
            blocks,
            Some(DocumentMetaPatch {
                layout_style: Some(LayoutStyle::IranianClassicInline),
                ..Default::default()
            }),
        );
        assert!(sync.dirty);
        assert_eq!(sync.preset.speaker_column_mm, Some(34.0));

        let chars = session.query_smart_type(SmartTypeCategory::Character, "س", 0, Some(5));
        assert!(chars.iter().any(|c| c.contains("سارا")));

        let hyg = session.run_document_hygiene();
        assert!(hyg.report.yeh_kaf_normalized > 0);
        let cleaned = hyg
            .document
            .blocks
            .iter()
            .find(|b| b.id == "dirty-1")
            .expect("dirty block");
        assert!(!cleaned.text.contains('\u{0643}'));
        assert!(!cleaned.text.contains('\u{064A}'));
    }

    #[test]
    fn reorder_scenes_preserves_block_grouping() {
        let mut session = ProjectSession::new();
        let initial_scenes: Vec<String> = session
            .document
            .blocks
            .iter()
            .filter(|b| b.kind == ElementKind::SceneHeading)
            .map(|b| b.id.clone())
            .collect();
        assert!(initial_scenes.len() >= 3);

        let reversed: Vec<String> = initial_scenes.iter().rev().cloned().collect();
        let state = session.reorder_scenes(reversed.clone());
        let after_scenes: Vec<String> = state
            .document
            .blocks
            .iter()
            .filter(|b| b.kind == ElementKind::SceneHeading)
            .map(|b| b.id.clone())
            .collect();
        assert_eq!(after_scenes, reversed);
        assert_eq!(state.document.blocks.len(), starter_screenplay().blocks.len());
    }

    #[test]
    fn link_beat_creates_scene_and_snapshot_restores() {
        let mut session = ProjectSession::new();
        let snap = session.create_snapshot("قبل از تغییر").expect("snapshot");
        let original_len = session.document.blocks.len();

        let beat_id = session.document.beats[0].id.clone();
        let after = session
            .link_beat_to_scene(&beat_id, None, true)
            .expect("link beat creates scene");
        assert!(after.document.blocks.len() >= original_len + 1);
        assert!(after.document.beats[0].linked_scene_id.is_some());

        let restored = session.restore_snapshot(&snap.id).expect("restore");
        assert_eq!(restored.document.blocks.len(), original_len);
    }

    #[test]
    fn disk_fdrst_and_codec_round_trips() {
        let mut session = ProjectSession::new();
        let fdrst_path = temp_file("project.fdrst");
        let saved = session
            .save_project(Some(&fdrst_path.to_string_lossy()), None)
            .expect("save fdrst");
        assert!(!saved.dirty);
        assert!(fdrst_path.exists());

        let mut reopened = ProjectSession::new();
        reopened
            .new_project(
                ScriptMode::Screenplay,
                LayoutStyle::FinalDraftRtlBlock,
                Some("blank"),
                None,
            )
            .expect("reset");
        let loaded = reopened
            .open_project(&fdrst_path.to_string_lossy())
            .expect("open fdrst");
        assert_eq!(loaded.document.title_page.title, starter_screenplay().title_page.title);

        for (fmt, ext) in [
            ("pdf", "pdf"),
            ("fdx", "fdx"),
            ("docx", "docx"),
            ("fountain", "fountain"),
            ("md", "md"),
        ] {
            let out_path = temp_file(&format!("out.{ext}"));
            let res = session
                .export_document(fmt, &out_path.to_string_lossy(), None)
                .expect("export");
            assert!(res.byte_len > 100, "format {fmt} produced empty output");
            if fmt != "pdf" {
                let mut imp_session = ProjectSession::new();
                let imported = imp_session
                    .import_document(fmt, &out_path.to_string_lossy())
                    .expect("import");
                assert!(!imported.document.blocks.is_empty(), "format {fmt} imported empty");
            }
            let _ = std::fs::remove_file(&out_path);
        }
        let _ = std::fs::remove_file(&fdrst_path);
    }

    #[test]
    fn path_validation_and_missing_project_safety() {
        let mut session = ProjectSession::new();

        // Reject '..' traversal
        assert!(session.open_project("../evil.fdrst").is_err());
        assert!(session.export_document("pdf", "../evil.pdf", None).is_err());

        // Reject mismatched extensions
        let wrong_ext = temp_file("bad.txt");
        assert!(session
            .save_project(Some(&wrong_ext.to_string_lossy()), None)
            .is_err());
        assert!(session
            .export_document("pdf", &wrong_ext.to_string_lossy(), None)
            .is_err());
        assert!(session
            .import_document("fdx", &wrong_ext.to_string_lossy())
            .is_err());
        assert!(!wrong_ext.exists());

        // Reject non-existent parent directory on save/export
        let missing_dir = std::env::temp_dir()
            .join(format!("farsi_draft_missing_{}", new_id()))
            .join("project.fdrst");
        assert!(session
            .save_project(Some(&missing_dir.to_string_lossy()), None)
            .is_err());
        assert!(!missing_dir.exists());

        // Opening a non-existent .fdrst must error AND not create a stray file
        let missing_fdrst = temp_file("does_not_exist.fdrst");
        assert!(!missing_fdrst.exists());
        assert!(session
            .open_project(&missing_fdrst.to_string_lossy())
            .is_err());
        assert!(
            !missing_fdrst.exists(),
            "open_project must not create a file when path does not exist"
        );
    }

    #[test]
    fn template_store_save_reload_delete_and_reject_builtin() {
        let dir = std::env::temp_dir().join(format!("farsi_draft_tpl_dir_{}", new_id()));
        let mut store = TemplateStore::open_in_dir(&dir);
        assert_eq!(store.list_all().len(), 4);

        let mut custom = TemplateDefinition::builtin_by_id("moscow_stage_play")
            .expect("moscow built-in")
            .clone();
        custom.id = "my_custom_play".to_string();
        custom.name_fa = "نمایشنامه سفارشی".to_string();
        custom.name_en = "My Custom Play".to_string();
        custom.is_builtin = true; // must be forced to false

        let list = store.save_custom(custom.clone()).expect("save custom");
        assert_eq!(list.len(), 5);
        let saved = store.find_by_id("my_custom_play").expect("found custom");
        assert!(!saved.is_builtin);
        assert_eq!(saved.name_en, "My Custom Play");

        // Reload from disk in a fresh store instance
        let mut reloaded = TemplateStore::open_in_dir(&dir);
        assert_eq!(reloaded.list_all().len(), 5);
        assert!(reloaded.find_by_id("my_custom_play").is_some());

        // Reject deleting built-in template
        assert!(reloaded.delete_custom("moscow_stage_play").is_err());
        assert!(reloaded.delete_custom("final_draft_rtl_block").is_err());

        // Delete custom template and verify persisted removal
        let after_delete = reloaded.delete_custom("my_custom_play").expect("delete custom");
        assert_eq!(after_delete.len(), 4);
        let reloaded_after = TemplateStore::open_in_dir(&dir);
        assert_eq!(reloaded_after.list_all().len(), 4);
        assert!(reloaded_after.find_by_id("my_custom_play").is_none());

        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn meta_patch_updates_direction_builtin_and_custom_templates() {
        let mut session = ProjectSession::new();
        let blocks = session.document.blocks.clone();

        // Switch direction & moscow_stage_play built-in
        let sync1 = session.sync_blocks_and_paginate(
            blocks.clone(),
            Some(DocumentMetaPatch {
                script_direction: Some(ScriptDirection::Ltr),
                template_id: Some("moscow_stage_play".to_string()),
                ..Default::default()
            }),
        );
        assert_eq!(session.document.script_direction, ScriptDirection::Ltr);
        assert_eq!(session.document.template_id, "moscow_stage_play");
        assert!(session.document.custom_template.is_none());
        assert_eq!(sync1.template.id, "moscow_stage_play");
        assert_eq!(sync1.preset.speaker_column_mm, Some(26.0));

        // Switch to documentary_multilingual built-in
        let sync2 = session.sync_blocks_and_paginate(
            blocks.clone(),
            Some(DocumentMetaPatch {
                template_id: Some("documentary_multilingual".to_string()),
                ..Default::default()
            }),
        );
        assert_eq!(session.document.template_id, "documentary_multilingual");
        assert!(sync2.template.per_block_auto_dir);
        assert_eq!(sync2.preset.speaker_column_mm, Some(28.0));

        // Apply custom_template snapshot directly
        let mut custom = sync2.template.clone();
        custom.id = "custom_docu".to_string();
        custom.is_builtin = false;
        custom.speaker_column_mm = 30.0;
        let sync3 = session.sync_blocks_and_paginate(
            blocks,
            Some(DocumentMetaPatch {
                custom_template: Some(custom),
                ..Default::default()
            }),
        );
        assert_eq!(sync3.template.id, "custom_docu");
        assert_eq!(sync3.preset.speaker_column_mm, Some(30.0));
        assert!(session.document.custom_template.is_some());
    }

    #[test]
    fn update_custom_smart_type_updates_suggestions_and_marks_dirty() {
        let mut session = ProjectSession::new();
        assert!(!session.dirty);

        let dto = session.update_custom_smart_type(vec![
            ("character".to_string(), "فرهاد".to_string()),
            ("location".to_string(), "تماشاخانه سنگلج".to_string()),
        ]);
        assert!(dto.dirty);
        assert_eq!(dto.document.custom_smart_type.len(), 2);

        let chars = session.query_smart_type(SmartTypeCategory::Character, "ف", 0, Some(5));
        assert!(chars.iter().any(|c| c == "فرهاد"));
    }

    #[test]
    fn meta_patch_persists_v3_studio_metadata_and_sanitizes_batch_pdf_slugs() {
        let mut session = ProjectSession::new();
        let blocks = session.document.blocks.clone();
        let patch_json = r#"{
            "scenes_locked": true,
            "active_revision_id": "rev-1",
            "continuation_config": {
                "more_label_fa": "(بقیه)",
                "contd_label_fa": "(ادامه)",
                "more_label_en": "(MORE)",
                "contd_label_en": "(CONT'D)",
                "auto_contd_after_action": true,
                "show_scene_continued": false
            }
        }"#;
        let patch: DocumentMetaPatch =
            serde_json::from_str(patch_json).expect("deserialize v3 meta patch");
        session.sync_blocks_and_paginate(blocks.clone(), Some(patch));
        assert!(session.document.scenes_locked);
        assert_eq!(session.document.active_revision_id.as_deref(), Some("rev-1"));
        assert_eq!(
            session
                .document
                .continuation_config
                .as_ref()
                .unwrap()
                .more_label_fa,
            "(بقیه)"
        );

        let clear_patch: DocumentMetaPatch =
            serde_json::from_str(r#"{"active_revision_id": null}"#).expect("clear patch");
        session.sync_blocks_and_paginate(blocks, Some(clear_patch));
        assert_eq!(session.document.active_revision_id, None);

        assert_eq!(sanitize_filename_slug("../../etc/passwd", 1), "etc_passwd");
        assert_eq!(sanitize_filename_slug("...", 2), "copy-2");
    }

    #[test]
    fn untitled_autosave_writes_recovery_and_survives_simulated_restart() {
        let rec_dir = std::env::temp_dir().join(format!("farsi_draft_rec_cmd_{}", new_id()));
        let saved_fdrst = temp_file("recovered.fdrst");

        {
            let mut session1 = ProjectSession::with_app_stores(
                TemplateStore::in_memory(),
                None,
                Some(rec_dir.clone()),
            );
            session1.document.title_page.title = "پیش‌نویس گم‌شده".into();
            session1.document.blocks.push(ScriptBlock {
                id: "crash-b1".into(),
                kind: ElementKind::Dialogue,
                text: "دیالوگ نجات‌یافته پس از کرش".into(),
                ..Default::default()
            });
            let dto = session1
                .save_project(None, None)
                .expect("untitled autosave to recovery");
            assert!(dto.dirty, "untitled draft remains dirty until saved to user path");
            assert!(session1.check_recovery().unwrap().is_some());
        }

        // Simulate restart with fresh session pointing to the same recovery directory.
        let mut session2 = ProjectSession::with_app_stores(
            TemplateStore::in_memory(),
            None,
            Some(rec_dir.clone()),
        );
        let found = session2
            .check_recovery()
            .expect("check recovery")
            .expect("recovery slot must exist");
        assert_eq!(found.title, "پیش‌نویس گم‌شده");

        let restored = session2
            .restore_recovery(None)
            .expect("restore recovery");
        assert_eq!(restored.document.title_page.title, "پیش‌نویس گم‌شده");
        assert!(restored
            .document
            .blocks
            .iter()
            .any(|b| b.text == "دیالوگ نجات‌یافته پس از کرش"));
        assert!(session2.check_recovery().unwrap().is_none());

        let saved_dto = session2
            .save_project(Some(&saved_fdrst.to_string_lossy()), None)
            .expect("save recovered draft to file");
        assert!(!saved_dto.dirty);
        assert!(session2.check_recovery().unwrap().is_none());

        let _ = std::fs::remove_file(&saved_fdrst);
        let _ = std::fs::remove_dir_all(&rec_dir);
    }

    #[test]
    fn validate_template_fonts_and_preview_svg_work_through_session() {
        let session = ProjectSession::new();
        let bundled_diag = session.validate_template_fonts(None);
        assert!(bundled_diag.all_available);

        let mut missing_tpl = session.document.effective_template();
        missing_tpl.default_font_family = "__MissingFontV09__".into();
        let missing_diag = session.validate_template_fonts(Some(missing_tpl));
        assert!(!missing_diag.all_available);
        assert!(missing_diag
            .missing_fonts
            .iter()
            .any(|m| m.family == "__MissingFontV09__"));

        let preview = session
            .render_page_preview_svg(0, None)
            .expect("svg preview from session");
        assert!(preview.total_pages >= 1);
        assert!(preview.svg.contains("<svg"));
    }
}
