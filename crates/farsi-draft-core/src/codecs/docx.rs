//! Native RTL/LTR ECMA-376 OpenXML `.docx` exporter & zip-slip/bomb/XXE-safe importer.

use std::io::{Cursor, Read, Write};

use quick_xml::events::{BytesDecl, BytesEnd, BytesStart, BytesText, Event};
use quick_xml::{Reader, Writer};
use serde::{Deserialize, Serialize};
use uuid::Uuid;
use zip::write::SimpleFileOptions;
use zip::{CompressionMethod, ZipArchive, ZipWriter};

use crate::codecs::CodecError;
use crate::model::{
    default_template_id_for_layout, BlockDirection, DialogueLayout, ElementKind, ElementStyleSpec,
    InlineMark, LayoutStyle, PaperSize, ScriptBlock, ScriptDirection, ScriptDocument, ScriptMode,
    TemplateDefinition, TextAlign, TextSpan, TitlePage,
};

const MAX_DOCX_ENTRIES: usize = 256;
const MAX_DOCX_COMPRESSED_BYTES: usize = 20 * 1024 * 1024;
const MAX_DOCX_UNCOMPRESSED_BYTES: u64 = 20 * 1024 * 1024;
const MAX_DOCX_METADATA_BYTES: u64 = 10 * 1024 * 1024;
const MAX_DOCX_RATIO_FLOOR_BYTES: u64 = 1024 * 1024;
const MAX_DOCX_COMPRESSION_RATIO: u64 = 100;
const MAX_XML_DEPTH: usize = 64;
const DOCX_SIDECAR_PART: &str = "farsi-draft/metadata.json";

#[derive(Debug, Serialize, Deserialize)]
struct DocxFarsiDraftSidecar {
    version: u32,
    content_fingerprint: u64,
    document: ScriptDocument,
}

fn fnv1a_update(hash: &mut u64, bytes: &[u8]) {
    for &b in bytes {
        *hash ^= u64::from(b);
        *hash = hash.wrapping_mul(0x100000001b3);
    }
}

fn hash_block_for_fingerprint(hash: &mut u64, block: &ScriptBlock) {
    fnv1a_update(hash, style_id(block.kind).as_bytes());
    fnv1a_update(hash, &[0x1f]);
    let normalized = if block.kind == ElementKind::Character {
        block.text.trim().trim_end_matches(':').trim()
    } else {
        block.text.trim()
    };
    fnv1a_update(hash, normalized.as_bytes());
    fnv1a_update(hash, &[0x1e]);
    if block.kind == ElementKind::DualDialogue {
        if let Some(ref cols) = block.dual_columns {
            for b in &cols.0 {
                hash_block_for_fingerprint(hash, b);
            }
            fnv1a_update(hash, &[0x1d]);
            for b in &cols.1 {
                hash_block_for_fingerprint(hash, b);
            }
        }
    }
}

fn blocks_content_fingerprint(blocks: &[ScriptBlock]) -> u64 {
    let mut hash: u64 = 0xcbf29ce484222325;
    for block in blocks {
        if block.kind == ElementKind::GhostBeat || block.omitted {
            continue;
        }
        hash_block_for_fingerprint(&mut hash, block);
    }
    hash
}

fn mm_to_twips(mm: f32) -> i64 {
    (f64::from(mm) * 1440.0 / 25.4).round() as i64
}

fn pt_to_twips(pt: f32) -> i64 {
    (f64::from(pt) * 20.0).round() as i64
}

fn pt_to_half_pt(pt: f32) -> i64 {
    (f64::from(pt) * 2.0).round() as i64
}

fn line_ratio_to_wline(ratio: f32) -> i64 {
    (f64::from(ratio.max(1.0)) * 240.0).round() as i64
}

fn style_id(kind: ElementKind) -> &'static str {
    match kind {
        ElementKind::ActHeading => "FDActHeading",
        ElementKind::SceneHeading => "FDSceneHeading",
        ElementKind::Action => "FDAction",
        ElementKind::Character => "FDCharacter",
        ElementKind::Parenthetical => "FDParenthetical",
        ElementKind::Dialogue => "FDDialogue",
        ElementKind::DualDialogue => "FDDialogue",
        ElementKind::StageDirection => "FDStageDirection",
        ElementKind::Transition => "FDTransition",
        ElementKind::Shot => "FDShot",
        ElementKind::GhostBeat => "FDGhostBeat",
    }
}

fn kind_from_style_id(id: &str) -> ElementKind {
    match id {
        "FDActHeading" => ElementKind::ActHeading,
        "FDSceneHeading" => ElementKind::SceneHeading,
        "FDCharacter" => ElementKind::Character,
        "FDParenthetical" => ElementKind::Parenthetical,
        "FDDialogue" => ElementKind::Dialogue,
        "FDStageDirection" => ElementKind::StageDirection,
        "FDTransition" => ElementKind::Transition,
        "FDShot" => ElementKind::Shot,
        "FDGhostBeat" => ElementKind::GhostBeat,
        _ => ElementKind::Action,
    }
}

fn align_to_wjc(align: TextAlign) -> &'static str {
    match align {
        TextAlign::Start => "start",
        TextAlign::Center => "center",
        TextAlign::End => "end",
        TextAlign::Justify => "both",
    }
}

fn xml_empty(
    w: &mut Writer<Cursor<Vec<u8>>>,
    tag: &str,
    attrs: &[(&str, &str)],
) -> Result<(), CodecError> {
    let mut e = BytesStart::new(tag);
    for (k, v) in attrs {
        e.push_attribute((*k, *v));
    }
    w.write_event(Event::Empty(e))
        .map_err(|err| CodecError::Xml(err.to_string()))
}

fn xml_start(
    w: &mut Writer<Cursor<Vec<u8>>>,
    tag: &str,
    attrs: &[(&str, &str)],
) -> Result<(), CodecError> {
    let mut e = BytesStart::new(tag);
    for (k, v) in attrs {
        e.push_attribute((*k, *v));
    }
    w.write_event(Event::Start(e))
        .map_err(|err| CodecError::Xml(err.to_string()))
}

fn xml_end(w: &mut Writer<Cursor<Vec<u8>>>, tag: &str) -> Result<(), CodecError> {
    w.write_event(Event::End(BytesEnd::new(tag)))
        .map_err(|err| CodecError::Xml(err.to_string()))
}

fn resolved_fonts<'a>(
    spec: &'a ElementStyleSpec,
    tpl: &'a TemplateDefinition,
) -> (&'a str, &'a str) {
    let cs = spec
        .font_family
        .as_deref()
        .filter(|s| !s.trim().is_empty())
        .unwrap_or(&tpl.default_font_family);
    let latin = spec
        .latin_font_family
        .as_deref()
        .filter(|s| !s.trim().is_empty())
        .unwrap_or(&tpl.default_latin_font_family);
    (cs, latin)
}

#[allow(clippy::too_many_arguments)]
fn write_run(
    w: &mut Writer<Cursor<Vec<u8>>>,
    text: &str,
    cs_font: &str,
    latin_font: &str,
    dir: ScriptDirection,
    size_half_pt: i64,
    bold: bool,
    italic: bool,
    underline: bool,
    highlight: bool,
) -> Result<(), CodecError> {
    let sz_str = size_half_pt.to_string();
    xml_start(w, "w:r", &[])?;
    xml_start(w, "w:rPr", &[])?;
    xml_empty(
        w,
        "w:rFonts",
        &[
            ("w:ascii", latin_font),
            ("w:hAnsi", latin_font),
            ("w:cs", cs_font),
        ],
    )?;
    if dir == ScriptDirection::Rtl {
        xml_empty(w, "w:rtl", &[])?;
        xml_empty(w, "w:lang", &[("w:val", "en-US"), ("w:bidi", "fa-IR")])?;
    } else {
        xml_empty(w, "w:lang", &[("w:val", "en-US")])?;
    }
    xml_empty(w, "w:sz", &[("w:val", &sz_str)])?;
    xml_empty(w, "w:szCs", &[("w:val", &sz_str)])?;
    if bold {
        xml_empty(w, "w:b", &[])?;
        xml_empty(w, "w:bCs", &[])?;
    }
    if italic {
        xml_empty(w, "w:i", &[])?;
        xml_empty(w, "w:iCs", &[])?;
    }
    if underline {
        xml_empty(w, "w:u", &[("w:val", "single")])?;
    }
    if highlight {
        xml_empty(w, "w:highlight", &[("w:val", "yellow")])?;
    }
    xml_end(w, "w:rPr")?;

    xml_start(w, "w:t", &[("xml:space", "preserve")])?;
    w.write_event(Event::Text(BytesText::new(text)))
        .map_err(|err| CodecError::Xml(err.to_string()))?;
    xml_end(w, "w:t")?;
    xml_end(w, "w:r")?;
    Ok(())
}

