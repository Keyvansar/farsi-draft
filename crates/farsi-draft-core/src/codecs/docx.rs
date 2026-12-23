//! Native RTL ECMA-376 OpenXML `.docx` exporter & zip-slip/bomb/XXE-safe importer.

use std::io::{Cursor, Read, Write};

use quick_xml::events::{BytesDecl, BytesEnd, BytesStart, BytesText, Event};
use quick_xml::{Reader, Writer};
use uuid::Uuid;
use zip::write::SimpleFileOptions;
use zip::{CompressionMethod, ZipArchive, ZipWriter};

use crate::codecs::CodecError;
use crate::model::{
    font_family_name, ElementGeometry, ElementKind, LayoutPreset, LayoutStyle, PaperSize,
    ScriptBlock, ScriptDocument, ScriptMode, TextAlign, TitlePage,
};

const MAX_DOCX_ENTRIES: usize = 256;
const MAX_DOCX_UNCOMPRESSED_BYTES: u64 = 20 * 1024 * 1024;
const MAX_XML_DEPTH: usize = 64;

fn mm_to_twips(mm: f32) -> i64 {
    (f64::from(mm) * 1440.0 / 25.4).round() as i64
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
        _ => ElementKind::Action,
    }
}

fn element_geom(preset: &LayoutPreset, kind: ElementKind) -> ElementGeometry {
    match kind {
        ElementKind::ActHeading => ElementGeometry {
            align: TextAlign::Center,
            bold: true,
            ..preset.scene_heading
        },
        ElementKind::SceneHeading | ElementKind::Shot => preset.scene_heading,
        ElementKind::Action => preset.action,
        ElementKind::Character => preset.character,
        ElementKind::Parenthetical => preset.parenthetical,
        ElementKind::Dialogue | ElementKind::DualDialogue => preset.dialogue,
        ElementKind::StageDirection => preset.stage_direction,
        ElementKind::Transition => preset.transition,
    }
}

fn align_to_wjc(align: TextAlign) -> &'static str {
    match align {
        TextAlign::Start => "start",
        TextAlign::Center => "center",
        TextAlign::End => "end",
    }
}

fn xml_empty(w: &mut Writer<Cursor<Vec<u8>>>, tag: &str, attrs: &[(&str, &str)]) -> Result<(), CodecError> {
    let mut e = BytesStart::new(tag);
    for (k, v) in attrs {
        e.push_attribute((*k, *v));
    }
    w.write_event(Event::Empty(e))
        .map_err(|err| CodecError::Xml(err.to_string()))
}

