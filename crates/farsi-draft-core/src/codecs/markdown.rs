//! Bidirectional Markdown (`.md`) codec with YAML frontmatter and 2-column Dual Dialogue tables.

use uuid::Uuid;

use crate::codecs::CodecError;
use crate::model::{
    ElementKind, LayoutStyle, PaperSize, ScriptBlock, ScriptDocument, ScriptMode, TitlePage,
};

const MAX_IMPORT_BYTES: usize = 20 * 1024 * 1024;

fn yaml_quote(s: &str) -> String {
    serde_json::to_string(s).unwrap_or_else(|_| "\"\"".to_string())
}

fn yaml_unquote(s: &str) -> String {
    let t = s.trim();
    if t.len() >= 2 && t.starts_with('"') && t.ends_with('"') {
        serde_json::from_str::<String>(t).unwrap_or_else(|_| t[1..t.len() - 1].to_string())
    } else {
        t.to_string()
    }
}

fn escape_cell(s: &str) -> String {
    s.replace('|', "\\|").replace('\n', "<br>")
}

fn split_md_row(line: &str) -> Option<Vec<String>> {
    let trimmed = line.trim();
    if trimmed.len() < 2 || !trimmed.starts_with('|') || !trimmed.ends_with('|') {
        return None;
    }
    let inner = &trimmed[1..trimmed.len() - 1];
    let mut cells = Vec::new();
    let mut current = String::new();
    let mut escaped = false;
    for ch in inner.chars() {
        if escaped {
            current.push(ch);
            escaped = false;
        } else if ch == '\\' {
            escaped = true;
        } else if ch == '|' {
            cells.push(current.trim().to_string());
            current.clear();
        } else {
            current.push(ch);
        }
    }
    cells.push(current.trim().to_string());
    Some(cells)
}

fn serialize_dual_col(blocks: &[ScriptBlock]) -> String {
    blocks
        .iter()
        .map(|b| match b.kind {
            ElementKind::Character => format!("**{}**", escape_cell(&b.text)),
            ElementKind::Parenthetical => {
                let p = b.text.trim();
                if p.starts_with('(') && p.ends_with(')') {
                    escape_cell(p)
                } else {
                    escape_cell(&format!("({p})"))
                }
            }
            _ => escape_cell(&b.text),
        })
        .collect::<Vec<_>>()
        .join("<br>")
}

fn parse_dual_col(cell: &str) -> Vec<ScriptBlock> {
    if cell.trim().is_empty() {
        return Vec::new();
    }
    cell.split("<br>")
        .filter_map(|raw| {
            let line = raw.trim();
            if line.is_empty() {
                return None;
            }
            if let Some(name) = line.strip_prefix("**").and_then(|s| s.strip_suffix("**")) {
                Some(new_block(ElementKind::Character, name.to_string()))
            } else if line.starts_with('(') && line.ends_with(')') {
                Some(new_block(ElementKind::Parenthetical, line.to_string()))
            } else {
                Some(new_block(ElementKind::Dialogue, line.to_string()))
            }
        })
        .collect()
}

fn new_block(kind: ElementKind, text: String) -> ScriptBlock {
    ScriptBlock {
        id: Uuid::new_v4().to_string(),
        kind,
        text,
        scene_number: None,
        synopsis: None,
        color_tag: None,
        dual_columns: None,
        dir: None,
        spans: None,
    }
}

