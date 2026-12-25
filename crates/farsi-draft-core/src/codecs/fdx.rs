//! Bidirectional Final Draft `.fdx` XML codec with XXE / DOCTYPE and nesting-depth guards.

use std::io::Cursor;

use quick_xml::events::{BytesDecl, BytesEnd, BytesStart, BytesText, Event};
use quick_xml::{Reader, Writer};
use uuid::Uuid;

use crate::codecs::CodecError;
use crate::model::{
    BlockDirection, ElementKind, InlineMark, LayoutStyle, PaperSize, ScriptBlock, ScriptDirection,
    ScriptDocument, ScriptMode, TextSpan, TitlePage,
};

const MAX_FDX_BYTES: usize = 20 * 1024 * 1024;
const MAX_FDX_SNAPSHOT_BYTES: usize = 10 * 1024 * 1024;
const MAX_XML_DEPTH: usize = 64;

fn fnv1a_update(hash: &mut u64, bytes: &[u8]) {
    for &b in bytes {
        *hash ^= u64::from(b);
        *hash = hash.wrapping_mul(0x100000001b3);
    }
}

fn hash_block_for_fingerprint(hash: &mut u64, block: &ScriptBlock) {
    fnv1a_update(hash, kind_to_fdx(block.kind).as_bytes());
    fnv1a_update(hash, &[0x1f]);
    fnv1a_update(hash, block.text.trim().as_bytes());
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
        if block.kind == ElementKind::GhostBeat {
            continue;
        }
        hash_block_for_fingerprint(&mut hash, block);
    }
    hash
}

fn kind_to_fdx(kind: ElementKind) -> &'static str {
    match kind {
        ElementKind::ActHeading => "Act",
        ElementKind::SceneHeading => "Scene Heading",
        ElementKind::Action => "Action",
        ElementKind::Character => "Character",
        ElementKind::Parenthetical => "Parenthetical",
        ElementKind::Dialogue => "Dialogue",
        ElementKind::DualDialogue => "Dual Dialogue",
        ElementKind::StageDirection => "Stage Direction",
        ElementKind::Transition => "Transition",
        ElementKind::Shot => "Shot",
        ElementKind::GhostBeat => "Ghost Beat",
    }
}

fn kind_from_fdx(s: &str) -> ElementKind {
    match s.trim() {
        "Act" | "Act Heading" => ElementKind::ActHeading,
        "Scene Heading" => ElementKind::SceneHeading,
        "Character" => ElementKind::Character,
        "Parenthetical" => ElementKind::Parenthetical,
        "Dialogue" => ElementKind::Dialogue,
        "Stage Direction" => ElementKind::StageDirection,
        "Transition" => ElementKind::Transition,
        "Shot" => ElementKind::Shot,
        "Ghost Beat" => ElementKind::GhostBeat,
        _ => ElementKind::Action,
    }
}

fn format_fdx_style(marks: &[InlineMark]) -> String {
    let mut parts = Vec::new();
    if marks.contains(&InlineMark::Bold) {
        parts.push("Bold");
    }
    if marks.contains(&InlineMark::Italic) {
        parts.push("Italic");
    }
    if marks.contains(&InlineMark::Underline) {
        parts.push("Underline");
    }
    parts.join("+")
}

fn parse_fdx_style(style: &str) -> Vec<InlineMark> {
    let mut marks = Vec::new();
    for part in style.split('+') {
        match part.trim() {
            "Bold" => marks.push(InlineMark::Bold),
            "Italic" => marks.push(InlineMark::Italic),
            "Underline" => marks.push(InlineMark::Underline),
            _ => {}
        }
    }
    marks
}

fn write_paragraph(
    writer: &mut Writer<Cursor<Vec<u8>>>,
    block: &ScriptBlock,
    dual_col: Option<u8>,
) -> Result<(), CodecError> {
    let mut para = BytesStart::new("Paragraph");
    para.push_attribute(("Type", kind_to_fdx(block.kind)));
    if let Some(ref num) = block.scene_number {
        para.push_attribute(("Number", num.as_str()));
    }
    if let Some(col) = dual_col {
        let col_str = if col == 0 { "0" } else { "1" };
        para.push_attribute(("FarsiDraftDualCol", col_str));
    }
    if let Some(dir) = block.dir {
        para.push_attribute(("FarsiDraftDir", dir.as_str()));
    }
    if block.omitted {
        para.push_attribute(("Omitted", "Yes"));
    }
    writer
        .write_event(Event::Start(para))
        .map_err(|e| CodecError::Xml(e.to_string()))?;

    if block.synopsis.is_some() || block.color_tag.is_some() {
        let mut sp = BytesStart::new("SceneProperties");
        if let Some(ref syn) = block.synopsis {
            sp.push_attribute(("Title", syn.as_str()));
        }
        if let Some(ref color) = block.color_tag {
            sp.push_attribute(("Color", color.as_str()));
        }
        writer
            .write_event(Event::Empty(sp))
            .map_err(|e| CodecError::Xml(e.to_string()))?;
    }

    if let Some(ref spans) = block.spans.as_ref().filter(|s| !s.is_empty()) {
        for span in *spans {
            let mut text_el = BytesStart::new("Text");
            let style = format_fdx_style(&span.marks);
            if !style.is_empty() {
                text_el.push_attribute(("Style", style.as_str()));
            }
            writer
                .write_event(Event::Start(text_el))
                .map_err(|e| CodecError::Xml(e.to_string()))?;
            writer
                .write_event(Event::Text(BytesText::new(&span.text)))
                .map_err(|e| CodecError::Xml(e.to_string()))?;
            writer
                .write_event(Event::End(BytesEnd::new("Text")))
                .map_err(|e| CodecError::Xml(e.to_string()))?;
        }
    } else {
        writer
            .write_event(Event::Start(BytesStart::new("Text")))
            .map_err(|e| CodecError::Xml(e.to_string()))?;
        writer
            .write_event(Event::Text(BytesText::new(&block.text)))
            .map_err(|e| CodecError::Xml(e.to_string()))?;
        writer
            .write_event(Event::End(BytesEnd::new("Text")))
            .map_err(|e| CodecError::Xml(e.to_string()))?;
    }

    writer
        .write_event(Event::End(BytesEnd::new("Paragraph")))
        .map_err(|e| CodecError::Xml(e.to_string()))?;
    Ok(())
}

