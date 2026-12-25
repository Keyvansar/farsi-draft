//! In-process offline Typst PDF renderer (`typst` + `typst-layout` + `typst-pdf`) consuming
//! shared `TemplateDefinition` + `PaginationMap` + dynamically loaded system fonts.
//!
//! All untrusted document strings pass strictly via typed `sys.inputs` dictionaries so Typst
//! renders them as literal text content without ever evaluating markup interpolation.

use std::collections::HashSet;
use std::sync::{Mutex, OnceLock};

use chrono::{Datelike, FixedOffset, Utc};
use serde::{Deserialize, Serialize};
use typst::diag::{FileError, FileResult};
use typst::foundations::{Bytes, Datetime, Dict, Duration, IntoValue, Str, Value};
use typst::syntax::{FileId, RootedPath, Source, VirtualPath, VirtualRoot};
use typst::text::{Font, FontBook};
use typst::utils::LazyHash;
use typst::{Library, LibraryExt, World};
use typst_layout::PagedDocument;

use crate::codecs::CodecError;
use crate::fonts::{load_font_files_for_families, BUNDLED_FONT_BLOBS};
use crate::model::{
    ElementKind, ElementStyleSpec, InlineMark, ScriptBlock, ScriptDirection, ScriptDocument,
    TemplateDefinition, TextSpan,
};
use crate::persian::to_persian_digits;
use crate::smart_type::strip_character_extension;

const SCRIPT_TEMPLATE: &str = include_str!("../../templates/script.typ");

static BUNDLED_FONTS: OnceLock<Vec<Font>> = OnceLock::new();

fn bundled_fonts() -> &'static [Font] {
    BUNDLED_FONTS.get_or_init(|| {
        let mut fonts = Vec::new();
        for blob in BUNDLED_FONT_BLOBS {
            fonts.extend(Font::iter(Bytes::new(blob)));
        }
        fonts
    })
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PdfExportOptions {
    pub include_title_page: bool,
    pub include_scene_numbers: bool,
    #[serde(default)]
    pub include_ghost_beats: bool,
    #[serde(default)]
    pub batch_recipients: Vec<String>,
}

impl Default for PdfExportOptions {
    fn default() -> Self {
        Self {
            include_title_page: true,
            include_scene_numbers: true,
            include_ghost_beats: false,
            batch_recipients: Vec::new(),
        }
    }
}

struct FarsiDraftTypstWorld {
    library: LazyHash<Library>,
    book: LazyHash<FontBook>,
    fonts: Vec<Font>,
    main: Source,
}

impl FarsiDraftTypstWorld {
    fn new(inputs: Dict, extra_family_names: &[String]) -> Self {
        let mut book = FontBook::new();
        let mut fonts = Vec::new();

        for font in bundled_fonts() {
            book.push(font.info().clone());
            fonts.push(font.clone());
        }

        if !extra_family_names.is_empty() {
            let refs: Vec<&str> = extra_family_names.iter().map(String::as_str).collect();
            for raw_bytes in load_font_files_for_families(&refs) {
                for font in Font::iter(Bytes::new(raw_bytes)) {
                    book.push(font.info().clone());
                    fonts.push(font);
                }
            }
        }

        let main_id = RootedPath::new(
            VirtualRoot::Project,
            VirtualPath::new("script.typ").expect("valid virtual path"),
        )
        .intern();
        let main = Source::new(main_id, SCRIPT_TEMPLATE.to_string());

        let library = Library::builder().with_inputs(inputs).build();

        Self {
            library: LazyHash::new(library),
            book: LazyHash::new(book),
            fonts,
            main,
        }
    }
}

impl World for FarsiDraftTypstWorld {
    fn library(&self) -> &LazyHash<Library> {
        &self.library
    }

    fn book(&self) -> &LazyHash<FontBook> {
        &self.book
    }

    fn main(&self) -> FileId {
        self.main.id()
    }

    fn source(&self, id: FileId) -> FileResult<Source> {
        if id == self.main.id() {
            Ok(self.main.clone())
        } else {
            Err(FileError::NotFound(id.vpath().get_without_slash().into()))
        }
    }

    fn file(&self, id: FileId) -> FileResult<Bytes> {
        Err(FileError::NotFound(id.vpath().get_without_slash().into()))
    }

    fn font(&self, index: usize) -> Option<Font> {
        self.fonts.get(index).cloned()
    }

    fn today(&self, offset: Option<Duration>) -> Option<Datetime> {
        let dt = match offset {
            Some(dur) => {
                let secs_f = dur.seconds().round();
                if !secs_f.is_finite() || secs_f < i32::MIN as f64 || secs_f > i32::MAX as f64 {
                    return None;
                }
                let tz = FixedOffset::east_opt(secs_f as i32)?;
                Utc::now().with_timezone(&tz).date_naive()
            }
            None => chrono::Local::now().date_naive(),
        };
        Datetime::from_ymd(dt.year(), dt.month() as u8, dt.day() as u8)
    }
}