pub fn export_markdown(doc: &ScriptDocument) -> String {
    let mut fm = vec![
        "---".to_string(),
        format!("title: {}", yaml_quote(&doc.title_page.title)),
    ];
    if let Some(ref v) = doc.title_page.subtitle {
        fm.push(format!("subtitle: {}", yaml_quote(v)));
    }
    fm.push(format!("author: {}", yaml_quote(&doc.title_page.author)));
    if let Some(ref v) = doc.title_page.adaptor_or_translator {
        fm.push(format!("adaptor_or_translator: {}", yaml_quote(v)));
    }
    if let Some(ref v) = doc.title_page.contact {
        fm.push(format!("contact: {}", yaml_quote(v)));
    }
    if let Some(ref v) = doc.title_page.draft_date {
        fm.push(format!("draft_date: {}", yaml_quote(v)));
    }
    if let Some(ref v) = doc.title_page.copyright_note {
        fm.push(format!("copyright_note: {}", yaml_quote(v)));
    }
    fm.push(format!(
        "mode: {}",
        yaml_quote(match doc.mode {
            ScriptMode::Screenplay => "screenplay",
            ScriptMode::StagePlay => "stage_play",
        })
    ));
    fm.push(format!(
        "layout_style: {}",
        yaml_quote(match doc.layout_style {
            LayoutStyle::FinalDraftRtlBlock => "final_draft_rtl_block",
            LayoutStyle::IranianClassicInline => "iranian_classic_inline",
        })
    ));
    fm.push(format!("font_preset: {}", yaml_quote(&doc.font_preset)));
    fm.push(format!(
        "paper_size: {}",
        yaml_quote(match doc.paper_size {
            PaperSize::A4 => "a4",
            PaperSize::Letter => "letter",
        })
    ));
    fm.push("---".to_string());

    let mut sections = vec![fm.join("\n")];

    for block in &doc.blocks {
        let s = match block.kind {
            ElementKind::ActHeading => format!("# {}", block.text),
            ElementKind::SceneHeading => {
                let mut line = format!("## {}", block.text);
                if let Some(ref num) = block.scene_number {
                    line.push_str(&format!(" {{#{num}}}"));
                }
                if let Some(ref syn) = block.synopsis {
                    line.push_str(&format!("\n<!-- synopsis: {syn} -->"));
                }
                line
            }
            ElementKind::Shot => format!("### {}", block.text),
            ElementKind::Character => format!("**{}**", block.text),
            ElementKind::Parenthetical => {
                let p = block.text.trim();
                if p.starts_with('(') && p.ends_with(')') {
                    format!("> {p}")
                } else {
                    format!("> ({p})")
                }
            }
            ElementKind::StageDirection => format!("> [میزانسن] {}", block.text),
            ElementKind::Transition => format!("> *{}*", block.text),
            ElementKind::Dialogue | ElementKind::Action => block.text.clone(),
            ElementKind::DualDialogue => {
                let empty: (Vec<ScriptBlock>, Vec<ScriptBlock>) = (Vec::new(), Vec::new());
                let (c0, c1) = block.dual_columns.as_deref().unwrap_or(&empty);
                format!(
                    "| ستون ۱ | ستون ۲ |\n| --- | --- |\n| {} | {} |",
                    serialize_dual_col(c0),
                    serialize_dual_col(c1)
                )
            }
        };
        sections.push(s);
    }

    sections.join("\n\n")
}