fn write_labeled_para(
    writer: &mut Writer<Cursor<Vec<u8>>>,
    para_type: &str,
    value: &str,
) -> Result<(), CodecError> {
    let mut para = BytesStart::new("Paragraph");
    para.push_attribute(("Type", para_type));
    writer
        .write_event(Event::Start(para))
        .map_err(|e| CodecError::Xml(e.to_string()))?;
    writer
        .write_event(Event::Start(BytesStart::new("Text")))
        .map_err(|e| CodecError::Xml(e.to_string()))?;
    writer
        .write_event(Event::Text(BytesText::new(value)))
        .map_err(|e| CodecError::Xml(e.to_string()))?;
    writer
        .write_event(Event::End(BytesEnd::new("Text")))
        .map_err(|e| CodecError::Xml(e.to_string()))?;
    writer
        .write_event(Event::End(BytesEnd::new("Paragraph")))
        .map_err(|e| CodecError::Xml(e.to_string()))?;
    Ok(())
}

pub fn export_fdx(doc: &ScriptDocument) -> Result<String, CodecError> {
    let mut writer = Writer::new_with_indent(Cursor::new(Vec::new()), b' ', 2);
    writer
        .write_event(Event::Decl(BytesDecl::new("1.0", Some("UTF-8"), Some("no"))))
        .map_err(|e| CodecError::Xml(e.to_string()))?;

    let mut root = BytesStart::new("FinalDraft");
    root.push_attribute(("DocumentType", "Script"));
    root.push_attribute(("Template", "No"));
    root.push_attribute(("Version", "5"));
    writer
        .write_event(Event::Start(root))
        .map_err(|e| CodecError::Xml(e.to_string()))?;

    // Optional Farsi Draft extension tag (ignored by Final Draft itself).
    let mut meta = BytesStart::new("FarsiDraftMeta");
    meta.push_attribute(("mode", doc.mode.as_str()));
    meta.push_attribute(("layout_style", doc.layout_style.as_str()));
    meta.push_attribute(("font_preset", doc.font_preset.as_str()));
    meta.push_attribute(("paper_size", doc.paper_size.as_str()));
    meta.push_attribute(("script_direction", doc.script_direction.as_str()));
    meta.push_attribute(("template_id", doc.template_id.as_str()));
    if let Some(ref wm) = doc.watermark_text {
        meta.push_attribute(("watermark", wm.as_str()));
    }
    writer
        .write_event(Event::Start(meta))
        .map_err(|e| CodecError::Xml(e.to_string()))?;
    let snapshot_fp = blocks_content_fingerprint(&doc.blocks).to_string();
    let snapshot_json = serde_json::to_string(doc)
        .map_err(|e| CodecError::Xml(format!("failed to serialize FDX snapshot: {e}")))?;
    if snapshot_json.len() <= MAX_FDX_SNAPSHOT_BYTES {
        let mut snap = BytesStart::new("FarsiDraftSnapshot");
        snap.push_attribute(("content_fingerprint", snapshot_fp.as_str()));
        writer
            .write_event(Event::Start(snap))
            .map_err(|e| CodecError::Xml(e.to_string()))?;
        writer
            .write_event(Event::Text(BytesText::new(&snapshot_json)))
            .map_err(|e| CodecError::Xml(e.to_string()))?;
        writer
            .write_event(Event::End(BytesEnd::new("FarsiDraftSnapshot")))
            .map_err(|e| CodecError::Xml(e.to_string()))?;
    }
    writer
        .write_event(Event::End(BytesEnd::new("FarsiDraftMeta")))
        .map_err(|e| CodecError::Xml(e.to_string()))?;

    // Content
    writer
        .write_event(Event::Start(BytesStart::new("Content")))
        .map_err(|e| CodecError::Xml(e.to_string()))?;
    for block in &doc.blocks {
        if block.kind == ElementKind::GhostBeat {
            continue;
        }
        if block.kind == ElementKind::DualDialogue {
            writer
                .write_event(Event::Start(BytesStart::new("Paragraph")))
                .map_err(|e| CodecError::Xml(e.to_string()))?;
            writer
                .write_event(Event::Start(BytesStart::new("DualDialogue")))
                .map_err(|e| CodecError::Xml(e.to_string()))?;
            if let Some(ref cols) = block.dual_columns {
                for b in &cols.0 {
                    write_paragraph(&mut writer, b, Some(0))?;
                }
                for b in &cols.1 {
                    write_paragraph(&mut writer, b, Some(1))?;
                }
            }
            writer
                .write_event(Event::End(BytesEnd::new("DualDialogue")))
                .map_err(|e| CodecError::Xml(e.to_string()))?;
            writer
                .write_event(Event::End(BytesEnd::new("Paragraph")))
                .map_err(|e| CodecError::Xml(e.to_string()))?;
        } else {
            write_paragraph(&mut writer, block, None)?;
        }
    }
    writer
        .write_event(Event::End(BytesEnd::new("Content")))
        .map_err(|e| CodecError::Xml(e.to_string()))?;

    // TitlePage
    writer
        .write_event(Event::Start(BytesStart::new("TitlePage")))
        .map_err(|e| CodecError::Xml(e.to_string()))?;
    writer
        .write_event(Event::Start(BytesStart::new("Content")))
        .map_err(|e| CodecError::Xml(e.to_string()))?;
    if !doc.title_page.title.is_empty() {
        write_labeled_para(&mut writer, "Title", &doc.title_page.title)?;
    }
    if let Some(ref v) = doc.title_page.subtitle {
        write_labeled_para(&mut writer, "Subtitle", v)?;
    }
    if !doc.title_page.author.is_empty() {
        write_labeled_para(&mut writer, "Author", &doc.title_page.author)?;
    }
    if let Some(ref v) = doc.title_page.adaptor_or_translator {
        write_labeled_para(&mut writer, "Adaptor", v)?;
    }
    if let Some(ref v) = doc.title_page.contact {
        write_labeled_para(&mut writer, "Contact", v)?;
    }
    if let Some(ref v) = doc.title_page.draft_date {
        write_labeled_para(&mut writer, "DraftDate", v)?;
    }
    if let Some(ref v) = doc.title_page.copyright_note {
        write_labeled_para(&mut writer, "Copyright", v)?;
    }
    if let Some(ref v) = doc.title_page.cast_list {
        if !v.trim().is_empty() {
            write_labeled_para(&mut writer, "CastList", v)?;
        }
    }
    if let Some(ref v) = doc.title_page.notes {
        if !v.trim().is_empty() {
            write_labeled_para(&mut writer, "Notes", v)?;
        }
    }
    writer
        .write_event(Event::End(BytesEnd::new("Content")))
        .map_err(|e| CodecError::Xml(e.to_string()))?;
    writer
        .write_event(Event::End(BytesEnd::new("TitlePage")))
        .map_err(|e| CodecError::Xml(e.to_string()))?;

    // SmartType
    if !doc.custom_smart_type.is_empty() {
        writer
            .write_event(Event::Start(BytesStart::new("SmartType")))
            .map_err(|e| CodecError::Xml(e.to_string()))?;
        let categories = [
            ("character", "Characters", "Character"),
            ("location", "Locations", "Location"),
            ("time", "TimesOfDay", "TimeOfDay"),
            ("transition", "Transitions", "Transition"),
        ];
        for (cat_key, list_tag, item_tag) in categories {
            let values: Vec<&str> = doc
                .custom_smart_type
                .iter()
                .filter(|(c, _)| c == cat_key)
                .map(|(_, v)| v.as_str())
                .collect();
            if values.is_empty() {
                continue;
            }
            writer
                .write_event(Event::Start(BytesStart::new(list_tag)))
                .map_err(|e| CodecError::Xml(e.to_string()))?;
            for val in values {
                writer
                    .write_event(Event::Start(BytesStart::new(item_tag)))
                    .map_err(|e| CodecError::Xml(e.to_string()))?;
                writer
                    .write_event(Event::Text(BytesText::new(val)))
                    .map_err(|e| CodecError::Xml(e.to_string()))?;
                writer
                    .write_event(Event::End(BytesEnd::new(item_tag)))
                    .map_err(|e| CodecError::Xml(e.to_string()))?;
            }
            writer
                .write_event(Event::End(BytesEnd::new(list_tag)))
                .map_err(|e| CodecError::Xml(e.to_string()))?;
        }
        writer
            .write_event(Event::End(BytesEnd::new("SmartType")))
            .map_err(|e| CodecError::Xml(e.to_string()))?;
    }

    writer
        .write_event(Event::End(BytesEnd::new("FinalDraft")))
        .map_err(|e| CodecError::Xml(e.to_string()))?;

    let bytes = writer.into_inner().into_inner();
    String::from_utf8(bytes).map_err(|e| CodecError::Xml(e.to_string()))
}