#[allow(clippy::too_many_arguments)]
fn write_styled_paragraph(
    w: &mut Writer<Cursor<Vec<u8>>>,
    style: &str,
    text: &str,
    spans: Option<&[TextSpan]>,
    dir: ScriptDirection,
    spec: &ElementStyleSpec,
    tpl: &TemplateDefinition,
    keep_next: bool,
    indent_override: Option<(i64, i64)>,
) -> Result<(), CodecError> {
    let (start_twips, end_twips) = indent_override
        .unwrap_or_else(|| (mm_to_twips(spec.indent_start_mm), mm_to_twips(spec.indent_end_mm)));
    let start_s = start_twips.to_string();
    let end_s = end_twips.to_string();
    let before_s = pt_to_twips(spec.space_before_pt).to_string();
    let after_s = pt_to_twips(spec.space_after_pt).to_string();
    let line_s = line_ratio_to_wline(spec.line_height_ratio).to_string();

    xml_start(w, "w:p", &[])?;
    xml_start(w, "w:pPr", &[])?;
    xml_empty(w, "w:pStyle", &[("w:val", style)])?;
    if dir == ScriptDirection::Rtl {
        xml_empty(w, "w:bidi", &[])?;
    }
    xml_empty(w, "w:jc", &[("w:val", align_to_wjc(spec.align))])?;
    xml_empty(w, "w:ind", &[("w:start", &start_s), ("w:end", &end_s)])?;
    xml_empty(
        w,
        "w:spacing",
        &[
            ("w:before", &before_s),
            ("w:after", &after_s),
            ("w:line", &line_s),
            ("w:lineRule", "auto"),
        ],
    )?;
    if keep_next || spec.keep_with_next {
        xml_empty(w, "w:keepNext", &[])?;
    }
    xml_end(w, "w:pPr")?;

    let (cs_font, latin_font) = resolved_fonts(spec, tpl);
    let (ip_cs_font, ip_latin_font) = resolved_fonts(&tpl.inline_parenthetical, tpl);

    if let Some(spans) = spans.filter(|s| !s.is_empty()) {
        for sp in spans {
            let is_ip = sp.marks.contains(&InlineMark::InlineParenthetical);
            let bold = spec.bold || sp.marks.contains(&InlineMark::Bold);
            let italic = spec.italic
                || sp.marks.contains(&InlineMark::Italic)
                || (is_ip && tpl.inline_parenthetical.italic);
            let underline = spec.underline || sp.marks.contains(&InlineMark::Underline);
            let highlight = sp.marks.contains(&InlineMark::Highlight);
            let sz = pt_to_half_pt(if is_ip {
                tpl.inline_parenthetical.font_size_pt
            } else {
                spec.font_size_pt
            });
            let (r_cs, r_latin) = if is_ip {
                (ip_cs_font, ip_latin_font)
            } else {
                (cs_font, latin_font)
            };
            write_run(
                w,
                &sp.text,
                r_cs,
                r_latin,
                dir,
                sz,
                bold,
                italic,
                underline,
                highlight,
            )?;
        }
    } else {
        write_run(
            w,
            text,
            cs_font,
            latin_font,
            dir,
            pt_to_half_pt(spec.font_size_pt),
            spec.bold,
            spec.italic,
            spec.underline,
            false,
        )?;
    }

    xml_end(w, "w:p")?;
    Ok(())
}

#[allow(clippy::too_many_arguments)]
fn write_title_paragraph(
    w: &mut Writer<Cursor<Vec<u8>>>,
    style: &str,
    text: &str,
    tpl: &TemplateDefinition,
    dir: ScriptDirection,
    jc: &str,
    bold: bool,
    size_half_pt: i64,
) -> Result<(), CodecError> {
    xml_start(w, "w:p", &[])?;
    xml_start(w, "w:pPr", &[])?;
    xml_empty(w, "w:pStyle", &[("w:val", style)])?;
    if dir == ScriptDirection::Rtl {
        xml_empty(w, "w:bidi", &[])?;
    }
    xml_empty(w, "w:jc", &[("w:val", jc)])?;
    xml_empty(w, "w:spacing", &[("w:line", "432"), ("w:lineRule", "auto")])?;
    xml_end(w, "w:pPr")?;

    write_run(
        w,
        text,
        &tpl.default_font_family,
        &tpl.default_latin_font_family,
        dir,
        size_half_pt,
        bold,
        false,
        false,
        false,
    )?;
    xml_end(w, "w:p")?;
    Ok(())
}

fn write_styles_xml(tpl: &TemplateDefinition, doc_dir: ScriptDirection) -> Result<Vec<u8>, CodecError> {
    let mut w = Writer::new(Cursor::new(Vec::new()));
    w.write_event(Event::Decl(BytesDecl::new("1.0", Some("UTF-8"), Some("yes"))))
        .map_err(|e| CodecError::Xml(e.to_string()))?;
    xml_start(
        &mut w,
        "w:styles",
        &[(
            "xmlns:w",
            "http://schemas.openxmlformats.org/wordprocessingml/2006/main",
        )],
    )?;

    let element_styles: [(&str, &str, &ElementStyleSpec); 9] = [
        ("FDActHeading", "Act Heading", &tpl.act_heading),
        ("FDSceneHeading", "Scene Heading", &tpl.scene_heading),
        ("FDAction", "Action", &tpl.action),
        ("FDCharacter", "Character", &tpl.character),
        ("FDParenthetical", "Parenthetical", &tpl.parenthetical),
        ("FDDialogue", "Dialogue", &tpl.dialogue),
        ("FDStageDirection", "Stage Direction", &tpl.stage_direction),
        ("FDTransition", "Transition", &tpl.transition),
        ("FDShot", "Shot", &tpl.shot),
    ];

    for (id, name, spec) in element_styles {
        let (cs_font, latin_font) = resolved_fonts(spec, tpl);
        let sz = pt_to_half_pt(spec.font_size_pt).to_string();
        let line_s = line_ratio_to_wline(spec.line_height_ratio).to_string();
        let before_s = pt_to_twips(spec.space_before_pt).to_string();
        let after_s = pt_to_twips(spec.space_after_pt).to_string();

        xml_start(&mut w, "w:style", &[("w:type", "paragraph"), ("w:styleId", id)])?;
        xml_empty(&mut w, "w:name", &[("w:val", name)])?;
        xml_start(&mut w, "w:pPr", &[])?;
        if doc_dir == ScriptDirection::Rtl {
            xml_empty(&mut w, "w:bidi", &[])?;
        }
        xml_empty(
            &mut w,
            "w:spacing",
            &[
                ("w:before", &before_s),
                ("w:after", &after_s),
                ("w:line", &line_s),
                ("w:lineRule", "auto"),
            ],
        )?;
        xml_end(&mut w, "w:pPr")?;

        xml_start(&mut w, "w:rPr", &[])?;
        xml_empty(
            &mut w,
            "w:rFonts",
            &[
                ("w:ascii", latin_font),
                ("w:hAnsi", latin_font),
                ("w:cs", cs_font),
            ],
        )?;
        if doc_dir == ScriptDirection::Rtl {
            xml_empty(&mut w, "w:rtl", &[])?;
            xml_empty(&mut w, "w:lang", &[("w:val", "en-US"), ("w:bidi", "fa-IR")])?;
        } else {
            xml_empty(&mut w, "w:lang", &[("w:val", "en-US")])?;
        }
        xml_empty(&mut w, "w:sz", &[("w:val", &sz)])?;
        xml_empty(&mut w, "w:szCs", &[("w:val", &sz)])?;
        if spec.bold {
            xml_empty(&mut w, "w:b", &[])?;
            xml_empty(&mut w, "w:bCs", &[])?;
        }
        if spec.italic {
            xml_empty(&mut w, "w:i", &[])?;
            xml_empty(&mut w, "w:iCs", &[])?;
        }
        if spec.underline {
            xml_empty(&mut w, "w:u", &[("w:val", "single")])?;
        }
        xml_end(&mut w, "w:rPr")?;
        xml_end(&mut w, "w:style")?;
    }

    let tp_defs = [
        ("FDTitle", "Title", true, "44"),
        ("FDSubtitle", "Subtitle", false, "28"),
        ("FDAuthor", "Author", false, "26"),
        ("FDAdaptor", "Adaptor", false, "22"),
        ("FDCast", "Cast", false, "22"),
        ("FDNotes", "Notes", false, "20"),
        ("FDContact", "Contact", false, "20"),
        ("FDDraftDate", "Draft Date", false, "20"),
        ("FDCopyright", "Copyright", false, "20"),
    ];

    for (id, name, bold, sz) in tp_defs {
        xml_start(&mut w, "w:style", &[("w:type", "paragraph"), ("w:styleId", id)])?;
        xml_empty(&mut w, "w:name", &[("w:val", name)])?;
        xml_start(&mut w, "w:pPr", &[])?;
        if doc_dir == ScriptDirection::Rtl {
            xml_empty(&mut w, "w:bidi", &[])?;
        }
        xml_empty(&mut w, "w:spacing", &[("w:line", "432"), ("w:lineRule", "auto")])?;
        xml_end(&mut w, "w:pPr")?;
        xml_start(&mut w, "w:rPr", &[])?;
        xml_empty(
            &mut w,
            "w:rFonts",
            &[
                ("w:ascii", &tpl.default_latin_font_family),
                ("w:hAnsi", &tpl.default_latin_font_family),
                ("w:cs", &tpl.default_font_family),
            ],
        )?;
        if doc_dir == ScriptDirection::Rtl {
            xml_empty(&mut w, "w:rtl", &[])?;
            xml_empty(&mut w, "w:lang", &[("w:val", "en-US"), ("w:bidi", "fa-IR")])?;
        } else {
            xml_empty(&mut w, "w:lang", &[("w:val", "en-US")])?;
        }
        xml_empty(&mut w, "w:sz", &[("w:val", sz)])?;
        xml_empty(&mut w, "w:szCs", &[("w:val", sz)])?;
        if bold {
            xml_empty(&mut w, "w:b", &[])?;
            xml_empty(&mut w, "w:bCs", &[])?;
        }
        xml_end(&mut w, "w:rPr")?;
        xml_end(&mut w, "w:style")?;
    }

    xml_end(&mut w, "w:styles")?;
    Ok(w.into_inner().into_inner())
}

