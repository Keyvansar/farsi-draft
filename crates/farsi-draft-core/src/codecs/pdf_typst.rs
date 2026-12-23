//! In-process offline Typst PDF renderer consuming shared `LayoutPreset` + `PaginationMap`.
//!
//! All untrusted document strings pass strictly via typed `sys.inputs` dictionaries so Typst
//! renders them as literal text content without ever evaluating markup interpolation.

use std::collections::HashMap;

use serde::{Deserialize, Serialize};
use typst_bake::{IntoDict, IntoValue};

use crate::codecs::CodecError;
use crate::model::{
    font_family_name, ElementKind, LayoutPreset, LayoutStyle, ScriptBlock, ScriptDocument,
};
use crate::pagination::paginate_document;
use crate::persian::to_persian_digits;

#[derive(Debug, Clone, Copy, Serialize, Deserialize)]
pub struct PdfExportOptions {
    pub include_title_page: bool,
    pub include_scene_numbers: bool,
}

impl Default for PdfExportOptions {
    fn default() -> Self {
        Self {
            include_title_page: true,
            include_scene_numbers: true,
        }
    }
}

#[derive(IntoValue)]
struct PdfDualLine {
    kind: String,
    text: String,
}

#[derive(IntoValue)]
struct PdfPageItem {
    kind: String,
    text: String,
    scene_number: String,
    is_continuation_header: bool,
    is_more_marker: bool,
    dual_col_start: Vec<PdfDualLine>,
    dual_col_end: Vec<PdfDualLine>,
}

#[derive(IntoValue)]
struct PdfPage {
    page_num_fa: String,
    items: Vec<PdfPageItem>,
}

#[derive(IntoValue)]
struct PdfTitlePage {
    title: String,
    subtitle: String,
    author: String,
    adaptor_or_translator: String,
    contact: String,
    draft_date: String,
    copyright_note: String,
}

#[derive(IntoValue, IntoDict)]
struct PdfInputs {
    font_primary: String,
    style_key: String,
    page_width_mm: f64,
    page_height_mm: f64,
    margin_top_mm: f64,
    margin_bottom_mm: f64,
    margin_inline_start_mm: f64,
    margin_inline_end_mm: f64,
    body_font_pt: f64,
    line_height_ratio: f64,
    char_start_mm: f64,
    char_end_mm: f64,
    paren_start_mm: f64,
    paren_end_mm: f64,
    dial_start_mm: f64,
    dial_end_mm: f64,
    stage_start_mm: f64,
    stage_end_mm: f64,
    speaker_col_mm: f64,
    speaker_gutter_mm: f64,
    watermark_text: String,
    has_title_page: bool,
    include_scene_numbers: bool,
    title_page: PdfTitlePage,
    pages: Vec<PdfPage>,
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
    }
}

fn map_dual_column(blocks: &[ScriptBlock]) -> Vec<PdfDualLine> {
    blocks
        .iter()
        .map(|b| PdfDualLine {
            kind: kind_key(b.kind).to_string(),
            text: b.text.clone(),
        })
        .collect()
}

pub fn export_pdf(doc: &ScriptDocument) -> Result<Vec<u8>, CodecError> {
    export_pdf_with_options(doc, PdfExportOptions::default())
}