fn attr_value(e: &BytesStart<'_>, name: &str) -> Result<Option<String>, CodecError> {
    for attr in e.attributes() {
        let attr = attr.map_err(|err| CodecError::Xml(err.to_string()))?;
        if attr.key.as_ref() == name.as_bytes() {
            let val = attr
                .unescape_value()
                .map_err(|err| CodecError::Xml(err.to_string()))?;
            return Ok(Some(val.into_owned()));
        }
    }
    Ok(None)
}

fn split_dual_paragraphs(items: Vec<ScriptBlock>) -> (Vec<ScriptBlock>, Vec<ScriptBlock>) {
    let char_positions: Vec<usize> = items
        .iter()
        .enumerate()
        .filter(|(_, b)| b.kind == ElementKind::Character)
        .map(|(i, _)| i)
        .collect();
    let split_at = if char_positions.len() >= 2 {
        char_positions[1]
    } else {
        items.len() / 2
    };
    let mut left = items;
    let right = left.split_off(split_at);
    (left, right)
}

pub fn import_fdx(xml: &str) -> Result<ScriptDocument, CodecError> {
    if xml.len() > MAX_FDX_BYTES {
        return Err(CodecError::SecurityViolation(
            "FDX payload exceeds 20 MB limit".into(),
        ));
    }
    let bytes = xml.as_bytes();
    if bytes.windows(9).any(|w| w.eq_ignore_ascii_case(b"<!DOCTYPE"))
        || bytes.windows(8).any(|w| w.eq_ignore_ascii_case(b"<!ENTITY"))
    {
        return Err(CodecError::SecurityViolation(
            "DOCTYPE / XML entity declarations are forbidden".into(),
        ));
    }

    let mut reader = Reader::from_str(xml);
    reader.config_mut().trim_text(false);

    let mut mode = ScriptMode::Screenplay;
    let mut layout_style = LayoutStyle::FinalDraftRtlBlock;
    let mut font_preset = "vazirmatn".to_string();
    let mut paper_size = PaperSize::A4;
    let mut script_direction = ScriptDirection::Rtl;
    let mut template_id: Option<String> = None;
    let mut watermark_text: Option<String> = None;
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
    let mut custom_smart_type: Vec<(String, String)> = Vec::new();

    let mut depth: usize = 0;
    let mut in_title_page = false;
    let mut in_content = false;
    let mut in_dual = false;
    let mut in_text = false;
    let mut in_snapshot = false;
    let mut snapshot_fp: Option<u64> = None;
    let mut snapshot_json = String::new();
    let mut snapshot_overflow = false;
    let mut smart_type_cat: Option<&'static str> = None;
    let mut smart_type_buf = String::new();
    let mut in_smart_item = false;

    let mut current_para: Option<ScriptBlock> = None;
    let mut current_para_type = String::new();
    let mut current_dual_col: Option<u8> = None;
    let mut current_text_style = String::new();
    let mut current_text_buf = String::new();
    let mut current_spans: Vec<TextSpan> = Vec::new();
    let mut dual_items: Vec<(Option<u8>, ScriptBlock)> = Vec::new();

    loop {
        match reader.read_event() {
            Ok(Event::DocType(_)) => {
                return Err(CodecError::SecurityViolation(
                    "DOCTYPE / XML entity declarations are forbidden".into(),
                ));
            }
            Ok(Event::Start(e)) => {
                depth += 1;
                if depth > MAX_XML_DEPTH {
                    return Err(CodecError::SecurityViolation(format!(
                        "XML nesting depth exceeds {MAX_XML_DEPTH}"
                    )));
                }
                let name = e.name();
                match name.as_ref() {
                    b"FarsiDraftMeta" => {
                        apply_meta_attrs(
                            &e,
                            &mut mode,
                            &mut layout_style,
                            &mut font_preset,
                            &mut paper_size,
                            &mut script_direction,
                            &mut template_id,
                            &mut watermark_text,
                        )?;
                    }
                    b"FarsiDraftSnapshot" => {
                        in_snapshot = true;
                        snapshot_json.clear();
                        snapshot_overflow = false;
                        snapshot_fp = attr_value(&e, "content_fingerprint")?
                            .and_then(|v| v.parse::<u64>().ok());
                    }
                    b"TitlePage" => in_title_page = true,
                    b"Content" => in_content = true,
                    b"DualDialogue" => {
                        in_dual = true;
                        dual_items.clear();
                        current_para = None;
                    }
                    b"Paragraph" if in_content => {
                        current_para_type =
                            attr_value(&e, "Type")?.unwrap_or_else(|| "Action".into());
                        let scene_number = attr_value(&e, "Number")?;
                        current_dual_col =
                            attr_value(&e, "FarsiDraftDualCol")?.and_then(|v| v.parse::<u8>().ok());
                        let dir = attr_value(&e, "FarsiDraftDir")?
                            .and_then(|v| BlockDirection::parse_str(&v));
                        let omitted = attr_value(&e, "Omitted")?
                            .is_some_and(|v| v.eq_ignore_ascii_case("yes") || v == "true");
                        current_spans.clear();
                        current_para = Some(ScriptBlock {
                            id: Uuid::new_v4().to_string(),
                            kind: kind_from_fdx(&current_para_type),
                            text: String::new(),
                            scene_number,
                            dir,
                            omitted,
                            ..Default::default()
                        });
                    }
                    b"SceneProperties" => {
                        if let Some(ref mut p) = current_para {
                            if let Some(syn) = attr_value(&e, "Title")? {
                                p.synopsis = Some(syn);
                            }
                            if let Some(color) = attr_value(&e, "Color")? {
                                p.color_tag = Some(color);
                            }
                        }
                    }
                    b"Text" if current_para.is_some() => {
                        in_text = true;
                        current_text_style = attr_value(&e, "Style")?.unwrap_or_default();
                        current_text_buf.clear();
                    }
                    b"Character" if !in_content => {
                        smart_type_cat = Some("character");
                        in_smart_item = true;
                        smart_type_buf.clear();
                    }
                    b"Location" if !in_content => {
                        smart_type_cat = Some("location");
                        in_smart_item = true;
                        smart_type_buf.clear();
                    }
                    b"TimeOfDay" if !in_content => {
                        smart_type_cat = Some("time");
                        in_smart_item = true;
                        smart_type_buf.clear();
                    }
                    b"Transition" if !in_content => {
                        smart_type_cat = Some("transition");
                        in_smart_item = true;
                        smart_type_buf.clear();
                    }
                    _ => {}
                }
            }
            Ok(Event::Empty(e)) => match e.name().as_ref() {
                b"FarsiDraftMeta" => {
                    apply_meta_attrs(
                        &e,
                        &mut mode,
                        &mut layout_style,
                        &mut font_preset,
                        &mut paper_size,
                        &mut script_direction,
                        &mut template_id,
                        &mut watermark_text,
                    )?;
                }
                b"SceneProperties" => {
                    if let Some(ref mut p) = current_para {
                        if let Some(syn) = attr_value(&e, "Title")? {
                            p.synopsis = Some(syn);
                        }
                        if let Some(color) = attr_value(&e, "Color")? {
                            p.color_tag = Some(color);
                        }
                    }
                }
                _ => {}
            },
            Ok(Event::Text(t)) => {
                let s = t
                    .unescape()
                    .map_err(|err| CodecError::Xml(err.to_string()))?;
                if in_snapshot {
                    if !snapshot_overflow {
                        if snapshot_json.len().saturating_add(s.len()) > MAX_FDX_SNAPSHOT_BYTES {
                            snapshot_overflow = true;
                            snapshot_json.clear();
                        } else {
                            snapshot_json.push_str(&s);
                        }
                    }
                } else if in_text {
                    current_text_buf.push_str(&s);
                } else if in_smart_item {
                    smart_type_buf.push_str(&s);
                }
            }
            Ok(Event::End(e)) => {
                depth = depth.saturating_sub(1);
                match e.name().as_ref() {
                    b"FarsiDraftSnapshot" => in_snapshot = false,
                    b"Text" => {
                        in_text = false;
                        if let Some(ref mut p) = current_para {
                            let seg = std::mem::take(&mut current_text_buf);
                            p.text.push_str(&seg);
                            let marks = parse_fdx_style(&current_text_style);
                            current_spans.push(TextSpan { text: seg, marks });
                        }
                        current_text_style.clear();
                    }
                    b"Paragraph" if in_content => {
                        if let Some(mut p) = current_para.take() {
                            if current_spans.iter().any(|sp| !sp.marks.is_empty()) {
                                p.spans = Some(std::mem::take(&mut current_spans));
                            } else {
                                current_spans.clear();
                            }
                            let dcol = current_dual_col.take();
                            if in_title_page {
                                apply_title_page_para(
                                    &mut title_page,
                                    &current_para_type,
                                    p.text,
                                );
                            } else if in_dual {
                                dual_items.push((dcol, p));
                            } else {
                                blocks.push(p);
                            }
                        }
                    }
                    b"DualDialogue" => {
                        in_dual = false;
                        let items = std::mem::take(&mut dual_items);
                        let (left, right) = if items.iter().any(|(c, _)| c.is_some()) {
                            let mut left = Vec::new();
                            let mut right = Vec::new();
                            for (c, b) in items {
                                if c == Some(0) {
                                    left.push(b);
                                } else {
                                    right.push(b);
                                }
                            }
                            (left, right)
                        } else {
                            let raw_blocks: Vec<ScriptBlock> =
                                items.into_iter().map(|(_, b)| b).collect();
                            split_dual_paragraphs(raw_blocks)
                        };
                        blocks.push(ScriptBlock {
                            id: Uuid::new_v4().to_string(),
                            kind: ElementKind::DualDialogue,
                            text: String::new(),
                            dual_columns: Some(Box::new((left, right))),
                            ..Default::default()
                        });
                    }
                    b"Content" => in_content = false,
                    b"TitlePage" => in_title_page = false,
                    b"Character" | b"Location" | b"TimeOfDay" | b"Transition" if in_smart_item => {
                        if let Some(cat) = smart_type_cat.take() {
                            let val = smart_type_buf.trim().to_string();
                            if !val.is_empty() {
                                custom_smart_type.push((cat.to_string(), val));
                            }
                        }
                        in_smart_item = false;
                    }
                    _ => {}
                }
            }
            Ok(Event::Eof) => break,
            Err(e) => return Err(CodecError::Xml(e.to_string())),
            _ => {}
        }
    }

    let mut tier1_doc = ScriptDocument {
        id: Uuid::new_v4().to_string(),
        mode,
        layout_style,
        font_preset,
        paper_size,
        watermark_text,
        title_page,
        blocks,
        custom_smart_type,
        script_direction,
        template_id: template_id.unwrap_or_else(|| {
            crate::model::default_template_id_for_layout(layout_style).to_string()
        }),
        ..Default::default()
    };

    // Tier 2 lossless reconciliation when snapshot matches visible content.
    if !snapshot_overflow && !snapshot_json.trim().is_empty() {
        if let Ok(snapshot_doc) = serde_json::from_str::<ScriptDocument>(&snapshot_json) {
            let parsed_fp = blocks_content_fingerprint(&tier1_doc.blocks);
            if snapshot_fp == Some(parsed_fp) {
                return Ok(snapshot_doc);
            }
            // External Final Draft edit detected: keep Tier-1 text while preserving document settings.
            tier1_doc.custom_template = snapshot_doc.custom_template;
            tier1_doc.revisions = snapshot_doc.revisions;
            tier1_doc.active_revision_id = snapshot_doc.active_revision_id;
            tier1_doc.tag_categories = snapshot_doc.tag_categories;
            tier1_doc.continuation_config = snapshot_doc.continuation_config;
            tier1_doc.scenes_locked = snapshot_doc.scenes_locked;
            tier1_doc.beats = snapshot_doc.beats;
        }
    }

    Ok(tier1_doc)
}