pub fn import_markdown(input: &str) -> Result<ScriptDocument, CodecError> {
    if input.len() > MAX_IMPORT_BYTES {
        return Err(CodecError::SecurityViolation(
            "Markdown payload exceeds 20 MB limit".into(),
        ));
    }
    let normalized = input.replace("\r\n", "\n").replace('\r', "\n");
    let mut mode = ScriptMode::Screenplay;
    let mut layout_style = LayoutStyle::FinalDraftRtlBlock;
    let mut font_preset = "vazirmatn".to_string();
    let mut paper_size = PaperSize::A4;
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

    let body = if let Some(after_open) = normalized.strip_prefix("---\n") {
        if let Some(end_idx) = after_open.find("\n---") {
            let fm = &after_open[..end_idx];
            for line in fm.lines() {
                if let Some((k, v)) = line.split_once(':') {
                    let val = yaml_unquote(v);
                    match k.trim() {
                        "title" => title_page.title = val,
                        "subtitle" => title_page.subtitle = Some(val),
                        "author" => title_page.author = val,
                        "adaptor_or_translator" => title_page.adaptor_or_translator = Some(val),
                        "contact" => title_page.contact = Some(val),
                        "draft_date" => title_page.draft_date = Some(val),
                        "copyright_note" => title_page.copyright_note = Some(val),
                        "mode" => {
                            mode = if val == "stage_play" {
                                ScriptMode::StagePlay
                            } else {
                                ScriptMode::Screenplay
                            };
                        }
                        "layout_style" => {
                            layout_style = if val == "iranian_classic_inline" {
                                LayoutStyle::IranianClassicInline
                            } else {
                                LayoutStyle::FinalDraftRtlBlock
                            };
                        }
                        "font_preset" => font_preset = val,
                        "paper_size" => {
                            paper_size = if val == "letter" {
                                PaperSize::Letter
                            } else {
                                PaperSize::A4
                            };
                        }
                        _ => {}
                    }
                }
            }
            let rest = &after_open[end_idx + 4..];
            rest.strip_prefix('\n').unwrap_or(rest)
        } else {
            normalized.as_str()
        }
    } else {
        normalized.as_str()
    };

    let lines: Vec<&str> = body.lines().collect();
    let mut blocks: Vec<ScriptBlock> = Vec::new();
    let mut expect_dialogue = false;
    let mut i = 0;

    while i < lines.len() {
        while i < lines.len() && lines[i].trim().is_empty() {
            i += 1;
        }
        if i >= lines.len() {
            break;
        }

        let start = i;
        while i < lines.len() && !lines[i].trim().is_empty() {
            i += 1;
        }
        let stanza: Vec<&str> = lines[start..i].iter().map(|l| l.trim()).collect();
        let first = stanza[0];

        // Dual dialogue 2-column Markdown table
        if stanza.len() >= 3 && first.starts_with('|') {
            if let Some(cells) = split_md_row(stanza[2]) {
                if cells.len() >= 2 {
                    blocks.push(ScriptBlock {
                        id: Uuid::new_v4().to_string(),
                        kind: ElementKind::DualDialogue,
                        text: String::new(),
                        scene_number: None,
                        synopsis: None,
                        color_tag: None,
                        dual_columns: Some(Box::new((
                            parse_dual_col(&cells[0]),
                            parse_dual_col(&cells[1]),
                        ))),
                        dir: None,
                        spans: None,
                    });
                    expect_dialogue = false;
                    continue;
                }
            }
        }

        if let Some(rest) = first.strip_prefix("### ") {
            blocks.push(new_block(ElementKind::Shot, rest.trim().to_string()));
            expect_dialogue = false;
            continue;
        }

        if let Some(rest) = first.strip_prefix("## ") {
            let mut text = rest.trim().to_string();
            let mut scene_number = None;
            if let Some(idx) = text.rfind(" {#") {
                if text.ends_with('}') {
                    let num = text[idx + 3..text.len() - 1].trim().to_string();
                    text.truncate(idx);
                    if !num.is_empty() {
                        scene_number = Some(num);
                    }
                }
            }
            let mut synopsis = None;
            if stanza.len() >= 2 {
                if let Some(syn) = stanza[1]
                    .strip_prefix("<!-- synopsis:")
                    .and_then(|s| s.strip_suffix("-->"))
                {
                    synopsis = Some(syn.trim().to_string());
                }
            }
            let mut blk = new_block(ElementKind::SceneHeading, text.trim().to_string());
            blk.scene_number = scene_number;
            blk.synopsis = synopsis;
            blocks.push(blk);
            expect_dialogue = false;
            continue;
        }

        if let Some(rest) = first.strip_prefix("# ") {
            blocks.push(new_block(ElementKind::ActHeading, rest.trim().to_string()));
            expect_dialogue = false;
            continue;
        }

        if let Some(name) = first.strip_prefix("**").and_then(|s| s.strip_suffix("**")) {
            blocks.push(new_block(ElementKind::Character, name.to_string()));
            expect_dialogue = true;
            continue;
        }

        if let Some(quoted) = first.strip_prefix("> ") {
            let q = quoted.trim();
            if let Some(sd) = q.strip_prefix("[میزانسن]") {
                blocks.push(new_block(ElementKind::StageDirection, sd.trim().to_string()));
                expect_dialogue = false;
            } else if let Some(tr) = q.strip_prefix('*').and_then(|s| s.strip_suffix('*')) {
                blocks.push(new_block(ElementKind::Transition, tr.to_string()));
                expect_dialogue = false;
            } else if q.starts_with('(') && q.ends_with(')') {
                blocks.push(new_block(ElementKind::Parenthetical, q.to_string()));
                expect_dialogue = true;
            } else {
                blocks.push(new_block(ElementKind::StageDirection, q.to_string()));
                expect_dialogue = false;
            }
            continue;
        }

        let joined = stanza.join("\n");
        let kind = if expect_dialogue {
            expect_dialogue = false;
            ElementKind::Dialogue
        } else {
            ElementKind::Action
        };
        blocks.push(new_block(kind, joined));
    }

    Ok(ScriptDocument {
        id: Uuid::new_v4().to_string(),
        mode,
        layout_style,
        font_preset,
        paper_size,
        watermark_text: None,
        title_page,
        blocks,
        beats: Vec::new(),
        custom_smart_type: Vec::new(),
        script_direction: crate::model::ScriptDirection::Rtl,
        template_id: crate::model::default_template_id_for_layout(layout_style).to_string(),
        custom_template: None,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn markdown_export_and_import_round_trip() {
        let doc = ScriptDocument {
            id: "md-1".into(),
            mode: ScriptMode::StagePlay,
            layout_style: LayoutStyle::IranianClassicInline,
            font_preset: "parastoo".into(),
            paper_size: PaperSize::Letter,
            watermark_text: None,
            title_page: TitlePage {
                title: "شب «کافه نادری»".into(),
                subtitle: Some("دو پرده".into()),
                author: "سارا مرادی".into(),
                adaptor_or_translator: Some("علی رضایی".into()),
                contact: Some("a@b.ir".into()),
                draft_date: Some("۱۴۰۵/۱۰/۰۱".into()),
                copyright_note: Some("© ۱۴۰۵".into()),
                cast_list: None,
                notes: None,
            },
            blocks: vec![
                new_block(ElementKind::ActHeading, "پرده اول".into()),
                ScriptBlock {
                    id: "s1".into(),
                    kind: ElementKind::SceneHeading,
                    text: "داخلی. کافه نادری - شب".into(),
                    scene_number: Some("۱".into()),
                    synopsis: Some("آغاز دیدار".into()),
                    color_tag: None,
                    dual_columns: None,
                    dir: None,
                    spans: None,
                },
                new_block(ElementKind::Shot, "نمای نزدیک در".into()),
                new_block(ElementKind::Action, "نور آرام می‌تابد.".into()),
                new_block(ElementKind::Character, "سارا".into()),
                new_block(ElementKind::Parenthetical, "(با تردید)".into()),
                new_block(ElementKind::Dialogue, "باید برویم.".into()),
                new_block(ElementKind::StageDirection, "سارا می‌ایستد.".into()),
                new_block(ElementKind::Transition, "برش به:".into()),
                ScriptBlock {
                    id: "d1".into(),
                    kind: ElementKind::DualDialogue,
                    text: String::new(),
                    scene_number: None,
                    synopsis: None,
                    color_tag: None,
                    dual_columns: Some(Box::new((
                        vec![
                            new_block(ElementKind::Character, "سارا".into()),
                            new_block(ElementKind::Dialogue, "بیا | الان.".into()),
                        ],
                        vec![
                            new_block(ElementKind::Character, "رضا".into()),
                            new_block(ElementKind::Dialogue, "صبر کن.".into()),
                        ],
                    ))),
                    dir: None,
                    spans: None,
                },
            ],
            beats: vec![],
            custom_smart_type: vec![],
            script_direction: crate::model::ScriptDirection::Rtl,
            template_id: "iranian_classic_inline".into(),
            custom_template: None,
        };

        let md = export_markdown(&doc);
        assert!(md.starts_with("---\n"));
        assert!(md.contains("## داخلی. کافه نادری - شب {#۱}"));
        assert!(md.contains("**سارا**"));
        assert!(md.contains("| ستون ۱ | ستون ۲ |"));

        let parsed = import_markdown(&md).expect("import markdown");
        assert_eq!(parsed.mode, doc.mode);
        assert_eq!(parsed.layout_style, doc.layout_style);
        assert_eq!(parsed.font_preset, doc.font_preset);
        assert_eq!(parsed.paper_size, doc.paper_size);
        assert_eq!(parsed.title_page, doc.title_page);
        assert_eq!(parsed.blocks.len(), doc.blocks.len());
        for (a, b) in parsed.blocks.iter().zip(doc.blocks.iter()) {
            assert_eq!(a.kind, b.kind);
            assert_eq!(a.text, b.text);
            assert_eq!(a.scene_number, b.scene_number);
            assert_eq!(a.synopsis, b.synopsis);
            if a.kind == ElementKind::DualDialogue {
                let ca = a.dual_columns.as_ref().unwrap();
                let cb = b.dual_columns.as_ref().unwrap();
                assert_eq!(ca.0[1].text, cb.0[1].text);
                assert_eq!(ca.1[1].text, cb.1[1].text);
            }
        }
    }

    #[test]
    fn single_quote_frontmatter_and_single_pipe_row_do_not_panic() {
        let md = "---\ntitle: \"\n---\n\n| ستون ۱ | ستون ۲ |\n| --- | --- |\n|\n\n|";
        let parsed = import_markdown(md).expect("malformed single quote/pipe must not panic");
        assert_eq!(parsed.title_page.title, "\"");
        assert_eq!(split_md_row("|"), None);
        assert_eq!(yaml_unquote("\""), "\"");
    }

    #[test]
    fn rejects_markdown_over_20_mib() {
        let oversized = "a".repeat(MAX_IMPORT_BYTES + 1);
        assert!(matches!(
            import_markdown(&oversized),
            Err(CodecError::SecurityViolation(_))
        ));
    }
}