pub fn export_pdf_with_options(
    doc: &ScriptDocument,
    opts: PdfExportOptions,
) -> Result<Vec<u8>, CodecError> {
    let preset = LayoutPreset::for_layout(doc.layout_style, doc.paper_size);
    let pagination = paginate_document(doc);

    let block_map: HashMap<&str, &ScriptBlock> =
        doc.blocks.iter().map(|b| (b.id.as_str(), b)).collect();

    let font_primary = font_family_name(&doc.font_preset).to_string();

    let style_key = match doc.layout_style {
        LayoutStyle::FinalDraftRtlBlock => "final_draft_rtl_block",
        LayoutStyle::IranianClassicInline => "iranian_classic_inline",
    }
    .to_string();

    let has_title_page = opts.include_title_page
        && (!doc.title_page.title.trim().is_empty() || !doc.title_page.author.trim().is_empty());

    let pages = pagination
        .pages
        .iter()
        .map(|page| {
            let items = page
                .items
                .iter()
                .map(|item| {
                    let source = block_map.get(item.block_id.as_str()).copied();
                    let scene_number = if opts.include_scene_numbers
                        && item.kind == ElementKind::SceneHeading
                    {
                        source
                            .and_then(|b| b.scene_number.as_deref())
                            .map(to_persian_digits)
                            .unwrap_or_default()
                    } else {
                        String::new()
                    };
                    let (dual_col_start, dual_col_end) = if item.kind == ElementKind::DualDialogue {
                        if let Some(cols) = source.and_then(|b| b.dual_columns.as_deref()) {
                            (map_dual_column(&cols.0), map_dual_column(&cols.1))
                        } else {
                            (Vec::new(), Vec::new())
                        }
                    } else {
                        (Vec::new(), Vec::new())
                    };
                    PdfPageItem {
                        kind: kind_key(item.kind).to_string(),
                        text: item.text.clone(),
                        scene_number,
                        is_continuation_header: item.is_continuation_header,
                        is_more_marker: item.is_more_marker,
                        dual_col_start,
                        dual_col_end,
                    }
                })
                .collect();

            PdfPage {
                page_num_fa: to_persian_digits(&page.page_number.to_string()),
                items,
            }
        })
        .collect();

    let inputs = PdfInputs {
        font_primary,
        style_key,
        page_width_mm: f64::from(preset.page_width_mm),
        page_height_mm: f64::from(preset.page_height_mm),
        margin_top_mm: f64::from(preset.margin_top_mm),
        margin_bottom_mm: f64::from(preset.margin_bottom_mm),
        margin_inline_start_mm: f64::from(preset.margin_inline_start_mm),
        margin_inline_end_mm: f64::from(preset.margin_inline_end_mm),
        body_font_pt: f64::from(preset.body_font_pt),
        line_height_ratio: f64::from(preset.line_height_ratio),
        char_start_mm: f64::from(preset.character.inset_start_mm),
        char_end_mm: f64::from(preset.character.inset_end_mm),
        paren_start_mm: f64::from(preset.parenthetical.inset_start_mm),
        paren_end_mm: f64::from(preset.parenthetical.inset_end_mm),
        dial_start_mm: f64::from(preset.dialogue.inset_start_mm),
        dial_end_mm: f64::from(preset.dialogue.inset_end_mm),
        stage_start_mm: f64::from(preset.stage_direction.inset_start_mm),
        stage_end_mm: f64::from(preset.stage_direction.inset_end_mm),
        speaker_col_mm: f64::from(preset.speaker_column_mm.unwrap_or(0.0)),
        speaker_gutter_mm: f64::from(preset.speaker_gutter_mm.unwrap_or(0.0)),
        watermark_text: doc.watermark_text.clone().unwrap_or_default(),
        has_title_page,
        include_scene_numbers: opts.include_scene_numbers,
        title_page: PdfTitlePage {
            title: doc.title_page.title.clone(),
            subtitle: doc.title_page.subtitle.clone().unwrap_or_default(),
            author: doc.title_page.author.clone(),
            adaptor_or_translator: doc
                .title_page
                .adaptor_or_translator
                .clone()
                .unwrap_or_default(),
            contact: doc.title_page.contact.clone().unwrap_or_default(),
            draft_date: doc.title_page.draft_date.clone().unwrap_or_default(),
            copyright_note: doc.title_page.copyright_note.clone().unwrap_or_default(),
        },
        pages,
    };

    // Single `typst_bake::document!` call site in the crate to avoid duplicating embedded fonts.
    typst_bake::document!("script.typ")
        .with_inputs(inputs)
        .to_pdf()
        .map_err(|e| CodecError::Pdf(e.to_string()))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::model::{PaperSize, ScriptMode, TitlePage};

    fn blk(id: &str, kind: ElementKind, text: &str) -> ScriptBlock {
        ScriptBlock {
            id: id.into(),
            kind,
            text: text.into(),
            scene_number: None,
            synopsis: None,
            color_tag: None,
            dual_columns: None,
        }
    }

    fn base_doc(style: LayoutStyle, paper: PaperSize, font: &str) -> ScriptDocument {
        ScriptDocument {
            id: "pdf-test".into(),
            mode: ScriptMode::Screenplay,
            layout_style: style,
            font_preset: font.into(),
            paper_size: paper,
            watermark_text: None,
            title_page: TitlePage {
                title: "فارسی‌درفت".into(),
                subtitle: None,
                author: "سارا مرادی".into(),
                adaptor_or_translator: None,
                contact: None,
                draft_date: None,
                copyright_note: None,
            },
            blocks: vec![
                ScriptBlock {
                    id: "s1".into(),
                    kind: ElementKind::SceneHeading,
                    text: "داخلی. آپارتمان سارا - شب".into(),
                    scene_number: Some("۱".into()),
                    synopsis: None,
                    color_tag: None,
                    dual_columns: None,
                },
                blk("a1", ElementKind::Action, "سارا کنار پنجره ایستاده است."),
                blk("c1", ElementKind::Character, "سارا"),
                blk("p1", ElementKind::Parenthetical, "(آرام)"),
                blk("d1", ElementKind::Dialogue, "باید حقیقت را بگویم."),
                blk("t1", ElementKind::Transition, "برش به:"),
            ],
            beats: vec![],
            custom_smart_type: vec![],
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
        doc.blocks.push(blk("sd1", ElementKind::StageDirection, "نور صحنه کم می‌شود."));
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
}