fn write_borderless_table_start(
    w: &mut Writer<Cursor<Vec<u8>>>,
    bidi_visual: bool,
    table_w_twips: i64,
    caption: &str,
) -> Result<(), CodecError> {
    let table_w = table_w_twips.to_string();
    xml_start(w, "w:tbl", &[])?;
    xml_start(w, "w:tblPr", &[])?;
    if !caption.is_empty() {
        xml_empty(w, "w:tblCaption", &[("w:val", caption)])?;
    }
    if bidi_visual {
        xml_empty(w, "w:bidiVisual", &[])?;
    }
    xml_empty(w, "w:tblW", &[("w:w", &table_w), ("w:type", "dxa")])?;
    xml_start(w, "w:tblBorders", &[])?;
    for side in [
        "w:top",
        "w:left",
        "w:bottom",
        "w:right",
        "w:insideH",
        "w:insideV",
    ] {
        xml_empty(w, side, &[("w:val", "none")])?;
    }
    xml_end(w, "w:tblBorders")?;
    xml_end(w, "w:tblPr")?;
    Ok(())
}

fn write_document_xml(doc: &ScriptDocument) -> Result<Vec<u8>, CodecError> {
    let tpl = doc.effective_template();
    let printable_w_mm =
        (tpl.page_width_mm - tpl.margin_inline_start_mm - tpl.margin_inline_end_mm).max(40.0);
    let doc_dir = doc.script_direction;

    let mut w = Writer::new(Cursor::new(Vec::new()));
    w.write_event(Event::Decl(BytesDecl::new("1.0", Some("UTF-8"), Some("yes"))))
        .map_err(|e| CodecError::Xml(e.to_string()))?;
    xml_start(
        &mut w,
        "w:document",
        &[(
            "xmlns:w",
            "http://schemas.openxmlformats.org/wordprocessingml/2006/main",
        )],
    )?;
    xml_start(&mut w, "w:body", &[])?;

    let has_tp = !doc.title_page.title.trim().is_empty()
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
            .is_some_and(|s| !s.trim().is_empty());

    if has_tp {
        if !doc.title_page.title.is_empty() {
            write_title_paragraph(
                &mut w,
                "FDTitle",
                &doc.title_page.title,
                &tpl,
                doc_dir,
                "center",
                true,
                44,
            )?;
        }
        if let Some(ref s) = doc.title_page.subtitle {
            write_title_paragraph(&mut w, "FDSubtitle", s, &tpl, doc_dir, "center", false, 28)?;
        }
        if !doc.title_page.author.is_empty() {
            write_title_paragraph(
                &mut w,
                "FDAuthor",
                &doc.title_page.author,
                &tpl,
                doc_dir,
                "center",
                false,
                26,
            )?;
        }
        if let Some(ref s) = doc.title_page.adaptor_or_translator {
            write_title_paragraph(&mut w, "FDAdaptor", s, &tpl, doc_dir, "center", false, 22)?;
        }
        if let Some(ref s) = doc.title_page.cast_list {
            if !s.trim().is_empty() {
                let heading = if doc_dir == ScriptDirection::Rtl {
                    "شخصیت‌ها:"
                } else {
                    "Cast:"
                };
                write_title_paragraph(&mut w, "FDCast", heading, &tpl, doc_dir, "start", true, 22)?;
                for line in s.lines() {
                    if !line.trim().is_empty() {
                        write_title_paragraph(
                            &mut w, "FDCast", line, &tpl, doc_dir, "start", false, 22,
                        )?;
                    }
                }
            }
        }
        if let Some(ref s) = doc.title_page.notes {
            if !s.trim().is_empty() {
                for line in s.lines() {
                    if !line.trim().is_empty() {
                        write_title_paragraph(
                            &mut w, "FDNotes", line, &tpl, doc_dir, "start", false, 20,
                        )?;
                    }
                }
            }
        }
        if let Some(ref s) = doc.title_page.contact {
            write_title_paragraph(&mut w, "FDContact", s, &tpl, doc_dir, "start", false, 20)?;
        }
        if let Some(ref s) = doc.title_page.draft_date {
            write_title_paragraph(&mut w, "FDDraftDate", s, &tpl, doc_dir, "start", false, 20)?;
        }
        if let Some(ref s) = doc.title_page.copyright_note {
            write_title_paragraph(&mut w, "FDCopyright", s, &tpl, doc_dir, "start", false, 20)?;
        }
        // Page break after title page
        xml_start(&mut w, "w:p", &[])?;
        xml_start(&mut w, "w:r", &[])?;
        xml_empty(&mut w, "w:br", &[("w:type", "page")])?;
        xml_end(&mut w, "w:r")?;
        xml_end(&mut w, "w:p")?;
    }

    let mut i = 0usize;
    while i < doc.blocks.len() {
        let block = &doc.blocks[i];
        if block.kind == ElementKind::GhostBeat || block.omitted {
            i += 1;
            continue;
        }

        if block.kind == ElementKind::DualDialogue {
            let table_w = mm_to_twips(printable_w_mm);
            let col_w = (table_w / 2).to_string();
            write_borderless_table_start(
                &mut w,
                doc_dir == ScriptDirection::Rtl,
                table_w,
                "farsi-draft:dual-dialogue",
            )?;
            xml_start(&mut w, "w:tr", &[])?;

            let empty_cols: (Vec<ScriptBlock>, Vec<ScriptBlock>) = (Vec::new(), Vec::new());
            let (col0, col1) = block.dual_columns.as_deref().unwrap_or(&empty_cols);
            for col in [col0, col1] {
                xml_start(&mut w, "w:tc", &[])?;
                xml_start(&mut w, "w:tcPr", &[])?;
                xml_empty(&mut w, "w:tcW", &[("w:w", &col_w), ("w:type", "dxa")])?;
                xml_end(&mut w, "w:tcPr")?;
                if col.is_empty() {
                    write_styled_paragraph(
                        &mut w,
                        "FDDialogue",
                        "",
                        None,
                        doc_dir,
                        &tpl.dialogue,
                        &tpl,
                        false,
                        Some((0, 0)),
                    )?;
                } else {
                    for inner in col {
                        let inner_dir = doc.resolve_block_dir(inner, &tpl);
                        let mut spec = tpl.style_for_kind(inner.kind).clone();
                        if inner.kind == ElementKind::Character {
                            spec.align = TextAlign::Center;
                        }
                        write_styled_paragraph(
                            &mut w,
                            style_id(inner.kind),
                            &inner.text,
                            inner.spans.as_deref(),
                            inner_dir,
                            &spec,
                            &tpl,
                            inner.kind == ElementKind::Character,
                            Some((0, 0)),
                        )?;
                    }
                }
                xml_end(&mut w, "w:tc")?;
            }
            xml_end(&mut w, "w:tr")?;
            xml_end(&mut w, "w:tbl")?;
            i += 1;
            continue;
        }

        if tpl.dialogue_layout == DialogueLayout::InlineHangingColumn
            && block.kind == ElementKind::Character
        {
            let mut j = i + 1;
            let mut replies = Vec::new();
            while j < doc.blocks.len() {
                let next_blk = &doc.blocks[j];
                if matches!(
                    next_blk.kind,
                    ElementKind::Parenthetical | ElementKind::Dialogue
                ) {
                    replies.push(next_blk);
                    j += 1;
                } else {
                    break;
                }
            }

            if !replies.is_empty() {
                let row_dir = doc.resolve_block_dir(replies[0], &tpl);
                let speaker_text = if !tpl.speaker_suffix.is_empty()
                    && !block.text.ends_with(&tpl.speaker_suffix)
                {
                    format!("{}{}", block.text, tpl.speaker_suffix)
                } else {
                    block.text.clone()
                };

                let table_w = mm_to_twips(printable_w_mm);
                let col0_mm = (tpl.speaker_column_mm + tpl.speaker_gutter_mm).max(15.0);
                let col0_w = mm_to_twips(col0_mm).to_string();
                let col1_w = mm_to_twips((printable_w_mm - col0_mm).max(20.0)).to_string();

                write_borderless_table_start(
                    &mut w,
                    row_dir == ScriptDirection::Rtl,
                    table_w,
                    "farsi-draft:inline-hanging",
                )?;
                xml_start(&mut w, "w:tr", &[])?;

                // Speaker cell
                xml_start(&mut w, "w:tc", &[])?;
                xml_start(&mut w, "w:tcPr", &[])?;
                xml_empty(&mut w, "w:tcW", &[("w:w", &col0_w), ("w:type", "dxa")])?;
                xml_end(&mut w, "w:tcPr")?;
                write_styled_paragraph(
                    &mut w,
                    "FDCharacter",
                    &speaker_text,
                    if tpl.speaker_suffix.is_empty() {
                        block.spans.as_deref()
                    } else {
                        None
                    },
                    row_dir,
                    &tpl.character,
                    &tpl,
                    false,
                    Some((0, 0)),
                )?;
                xml_end(&mut w, "w:tc")?;

                // Dialogue / parenthetical cell
                xml_start(&mut w, "w:tc", &[])?;
                xml_start(&mut w, "w:tcPr", &[])?;
                xml_empty(&mut w, "w:tcW", &[("w:w", &col1_w), ("w:type", "dxa")])?;
                xml_end(&mut w, "w:tcPr")?;
                for r in replies {
                    let r_dir = doc.resolve_block_dir(r, &tpl);
                    let r_spec = tpl.style_for_kind(r.kind);
                    write_styled_paragraph(
                        &mut w,
                        style_id(r.kind),
                        &r.text,
                        r.spans.as_deref(),
                        r_dir,
                        r_spec,
                        &tpl,
                        false,
                        Some((0, 0)),
                    )?;
                }
                xml_end(&mut w, "w:tc")?;

                xml_end(&mut w, "w:tr")?;
                xml_end(&mut w, "w:tbl")?;
                i = j;
                continue;
            }
        }

        let dir = doc.resolve_block_dir(block, &tpl);
        let spec = tpl.style_for_kind(block.kind);
        let keep_next = matches!(
            block.kind,
            ElementKind::ActHeading
                | ElementKind::SceneHeading
                | ElementKind::Character
                | ElementKind::Parenthetical
        );
        write_styled_paragraph(
            &mut w,
            style_id(block.kind),
            &block.text,
            block.spans.as_deref(),
            dir,
            spec,
            &tpl,
            keep_next,
            None,
        )?;
        i += 1;
    }

    // Section properties (RTL/LTR A4/Letter margins).
    let pg_w = mm_to_twips(tpl.page_width_mm).to_string();
    let pg_h = mm_to_twips(tpl.page_height_mm).to_string();
    let m_top = mm_to_twips(tpl.margin_top_mm).to_string();
    let m_bottom = mm_to_twips(tpl.margin_bottom_mm).to_string();
    let (m_right, m_left) = if doc_dir == ScriptDirection::Rtl {
        (
            mm_to_twips(tpl.margin_inline_start_mm).to_string(),
            mm_to_twips(tpl.margin_inline_end_mm).to_string(),
        )
    } else {
        (
            mm_to_twips(tpl.margin_inline_end_mm).to_string(),
            mm_to_twips(tpl.margin_inline_start_mm).to_string(),
        )
    };
    xml_start(&mut w, "w:sectPr", &[])?;
    if doc_dir == ScriptDirection::Rtl {
        xml_empty(&mut w, "w:bidi", &[])?;
    }
    xml_empty(&mut w, "w:pgSz", &[("w:w", &pg_w), ("w:h", &pg_h)])?;
    xml_empty(
        &mut w,
        "w:pgMar",
        &[
            ("w:top", &m_top),
            ("w:bottom", &m_bottom),
            ("w:right", &m_right),
            ("w:left", &m_left),
        ],
    )?;
    xml_end(&mut w, "w:sectPr")?;
    xml_end(&mut w, "w:body")?;
    xml_end(&mut w, "w:document")?;

    Ok(w.into_inner().into_inner())
}

