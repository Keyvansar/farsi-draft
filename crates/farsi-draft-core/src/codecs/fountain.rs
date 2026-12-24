//! Bidirectional bilingual/Persian Fountain (`.fountain`) codec.

use uuid::Uuid;

use crate::codecs::CodecError;
use crate::model::{
    ElementKind, LayoutStyle, PaperSize, ScriptBlock, ScriptDocument, ScriptMode, TitlePage,
};
use crate::persian::contains_persian;

const MAX_IMPORT_BYTES: usize = 20 * 1024 * 1024;

fn is_standard_slugline(text: &str) -> bool {
    let trimmed = text.trim();
    let upper = trimmed.to_ascii_uppercase();
    trimmed.starts_with("داخلی.")
        || trimmed.starts_with("خارجی.")
        || trimmed.starts_with("داخلی/خارجی.")
        || trimmed.starts_with("سکانس")
        || trimmed.starts_with("صحنه")
        || upper.starts_with("INT.")
        || upper.starts_with("EXT.")
        || upper.starts_with("INT./EXT.")
        || upper.starts_with("INT/EXT.")
        || upper.starts_with("I/E.")
}

fn is_english_transition(line: &str) -> bool {
    let t = line.trim();
    (t == "FADE OUT." || t == "CUT TO BLACK." || t.ends_with("TO:"))
        && t.chars().any(|c| c.is_ascii_alphabetic())
        && t.chars()
            .filter(|c| c.is_ascii_alphabetic())
            .all(|c| c.is_ascii_uppercase())
}

fn is_english_character_cue(line: &str) -> bool {
    let t = line.trim();
    if t.is_empty() || t.len() > 60 {
        return false;
    }
    let clean = t.strip_suffix('^').unwrap_or(t).trim();
    let base = clean.split('(').next().unwrap_or(clean).trim();
    if base.is_empty() || contains_persian(base) {
        return false;
    }
    let letters: Vec<char> = base.chars().filter(|c| c.is_ascii_alphabetic()).collect();
    !letters.is_empty()
        && letters.iter().all(|c| c.is_ascii_uppercase())
        && !base.ends_with('.')
        && !base.ends_with(':')
}

fn format_dialogue_stack(blocks: &[ScriptBlock], dual_marker: bool) -> Vec<String> {
    let mut lines = Vec::new();
    let mut marked = false;
    for b in blocks {
        match b.kind {
            ElementKind::Character => {
                if dual_marker && !marked {
                    lines.push(format!("@{} ^", b.text));
                    marked = true;
                } else {
                    lines.push(format!("@{}", b.text));
                }
            }
            ElementKind::Parenthetical => {
                let p = b.text.trim();
                if p.starts_with('(') && p.ends_with(')') {
                    lines.push(p.to_string());
                } else {
                    lines.push(format!("({p})"));
                }
            }
            _ => lines.push(b.text.clone()),
        }
    }
    lines
}