fn kind_key(kind: ElementKind) -> &'static str {
    match kind {
        ElementKind::ActHeading => "act_heading",
        ElementKind::SceneHeading => "scene_heading",
        ElementKind::Action => "action",
        ElementKind::Character => "character",
        ElementKind::Parenthetical => "parenthetical",
        ElementKind::Dialogue => "dialogue",
        ElementKind::DualDialogue => "dual_dialogue",
        ElementKind::StageDirection => "stage_direction",
        ElementKind::Transition => "transition",
        ElementKind::Shot => "shot",
        ElementKind::GhostBeat => "ghost_beat",
    }
}

fn dict_insert(d: &mut Dict, key: &str, val: impl IntoValue) {
    d.insert(Str::from(key), val.into_value());
}

fn style_to_dict(spec: &ElementStyleSpec, tpl: &TemplateDefinition) -> Value {
    let mut d = Dict::new();
    let font = spec
        .font_family
        .as_deref()
        .filter(|s| !s.trim().is_empty())
        .unwrap_or(&tpl.default_font_family);
    let latin_font = spec
        .latin_font_family
        .as_deref()
        .filter(|s| !s.trim().is_empty())
        .unwrap_or(&tpl.default_latin_font_family);
    dict_insert(&mut d, "font", font.to_string());
    dict_insert(&mut d, "latin_font", latin_font.to_string());
    dict_insert(&mut d, "size_pt", f64::from(spec.font_size_pt));
    dict_insert(&mut d, "bold", spec.bold);
    dict_insert(&mut d, "italic", spec.italic);
    dict_insert(&mut d, "underline", spec.underline);
    dict_insert(&mut d, "align", spec.align.as_str().to_string());
    dict_insert(&mut d, "indent_start_mm", f64::from(spec.indent_start_mm));
    dict_insert(&mut d, "indent_end_mm", f64::from(spec.indent_end_mm));
    dict_insert(&mut d, "space_before_pt", f64::from(spec.space_before_pt));
    dict_insert(&mut d, "space_after_pt", f64::from(spec.space_after_pt));
    dict_insert(
        &mut d,
        "line_height_ratio",
        f64::from(spec.line_height_ratio),
    );
    dict_insert(&mut d, "muted", spec.muted);
    d.into_value()
}

fn styles_dict(tpl: &TemplateDefinition) -> Dict {
    let mut d = Dict::new();
    d.insert(Str::from("act_heading"), style_to_dict(&tpl.act_heading, tpl));
    d.insert(
        Str::from("scene_heading"),
        style_to_dict(&tpl.scene_heading, tpl),
    );
    d.insert(Str::from("action"), style_to_dict(&tpl.action, tpl));
    d.insert(Str::from("character"), style_to_dict(&tpl.character, tpl));
    d.insert(
        Str::from("parenthetical"),
        style_to_dict(&tpl.parenthetical, tpl),
    );
    d.insert(
        Str::from("inline_parenthetical"),
        style_to_dict(&tpl.inline_parenthetical, tpl),
    );
    d.insert(Str::from("dialogue"), style_to_dict(&tpl.dialogue, tpl));
    d.insert(
        Str::from("stage_direction"),
        style_to_dict(&tpl.stage_direction, tpl),
    );
    d.insert(
        Str::from("transition"),
        style_to_dict(&tpl.transition, tpl),
    );
    d.insert(Str::from("shot"), style_to_dict(&tpl.shot, tpl));
    d
}

fn spans_to_values(spans: Option<&[TextSpan]>) -> Vec<Value> {
    let Some(spans) = spans else {
        return Vec::new();
    };
    spans
        .iter()
        .map(|sp| {
            let mut d = Dict::new();
            dict_insert(&mut d, "text", sp.text.clone());
            dict_insert(&mut d, "bold", sp.marks.contains(&InlineMark::Bold));
            dict_insert(&mut d, "italic", sp.marks.contains(&InlineMark::Italic));
            dict_insert(
                &mut d,
                "underline",
                sp.marks.contains(&InlineMark::Underline),
            );
            dict_insert(
                &mut d,
                "highlight",
                sp.marks.contains(&InlineMark::Highlight),
            );
            dict_insert(
                &mut d,
                "inline_parenthetical",
                sp.marks.contains(&InlineMark::InlineParenthetical),
            );
            d.into_value()
        })
        .collect()
}

fn map_dual_column(
    doc: &ScriptDocument,
    tpl: &TemplateDefinition,
    blocks: &[ScriptBlock],
) -> Vec<Value> {
    blocks
        .iter()
        .map(|b| {
            let mut d = Dict::new();
            dict_insert(&mut d, "kind", kind_key(b.kind).to_string());
            dict_insert(&mut d, "text", b.text.clone());
            dict_insert(
                &mut d,
                "dir",
                doc.resolve_block_dir(b, tpl).as_str().to_string(),
            );
            dict_insert(&mut d, "spans", spans_to_values(b.spans.as_deref()));
            d.into_value()
        })
        .collect()
}