pub fn export_docx(doc: &ScriptDocument) -> Result<Vec<u8>, CodecError> {
    let tpl = doc.effective_template();
    let styles_xml = write_styles_xml(&tpl, doc.script_direction)?;
    let document_xml = write_document_xml(doc)?;
    let sidecar = DocxFarsiDraftSidecar {
        version: 1,
        content_fingerprint: blocks_content_fingerprint(&doc.blocks),
        document: doc.clone(),
    };
    let sidecar_json = serde_json::to_vec(&sidecar)
        .map_err(|e| CodecError::Xml(format!("failed to serialize DOCX sidecar: {e}")))?;

    let content_types = r#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Default Extension="json" ContentType="application/json"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
  <Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>
</Types>"#;

    let rels = r#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>"#;

    let doc_rels = r#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>"#;

    let mut cursor = Cursor::new(Vec::new());
    {
        let mut zip = ZipWriter::new(&mut cursor);
        let opts = SimpleFileOptions::default().compression_method(CompressionMethod::Deflated);

        let files: [(&str, &[u8]); 6] = [
            ("[Content_Types].xml", content_types.as_bytes()),
            ("_rels/.rels", rels.as_bytes()),
            ("word/_rels/document.xml.rels", doc_rels.as_bytes()),
            ("word/styles.xml", &styles_xml),
            ("word/document.xml", &document_xml),
            (DOCX_SIDECAR_PART, &sidecar_json),
        ];

        for (name, data) in files {
            zip.start_file(name, opts)
                .map_err(|e| CodecError::Zip(e.to_string()))?;
            zip.write_all(data)?;
        }
        zip.finish().map_err(|e| CodecError::Zip(e.to_string()))?;
    }

    Ok(cursor.into_inner())
}

fn attr_val(e: &BytesStart<'_>, name: &str) -> Result<Option<String>, CodecError> {
    for attr in e.attributes() {
        let attr = attr.map_err(|err| CodecError::Xml(err.to_string()))?;
        if attr.key.as_ref() == name.as_bytes() {
            return Ok(Some(
                attr.unescape_value()
                    .map_err(|err| CodecError::Xml(err.to_string()))?
                    .into_owned(),
            ));
        }
    }
    Ok(None)
}