pub fn export_fountain(doc: &ScriptDocument) -> String {
    let use_fa = contains_persian(&doc.title_page.title)
        || contains_persian(&doc.title_page.author)
        || doc.blocks.iter().any(|b| contains_persian(&b.text));

    let mut out = Vec::new();
    let mut header = Vec::new();

    if !doc.title_page.title.is_empty() {
        header.push(format!(
            "{}: {}",
            if use_fa { "عنوان" } else { "Title" },
            doc.title_page.title
        ));
    }
    if let Some(ref sub) = doc.title_page.subtitle {
        header.push(format!(
            "{}: {}",
            if use_fa { "زیرعنوان" } else { "Credit" },
            sub
        ));
    }
    if !doc.title_page.author.is_empty() {
        header.push(format!(
            "{}: {}",
            if use_fa { "نویسنده" } else { "Author" },
            doc.title_page.author
        ));
    }
    if let Some(ref tr) = doc.title_page.adaptor_or_translator {
        header.push(format!(
            "{}: {}",
            if use_fa { "مترجم" } else { "Source" },
            tr
        ));
    }
    if let Some(ref c) = doc.title_page.contact {
        header.push(format!(
            "{}: {}",
            if use_fa { "تماس" } else { "Contact" },
            c
        ));
    }
    if let Some(ref d) = doc.title_page.draft_date {
        header.push(format!(
            "{}: {}",
            if use_fa { "تاریخ" } else { "Draft date" },
            d
        ));
    }
    if let Some(ref cr) = doc.title_page.copyright_note {
        header.push(format!(
            "{}: {}",
            if use_fa { "حق نشر" } else { "Copyright" },
            cr
        ));
    }
    if doc.mode == ScriptMode::StagePlay {
        header.push(format!(
            "{}: {}",
            if use_fa { "قالب" } else { "Mode" },
            if use_fa { "نمایشنامه" } else { "stage_play" }
        ));
    }

    if !header.is_empty() {
        out.push(header.join("\n"));
    }

    let mut i = 0;
    while i < doc.blocks.len() {
        let block = &doc.blocks[i];
        match block.kind {
            ElementKind::ActHeading => {
                out.push(format!("# {}", block.text));
                i += 1;
            }
            ElementKind::SceneHeading => {
                let mut line = if is_standard_slugline(&block.text) {
                    block.text.clone()
                } else {
                    format!(".{}", block.text)
                };
                if let Some(ref num) = block.scene_number {
                    line.push_str(&format!(" #{num}#"));
                }
                if let Some(ref syn) = block.synopsis {
                    line.push_str(&format!("\n= {syn}"));
                }
                out.push(line);
                i += 1;
            }
            ElementKind::Character => {
                let mut group = vec![format!("@{}", block.text)];
                let mut j = i + 1;
                while j < doc.blocks.len()
                    && matches!(
                        doc.blocks[j].kind,
                        ElementKind::Parenthetical | ElementKind::Dialogue
                    )
                {
                    let next = &doc.blocks[j];
                    if next.kind == ElementKind::Parenthetical {
                        let p = next.text.trim();
                        if p.starts_with('(') && p.ends_with(')') {
                            group.push(p.to_string());
                        } else {
                            group.push(format!("({p})"));
                        }
                    } else {
                        group.push(next.text.clone());
                    }
                    j += 1;
                }
                out.push(group.join("\n"));
                i = j;
            }
            ElementKind::Parenthetical => {
                let p = block.text.trim();
                if p.starts_with('(') && p.ends_with(')') {
                    out.push(p.to_string());
                } else {
                    out.push(format!("({p})"));
                }
                i += 1;
            }
            ElementKind::Dialogue | ElementKind::Action => {
                out.push(block.text.clone());
                i += 1;
            }
            ElementKind::DualDialogue => {
                if let Some(ref cols) = block.dual_columns {
                    out.push(format_dialogue_stack(&cols.0, false).join("\n"));
                    out.push(format_dialogue_stack(&cols.1, true).join("\n"));
                }
                i += 1;
            }
            ElementKind::Transition => {
                out.push(format!("> {}", block.text));
                i += 1;
            }
            ElementKind::StageDirection => {
                out.push(format!("[[میزانسن: {}]]", block.text));
                i += 1;
            }
            ElementKind::Shot => {
                out.push(format!("[[نما: {}]]", block.text));
                i += 1;
            }
            ElementKind::GhostBeat => {
                out.push(format!("[[ضرباهنگ: {}]]", block.text));
                i += 1;
            }
        }
    }

    out.join("\n\n")
}

fn new_block(kind: ElementKind, text: String) -> ScriptBlock {
    ScriptBlock {
        id: Uuid::new_v4().to_string(),
        kind,
        text,
        ..Default::default()
    }
}

fn parse_scene_heading_and_number(raw: &str) -> (String, Option<String>) {
    let s = raw.trim();
    if let Some(without_end) = s.strip_suffix('#') {
        if let Some(idx) = without_end.rfind('#') {
            let text = without_end[..idx].trim().to_string();
            let num = without_end[idx + 1..].trim().to_string();
            if !num.is_empty() {
                return (text, Some(num));
            }
        }
    }
    (s.to_string(), None)
}

fn is_title_key(line: &str) -> Option<(&str, &str)> {
    let (key, val) = line.split_once(':')?;
    let k = key.trim();
    let v = val.trim();
    let lower = k.to_ascii_lowercase();
    let matched = matches!(
        k,
        "عنوان" | "زیرعنوان" | "نویسنده" | "مترجم" | "اقتباس" | "تماس" | "تاریخ" | "حق نشر" | "قالب"
    ) || matches!(
        lower.as_str(),
        "title"
            | "credit"
            | "subtitle"
            | "author"
            | "authors"
            | "source"
            | "adaptor"
            | "contact"
            | "draft date"
            | "copyright"
            | "mode"
    );
    if matched {
        Some((k, v))
    } else {
        None
    }
}

