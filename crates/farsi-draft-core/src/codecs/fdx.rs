//! Bidirectional Final Draft `.fdx` XML codec with XXE / DOCTYPE and nesting-depth guards.

use std::io::Cursor;

use quick_xml::events::{BytesDecl, BytesEnd, BytesStart, BytesText, Event};
use quick_xml::{Reader, Writer};
use uuid::Uuid;

use crate::codecs::CodecError;
use crate::model::{
    ElementKind, LayoutStyle, PaperSize, ScriptBlock, ScriptDocument, ScriptMode, TitlePage,
};

const MAX_FDX_BYTES: usize = 20 * 1024 * 1024;
const MAX_XML_DEPTH: usize = 64;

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
        _ => ElementKind::Action,
    }
}

fn write_paragraph(writer: &mut Writer<Cursor<Vec<u8>>>, block: &ScriptBlock) -> Result<(), CodecError> {
    let mut para = BytesStart::new("Paragraph");
    para.push_attribute(("Type", kind_to_fdx(block.kind)));
    if let Some(ref num) = block.scene_number {
        para.push_attribute(("Number", num.as_str()));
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

    writer
        .write_event(Event::Start(BytesStart::new("Text")))
        .map_err(|e| CodecError::Xml(e.to_string()))?;
    writer
        .write_event(Event::Text(BytesText::new(&block.text)))
        .map_err(|e| CodecError::Xml(e.to_string()))?;
    writer
        .write_event(Event::End(BytesEnd::new("Text")))
        .map_err(|e| CodecError::Xml(e.to_string()))?;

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
    if let Some(ref wm) = doc.watermark_text {
        meta.push_attribute(("watermark", wm.as_str()));
    }
    writer
        .write_event(Event::Empty(meta))
        .map_err(|e| CodecError::Xml(e.to_string()))?;

    // Content
    writer
        .write_event(Event::Start(BytesStart::new("Content")))
        .map_err(|e| CodecError::Xml(e.to_string()))?;
    for block in &doc.blocks {
        if block.kind == ElementKind::DualDialogue {
            writer
                .write_event(Event::Start(BytesStart::new("Paragraph")))
                .map_err(|e| CodecError::Xml(e.to_string()))?;
            writer
                .write_event(Event::Start(BytesStart::new("DualDialogue")))
                .map_err(|e| CodecError::Xml(e.to_string()))?;
            if let Some(ref cols) = block.dual_columns {
                for b in &cols.0 {
                    write_paragraph(&mut writer, b)?;
                }
                for b in &cols.1 {
                    write_paragraph(&mut writer, b)?;
                }
            }
            writer
                .write_event(Event::End(BytesEnd::new("DualDialogue")))
                .map_err(|e| CodecError::Xml(e.to_string()))?;
            writer
                .write_event(Event::End(BytesEnd::new("Paragraph")))
                .map_err(|e| CodecError::Xml(e.to_string()))?;
        } else {
            write_paragraph(&mut writer, block)?;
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
    let mut smart_type_cat: Option<&'static str> = None;
    let mut smart_type_buf = String::new();
    let mut in_smart_item = false;

    let mut current_para: Option<ScriptBlock> = None;
    let mut current_para_type = String::new();
    let mut dual_items: Vec<ScriptBlock> = Vec::new();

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
                            &mut watermark_text,
                        )?;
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
                        current_para = Some(ScriptBlock {
                            id: Uuid::new_v4().to_string(),
                            kind: kind_from_fdx(&current_para_type),
                            text: String::new(),
                            scene_number,
                            synopsis: None,
                            color_tag: None,
                            dual_columns: None,
                            dir: None,
                            spans: None,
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
                    b"Text" if current_para.is_some() => in_text = true,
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
                if in_text {
                    if let Some(ref mut p) = current_para {
                        p.text.push_str(&s);
                    }
                } else if in_smart_item {
                    smart_type_buf.push_str(&s);
                }
            }
            Ok(Event::End(e)) => {
                depth = depth.saturating_sub(1);
                match e.name().as_ref() {
                    b"Text" => in_text = false,
                    b"Paragraph" if in_content => {
                        if let Some(p) = current_para.take() {
                            if in_title_page {
                                apply_title_page_para(
                                    &mut title_page,
                                    &current_para_type,
                                    p.text,
                                );
                            } else if in_dual {
                                dual_items.push(p);
                            } else {
                                blocks.push(p);
                            }
                        }
                    }
                    b"DualDialogue" => {
                        in_dual = false;
                        let (left, right) = split_dual_paragraphs(std::mem::take(&mut dual_items));
                        blocks.push(ScriptBlock {
                            id: Uuid::new_v4().to_string(),
                            kind: ElementKind::DualDialogue,
                            text: String::new(),
                            scene_number: None,
                            synopsis: None,
                            color_tag: None,
                            dual_columns: Some(Box::new((left, right))),
                            dir: None,
                            spans: None,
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

    Ok(ScriptDocument {
        id: Uuid::new_v4().to_string(),
        mode,
        layout_style,
        font_preset,
        paper_size,
        watermark_text,
        title_page,
        blocks,
        beats: Vec::new(),
        custom_smart_type,
        script_direction: crate::model::ScriptDirection::Rtl,
        template_id: crate::model::default_template_id_for_layout(layout_style).to_string(),
        custom_template: None,
    })
}

fn apply_meta_attrs(
    e: &BytesStart<'_>,
    mode: &mut ScriptMode,
    layout_style: &mut LayoutStyle,
    font_preset: &mut String,
    paper_size: &mut PaperSize,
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
            scene_number: None,
            synopsis: None,
            color_tag: None,
            dual_columns: None,
            dir: None,
            spans: None,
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
                cast_list: None,
                notes: None,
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
                    dual_columns: None,
                    dir: None,
                    spans: None,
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
                            blk("dr2", ElementKind::Dialogue, "نمی‌توانم."),
                        ],
                    ))),
                    dir: None,
                    spans: None,
                },
            ],
            beats: vec![],
            custom_smart_type: vec![
                ("character".into(), "کافه‌چی".into()),
                ("location".into(), "کافه نادری".into()),
            ],
            script_direction: crate::model::ScriptDirection::Rtl,
            template_id: "iranian_classic_inline".into(),
            custom_template: None,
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
}