#[allow(clippy::too_many_arguments)]
fn apply_meta_attrs(
    e: &BytesStart<'_>,
    mode: &mut ScriptMode,
    layout_style: &mut LayoutStyle,
    font_preset: &mut String,
    paper_size: &mut PaperSize,
    script_direction: &mut ScriptDirection,
    template_id: &mut Option<String>,
    watermark_text: &mut Option<String>,
) -> Result<(), CodecError> {
    if let Some(v) = attr_value(e, "mode")? {
        *mode = ScriptMode::parse_str(&v).unwrap_or(ScriptMode::Screenplay);
    }
    if let Some(v) = attr_value(e, "layout_style")? {
        *layout_style = LayoutStyle::parse_str(&v).unwrap_or(LayoutStyle::FinalDraftRtlBlock);
    }
    if let Some(v) = attr_value(e, "font_preset")? {
        *font_preset = v;
    }
    if let Some(v) = attr_value(e, "paper_size")? {
        *paper_size = PaperSize::parse_str(&v).unwrap_or(PaperSize::A4);
    }
    if let Some(v) = attr_value(e, "script_direction")? {
        *script_direction = ScriptDirection::parse_str(&v).unwrap_or(ScriptDirection::Rtl);
    }
    if let Some(v) = attr_value(e, "template_id")? {
        if !v.trim().is_empty() {
            *template_id = Some(v);
        }
    }
    if let Some(v) = attr_value(e, "watermark")? {
        *watermark_text = if v.is_empty() { None } else { Some(v) };
    }
    Ok(())
}