pub fn import_docx(bytes: &[u8]) -> Result<ScriptDocument, CodecError> {
    if bytes.len() > MAX_DOCX_COMPRESSED_BYTES {
        return Err(CodecError::SecurityViolation(
            "DOCX archive exceeds 20 MB compressed limit".into(),
        ));
    }

    let mut archive =
        ZipArchive::new(Cursor::new(bytes)).map_err(|e| CodecError::Zip(e.to_string()))?;

    if archive.len() > MAX_DOCX_ENTRIES {
        return Err(CodecError::SecurityViolation(format!(
            "DOCX archive contains more than {MAX_DOCX_ENTRIES} entries"
        )));
    }

    // Stream-decompress every entry to enforce true uncompressed byte & compression ratio caps.
    let mut total_actual_uncompressed: u64 = 0;
    let mut doc_xml_bytes: Option<Vec<u8>> = None;
    let mut sidecar_bytes: Option<Vec<u8>> = None;
    let mut chunk = [0u8; 8192];

    for i in 0..archive.len() {
        let mut entry = archive
            .by_index(i)
            .map_err(|e| CodecError::Zip(e.to_string()))?;
        let raw_name = entry.name().to_string();
        if entry.enclosed_name().is_none()
            || raw_name.contains("..")
            || raw_name.starts_with('/')
            || raw_name.starts_with('\\')
        {
            return Err(CodecError::SecurityViolation(format!(
                "zip-slip path traversal detected: {raw_name}"
            )));
        }

        let is_doc_xml = raw_name == "word/document.xml";
        let is_sidecar = raw_name == DOCX_SIDECAR_PART;
        let mut captured = if is_doc_xml || is_sidecar {
            Some(Vec::new())
        } else {
            None
        };

        loop {
            let n = entry.read(&mut chunk)?;
            if n == 0 {
                break;
            }
            total_actual_uncompressed = total_actual_uncompressed.saturating_add(n as u64);
            if total_actual_uncompressed > MAX_DOCX_UNCOMPRESSED_BYTES {
                return Err(CodecError::SecurityViolation(
                    "uncompressed DOCX archive exceeds 20 MB limit".into(),
                ));
            }
            if let Some(ref mut buf) = captured {
                if is_sidecar && (buf.len() as u64).saturating_add(n as u64) > MAX_DOCX_METADATA_BYTES
                {
                    captured = None; // ignore oversized optional sidecar
                } else {
                    buf.extend_from_slice(&chunk[..n]);
                }
            }
        }

        if is_doc_xml {
            doc_xml_bytes = captured;
        } else if is_sidecar {
            sidecar_bytes = captured;
        }
    }

    if total_actual_uncompressed > MAX_DOCX_RATIO_FLOOR_BYTES
        && total_actual_uncompressed
            > (bytes.len() as u64)
                .max(1)
                .saturating_mul(MAX_DOCX_COMPRESSION_RATIO)
    {
        return Err(CodecError::SecurityViolation(
            "DOCX compression ratio exceeds safe limit (possible zip bomb)".into(),
        ));
    }

    let doc_xml = String::from_utf8(
        doc_xml_bytes.ok_or_else(|| CodecError::Zip("missing word/document.xml".into()))?,
    )
    .map_err(|e| CodecError::Xml(e.to_string()))?;

    let upper = doc_xml.to_ascii_uppercase();
    if upper.contains("<!DOCTYPE") || upper.contains("<!ENTITY") {
        return Err(CodecError::SecurityViolation(
            "DOCTYPE / XML entity declarations are forbidden in DOCX".into(),
        ));
    }

    let mut reader = Reader::from_str(&doc_xml);
    reader.config_mut().trim_text(false);

    let mut title_page = TitlePage {
        title: String::new(),
        subtitle: None,
        author: String::new(),
        adaptor_or_translator: None,
        contact: None,
        draft_date: None,
        copyright_note: None,
        cast_list: None,
        notes: None,
    };
    let mut blocks: Vec<ScriptBlock> = Vec::new();
    let mut block_bidi_flags: Vec<(bool, Option<bool>)> = Vec::new();

    let mut depth: usize = 0;
    let mut in_table = false;
    let mut table_caption = String::new();
    let mut table_cols: Vec<Vec<(ScriptBlock, bool, Option<bool>)>> = Vec::new();
    let mut current_cell: Option<Vec<(ScriptBlock, bool, Option<bool>)>> = None;

    let mut in_sect_pr = false;
    let mut saw_sect_pr = false;
    let mut sect_has_bidi = false;

    let mut in_p = false;
    let mut in_ppr = false;
    let mut p_saw_ppr = false;
    let mut p_has_bidi: Option<bool> = None;

    let mut in_r = false;
    let mut in_rpr = false;
    let mut r_bold = false;
    let mut r_italic = false;
    let mut r_underline = false;
    let mut r_highlight = false;
    let mut r_text = String::new();
    let mut p_runs: Vec<TextSpan> = Vec::new();

    let mut in_t = false;
    let mut p_style = String::new();
    let mut p_text = String::new();
    let mut p_has_page_break = false;

    let bool_attr_on = |val: Option<String>| -> bool {
        !matches!(val.as_deref(), Some("0") | Some("false"))
    };

    loop {
        match reader.read_event() {
            Ok(Event::DocType(_)) => {
                return Err(CodecError::SecurityViolation(
                    "DOCTYPE / XML entity declarations are forbidden in DOCX".into(),
                ));
            }
            Ok(Event::Start(e)) => {
                depth += 1;
                if depth > MAX_XML_DEPTH {
                    return Err(CodecError::SecurityViolation(format!(
                        "XML nesting depth exceeds {MAX_XML_DEPTH}"
                    )));
                }
                match e.name().as_ref() {
                    b"w:sectPr" => {
                        in_sect_pr = true;
                        saw_sect_pr = true;
                    }
                    b"w:bidi" if in_sect_pr => {
                        if bool_attr_on(attr_val(&e, "w:val")?) {
                            sect_has_bidi = true;
                        }
                    }
                    b"w:tbl" => {
                        in_table = true;
                        table_caption.clear();
                        table_cols.clear();
                    }
                    b"w:tblCaption" if in_table => {
                        if let Some(val) = attr_val(&e, "w:val")? {
                            table_caption = val;
                        }
                    }
                    b"w:tc" if in_table => {
                        current_cell = Some(Vec::new());
                    }
                    b"w:p" => {
                        in_p = true;
                        in_ppr = false;
                        p_saw_ppr = false;
                        p_has_bidi = None;
                        in_r = false;
                        in_rpr = false;
                        p_runs.clear();
                        p_style.clear();
                        p_text.clear();
                        p_has_page_break = false;
                    }
                    b"w:pPr" if in_p => {
                        in_ppr = true;
                        p_saw_ppr = true;
                    }
                    b"w:bidi" if in_ppr => {
                        p_has_bidi = Some(bool_attr_on(attr_val(&e, "w:val")?));
                    }
                    b"w:pStyle" if in_p => {
                        if let Some(val) = attr_val(&e, "w:val")? {
                            p_style = val;
                        }
                    }
                    b"w:r" if in_p => {
                        in_r = true;
                        in_rpr = false;
                        r_bold = false;
                        r_italic = false;
                        r_underline = false;
                        r_highlight = false;
                        r_text.clear();
                    }
                    b"w:rPr" if in_r => in_rpr = true,
                    b"w:b" if in_rpr => r_bold = bool_attr_on(attr_val(&e, "w:val")?),
                    b"w:i" if in_rpr => r_italic = bool_attr_on(attr_val(&e, "w:val")?),
                    b"w:u" if in_rpr => {
                        r_underline = attr_val(&e, "w:val")?.as_deref() != Some("none");
                    }
                    b"w:highlight" if in_rpr => {
                        r_highlight = attr_val(&e, "w:val")?.as_deref() != Some("none");
                    }
                    b"w:t" if in_p => in_t = true,
                    _ => {}
                }
            }
            Ok(Event::Empty(e)) => match e.name().as_ref() {
                b"w:bidi" if in_sect_pr => {
                    if bool_attr_on(attr_val(&e, "w:val")?) {
                        sect_has_bidi = true;
                    }
                }
                b"w:bidi" if in_ppr => {
                    p_has_bidi = Some(bool_attr_on(attr_val(&e, "w:val")?));
                }
                b"w:tblCaption" if in_table => {
                    if let Some(val) = attr_val(&e, "w:val")? {
                        table_caption = val;
                    }
                }
                b"w:pStyle" if in_p => {
                    if let Some(val) = attr_val(&e, "w:val")? {
                        p_style = val;
                    }
                }
                b"w:b" if in_rpr => r_bold = bool_attr_on(attr_val(&e, "w:val")?),
                b"w:i" if in_rpr => r_italic = bool_attr_on(attr_val(&e, "w:val")?),
                b"w:u" if in_rpr => {
                    r_underline = attr_val(&e, "w:val")?.as_deref() != Some("none");
                }
                b"w:highlight" if in_rpr => {
                    r_highlight = attr_val(&e, "w:val")?.as_deref() != Some("none");
                }
                b"w:br" if in_p => {
                    if attr_val(&e, "w:type")?.as_deref() == Some("page") {
                        p_has_page_break = true;
                    }
                }
                _ => {}
            },
            Ok(Event::Text(t)) if in_t => {
                let s = t
                    .unescape()
                    .map_err(|err| CodecError::Xml(err.to_string()))?;
                if in_r {
                    r_text.push_str(&s);
                } else {
                    p_text.push_str(&s);
                }
            }
            Ok(Event::End(e)) => {
                depth = depth.saturating_sub(1);
                match e.name().as_ref() {
                    b"w:sectPr" => in_sect_pr = false,
                    b"w:pPr" => in_ppr = false,
                    b"w:rPr" => in_rpr = false,
                    b"w:t" => in_t = false,
                    b"w:r" if in_r => {
                        in_r = false;
                        if !r_text.is_empty() {
                            let mut marks = Vec::new();
                            if r_bold {
                                marks.push(InlineMark::Bold);
                            }
                            if r_italic {
                                marks.push(InlineMark::Italic);
                            }
                            if r_underline {
                                marks.push(InlineMark::Underline);
                            }
                            if r_highlight {
                                marks.push(InlineMark::Highlight);
                            }
                            p_text.push_str(&r_text);
                            p_runs.push(TextSpan {
                                text: std::mem::take(&mut r_text),
                                marks,
                            });
                        }
                    }
                    b"w:p" if in_p => {
                        in_p = false;
                        if p_has_page_break && p_text.is_empty() {
                            continue;
                        }
                        let spans = if p_runs.iter().any(|s| !s.marks.is_empty()) {
                            Some(std::mem::take(&mut p_runs))
                        } else {
                            p_runs.clear();
                            None
                        };
                        let saw_ppr = p_saw_ppr;
                        let bidi_flag = p_has_bidi;

                        if in_table {
                            if let Some(ref mut cell) = current_cell {
                                cell.push((
                                    ScriptBlock {
                                        id: Uuid::new_v4().to_string(),
                                        kind: kind_from_style_id(&p_style),
                                        text: std::mem::take(&mut p_text),
                                        spans,
                                        ..Default::default()
                                    },
                                    saw_ppr,
                                    bidi_flag,
                                ));
                            }
                            continue;
                        }
                        match p_style.as_str() {
                            "FDTitle" => title_page.title = std::mem::take(&mut p_text),
                            "FDSubtitle" => title_page.subtitle = Some(std::mem::take(&mut p_text)),
                            "FDAuthor" => title_page.author = std::mem::take(&mut p_text),
                            "FDAdaptor" => {
                                title_page.adaptor_or_translator = Some(std::mem::take(&mut p_text))
                            }
                            "FDContact" => title_page.contact = Some(std::mem::take(&mut p_text)),
                            "FDDraftDate" => {
                                title_page.draft_date = Some(std::mem::take(&mut p_text))
                            }
                            "FDCopyright" => {
                                title_page.copyright_note = Some(std::mem::take(&mut p_text))
                            }
                            "FDCast" => {
                                let line = std::mem::take(&mut p_text);
                                let trimmed = line.trim();
                                if !trimmed.is_empty()
                                    && trimmed != "شخصیت‌ها:"
                                    && trimmed != "Cast:"
                                {
                                    match title_page.cast_list {
                                        Some(ref mut existing) => {
                                            existing.push('\n');
                                            existing.push_str(trimmed);
                                        }
                                        None => title_page.cast_list = Some(trimmed.to_string()),
                                    }
                                }
                            }
                            "FDNotes" => {
                                let line = std::mem::take(&mut p_text);
                                let trimmed = line.trim();
                                if !trimmed.is_empty() {
                                    match title_page.notes {
                                        Some(ref mut existing) => {
                                            existing.push('\n');
                                            existing.push_str(trimmed);
                                        }
                                        None => title_page.notes = Some(trimmed.to_string()),
                                    }
                                }
                            }
                            _ => {
                                let text = std::mem::take(&mut p_text);
                                if text.is_empty() && p_style.is_empty() {
                                    continue;
                                }
                                blocks.push(ScriptBlock {
                                    id: Uuid::new_v4().to_string(),
                                    kind: kind_from_style_id(&p_style),
                                    text,
                                    spans,
                                    ..Default::default()
                                });
                                block_bidi_flags.push((saw_ppr, bidi_flag));
                            }
                        }
                    }
                    b"w:tc" if in_table => {
                        if let Some(cell) = current_cell.take() {
                            table_cols.push(cell);
                        }
                    }
                    b"w:tbl" if in_table => {
                        in_table = false;
                        if table_cols.len() >= 2 {
                            let mut cols = std::mem::take(&mut table_cols);
                            let col1_raw = cols.remove(1);
                            let col0_raw = cols.remove(0);
                            // Distinguish InlineHangingColumn speaker+dialogue rows from DualDialogue.
                            let looks_like_hanging = table_caption == "farsi-draft:inline-hanging"
                                || (table_caption != "farsi-draft:dual-dialogue"
                                    && col0_raw.len() == 1
                                    && col0_raw[0].0.kind == ElementKind::Character
                                    && col1_raw.iter().all(|(b, _, _)| {
                                        matches!(
                                            b.kind,
                                            ElementKind::Dialogue | ElementKind::Parenthetical
                                        )
                                    }));
                            if looks_like_hanging {
                                for (mut b, saw_ppr, bidi_flag) in col0_raw {
                                    b.text = b.text.trim_end_matches(':').trim().to_string();
                                    blocks.push(b);
                                    block_bidi_flags.push((saw_ppr, bidi_flag));
                                }
                                for (b, saw_ppr, bidi_flag) in col1_raw {
                                    blocks.push(b);
                                    block_bidi_flags.push((saw_ppr, bidi_flag));
                                }
                            } else {
                                let col0: Vec<ScriptBlock> =
                                    col0_raw.into_iter().map(|(b, _, _)| b).collect();
                                let col1: Vec<ScriptBlock> =
                                    col1_raw.into_iter().map(|(b, _, _)| b).collect();
                                blocks.push(ScriptBlock {
                                    id: Uuid::new_v4().to_string(),
                                    kind: ElementKind::DualDialogue,
                                    text: String::new(),
                                    dual_columns: Some(Box::new((col0, col1))),
                                    ..Default::default()
                                });
                                block_bidi_flags.push((false, None));
                            }
                        }
                    }
                    _ => {}
                }
            }
            Ok(Event::Eof) => break,
            Err(e) => return Err(CodecError::Xml(e.to_string())),
            _ => {}
        }
    }

    let script_direction = if !saw_sect_pr || sect_has_bidi {
        ScriptDirection::Rtl
    } else {
        ScriptDirection::Ltr
    };

    for (block, (saw_ppr, bidi_flag)) in blocks.iter_mut().zip(block_bidi_flags) {
        if block.kind == ElementKind::DualDialogue {
            continue;
        }
        block.dir = match bidi_flag {
            Some(true) => Some(BlockDirection::Rtl),
            Some(false) => Some(BlockDirection::Ltr),
            None if saw_ppr && script_direction == ScriptDirection::Rtl => {
                Some(BlockDirection::Ltr)
            }
            None => None,
        };
    }

    let mut tier1_doc = ScriptDocument {
        id: Uuid::new_v4().to_string(),
        mode: ScriptMode::Screenplay,
        layout_style: LayoutStyle::FinalDraftRtlBlock,
        font_preset: "vazirmatn".into(),
        paper_size: PaperSize::A4,
        title_page,
        blocks,
        script_direction,
        template_id: default_template_id_for_layout(LayoutStyle::FinalDraftRtlBlock).into(),
        ..Default::default()
    };

    // Tier 2 lossless reconciliation when Farsi Draft sidecar matches visible content.
    if let Some(raw_sidecar) = sidecar_bytes {
        if let Ok(sidecar) = serde_json::from_slice::<DocxFarsiDraftSidecar>(&raw_sidecar) {
            let parsed_fp = blocks_content_fingerprint(&tier1_doc.blocks);
            if parsed_fp == sidecar.content_fingerprint {
                return Ok(sidecar.document);
            }
            // External Word edit detected: preserve edited Tier-1 text while keeping document settings.
            let meta = sidecar.document;
            tier1_doc.mode = meta.mode;
            tier1_doc.layout_style = meta.layout_style;
            tier1_doc.font_preset = meta.font_preset;
            tier1_doc.paper_size = meta.paper_size;
            tier1_doc.script_direction = meta.script_direction;
            tier1_doc.template_id = meta.template_id;
            tier1_doc.custom_template = meta.custom_template;
            tier1_doc.watermark_text = meta.watermark_text;
            tier1_doc.custom_smart_type = meta.custom_smart_type;
            tier1_doc.revisions = meta.revisions;
            tier1_doc.active_revision_id = meta.active_revision_id;
            tier1_doc.tag_categories = meta.tag_categories;
            tier1_doc.continuation_config = meta.continuation_config;
            tier1_doc.scenes_locked = meta.scenes_locked;
        }
    }

    Ok(tier1_doc)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::model::BlockDirection;

    fn blk(id: &str, kind: ElementKind, text: &str) -> ScriptBlock {
        ScriptBlock {
            id: id.into(),
            kind,
            text: text.into(),
            ..Default::default()
        }
    }

    fn sample_doc() -> ScriptDocument {
        ScriptDocument {
            id: "docx-1".into(),
            mode: ScriptMode::StagePlay,
            layout_style: LayoutStyle::FinalDraftRtlBlock,
            font_preset: "vazirmatn".into(),
            paper_size: PaperSize::A4,
            title_page: TitlePage {
                title: "کافه نادری".into(),
                subtitle: Some("نمایشنامه".into()),
                author: "سارا مرادی".into(),
                contact: Some("info@example.ir".into()),
                draft_date: Some("۱۴۰۵/۱۰/۰۱".into()),
                ..Default::default()
            },
            blocks: vec![
                blk("b0", ElementKind::ActHeading, "پرده اول"),
                blk("b1", ElementKind::SceneHeading, "داخلی. کافه نادری - شب"),
                blk("b2", ElementKind::Action, "نور آرام روی میز می‌افتد."),
                blk("b3", ElementKind::Character, "سارا"),
                blk("b4", ElementKind::Parenthetical, "(با تردید)"),
                blk("b5", ElementKind::Dialogue, "باید همین الان برویم."),
                blk("b6", ElementKind::StageDirection, "در باز می‌شود."),
                blk("b7", ElementKind::Shot, "نمای نزدیک دست"),
                blk("b8", ElementKind::Transition, "برش به:"),
                ScriptBlock {
                    id: "b9".into(),
                    kind: ElementKind::DualDialogue,
                    text: String::new(),
                    dual_columns: Some(Box::new((
                        vec![
                            blk("dl1", ElementKind::Character, "سارا"),
                            blk("dl2", ElementKind::Dialogue, "بیا بریم."),
                        ],
                        vec![
                            blk("dr1", ElementKind::Character, "رضا"),
                            blk("dr2", ElementKind::Dialogue, "صبر کن."),
                        ],
                    ))),
                    ..Default::default()
                },
            ],
            script_direction: ScriptDirection::Rtl,
            template_id: "final_draft_rtl_block".into(),
            ..Default::default()
        }
    }

    #[test]
    fn exported_docx_contains_required_ooxml_parts_and_rtl_flags() {
        let doc = sample_doc();
        let bytes = export_docx(&doc).expect("export docx");

        let mut zip = ZipArchive::new(Cursor::new(&bytes)).expect("open zip");
        for part in [
            "[Content_Types].xml",
            "_rels/.rels",
            "word/styles.xml",
            "word/document.xml",
        ] {
            assert!(zip.by_name(part).is_ok(), "missing part {part}");
        }

        let mut xml = String::new();
        zip.by_name("word/document.xml")
            .unwrap()
            .read_to_string(&mut xml)
            .unwrap();
        assert!(xml.contains("<w:bidi/>"), "missing <w:bidi/>");
        assert!(xml.contains("<w:rtl/>"), "missing <w:rtl/>");
        assert!(xml.contains(r#"w:cs="Vazirmatn""#), "missing w:cs Vazirmatn");
        assert!(xml.contains("<w:bidiVisual/>"), "missing <w:bidiVisual/>");
        assert!(xml.contains("کافه نادری"), "missing Persian title text");
    }

    #[test]
    fn multilingual_docx_omits_bidi_on_ltr_and_emits_inline_parenthetical_italic() {
        let mut doc = sample_doc();
        doc.template_id = "documentary_multilingual".into();
        doc.title_page.cast_list = Some("سارا: راوی\nJOHN: Witness".into());
        doc.title_page.notes = Some("یادداشت".into());

        let mut fa_dial = blk("fa_d", ElementKind::Dialogue, "باید (به آرامی) برویم.");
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
                text: " برویم.".into(),
                marks: vec![],
            },
        ]);

        let mut en_char = blk("en_c", ElementKind::Character, "JOHN");
        en_char.dir = Some(BlockDirection::Ltr);

        let mut en_dial = blk("en_d", ElementKind::Dialogue, "Hello world.");
        en_dial.dir = Some(BlockDirection::Ltr);

        doc.blocks = vec![blk("fa_c", ElementKind::Character, "سارا"), fa_dial, en_char, en_dial];

        let bytes = export_docx(&doc).expect("export multilingual docx");
        let mut zip = ZipArchive::new(Cursor::new(&bytes)).expect("open zip");
        let mut xml = String::new();
        zip.by_name("word/document.xml")
            .unwrap()
            .read_to_string(&mut xml)
            .unwrap();

        assert!(xml.contains("شخصیت‌ها:"));
        assert!(xml.contains("JOHN: Witness"));
        assert!(xml.contains("<w:i/>"), "missing italic for inline parenthetical");
        assert!(xml.contains(r#"w:cs="B Lotus""#));
        assert!(xml.contains(r#"w:ascii="Calibri""#));

        // Verify RTL row has <w:bidi/> and LTR row omits <w:bidi/> / <w:rtl/>.
        let hello_idx = xml.find("Hello world.").expect("Hello world present");
        let hello_p_start = xml[..hello_idx].rfind("<w:p>").expect("p start");
        let hello_p_end = xml[hello_idx..].find("</w:p>").expect("p end") + hello_idx;
        let hello_p = &xml[hello_p_start..hello_p_end];
        assert!(
            !hello_p.contains("<w:bidi/>") && !hello_p.contains("<w:rtl/>"),
            "LTR paragraph must omit <w:bidi/> and <w:rtl/>: {hello_p}"
        );

        let fa_idx = xml.find("(به آرامی)").expect("Persian inline paren present");
        let fa_p_start = xml[..fa_idx].rfind("<w:p>").expect("p start");
        let fa_p_end = xml[fa_idx..].find("</w:p>").expect("p end") + fa_idx;
        let fa_p = &xml[fa_p_start..fa_p_end];
        assert!(
            fa_p.contains("<w:bidi/>") && fa_p.contains("<w:rtl/>"),
            "RTL paragraph must include <w:bidi/> and <w:rtl/>: {fa_p}"
        );
    }

    #[test]
    fn docx_export_import_round_trip_preserves_blocks_and_dual_dialogue() {
        let doc = sample_doc();
        let bytes = export_docx(&doc).expect("export");
        let parsed = import_docx(&bytes).expect("import");

        assert_eq!(parsed.title_page, doc.title_page);
        assert_eq!(parsed.blocks.len(), doc.blocks.len());
        for (a, b) in parsed.blocks.iter().zip(doc.blocks.iter()) {
            assert_eq!(a.kind, b.kind);
            assert_eq!(a.text, b.text);
            if a.kind == ElementKind::DualDialogue {
                let ca = a.dual_columns.as_ref().unwrap();
                let cb = b.dual_columns.as_ref().unwrap();
                assert_eq!(ca.0.len(), cb.0.len());
                assert_eq!(ca.1.len(), cb.1.len());
                assert_eq!(ca.0[1].text, cb.0[1].text);
                assert_eq!(ca.1[1].text, cb.1[1].text);
            }
        }
    }

    #[test]
    fn rejects_zip_slip_and_doctype_in_docx() {
        let mut slip_buf = Cursor::new(Vec::new());
        {
            let mut zip = ZipWriter::new(&mut slip_buf);
            let opts = SimpleFileOptions::default();
            zip.start_file("../evil.xml", opts).unwrap();
            zip.write_all(b"<x/>").unwrap();
            zip.finish().unwrap();
        }
        assert!(matches!(
            import_docx(&slip_buf.into_inner()),
            Err(CodecError::SecurityViolation(_))
        ));

        let mut xxe_buf = Cursor::new(Vec::new());
        {
            let mut zip = ZipWriter::new(&mut xxe_buf);
            let opts = SimpleFileOptions::default();
            zip.start_file("word/document.xml", opts).unwrap();
            zip.write_all(
                br#"<?xml version="1.0"?><!DOCTYPE x [<!ENTITY a "b">]><w:document/>"#,
            )
            .unwrap();
            zip.finish().unwrap();
        }
        assert!(matches!(
            import_docx(&xxe_buf.into_inner()),
            Err(CodecError::SecurityViolation(_))
        ));
    }

    #[test]
    fn docx_rejects_high_compression_ratio_zip_bomb() {
        let zeros = vec![0u8; 2 * 1024 * 1024];
        let mut bomb_buf = Cursor::new(Vec::new());
        {
            let mut zip = ZipWriter::new(&mut bomb_buf);
            let opts = SimpleFileOptions::default().compression_method(CompressionMethod::Deflated);
            zip.start_file("word/document.xml", opts).unwrap();
            zip.write_all(b"<w:document/>").unwrap();
            zip.start_file("word/media/bomb.bin", opts).unwrap();
            zip.write_all(&zeros).unwrap();
            zip.finish().unwrap();
        }
        let err = import_docx(&bomb_buf.into_inner()).expect_err("zip bomb must be rejected");
        assert!(matches!(err, CodecError::SecurityViolation(_)), "got {err:?}");
    }

    #[test]
    fn docx_tiered_lossless_round_trip_preserves_studio_metadata_and_handles_word_edits() {
        use crate::model::{ProductionTag, RevisionSet, ScriptNote};

        let mut doc = sample_doc();
        doc.layout_style = LayoutStyle::IranianClassicInline;
        doc.template_id = "iranian_classic_inline".into();
        doc.title_page.cast_list = Some("سارا: راوی\nرضا: دوست".into());
        doc.title_page.notes = Some("یادداشت کارگردان".into());
        doc.revisions.push(RevisionSet {
            id: "rev-1".into(),
            name: "بازنویسی اول".into(),
            color: "#2B6CB0".into(),
            date_label: "۱۴۰۵/۱۰/۰۱".into(),
        });
        doc.active_revision_id = Some("rev-1".into());
        doc.notes.push(ScriptNote {
            id: "note-1".into(),
            block_id: "b5".into(),
            color: "brass".into(),
            body: "کوتاه‌تر شود".into(),
            resolved: false,
            created_at_utc: "2026-12-25T00:00:00Z".into(),
        });
        doc.tags.push(ProductionTag {
            id: "tag-1".into(),
            block_id: "b2".into(),
            category_id: "prop".into(),
            label: "میز".into(),
            start_char: 0,
            end_char: 3,
        });
        doc.blocks[5].spans = Some(vec![
            TextSpan {
                text: "باید ".into(),
                marks: vec![InlineMark::Bold],
            },
            TextSpan {
                text: "همین الان برویم.".into(),
                marks: vec![InlineMark::Italic],
            },
        ]);
        doc.blocks[5].alternates = Some(vec!["نسخه جایگزین دیالوگ".into()]);
        let mut en_blk = blk("en1", ElementKind::Dialogue, "English line.");
        en_blk.dir = Some(BlockDirection::Ltr);
        doc.blocks.push(en_blk);
        doc.blocks.push(blk("gb1", ElementKind::GhostBeat, "ضرباهنگ مخفی"));
        let mut om_blk = blk("om1", ElementKind::Action, "صحنه حذف‌شده");
        om_blk.omitted = true;
        doc.blocks.push(om_blk);

        // Tier 2: lossless full round-trip via sidecar.
        let bytes = export_docx(&doc).expect("export docx");
        let lossless = import_docx(&bytes).expect("import lossless docx");
        assert_eq!(lossless.revisions.len(), 1);
        assert_eq!(lossless.active_revision_id.as_deref(), Some("rev-1"));
        assert_eq!(lossless.notes.len(), 1);
        assert_eq!(lossless.tags.len(), 1);
        assert_eq!(lossless.blocks.len(), doc.blocks.len());
        assert_eq!(
            lossless.blocks[5].alternates.as_deref(),
            Some(&["نسخه جایگزین دیالوگ".to_string()][..])
        );
        assert!(lossless.blocks.iter().any(|b| b.kind == ElementKind::GhostBeat));
        assert!(lossless.blocks.iter().any(|b| b.omitted));

        // Tier 1: strip sidecar and verify Word interop preserves cast/notes, spans, dir, hanging.
        let rebuild_zip = |strip_sidecar: bool, replace_text: Option<(&str, &str)>| -> Vec<u8> {
            let mut src = ZipArchive::new(Cursor::new(&bytes)).unwrap();
            let mut out = Cursor::new(Vec::new());
            {
                let mut zw = ZipWriter::new(&mut out);
                let opts =
                    SimpleFileOptions::default().compression_method(CompressionMethod::Deflated);
                for idx in 0..src.len() {
                    let mut entry = src.by_index(idx).unwrap();
                    let name = entry.name().to_string();
                    if strip_sidecar && name == DOCX_SIDECAR_PART {
                        continue;
                    }
                    let mut data = Vec::new();
                    entry.read_to_end(&mut data).unwrap();
                    if name == "word/document.xml" {
                        if let Some((from, to)) = replace_text {
                            let s = String::from_utf8(data).unwrap().replace(from, to);
                            data = s.into_bytes();
                        }
                    }
                    zw.start_file(&name, opts).unwrap();
                    zw.write_all(&data).unwrap();
                }
                zw.finish().unwrap();
            }
            out.into_inner()
        };

        let tier1 = import_docx(&rebuild_zip(true, None)).expect("import tier1");
        assert_eq!(tier1.title_page.cast_list.as_deref(), Some("سارا: راوی\nرضا: دوست"));
        assert_eq!(tier1.title_page.notes.as_deref(), Some("یادداشت کارگردان"));
        assert!(
            tier1
                .blocks
                .iter()
                .any(|b| b.text == "English line." && b.dir == Some(BlockDirection::Ltr)),
            "LTR block direction should survive Tier-1 DOCX import"
        );
        let styled_d = tier1
            .blocks
            .iter()
            .find(|b| b.text.contains("همین الان برویم."))
            .expect("styled dialogue");
        assert!(styled_d
            .spans
            .as_ref()
            .is_some_and(|sp| sp.iter().any(|r| r.marks.contains(&InlineMark::Bold))
                && sp.iter().any(|r| r.marks.contains(&InlineMark::Italic))));

        // External Word edit wins over stale sidecar while keeping template metadata.
        let edited = import_docx(&rebuild_zip(false, Some(("همین الان برویم.", "فردا برویم."))))
            .expect("import edited docx");
        assert!(
            edited.blocks.iter().any(|b| b.text.contains("فردا برویم.")),
            "Word edit must override stale sidecar"
        );
        assert_eq!(edited.template_id, "iranian_classic_inline");
        assert_eq!(edited.revisions.len(), 1);
    }
}