fn collect_system_families(tpl: &TemplateDefinition) -> Vec<String> {
    let bundled: HashSet<&'static str> = ["vazirmatn", "parastoo", "ibm plex sans"]
        .into_iter()
        .collect();
    let mut seen = HashSet::new();
    let mut families = Vec::new();

    let mut push_if_external = |name: &str| {
        let trimmed = name.trim();
        if trimmed.is_empty() {
            return;
        }
        let lower = trimmed.to_lowercase();
        if bundled.contains(lower.as_str()) {
            return;
        }
        if seen.insert(lower) {
            families.push(trimmed.to_string());
        }
    };

    push_if_external(&tpl.default_font_family);
    push_if_external(&tpl.default_latin_font_family);
    for spec in [
        &tpl.act_heading,
        &tpl.scene_heading,
        &tpl.action,
        &tpl.character,
        &tpl.parenthetical,
        &tpl.inline_parenthetical,
        &tpl.dialogue,
        &tpl.stage_direction,
        &tpl.transition,
        &tpl.shot,
    ] {
        if let Some(ref f) = spec.font_family {
            push_if_external(f);
        }
        if let Some(ref f) = spec.latin_font_family {
            push_if_external(f);
        }
    }

    families
}

pub fn export_pdf(doc: &ScriptDocument) -> Result<Vec<u8>, CodecError> {
    export_pdf_with_options(doc, PdfExportOptions::default())
}