fn apply_title_page_para(tp: &mut TitlePage, para_type: &str, text: String) {
    match para_type {
        "Title" => tp.title = text,
        "Subtitle" => tp.subtitle = Some(text),
        "Author" => tp.author = text,
        "Adaptor" => tp.adaptor_or_translator = Some(text),
        "Contact" => tp.contact = Some(text),
        "DraftDate" => tp.draft_date = Some(text),
        "Copyright" => tp.copyright_note = Some(text),
        "CastList" => tp.cast_list = Some(text),
        "Notes" => tp.notes = Some(text),
        _ => {}
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn blk(id: &str, kind: ElementKind, text: &str) -> ScriptBlock {
        ScriptBlock {
            id: id.into(),
            kind,
            text: text.into(),
            ..Default::default()
        }
    }

    #[test]
    fn fdx_full_round_trip_preserves_rtl_dual_metadata_and_xml_escapes() {
        let doc = ScriptDocument {
            id: "fdx-1".into(),
            mode: ScriptMode::StagePlay,
            layout_style: LayoutStyle::IranianClassicInline,
            font_preset: "parastoo".into(),
            paper_size: PaperSize::Letter,
            watermark_text: Some("نسخه پیش‌نویس".into()),
            title_page: TitlePage {
                title: "کافه نادری & دوستان".into(),
                subtitle: Some("دو پرده".into()),
                author: "سارا مرادی".into(),
                adaptor_or_translator: Some("علی رضایی".into()),
                contact: Some("a@b.ir".into()),
                draft_date: Some("2026-12-22".into()),
                copyright_note: Some("© ۱۴۰۵".into()),
                ..Default::default()
            },
            blocks: vec![
                blk("b0", ElementKind::ActHeading, "پرده اول"),
                ScriptBlock {
                    id: "b1".into(),
                    kind: ElementKind::SceneHeading,
                    text: "داخلی. کافه - شب".into(),
                    scene_number: Some("۱".into()),
                    synopsis: Some("دیدار <اول>".into()),
                    color_tag: Some("brass".into()),
                    ..Default::default()
                },
                blk("b2", ElementKind::Action, "نور روی \"میز\" می‌افتد."),
                blk("b3", ElementKind::Character, "سارا"),
                blk("b4", ElementKind::Parenthetical, "(با تردید)"),
                blk("b5", ElementKind::Dialogue, "سلام & خداحافظ!"),
                blk("b6", ElementKind::StageDirection, "سارا می‌ایستد."),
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
                            blk("dr2", ElementKind::Dialogue, "نمی‌توانم."),
                        ],
                    ))),
                    ..Default::default()
                },
            ],
            custom_smart_type: vec![
                ("character".into(), "کافه‌چی".into()),
                ("location".into(), "کافه نادری".into()),
            ],
            script_direction: crate::model::ScriptDirection::Rtl,
            template_id: "iranian_classic_inline".into(),
            ..Default::default()
        };

        let xml = export_fdx(&doc).expect("export fdx");
        let parsed = import_fdx(&xml).expect("import fdx");

        assert_eq!(parsed.mode, doc.mode);
        assert_eq!(parsed.layout_style, doc.layout_style);
        assert_eq!(parsed.font_preset, doc.font_preset);
        assert_eq!(parsed.paper_size, doc.paper_size);
        assert_eq!(parsed.watermark_text, doc.watermark_text);
        assert_eq!(parsed.title_page, doc.title_page);
        assert_eq!(parsed.custom_smart_type, doc.custom_smart_type);
        assert_eq!(parsed.blocks.len(), doc.blocks.len());
        for (a, b) in parsed.blocks.iter().zip(doc.blocks.iter()) {
            assert_eq!(a.kind, b.kind);
            assert_eq!(a.text, b.text);
            assert_eq!(a.scene_number, b.scene_number);
            assert_eq!(a.synopsis, b.synopsis);
            assert_eq!(a.color_tag, b.color_tag);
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
    fn imports_external_plain_fdx_with_defaults() {
        let external = r#"<?xml version="1.0" encoding="UTF-8"?>
<FinalDraft DocumentType="Script" Template="No" Version="5">
  <Content>
    <Paragraph Type="Scene Heading"><Text>INT. ROOM - DAY</Text></Paragraph>
    <Paragraph Type="Action"><Text>Rain falls.</Text></Paragraph>
  </Content>
</FinalDraft>"#;
        let doc = import_fdx(external).expect("import external");
        assert_eq!(doc.mode, ScriptMode::Screenplay);
        assert_eq!(doc.layout_style, LayoutStyle::FinalDraftRtlBlock);
        assert_eq!(doc.paper_size, PaperSize::A4);
        assert_eq!(doc.blocks.len(), 2);
        assert_eq!(doc.blocks[0].kind, ElementKind::SceneHeading);
        assert_eq!(doc.blocks[1].text, "Rain falls.");
    }

    #[test]
    fn rejects_xxe_doctype_and_deep_nesting() {
        let xxe = r#"<?xml version="1.0"?>
<!DOCTYPE foo [<!ENTITY xxe SYSTEM "file:///etc/passwd">]>
<FinalDraft><Content><Paragraph Type="Action"><Text>&xxe;</Text></Paragraph></Content></FinalDraft>"#;
        assert!(matches!(
            import_fdx(xxe),
            Err(CodecError::SecurityViolation(_))
        ));

        let deep = format!("{}{}", "<a>".repeat(80), "</a>".repeat(80));
        assert!(matches!(
            import_fdx(&deep),
            Err(CodecError::SecurityViolation(_))
        ));
    }

    #[test]
    fn rejects_mixed_case_doctype_and_entity() {
        let mixed_doctype =
            r#"<?xml version="1.0"?><!dOcTyPe foo><FinalDraft><Content/></FinalDraft>"#;
        assert!(matches!(
            import_fdx(mixed_doctype),
            Err(CodecError::SecurityViolation(_))
        ));

        let mixed_entity =
            r#"<?xml version="1.0"?><!EnTiTy xxe "test"><FinalDraft><Content/></FinalDraft>"#;
        assert!(matches!(
            import_fdx(mixed_entity),
            Err(CodecError::SecurityViolation(_))
        ));
    }

    #[test]
    fn fdx_tiered_lossless_round_trip_and_dual_col_and_external_edit() {
        use crate::model::{ProductionTag, RevisionSet, ScriptNote};

        let mut d_styled = blk("d1", ElementKind::Dialogue, "سلام و خداحافظ");
        d_styled.spans = Some(vec![
            TextSpan {
                text: "سلام ".into(),
                marks: vec![InlineMark::Bold],
            },
            TextSpan {
                text: "و ".into(),
                marks: vec![InlineMark::Italic],
            },
            TextSpan {
                text: "خداحافظ".into(),
                marks: vec![InlineMark::Underline],
            },
        ]);
        d_styled.alternates = Some(vec!["جایگزین".into()]);

        let mut en_blk = blk("en1", ElementKind::Dialogue, "Hello English");
        en_blk.dir = Some(BlockDirection::Ltr);

        let mut om_blk = blk("om1", ElementKind::Action, "حذف‌شده");
        om_blk.omitted = true;

        // DualDialogue whose col0 intentionally has 2 Character blocks (old splitter broke this).
        let dual = ScriptBlock {
            id: "dual1".into(),
            kind: ElementKind::DualDialogue,
            text: String::new(),
            dual_columns: Some(Box::new((
                vec![
                    blk("lc1", ElementKind::Character, "سارا"),
                    blk("ld1", ElementKind::Dialogue, "بیا."),
                    blk("lc2", ElementKind::Character, "مریم"),
                    blk("ld2", ElementKind::Dialogue, "الان."),
                ],
                vec![
                    blk("rc1", ElementKind::Character, "رضا"),
                    blk("rd1", ElementKind::Dialogue, "صبر کن."),
                ],
            ))),
            ..Default::default()
        };

        let doc = ScriptDocument {
            id: "fdx-tier".into(),
            mode: ScriptMode::StagePlay,
            layout_style: LayoutStyle::IranianClassicInline,
            font_preset: "parastoo".into(),
            paper_size: PaperSize::A4,
            script_direction: ScriptDirection::Rtl,
            template_id: "iranian_classic_inline".into(),
            title_page: TitlePage {
                title: "تست دوگانه".into(),
                author: "نویسنده".into(),
                cast_list: Some("سارا\nرضا".into()),
                notes: Some("یادداشت صحنه".into()),
                ..Default::default()
            },
            revisions: vec![RevisionSet {
                id: "rev-1".into(),
                name: "پیشنویس آبی".into(),
                color: "#2B6CB0".into(),
                date_label: "۱۴۰۵".into(),
            }],
            active_revision_id: Some("rev-1".into()),
            notes: vec![ScriptNote {
                id: "n1".into(),
                block_id: "d1".into(),
                color: "brass".into(),
                body: "با مکث".into(),
                resolved: false,
                created_at_utc: "2026-12-25T00:00:00Z".into(),
            }],
            tags: vec![ProductionTag {
                id: "t1".into(),
                block_id: "d1".into(),
                category_id: "sound".into(),
                label: "زنگ".into(),
                start_char: 0,
                end_char: 4,
            }],
            blocks: vec![
                blk("s1", ElementKind::SceneHeading, "داخلی. اتاق - شب"),
                d_styled,
                en_blk,
                om_blk,
                blk("gb1", ElementKind::GhostBeat, "ضرباهنگ مخفی"),
                dual,
            ],
            ..Default::default()
        };

        // Tier 2 lossless check.
        let xml = export_fdx(&doc).expect("export fdx");
        let lossless = import_fdx(&xml).expect("import lossless fdx");
        assert_eq!(lossless.revisions.len(), 1);
        assert_eq!(lossless.notes.len(), 1);
        assert_eq!(lossless.tags.len(), 1);
        assert_eq!(lossless.blocks.len(), doc.blocks.len());
        assert_eq!(
            lossless.blocks[1].alternates.as_deref(),
            Some(&["جایگزین".to_string()][..])
        );
        assert!(lossless.blocks.iter().any(|b| b.kind == ElementKind::GhostBeat));

        // Tier 1 check: strip <FarsiDraftSnapshot>...</FarsiDraftSnapshot>.
        let snap_start = xml.find("<FarsiDraftSnapshot").expect("snapshot start");
        let snap_end = xml[snap_start..].find("</FarsiDraftSnapshot>").expect("snapshot end")
            + snap_start
            + "</FarsiDraftSnapshot>".len();
        let tier1_xml = format!("{}{}", &xml[..snap_start], &xml[snap_end..]);
        let tier1 = import_fdx(&tier1_xml).expect("import tier1 fdx");
        assert_eq!(tier1.title_page.cast_list.as_deref(), Some("سارا\nرضا"));
        assert_eq!(tier1.title_page.notes.as_deref(), Some("یادداشت صحنه"));
        assert_eq!(tier1.blocks[1].spans.as_ref().unwrap().len(), 3);
        assert_eq!(tier1.blocks[2].dir, Some(BlockDirection::Ltr));
        assert!(tier1.blocks[3].omitted);
        let parsed_dual = tier1
            .blocks
            .iter()
            .find(|b| b.kind == ElementKind::DualDialogue)
            .unwrap()
            .dual_columns
            .as_ref()
            .unwrap();
        assert_eq!(parsed_dual.0.len(), 4, "col0 must retain all 4 blocks");
        assert_eq!(parsed_dual.1.len(), 2, "col1 must retain all 2 blocks");

        // External Final Draft edit wins over stale snapshot while keeping document settings.
        let edited_xml = xml.replace("Hello English", "Edited In Final Draft");
        let edited = import_fdx(&edited_xml).expect("import edited fdx");
        assert!(edited
            .blocks
            .iter()
            .any(|b| b.text == "Edited In Final Draft"));
        assert_eq!(edited.revisions.len(), 1);
        assert_eq!(edited.template_id, "iranian_classic_inline");
    }
}