fn xml_start(w: &mut Writer<Cursor<Vec<u8>>>, tag: &str, attrs: &[(&str, &str)]) -> Result<(), CodecError> {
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

fn write_rtl_paragraph(
    w: &mut Writer<Cursor<Vec<u8>>>,
    style: &str,
    text: &str,
    font: &str,
    jc: &str,
    start_twips: i64,
    end_twips: i64,
    bold: bool,
    keep_next: bool,
    size_half_pt: &str,
) -> Result<(), CodecError> {
    let start_s = start_twips.to_string();
    let end_s = end_twips.to_string();

    xml_start(w, "w:p", &[])?;
    xml_start(w, "w:pPr", &[])?;
    xml_empty(w, "w:pStyle", &[("w:val", style)])?;
    xml_empty(w, "w:bidi", &[])?;
    xml_empty(w, "w:jc", &[("w:val", jc)])?;
    xml_empty(w, "w:ind", &[("w:start", &start_s), ("w:end", &end_s)])?;
    xml_empty(w, "w:spacing", &[("w:line", "432"), ("w:lineRule", "auto")])?;
    if keep_next {
        xml_empty(w, "w:keepNext", &[])?;
    }
    xml_end(w, "w:pPr")?;

    xml_start(w, "w:r", &[])?;
    xml_start(w, "w:rPr", &[])?;
    xml_empty(
        w,
        "w:rFonts",
        &[("w:ascii", font), ("w:hAnsi", font), ("w:cs", font)],
    )?;
    xml_empty(w, "w:rtl", &[])?;
    xml_empty(w, "w:lang", &[("w:val", "en-US"), ("w:bidi", "fa-IR")])?;
    xml_empty(w, "w:sz", &[("w:val", size_half_pt)])?;
    xml_empty(w, "w:szCs", &[("w:val", size_half_pt)])?;
    if bold {
        xml_empty(w, "w:b", &[])?;
        xml_empty(w, "w:bCs", &[])?;
    }
    xml_end(w, "w:rPr")?;

    xml_start(w, "w:t", &[("xml:space", "preserve")])?;
    w.write_event(Event::Text(BytesText::new(text)))
        .map_err(|err| CodecError::Xml(err.to_string()))?;
    xml_end(w, "w:t")?;
    xml_end(w, "w:r")?;
    xml_end(w, "w:p")?;
    Ok(())
}

fn write_styles_xml(font: &str) -> Result<Vec<u8>, CodecError> {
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

    let style_defs = [
        ("FDActHeading", "Act Heading", true, "28"),
        ("FDSceneHeading", "Scene Heading", true, "24"),
        ("FDAction", "Action", false, "24"),
        ("FDCharacter", "Character", true, "24"),
        ("FDParenthetical", "Parenthetical", false, "24"),
        ("FDDialogue", "Dialogue", false, "24"),
        ("FDStageDirection", "Stage Direction", false, "24"),
        ("FDTransition", "Transition", true, "24"),
        ("FDShot", "Shot", true, "24"),
        ("FDTitle", "Title", true, "44"),
        ("FDSubtitle", "Subtitle", false, "28"),
        ("FDAuthor", "Author", false, "26"),
        ("FDAdaptor", "Adaptor", false, "22"),
        ("FDContact", "Contact", false, "20"),
        ("FDDraftDate", "Draft Date", false, "20"),
        ("FDCopyright", "Copyright", false, "20"),
    ];

    for (id, name, bold, sz) in style_defs {
        xml_start(&mut w, "w:style", &[("w:type", "paragraph"), ("w:styleId", id)])?;
        xml_empty(&mut w, "w:name", &[("w:val", name)])?;
        xml_start(&mut w, "w:pPr", &[])?;
        xml_empty(&mut w, "w:bidi", &[])?;
        xml_empty(&mut w, "w:spacing", &[("w:line", "432"), ("w:lineRule", "auto")])?;
        xml_end(&mut w, "w:pPr")?;
        xml_start(&mut w, "w:rPr", &[])?;
        xml_empty(
            &mut w,
            "w:rFonts",
            &[("w:ascii", font), ("w:hAnsi", font), ("w:cs", font)],
        )?;
        xml_empty(&mut w, "w:rtl", &[])?;
        xml_empty(&mut w, "w:lang", &[("w:val", "en-US"), ("w:bidi", "fa-IR")])?;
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

fn write_document_xml(doc: &ScriptDocument) -> Result<Vec<u8>, CodecError> {
    let preset = LayoutPreset::for_layout(doc.layout_style, doc.paper_size);
    let font = font_family_name(&doc.font_preset);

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

    let has_tp = !doc.title_page.title.trim().is_empty() || !doc.title_page.author.trim().is_empty();
    if has_tp {
        if !doc.title_page.title.is_empty() {
            write_rtl_paragraph(
                &mut w,
                "FDTitle",
                &doc.title_page.title,
                font,
                "center",
                0,
                0,
                true,
                false,
                "44",
            )?;
        }
        if let Some(ref s) = doc.title_page.subtitle {
            write_rtl_paragraph(&mut w, "FDSubtitle", s, font, "center", 0, 0, false, false, "28")?;
        }
        if !doc.title_page.author.is_empty() {
            write_rtl_paragraph(
                &mut w,
                "FDAuthor",
                &doc.title_page.author,
                font,
                "center",
                0,
                0,
                false,
                false,
                "26",
            )?;
        }
        if let Some(ref s) = doc.title_page.adaptor_or_translator {
            write_rtl_paragraph(&mut w, "FDAdaptor", s, font, "center", 0, 0, false, false, "22")?;
        }
        if let Some(ref s) = doc.title_page.contact {
            write_rtl_paragraph(&mut w, "FDContact", s, font, "start", 0, 0, false, false, "20")?;
        }
        if let Some(ref s) = doc.title_page.draft_date {
            write_rtl_paragraph(&mut w, "FDDraftDate", s, font, "start", 0, 0, false, false, "20")?;
        }
        if let Some(ref s) = doc.title_page.copyright_note {
            write_rtl_paragraph(&mut w, "FDCopyright", s, font, "start", 0, 0, false, false, "20")?;
        }
        // Page break after title page
        xml_start(&mut w, "w:p", &[])?;
        xml_start(&mut w, "w:r", &[])?;
        xml_empty(&mut w, "w:br", &[("w:type", "page")])?;
        xml_end(&mut w, "w:r")?;
        xml_end(&mut w, "w:p")?;
    }

    for block in &doc.blocks {
        if block.kind == ElementKind::DualDialogue {
            let table_w = mm_to_twips(preset.printable_width_mm).to_string();
            let col_w = (mm_to_twips(preset.printable_width_mm) / 2).to_string();
            xml_start(&mut w, "w:tbl", &[])?;
            xml_start(&mut w, "w:tblPr", &[])?;
            xml_empty(&mut w, "w:bidiVisual", &[])?;
            xml_empty(&mut w, "w:tblW", &[("w:w", &table_w), ("w:type", "dxa")])?;
            xml_start(&mut w, "w:tblBorders", &[])?;
            for side in [
                "w:top",
                "w:left",
                "w:bottom",
                "w:right",
                "w:insideH",
                "w:insideV",
            ] {
                xml_empty(&mut w, side, &[("w:val", "none")])?;
            }
            xml_end(&mut w, "w:tblBorders")?;
            xml_end(&mut w, "w:tblPr")?;
            xml_start(&mut w, "w:tr", &[])?;

            let empty_cols: (Vec<ScriptBlock>, Vec<ScriptBlock>) = (Vec::new(), Vec::new());
            let (col0, col1) = block.dual_columns.as_deref().unwrap_or(&empty_cols);
            for col in [col0, col1] {
                xml_start(&mut w, "w:tc", &[])?;
                xml_start(&mut w, "w:tcPr", &[])?;
                xml_empty(&mut w, "w:tcW", &[("w:w", &col_w), ("w:type", "dxa")])?;
                xml_end(&mut w, "w:tcPr")?;
                if col.is_empty() {
                    write_rtl_paragraph(&mut w, "FDDialogue", "", font, "start", 0, 0, false, false, "24")?;
                } else {
                    for inner in col {
                        let jc = if inner.kind == ElementKind::Character {
                            "center"
                        } else {
                            "start"
                        };
                        write_rtl_paragraph(
                            &mut w,
                            style_id(inner.kind),
                            &inner.text,
                            font,
                            jc,
                            0,
                            0,
                            inner.kind == ElementKind::Character,
                            inner.kind == ElementKind::Character,
                            "24",
                        )?;
                    }
                }
                xml_end(&mut w, "w:tc")?;
            }
            xml_end(&mut w, "w:tr")?;
            xml_end(&mut w, "w:tbl")?;
            continue;
        }

        let geom = element_geom(&preset, block.kind);
        let keep_next = matches!(
            block.kind,
            ElementKind::ActHeading
                | ElementKind::SceneHeading
                | ElementKind::Character
                | ElementKind::Parenthetical
        );
        let size = if block.kind == ElementKind::ActHeading {
            "28"
        } else {
            "24"
        };
        write_rtl_paragraph(
            &mut w,
            style_id(block.kind),
            &block.text,
            font,
            align_to_wjc(geom.align),
            mm_to_twips(geom.inset_start_mm),
            mm_to_twips(geom.inset_end_mm),
            geom.bold,
            keep_next,
            size,
        )?;
    }

    // Section properties (RTL A4/Letter margins: inline-start = right, inline-end = left).
    let pg_w = mm_to_twips(preset.page_width_mm).to_string();
    let pg_h = mm_to_twips(preset.page_height_mm).to_string();
    let m_top = mm_to_twips(preset.margin_top_mm).to_string();
    let m_bottom = mm_to_twips(preset.margin_bottom_mm).to_string();
    let m_right = mm_to_twips(preset.margin_inline_start_mm).to_string();
    let m_left = mm_to_twips(preset.margin_inline_end_mm).to_string();
    xml_start(&mut w, "w:sectPr", &[])?;
    xml_empty(&mut w, "w:bidi", &[])?;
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
    let font = font_family_name(&doc.font_preset);
    let styles_xml = write_styles_xml(font)?;
    let document_xml = write_document_xml(doc)?;

    let content_types = r#"<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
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

        let files: [(&str, &[u8]); 5] = [
            ("[Content_Types].xml", content_types.as_bytes()),
            ("_rels/.rels", rels.as_bytes()),
            ("word/_rels/document.xml.rels", doc_rels.as_bytes()),
            ("word/styles.xml", &styles_xml),
            ("word/document.xml", &document_xml),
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
    let mut archive =
        ZipArchive::new(Cursor::new(bytes)).map_err(|e| CodecError::Zip(e.to_string()))?;

    if archive.len() > MAX_DOCX_ENTRIES {
        return Err(CodecError::SecurityViolation(format!(
            "DOCX archive contains more than {MAX_DOCX_ENTRIES} entries"
        )));
    }

    let mut total_uncompressed: u64 = 0;
    for i in 0..archive.len() {
        let entry = archive
            .by_index(i)
            .map_err(|e| CodecError::Zip(e.to_string()))?;
        let raw_name = entry.name();
        if entry.enclosed_name().is_none()
            || raw_name.contains("..")
            || raw_name.starts_with('/')
            || raw_name.starts_with('\\')
        {
            return Err(CodecError::SecurityViolation(format!(
                "zip-slip path traversal detected: {raw_name}"
            )));
        }
        total_uncompressed = total_uncompressed.saturating_add(entry.size());
        if total_uncompressed > MAX_DOCX_UNCOMPRESSED_BYTES {
            return Err(CodecError::SecurityViolation(
                "uncompressed DOCX archive exceeds 20 MB limit".into(),
            ));
        }
    }

    let doc_xml = {
        let entry = archive
            .by_name("word/document.xml")
            .map_err(|e| CodecError::Zip(format!("missing word/document.xml: {e}")))?;
        let mut buf = Vec::new();
        entry
            .take(MAX_DOCX_UNCOMPRESSED_BYTES + 1)
            .read_to_end(&mut buf)?;
        if buf.len() as u64 > MAX_DOCX_UNCOMPRESSED_BYTES {
            return Err(CodecError::SecurityViolation(
                "word/document.xml exceeds 20 MB limit".into(),
            ));
        }
        String::from_utf8(buf).map_err(|e| CodecError::Xml(e.to_string()))?
    };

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
    };
    let mut blocks: Vec<ScriptBlock> = Vec::new();

    let mut depth: usize = 0;
    let mut in_table = false;
    let mut table_cols: Vec<Vec<ScriptBlock>> = Vec::new();
    let mut current_cell: Option<Vec<ScriptBlock>> = None;

    let mut in_p = false;
    let mut in_t = false;
    let mut p_style = String::new();
    let mut p_text = String::new();
    let mut p_has_page_break = false;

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
                    b"w:tbl" => {
                        in_table = true;
                        table_cols.clear();
                    }
                    b"w:tc" if in_table => {
                        current_cell = Some(Vec::new());
                    }
                    b"w:p" => {
                        in_p = true;
                        p_style.clear();
                        p_text.clear();
                        p_has_page_break = false;
                    }
                    b"w:pStyle" if in_p => {
                        if let Some(val) = attr_val(&e, "w:val")? {
                            p_style = val;
                        }
                    }
                    b"w:t" if in_p => in_t = true,
                    _ => {}
                }
            }
            Ok(Event::Empty(e)) => match e.name().as_ref() {
                b"w:pStyle" if in_p => {
                    if let Some(val) = attr_val(&e, "w:val")? {
                        p_style = val;
                    }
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
                p_text.push_str(&s);
            }
            Ok(Event::End(e)) => {
                depth = depth.saturating_sub(1);
                match e.name().as_ref() {
                    b"w:t" => in_t = false,
                    b"w:p" if in_p => {
                        in_p = false;
                        if p_has_page_break && p_text.is_empty() {
                            continue;
                        }
                        if in_table {
                            if let Some(ref mut cell) = current_cell {
                                cell.push(ScriptBlock {
                                    id: Uuid::new_v4().to_string(),
                                    kind: kind_from_style_id(&p_style),
                                    text: std::mem::take(&mut p_text),
                                    scene_number: None,
                                    synopsis: None,
                                    color_tag: None,
                                    dual_columns: None,
                                });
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
                            _ => {
                                let text = std::mem::take(&mut p_text);
                                if text.is_empty() && p_style.is_empty() {
                                    continue;
                                }
                                blocks.push(ScriptBlock {
                                    id: Uuid::new_v4().to_string(),
                                    kind: kind_from_style_id(&p_style),
                                    text,
                                    scene_number: None,
                                    synopsis: None,
                                    color_tag: None,
                                    dual_columns: None,
                                });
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
                            let col1 = cols.remove(1);
                            let col0 = cols.remove(0);
                            blocks.push(ScriptBlock {
                                id: Uuid::new_v4().to_string(),
                                kind: ElementKind::DualDialogue,
                                text: String::new(),
                                scene_number: None,
                                synopsis: None,
                                color_tag: None,
                                dual_columns: Some(Box::new((col0, col1))),
                            });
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

    Ok(ScriptDocument {
        id: Uuid::new_v4().to_string(),
        mode: ScriptMode::Screenplay,
        layout_style: LayoutStyle::FinalDraftRtlBlock,
        font_preset: "vazirmatn".into(),
        paper_size: PaperSize::A4,
        watermark_text: None,
        title_page,
        blocks,
        beats: Vec::new(),
        custom_smart_type: Vec::new(),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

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

    fn sample_doc() -> ScriptDocument {
        ScriptDocument {
            id: "docx-1".into(),
            mode: ScriptMode::StagePlay,
            layout_style: LayoutStyle::FinalDraftRtlBlock,
            font_preset: "vazirmatn".into(),
            paper_size: PaperSize::A4,
            watermark_text: None,
            title_page: TitlePage {
                title: "کافه نادری".into(),
                subtitle: Some("نمایشنامه".into()),
                author: "سارا مرادی".into(),
                adaptor_or_translator: None,
                contact: Some("info@example.ir".into()),
                draft_date: Some("۱۴۰۵/۱۰/۰۱".into()),
                copyright_note: None,
            },
            blocks: vec![
                blk("b0", ElementKind::ActHeading, "پرده اول"),
                blk("b1", ElementKind::SceneHeading, "داخلی. کافه نادری - شب"),
                blk("b2", ElementKind::Action, "نور آرام روی میز می‌افتد."),
                blk("b3", ElementKind::Character, "سارا"),
                blk("b4", ElementKind::Parenthetical, "(با تردید)"),
                blk("b5", ElementKind::Dialogue, "باید همین الان برویم."),
                blk("b6", ElementKind::StageDirection, "در باز می‌شود."),
                blk("b7", ElementKind::Shot, "نمای نزدیک فنجان"),
                blk("b8", ElementKind::Transition, "برش به:"),
                ScriptBlock {
                    id: "b9".into(),
                    kind: ElementKind::DualDialogue,
                    text: String::new(),
                    scene_number: None,
                    synopsis: None,
                    color_tag: None,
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
                },
            ],
            beats: vec![],
            custom_smart_type: vec![],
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
}