pub(crate) fn compile_typst_document(
    doc: &ScriptDocument,
    opts: &PdfExportOptions,
) -> Result<PagedDocument, CodecError> {
    let tpl = doc.effective_template();
    let cont_cfg = doc.continuation_config.clone().unwrap_or_default();
    let (_, contd_label) = doc.continuation_labels();

    let has_title_page = opts.include_title_page
        && (!doc.title_page.title.trim().is_empty()
            || !doc.title_page.author.trim().is_empty()
            || doc
                .title_page
                .cast_list
                .as_deref()
                .is_some_and(|s| !s.trim().is_empty())
            || doc
                .title_page
                .notes
                .as_deref()
                .is_some_and(|s| !s.trim().is_empty()));

    let mut items_val = Vec::with_capacity(doc.blocks.len());
    let mut last_speaker_in_scene: Option<String> = None;
    let mut had_intervening_action = false;

    for block in &doc.blocks {
        if block.omitted {
            continue;
        }
        if block.kind == ElementKind::GhostBeat && !opts.include_ghost_beats {
            continue;
        }

        let effective_kind = block.kind;
        let mut text = block.text.clone();
        let mut spans_override = block.spans.as_deref();

        match effective_kind {
            ElementKind::SceneHeading | ElementKind::ActHeading | ElementKind::Transition => {
                last_speaker_in_scene = None;
                had_intervening_action = false;
            }
            ElementKind::Action | ElementKind::StageDirection | ElementKind::Shot => {
                had_intervening_action = true;
            }
            ElementKind::Character => {
                let stripped = strip_character_extension(&block.text);
                if cont_cfg.auto_contd_after_action
                    && had_intervening_action
                    && !stripped.is_empty()
                    && last_speaker_in_scene.as_deref() == Some(stripped.as_str())
                    && !block.text.contains(&contd_label)
                {
                    text = format!("{} {contd_label}", block.text.trim_end());
                    spans_override = None;
                }
                if !stripped.is_empty() {
                    last_speaker_in_scene = Some(stripped);
                }
                had_intervening_action = false;
            }
            _ => {}
        }

        let dir = doc.resolve_block_dir(block, &tpl).as_str();
        let scene_number =
            if opts.include_scene_numbers && effective_kind == ElementKind::SceneHeading {
                block
                    .scene_number
                    .as_deref()
                    .map(|sn| match doc.script_direction {
                        ScriptDirection::Rtl => to_persian_digits(sn),
                        ScriptDirection::Ltr => sn.to_string(),
                    })
                    .unwrap_or_default()
            } else {
                String::new()
            };
        let (dual_col_start, dual_col_end) = if effective_kind == ElementKind::DualDialogue {
            if let Some(cols) = block.dual_columns.as_deref() {
                (
                    map_dual_column(doc, &tpl, &cols.0),
                    map_dual_column(doc, &tpl, &cols.1),
                )
            } else {
                (Vec::new(), Vec::new())
            }
        } else {
            (Vec::new(), Vec::new())
        };

        let mut item_dict = Dict::new();
        dict_insert(&mut item_dict, "kind", kind_key(effective_kind).to_string());
        dict_insert(&mut item_dict, "text", text);
        dict_insert(&mut item_dict, "dir", dir.to_string());
        dict_insert(&mut item_dict, "scene_number", scene_number);
        dict_insert(&mut item_dict, "is_continuation_header", false);
        dict_insert(&mut item_dict, "is_more_marker", false);
        dict_insert(&mut item_dict, "spans", spans_to_values(spans_override));
        dict_insert(&mut item_dict, "dual_col_start", dual_col_start);
        dict_insert(&mut item_dict, "dual_col_end", dual_col_end);
        items_val.push(item_dict.into_value());
    }

    let mut tp_dict = Dict::new();
    dict_insert(&mut tp_dict, "title", doc.title_page.title.clone());
    dict_insert(
        &mut tp_dict,
        "subtitle",
        doc.title_page.subtitle.clone().unwrap_or_default(),
    );
    dict_insert(&mut tp_dict, "author", doc.title_page.author.clone());
    dict_insert(
        &mut tp_dict,
        "adaptor_or_translator",
        doc.title_page
            .adaptor_or_translator
            .clone()
            .unwrap_or_default(),
    );
    dict_insert(
        &mut tp_dict,
        "contact",
        doc.title_page.contact.clone().unwrap_or_default(),
    );
    dict_insert(
        &mut tp_dict,
        "draft_date",
        doc.title_page.draft_date.clone().unwrap_or_default(),
    );
    dict_insert(
        &mut tp_dict,
        "copyright_note",
        doc.title_page.copyright_note.clone().unwrap_or_default(),
    );
    dict_insert(
        &mut tp_dict,
        "cast_list",
        doc.title_page.cast_list.clone().unwrap_or_default(),
    );
    dict_insert(
        &mut tp_dict,
        "notes",
        doc.title_page.notes.clone().unwrap_or_default(),
    );

    let mut inputs = Dict::new();
    dict_insert(
        &mut inputs,
        "default_dir",
        doc.script_direction.as_str().to_string(),
    );
    dict_insert(&mut inputs, "default_font", tpl.default_font_family.clone());
    dict_insert(
        &mut inputs,
        "default_latin_font",
        tpl.default_latin_font_family.clone(),
    );
    dict_insert(
        &mut inputs,
        "dialogue_layout",
        tpl.dialogue_layout.as_str().to_string(),
    );
    dict_insert(
        &mut inputs,
        "speaker_col_mm",
        f64::from(tpl.speaker_column_mm),
    );
    dict_insert(
        &mut inputs,
        "speaker_gutter_mm",
        f64::from(tpl.speaker_gutter_mm),
    );
    dict_insert(&mut inputs, "speaker_suffix", tpl.speaker_suffix.clone());
    dict_insert(&mut inputs, "page_width_mm", f64::from(tpl.page_width_mm));
    dict_insert(&mut inputs, "page_height_mm", f64::from(tpl.page_height_mm));
    dict_insert(&mut inputs, "margin_top_mm", f64::from(tpl.margin_top_mm));
    dict_insert(
        &mut inputs,
        "margin_bottom_mm",
        f64::from(tpl.margin_bottom_mm),
    );
    dict_insert(
        &mut inputs,
        "margin_inline_start_mm",
        f64::from(tpl.margin_inline_start_mm),
    );
    dict_insert(
        &mut inputs,
        "margin_inline_end_mm",
        f64::from(tpl.margin_inline_end_mm),
    );
    dict_insert(
        &mut inputs,
        "watermark_text",
        doc.watermark_text.clone().unwrap_or_default(),
    );
    dict_insert(&mut inputs, "has_title_page", has_title_page);
    dict_insert(
        &mut inputs,
        "include_scene_numbers",
        opts.include_scene_numbers,
    );
    dict_insert(&mut inputs, "styles", styles_dict(&tpl));
    dict_insert(&mut inputs, "title_page", tp_dict);
    dict_insert(&mut inputs, "items", items_val);

    let extra_families = collect_system_families(&tpl);
    let world = FarsiDraftTypstWorld::new(inputs, &extra_families);
    let warned = typst::compile::<PagedDocument>(&world);
    typst::comemo::evict(0);

    warned.output.map_err(|diags| {
        let msg = diags
            .iter()
            .map(|d| d.message.to_string())
            .collect::<Vec<_>>()
            .join("; ");
        CodecError::Pdf(msg)
    })
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct PagePreviewSvg {
    pub page_index: usize,
    pub total_pages: usize,
    pub width_pt: f64,
    pub height_pt: f64,
    pub svg: String,
}

struct CachedCompiledDoc {
    key: u64,
    doc: PagedDocument,
}

static PREVIEW_CACHE: OnceLock<Mutex<Option<CachedCompiledDoc>>> = OnceLock::new();

fn fnv1a_64(bytes: &[u8]) -> u64 {
    let mut hash: u64 = 0xcbf29ce484222325;
    for &b in bytes {
        hash ^= u64::from(b);
        hash = hash.wrapping_mul(0x100000001b3);
    }
    hash
}

fn preview_cache_key(doc: &ScriptDocument, opts: &PdfExportOptions) -> u64 {
    let payload = serde_json::to_vec(&(doc, opts)).unwrap_or_default();
    fnv1a_64(&payload)
}

#[cfg(test)]
fn cached_preview_key() -> Option<u64> {
    PREVIEW_CACHE
        .get()
        .and_then(|m| m.lock().ok())
        .and_then(|g| g.as_ref().map(|c| c.key))
}

/// Renders a single page of the compiled Typst document to SVG, caching the latest
/// `PagedDocument` by serialized document + options hash so page stepping stays instant.
pub fn render_page_preview_svg(
    doc: &ScriptDocument,
    page_index: usize,
    opts: PdfExportOptions,
) -> Result<PagePreviewSvg, CodecError> {
    let key = preview_cache_key(doc, &opts);
    let cache = PREVIEW_CACHE.get_or_init(|| Mutex::new(None));

    let cached_hit = {
        let guard = cache
            .lock()
            .map_err(|_| CodecError::Pdf("preview cache lock poisoned".into()))?;
        guard
            .as_ref()
            .filter(|entry| entry.key == key)
            .map(|entry| render_svg_from_compiled(&entry.doc, page_index))
    };

    if let Some(res) = cached_hit {
        return res;
    }

    let compiled = compile_typst_document(doc, &opts)?;
    let rendered = render_svg_from_compiled(&compiled, page_index)?;

    if let Ok(mut guard) = cache.lock() {
        *guard = Some(CachedCompiledDoc { key, doc: compiled });
    }

    Ok(rendered)
}

fn render_svg_from_compiled(
    compiled: &PagedDocument,
    page_index: usize,
) -> Result<PagePreviewSvg, CodecError> {
    let pages = compiled.pages();
    if pages.is_empty() {
        return Err(CodecError::Pdf("compiled document has zero pages".into()));
    }
    let idx = page_index.min(pages.len() - 1);
    let page = &pages[idx];
    let svg = typst_svg::svg(page, &typst_svg::SvgOptions::default());
    let width_pt = page.frame.width().to_pt();
    let height_pt = page.frame.height().to_pt();
    Ok(PagePreviewSvg {
        page_index: idx,
        total_pages: pages.len(),
        width_pt,
        height_pt,
        svg,
    })
}

pub fn export_pdf_with_options(
    doc: &ScriptDocument,
    opts: PdfExportOptions,
) -> Result<Vec<u8>, CodecError> {
    let compiled = compile_typst_document(doc, &opts)?;

    typst_pdf::pdf(&compiled, &typst_pdf::PdfOptions::default()).map_err(|diags| {
        let msg = diags
            .iter()
            .map(|d| d.message.to_string())
            .collect::<Vec<_>>()
            .join("; ");
        CodecError::Pdf(msg)
    })
}

/// Renders one uniquely watermarked PDF per non-empty recipient in `opts.batch_recipients`.
pub fn export_batch_watermarked_pdfs(
    doc: &ScriptDocument,
    opts: &PdfExportOptions,
) -> Result<Vec<(String, Vec<u8>)>, CodecError> {
    let base_watermark = doc
        .watermark_text
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty());
    let mut results = Vec::new();
    for raw_recipient in &opts.batch_recipients {
        let recipient = raw_recipient.trim();
        if recipient.is_empty() {
            continue;
        }
        let mut copy = doc.clone();
        copy.watermark_text = Some(match base_watermark {
            Some(base) => format!("{base} — {recipient}"),
            None => recipient.to_string(),
        });
        let single_opts = PdfExportOptions {
            include_title_page: opts.include_title_page,
            include_scene_numbers: opts.include_scene_numbers,
            include_ghost_beats: opts.include_ghost_beats,
            batch_recipients: Vec::new(),
        };
        let bytes = export_pdf_with_options(&copy, single_opts)?;
        results.push((recipient.to_string(), bytes));
    }
    Ok(results)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::model::{
        default_template_id_for_layout, BlockDirection, LayoutStyle, PaperSize, ScriptMode,
        TitlePage,
    };

    fn blk(id: &str, kind: ElementKind, text: &str) -> ScriptBlock {
        ScriptBlock {
            id: id.into(),
            kind,
            text: text.into(),
            ..Default::default()
        }
    }

    fn base_doc(style: LayoutStyle, paper: PaperSize, font: &str) -> ScriptDocument {
        ScriptDocument {
            id: "pdf-test".into(),
            mode: ScriptMode::Screenplay,
            layout_style: style,
            font_preset: font.into(),
            paper_size: paper,
            title_page: TitlePage {
                title: "فارسی‌درفت".into(),
                author: "سارا مرادی".into(),
                ..Default::default()
            },
            blocks: vec![
                ScriptBlock {
                    id: "s1".into(),
                    kind: ElementKind::SceneHeading,
                    text: "داخلی. آپارتمان سارا - شب".into(),
                    scene_number: Some("۱".into()),
                    ..Default::default()
                },
                blk("a1", ElementKind::Action, "سارا کنار پنجره ایستاده است."),
                blk("c1", ElementKind::Character, "سارا"),
                blk("p1", ElementKind::Parenthetical, "(آرام)"),
                blk("d1", ElementKind::Dialogue, "باید حقیقت را بگویم."),
                blk("t1", ElementKind::Transition, "برش به:"),
            ],
            script_direction: ScriptDirection::Rtl,
            template_id: default_template_id_for_layout(style).into(),
            ..Default::default()
        }
    }

    #[test]
    fn minimal_a4_final_draft_rtl_renders_valid_pdf() {
        let doc = base_doc(LayoutStyle::FinalDraftRtlBlock, PaperSize::A4, "vazirmatn");
        let bytes = export_pdf(&doc).expect("pdf export should succeed");
        assert!(bytes.starts_with(b"%PDF-1."));
        assert!(bytes.len() > 5_000, "got {} bytes", bytes.len());
    }

    #[test]
    fn stage_play_classic_inline_letter_parastoo_dual_watermark_renders() {
        let mut doc = base_doc(LayoutStyle::IranianClassicInline, PaperSize::Letter, "parastoo");
        doc.mode = ScriptMode::StagePlay;
        doc.watermark_text = Some("پیش‌نویس محرمانه".into());
        doc.title_page.subtitle = Some("نمایشنامه".into());
        doc.title_page.adaptor_or_translator = Some("مترجم: رضا".into());
        doc.title_page.contact = Some("info@example.ir".into());
        doc.title_page.draft_date = Some("۱۴۰۵/۱۰/۰۱".into());
        doc.blocks.insert(0, blk("act1", ElementKind::ActHeading, "پرده اول"));
        doc.blocks
            .push(blk("sd1", ElementKind::StageDirection, "نور صحنه کم می‌شود."));
        doc.blocks.push(ScriptBlock {
            id: "dual1".into(),
            kind: ElementKind::DualDialogue,
            text: String::new(),
            scene_number: None,
            synopsis: None,
            color_tag: None,
            dual_columns: Some(Box::new((
                vec![
                    blk("dl1", ElementKind::Character, "سارا"),
                    blk("dl2", ElementKind::Dialogue, "همین الان برو!"),
                ],
                vec![
                    blk("dr1", ElementKind::Character, "رضا"),
                    blk("dr2", ElementKind::Dialogue, "هیچ جا نمی‌روم!"),
                ],
            ))),
            dir: None,
            spans: None,
            ..Default::default()
        });

        let bytes = export_pdf(&doc).expect("classic stage play pdf should succeed");
        assert!(bytes.starts_with(b"%PDF-1."));
        assert!(bytes.len() > 5_000, "got {} bytes", bytes.len());
    }

    #[test]
    fn multi_page_dialogue_split_renders_valid_pdf() {
        let mut doc = base_doc(LayoutStyle::FinalDraftRtlBlock, PaperSize::A4, "vazirmatn");
        let long_dialogue =
            "من امروز صبح خیلی زود از خواب بیدار شدم و به سمت کافه نادری رفتم تا تو را ببینم. "
                .repeat(30);
        doc.blocks.push(blk("c2", ElementKind::Character, "رضا"));
        doc.blocks.push(blk("d2", ElementKind::Dialogue, &long_dialogue));

        let bytes = export_pdf(&doc).expect("multi-page pdf should succeed");
        assert!(bytes.starts_with(b"%PDF-1."));
        assert!(bytes.len() > 5_000);
    }

    #[test]
    fn typst_markup_injection_is_treated_as_literal_text() {
        let mut doc = base_doc(LayoutStyle::FinalDraftRtlBlock, PaperSize::A4, "vazirmatn");
        let malicious = r##"#panic("pwned") [raw] @ref \ $x + y$"##;
        doc.title_page.title = malicious.into();
        doc.watermark_text = Some(malicious.into());
        doc.blocks[2].text = malicious.into();
        doc.blocks[4].text = malicious.into();

        let bytes = export_pdf(&doc).expect("malicious markup must not execute");
        assert!(bytes.starts_with(b"%PDF-1."));
        assert!(bytes.len() > 5_000);
    }

    #[test]
    fn typst_metacharacters_in_title_watermark_and_dialogue_compile_to_pdf() {
        let mut doc = base_doc(LayoutStyle::FinalDraftRtlBlock, PaperSize::A4, "vazirmatn");
        let payload = r##"#panic("x") [text] \ @ref $math$ <label>"##;
        doc.title_page.title = payload.into();
        doc.watermark_text = Some(payload.into());
        doc.blocks[4].text = payload.into();

        let bytes = export_pdf(&doc).expect("metacharacters must render as literal text");
        assert!(bytes.starts_with(b"%PDF-1."));
        assert!(bytes.len() > 5_000);
    }

    #[test]
    fn multilingual_documentary_with_inline_parenthetical_and_custom_stage_dir_renders_pdf() {
        let mut custom = TemplateDefinition::builtin_by_id("documentary_multilingual").unwrap();
        custom.is_builtin = false;
        custom.id = "custom-b-nazanin".into();
        custom.stage_direction.font_family = Some("B Nazanin".into());
        custom.stage_direction.font_size_pt = 9.0;
        custom.stage_direction.italic = true;
        custom.stage_direction.indent_start_mm = 20.0;

        let mut doc = base_doc(LayoutStyle::IranianClassicInline, PaperSize::A4, "parastoo");
        doc.mode = ScriptMode::StagePlay;
        doc.template_id = "documentary_multilingual".into();
        doc.custom_template = Some(custom);
        doc.title_page.cast_list = Some("سارا: راوی\nJOHN: Witness".into());
        doc.title_page.notes = Some("اجرای آزمایشی چندزبانه".into());
        doc.watermark_text = Some(r##"#panic("safe") [ok]"##.into());

        let mut fa_dial = blk("d_fa", ElementKind::Dialogue, "باید (به آرامی) حقیقت را گفت.");
        fa_dial.dir = Some(BlockDirection::Rtl);
        fa_dial.spans = Some(vec![
            TextSpan {
                text: "باید ".into(),
                marks: vec![],
            },
            TextSpan {
                text: "(به آرامی)".into(),
                marks: vec![InlineMark::InlineParenthetical, InlineMark::Italic],
            },
            TextSpan {
                text: r##" حقیقت #1 [test] را گفت."##.into(),
                marks: vec![InlineMark::Bold],
            },
        ]);

        let mut en_char = blk("c_en", ElementKind::Character, "JOHN");
        en_char.dir = Some(BlockDirection::Ltr);

        let mut en_dial = blk("d_en", ElementKind::Dialogue, "We met (quietly) in #London.");
        en_dial.dir = Some(BlockDirection::Ltr);
        en_dial.spans = Some(vec![
            TextSpan {
                text: "We met ".into(),
                marks: vec![],
            },
            TextSpan {
                text: "(quietly)".into(),
                marks: vec![InlineMark::InlineParenthetical, InlineMark::Italic],
            },
            TextSpan {
                text: r##" in #London \ @1999."##.into(),
                marks: vec![InlineMark::Highlight],
            },
        ]);

        doc.blocks = vec![
            blk("sc1", ElementKind::SceneHeading, "صحنه اول: گفتگو"),
            blk(
                "sd1",
                ElementKind::StageDirection,
                "(نور صحنه روی میز متمرکز می‌شود.)",
            ),
            blk("c_fa", ElementKind::Character, "سارا"),
            fa_dial,
            en_char,
            en_dial,
        ];

        let bytes = export_pdf(&doc).expect("multilingual pdf export should succeed");
        assert!(bytes.starts_with(b"%PDF-1."));
        assert!(bytes.len() > 5_000, "got {} bytes", bytes.len());
    }

    #[test]
    fn ghost_beat_and_batch_recipient_watermark_pdfs_render() {
        let mut doc = base_doc(LayoutStyle::FinalDraftRtlBlock, PaperSize::A4, "vazirmatn");
        doc.blocks.insert(
            1,
            blk("gb1", ElementKind::GhostBeat, "یادداشت ساختاری غیرچاپی"),
        );

        let with_beats = export_pdf_with_options(
            &doc,
            PdfExportOptions {
                include_ghost_beats: true,
                ..Default::default()
            },
        )
        .expect("pdf with ghost beats");
        assert!(with_beats.starts_with(b"%PDF-1."));

        let batch = export_batch_watermarked_pdfs(
            &doc,
            &PdfExportOptions {
                batch_recipients: vec!["تهیه‌کننده".into(), "کارگردان".into()],
                ..Default::default()
            },
        )
        .expect("batch watermarked pdfs");
        assert_eq!(batch.len(), 2);
        assert_eq!(batch[0].0, "تهیه‌کننده");
        assert!(batch[0].1.starts_with(b"%PDF-1."));
        assert!(batch[1].1.starts_with(b"%PDF-1."));
    }

    #[test]
    fn title_page_and_short_script_produce_exact_two_pages_no_orphan() {
        let doc = base_doc(LayoutStyle::FinalDraftRtlBlock, PaperSize::A4, "vazirmatn");
        let with_tp = compile_typst_document(&doc, &PdfExportOptions::default())
            .expect("compile with title page");
        assert_eq!(with_tp.pages().len(), 2, "expected title page + 1 script page");

        let no_tp = compile_typst_document(
            &doc,
            &PdfExportOptions {
                include_title_page: false,
                ..Default::default()
            },
        )
        .expect("compile without title page");
        assert_eq!(no_tp.pages().len(), 1, "expected 1 script page");
    }

    #[test]
    fn omitted_blocks_are_excluded_from_typst_pdf() {
        let mut doc = base_doc(LayoutStyle::FinalDraftRtlBlock, PaperSize::A4, "vazirmatn");
        let base_pages = compile_typst_document(
            &doc,
            &PdfExportOptions {
                include_title_page: false,
                ..Default::default()
            },
        )
        .expect("base compile")
        .pages()
        .len();

        let mut huge_omitted = blk(
            "om_huge",
            ElementKind::Action,
            &"متن حذف شده بسیار طولانی که نباید در فایل خروجی چاپ شود. ".repeat(120),
        );
        huge_omitted.omitted = true;
        doc.blocks.push(huge_omitted);

        let after_pages = compile_typst_document(
            &doc,
            &PdfExportOptions {
                include_title_page: false,
                ..Default::default()
            },
        )
        .expect("compile with omitted block")
        .pages()
        .len();
        assert_eq!(after_pages, base_pages);
    }

    #[test]
    fn multi_page_script_has_typst_pagination_parity() {
        use crate::pagination::paginate_document;

        for (style, font) in [
            (LayoutStyle::FinalDraftRtlBlock, "vazirmatn"),
            (LayoutStyle::IranianClassicInline, "parastoo"),
        ] {
            let mut blocks = Vec::new();
            for i in 0..35 {
                if i % 7 == 0 {
                    blocks.push(blk(
                        &format!("s{i}"),
                        ElementKind::SceneHeading,
                        &format!("داخلی. اتاق {i} - روز"),
                    ));
                }
                blocks.push(blk(
                    &format!("a{i}"),
                    ElementKind::Action,
                    "سارا آرام به سمت پنجره می‌رود و نگاهی به خیابان شلوغ بیرون می‌اندازد.",
                ));
                blocks.push(blk(&format!("c{i}"), ElementKind::Character, "سارا"));
                blocks.push(blk(
                    &format!("d{i}"),
                    ElementKind::Dialogue,
                    "دیگر نمی‌توانم اینجا بمانم؛ باید قبل از غروب آفتاب تصمیم نهایی را بگیرم و بروم.",
                ));
            }
            let mut doc = base_doc(style, PaperSize::A4, font);
            doc.blocks = blocks;

            let compiled = compile_typst_document(
                &doc,
                &PdfExportOptions {
                    include_title_page: false,
                    ..Default::default()
                },
            )
            .expect("compile multi-page parity doc");
            let live = paginate_document(&doc);
            let diff = (compiled.pages().len() as isize - live.total_pages as isize).abs();
            assert!(
                compiled.pages().len() >= 2,
                "expected multi-page PDF for {style:?}, got {}",
                compiled.pages().len()
            );
            assert!(
                diff <= 2,
                "parity drift for {style:?}/{font}: typst={} live={} (diff={diff})",
                compiled.pages().len(),
                live.total_pages
            );
        }
    }

    #[test]
    fn render_page_preview_svg_renders_clamps_and_caches() {
        let mut doc = base_doc(LayoutStyle::FinalDraftRtlBlock, PaperSize::A4, "vazirmatn");
        let mut blocks = Vec::new();
        for i in 0..32 {
            if i % 8 == 0 {
                blocks.push(blk(
                    &format!("ps{i}"),
                    ElementKind::SceneHeading,
                    &format!("داخلی. اتاق {i} - روز"),
                ));
            }
            blocks.push(blk(
                &format!("pa{i}"),
                ElementKind::Action,
                "سارا آرام به سمت پنجره می‌رود و به خیابان بارانی نگاه می‌کند.",
            ));
            blocks.push(blk(&format!("pc{i}"), ElementKind::Character, "سارا"));
            blocks.push(blk(
                &format!("pd{i}"),
                ElementKind::Dialogue,
                "اگر همین حالا حرکت نکنیم همه چیز از دست می‌رود و فرصتی باقی نمی‌ماند.",
            ));
        }
        doc.blocks = blocks;

        let opts = PdfExportOptions {
            include_title_page: false,
            include_scene_numbers: true,
            ..Default::default()
        };
        let p0 = render_page_preview_svg(&doc, 0, opts.clone()).expect("render page 0");
        assert_eq!(p0.page_index, 0);
        assert!(p0.total_pages >= 2);
        assert!(p0.svg.contains("<svg") && p0.svg.contains("</svg>"));
        assert!((p0.width_pt - 595.28).abs() < 1.5);
        assert!((p0.height_pt - 841.89).abs() < 1.5);

        let key_after_p0 = cached_preview_key().expect("cache populated");
        let p1 = render_page_preview_svg(&doc, 1, opts.clone()).expect("render page 1 cached");
        assert_eq!(p1.page_index, 1);
        assert_eq!(p1.total_pages, p0.total_pages);
        assert_eq!(cached_preview_key(), Some(key_after_p0));

        let clamped = render_page_preview_svg(&doc, 999, opts).expect("clamp page index");
        assert_eq!(clamped.page_index, p0.total_pages - 1);
        assert!(clamped.svg.contains("<svg"));
    }
}