pub fn import_fountain(input: &str) -> Result<ScriptDocument, CodecError> {
    if input.len() > MAX_IMPORT_BYTES {
        return Err(CodecError::SecurityViolation(
            "Fountain payload exceeds 20 MB limit".into(),
        ));
    }
    let normalized = input.replace("\r\n", "\n").replace('\r', "\n");
    let raw_lines: Vec<&str> = normalized.lines().collect();

    let mut mode = ScriptMode::Screenplay;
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

    // Parse optional leading Title Page block.
    let mut idx = 0usize;
    let mut saw_title_kv = false;
    while idx < raw_lines.len() {
        let line = raw_lines[idx].trim();
        if line.is_empty() {
            if saw_title_kv {
                idx += 1;
            }
            break;
        }
        if let Some((key, val)) = is_title_key(line) {
            saw_title_kv = true;
            let lower = key.to_ascii_lowercase();
            match (key, lower.as_str()) {
                ("عنوان", _) | (_, "title") => title_page.title = val.to_string(),
                ("زیرعنوان", _) | (_, "credit" | "subtitle") => {
                    title_page.subtitle = Some(val.to_string())
                }
                ("نویسنده", _) | (_, "author" | "authors") => title_page.author = val.to_string(),
                ("مترجم" | "اقتباس", _) | (_, "source" | "adaptor") => {
                    title_page.adaptor_or_translator = Some(val.to_string())
                }
                ("تماس", _) | (_, "contact") => title_page.contact = Some(val.to_string()),
                ("تاریخ", _) | (_, "draft date") => title_page.draft_date = Some(val.to_string()),
                ("حق نشر", _) | (_, "copyright") => {
                    title_page.copyright_note = Some(val.to_string())
                }
                ("قالب", _) | (_, "mode") => {
                    if val == "نمایشنامه" || val.eq_ignore_ascii_case("stage_play") {
                        mode = ScriptMode::StagePlay;
                    }
                }
                _ => {}
            }
            idx += 1;
        } else {
            if saw_title_kv {
                break;
            }
            // First non-empty line isn't a title key; rewind to 0 and parse as body.
            idx = 0;
            break;
        }
    }

    let mut blocks: Vec<ScriptBlock> = Vec::new();
    let mut last_dialogue_start: Option<usize> = None;

    // Split remaining lines into blank-line-separated stanzas.
    while idx < raw_lines.len() {
        while idx < raw_lines.len() && raw_lines[idx].trim().is_empty() {
            idx += 1;
        }
        if idx >= raw_lines.len() {
            break;
        }

        let start = idx;
        while idx < raw_lines.len() && !raw_lines[idx].trim().is_empty() {
            idx += 1;
        }
        let stanza: Vec<&str> = raw_lines[start..idx].iter().map(|l| l.trim()).collect();
        if stanza.is_empty() {
            continue;
        }

        let first = stanza[0];

        // Act heading (# ...)
        if let Some(rest) = first.strip_prefix('#') {
            blocks.push(new_block(ElementKind::ActHeading, rest.trim().to_string()));
            last_dialogue_start = None;
            continue;
        }

        // Synopsis line attached to previous scene heading (= ...)
        if let Some(rest) = first.strip_prefix('=') {
            if let Some(last) = blocks.last_mut().filter(|b| b.kind == ElementKind::SceneHeading) {
                last.synopsis = Some(rest.trim().to_string());
            }
            continue;
        }

        // Transition (> ...) or English uppercase transition
        if let Some(rest) = first.strip_prefix('>') {
            if !rest.ends_with('<') {
                blocks.push(new_block(ElementKind::Transition, rest.trim().to_string()));
                last_dialogue_start = None;
                continue;
            }
        }
        if stanza.len() == 1 && is_english_transition(first) {
            blocks.push(new_block(ElementKind::Transition, first.to_string()));
            last_dialogue_start = None;
            continue;
        }

        // Stage direction / Shot marker notes
        if stanza.len() == 1 {
            if let Some(inner) = first
                .strip_prefix("[[")
                .and_then(|s| s.strip_suffix("]]"))
            {
                let trimmed = inner.trim();
                if let Some(sd) = trimmed.strip_prefix("میزانسن:") {
                    blocks.push(new_block(ElementKind::StageDirection, sd.trim().to_string()));
                    last_dialogue_start = None;
                    continue;
                }
                if let Some(sh) = trimmed.strip_prefix("نما:") {
                    blocks.push(new_block(ElementKind::Shot, sh.trim().to_string()));
                    last_dialogue_start = None;
                    continue;
                }
                if let Some(gb) = trimmed
                    .strip_prefix("ضرباهنگ:")
                    .or_else(|| trimmed.strip_prefix("Beat:"))
                    .or_else(|| trimmed.strip_prefix("beat:"))
                {
                    blocks.push(new_block(ElementKind::GhostBeat, gb.trim().to_string()));
                    last_dialogue_start = None;
                    continue;
                }
            }
        }

        // Scene heading (standard slugline or forced leading `.`)
        let forced_scene = first.starts_with('.') && !first.starts_with("..");
        if forced_scene || is_standard_slugline(first) {
            let raw_heading = if forced_scene { &first[1..] } else { first };
            let (heading_text, scene_number) = parse_scene_heading_and_number(raw_heading);
            let mut blk = new_block(ElementKind::SceneHeading, heading_text);
            blk.scene_number = scene_number;
            for extra in &stanza[1..] {
                if let Some(syn) = extra.strip_prefix('=') {
                    blk.synopsis = Some(syn.trim().to_string());
                } else {
                    blocks.push(blk);
                    blk = new_block(ElementKind::Action, (*extra).to_string());
                }
            }
            blocks.push(blk);
            last_dialogue_start = None;
            continue;
        }

        // Character + Dialogue stack (forced `@` or English uppercase cue with following line)
        let is_forced_char = first.starts_with('@');
        let is_eng_char = stanza.len() >= 2 && is_english_character_cue(first);
        if is_forced_char || is_eng_char {
            let raw_char = if is_forced_char { &first[1..] } else { first }.trim();
            let is_dual = raw_char.ends_with('^');
            let char_name = raw_char.strip_suffix('^').unwrap_or(raw_char).trim().to_string();

            let mut group = vec![new_block(ElementKind::Character, char_name)];
            let mut dialogue_buf = Vec::new();
            for line in &stanza[1..] {
                if line.starts_with('(') && line.ends_with(')') {
                    if !dialogue_buf.is_empty() {
                        group.push(new_block(ElementKind::Dialogue, dialogue_buf.join(" ")));
                        dialogue_buf.clear();
                    }
                    group.push(new_block(ElementKind::Parenthetical, (*line).to_string()));
                } else {
                    dialogue_buf.push(*line);
                }
            }
            if !dialogue_buf.is_empty() {
                group.push(new_block(ElementKind::Dialogue, dialogue_buf.join(" ")));
            }

            if is_dual {
                if let Some(prev_start) = last_dialogue_start.take() {
                    let prev_col = blocks.split_off(prev_start);
                    blocks.push(ScriptBlock {
                        id: Uuid::new_v4().to_string(),
                        kind: ElementKind::DualDialogue,
                        text: String::new(),
                        dual_columns: Some(Box::new((prev_col, group))),
                        ..Default::default()
                    });
                    continue;
                }
            }

            last_dialogue_start = Some(blocks.len());
            blocks.extend(group);
            continue;
        }

        // Default: Action paragraph
        let action_text = stanza.join("\n");
        blocks.push(new_block(ElementKind::Action, action_text));
        last_dialogue_start = None;
    }

    Ok(ScriptDocument {
        id: Uuid::new_v4().to_string(),
        mode,
        layout_style: LayoutStyle::FinalDraftRtlBlock,
        font_preset: "vazirmatn".into(),
        paper_size: PaperSize::A4,
        title_page,
        blocks,
        script_direction: crate::model::ScriptDirection::Rtl,
        template_id: "final_draft_rtl_block".into(),
        ..Default::default()
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn imports_bilingual_persian_fountain_with_dual_dialogue() {
        let script = "\
عنوان: کافه نادری
نویسنده: سارا مرادی
قالب: نمایشنامه

# پرده اول

داخلی. کافه نادری - شب #۱#
= آغاز دیدار

[[میزانسن: نور صحنه کم می‌شود.]]

@سارا
(با تردید)
باید همین الان برویم.

@رضا ^
صبر کن، هنوز زود است.

> برش به:
";
        let doc = import_fountain(script).expect("import persian fountain");
        assert_eq!(doc.mode, ScriptMode::StagePlay);
        assert_eq!(doc.title_page.title, "کافه نادری");
        assert_eq!(doc.title_page.author, "سارا مرادی");
        assert_eq!(doc.blocks[0].kind, ElementKind::ActHeading);
        assert_eq!(doc.blocks[1].kind, ElementKind::SceneHeading);
        assert_eq!(doc.blocks[1].text, "داخلی. کافه نادری - شب");
        assert_eq!(doc.blocks[1].scene_number.as_deref(), Some("۱"));
        assert_eq!(doc.blocks[1].synopsis.as_deref(), Some("آغاز دیدار"));
        assert_eq!(doc.blocks[2].kind, ElementKind::StageDirection);
        assert_eq!(doc.blocks[3].kind, ElementKind::DualDialogue);
        let cols = doc.blocks[3].dual_columns.as_ref().unwrap();
        assert_eq!(cols.0[0].text, "سارا");
        assert_eq!(cols.0[1].kind, ElementKind::Parenthetical);
        assert_eq!(cols.0[2].text, "باید همین الان برویم.");
        assert_eq!(cols.1[0].text, "رضا");
        assert_eq!(cols.1[1].text, "صبر کن، هنوز زود است.");
        assert_eq!(doc.blocks[4].kind, ElementKind::Transition);
        assert_eq!(doc.blocks[4].text, "برش به:");
    }

    #[test]
    fn imports_standard_english_fountain() {
        let script = "\
Title: Morning Coffee
Author: Jane Doe

INT. OFFICE - DAY

SARAH
(softly)
Hello.

CUT TO:
";
        let doc = import_fountain(script).expect("import english fountain");
        assert_eq!(doc.title_page.title, "Morning Coffee");
        assert_eq!(doc.blocks[0].kind, ElementKind::SceneHeading);
        assert_eq!(doc.blocks[1].kind, ElementKind::Character);
        assert_eq!(doc.blocks[1].text, "SARAH");
        assert_eq!(doc.blocks[2].kind, ElementKind::Parenthetical);
        assert_eq!(doc.blocks[3].kind, ElementKind::Dialogue);
        assert_eq!(doc.blocks[4].kind, ElementKind::Transition);
    }

    #[test]
    fn export_import_round_trip_preserves_structure() {
        let doc = ScriptDocument {
            id: "f1".into(),
            mode: ScriptMode::StagePlay,
            layout_style: LayoutStyle::FinalDraftRtlBlock,
            font_preset: "vazirmatn".into(),
            paper_size: PaperSize::A4,
            title_page: TitlePage {
                title: "سفر شب".into(),
                subtitle: Some("نمایشنامه".into()),
                author: "رضا کریمی".into(),
                adaptor_or_translator: Some("سارا مرادی".into()),
                contact: Some("a@b.ir".into()),
                draft_date: Some("۱۴۰۵/۱۰/۰۱".into()),
                copyright_note: Some("© ۱۴۰۵".into()),
                ..Default::default()
            },
            blocks: vec![
                new_block(ElementKind::ActHeading, "پرده دوم".into()),
                ScriptBlock {
                    id: "s1".into(),
                    kind: ElementKind::SceneHeading,
                    text: "خارجی. خیابان ولیعصر - شب".into(),
                    scene_number: Some("۲".into()),
                    synopsis: Some("تعقیب".into()),
                    ..Default::default()
                },
                new_block(ElementKind::GhostBeat, "ریتم سریع‌تر شود".into()),
                new_block(ElementKind::Shot, "نمای باز خیابان".into()),
                new_block(ElementKind::Action, "باران می‌بارد.".into()),
                new_block(ElementKind::Character, "سارا".into()),
                new_block(ElementKind::Dialogue, "بیا زیر چتر.".into()),
                new_block(ElementKind::Transition, "محو در سیاهی.".into()),
            ],
            script_direction: crate::model::ScriptDirection::Rtl,
            template_id: "final_draft_rtl_block".into(),
            ..Default::default()
        };

        let exported = export_fountain(&doc);
        let imported = import_fountain(&exported).expect("re-import");
        assert_eq!(imported.title_page, doc.title_page);
        assert_eq!(imported.mode, doc.mode);
        assert_eq!(imported.blocks.len(), doc.blocks.len());
        for (a, b) in imported.blocks.iter().zip(doc.blocks.iter()) {
            assert_eq!(a.kind, b.kind);
            assert_eq!(a.text, b.text);
            assert_eq!(a.scene_number, b.scene_number);
            assert_eq!(a.synopsis, b.synopsis);
        }
    }

    #[test]
    fn rejects_fountain_over_20_mib() {
        let oversized = "a".repeat(MAX_IMPORT_BYTES + 1);
        assert!(matches!(
            import_fountain(&oversized),
            Err(CodecError::SecurityViolation(_))
        ));
    }
}
