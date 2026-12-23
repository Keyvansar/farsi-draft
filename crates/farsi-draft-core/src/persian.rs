//! Persian Unicode hygiene, digit localization, and morphological space-boundary Auto-ZWNJ engine.

use serde::{Deserialize, Serialize};

use crate::model::{ScriptBlock, ScriptDocument};

const ZWNJ: char = '\u{200C}';

const MI_EXCLUDED_NEXT: &[&str] = &[
    "و", "ناب", "کهن", "سرخ", "در", "از", "به", "با", "که", "یا", "است", "بود", "تا", "بر",
    "را", "این", "آن",
];

const HA_SUFFIXES: &[&str] = &[
    "ها",
    "های",
    "هایی",
    "هایم",
    "هایت",
    "هایش",
    "هایمان",
    "هایتان",
    "هایشان",
];

const HA_EXCLUDED_PREV: &[&str] = &["در", "از", "به", "با", "تا", "و", "یا", "که", "بر", "را"];

const TAR_SUFFIXES: &[&str] = &["تر", "ترین", "تری", "ترند", "ترم"];

const TAR_EXCLUDED_PREV: &[&str] = &["به", "که", "مه", "کم", "بیش"];

const HEH_EY_SUFFIXES: &[&str] = &["ای", "ام", "ات", "اش", "ایم", "اید", "اند"];

const HEH_EY_EXCLUDED_PREV: &[&str] = &["به", "که", "نه", "ده", "مه", "چه", "سه", "ته"];

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct ZwnjSuggestion {
    /// Start Unicode scalar (`char`) offset in `text_before_cursor`.
    pub start_char: usize,
    /// End Unicode scalar (`char`) offset (exclusive) in `text_before_cursor`.
    pub end_char: usize,
    pub replacement: String,
    pub rule: &'static str, // "mi_prefix" | "ha_plural" | "tar_comparative" | "heh_ey"
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct HygieneReport {
    pub yeh_kaf_normalized: usize,
    pub guillemets_converted: usize,
    pub zwnj_inserted: usize,
    pub duplicate_zwnj_collapsed: usize,
}

#[inline]
fn is_persian_char(c: char) -> bool {
    matches!(c, '\u{0600}'..='\u{06FF}' | '\u{200C}')
}

#[inline]
pub fn contains_persian(input: &str) -> bool {
    input.chars().any(is_persian_char)
}

#[inline]
fn persian_letter_count(s: &str) -> usize {
    s.chars().filter(|&c| is_persian_char(c) && c != ZWNJ).count()
}

fn normalize_with_report(input: &str, report: &mut HygieneReport) -> String {
    // Pass 1: Arabic yeh/kaf -> Persian, collapse duplicate ZWNJ.
    let mut pass1 = String::with_capacity(input.len());
    let mut prev_zwnj = false;
    for ch in input.chars() {
        let mapped = match ch {
            '\u{064A}' | '\u{0649}' => {
                report.yeh_kaf_normalized += 1;
                '\u{06CC}' // ی
            }
            '\u{0643}' => {
                report.yeh_kaf_normalized += 1;
                '\u{06A9}' // ک
            }
            other => other,
        };
        if mapped == ZWNJ {
            if prev_zwnj {
                report.duplicate_zwnj_collapsed += 1;
                continue;
            }
            prev_zwnj = true;
        } else {
            prev_zwnj = false;
        }
        pass1.push(mapped);
    }

    // Pass 2: Pair ASCII double quotes around Persian spans into «...».
    let chars: Vec<char> = pass1.chars().collect();
    let mut out = String::with_capacity(pass1.len());
    let mut i = 0;
    while i < chars.len() {
        if chars[i] == '"' {
            if let Some(rel_end) = chars[i + 1..].iter().position(|&c| c == '"') {
                let end = i + 1 + rel_end;
                let inner: String = chars[i + 1..end].iter().collect();
                if contains_persian(&inner) {
                    out.push('«');
                    out.push_str(&inner);
                    out.push('»');
                    report.guillemets_converted += 1;
                } else {
                    out.push('"');
                    out.push_str(&inner);
                    out.push('"');
                }
                i = end + 1;
                continue;
            }
        }
        out.push(chars[i]);
        i += 1;
    }
    out
}

pub fn normalize_persian_text(input: &str) -> String {
    let mut report = HygieneReport::default();
    normalize_with_report(input, &mut report)
}

fn match_zwnj_rule(prev: &str, curr: &str) -> Option<&'static str> {
    if prev.is_empty() || curr.is_empty() || !contains_persian(prev) || !contains_persian(curr) {
        return None;
    }
    if prev.ends_with(ZWNJ) || curr.starts_with(ZWNJ) {
        return None;
    }
    let prev_len = persian_letter_count(prev);
    let curr_len = persian_letter_count(curr);

    // 1. می / نمی verb prefix
    if (prev == "می" || prev == "نمی") && curr_len >= 2 && !MI_EXCLUDED_NEXT.contains(&curr) {
        return Some("mi_prefix");
    }
    // 2. ـها plural suffixes
    if HA_SUFFIXES.contains(&curr) && prev_len >= 2 && !HA_EXCLUDED_PREV.contains(&prev) {
        return Some("ha_plural");
    }
    // 3. ـتر / ـترین comparative suffixes
    if TAR_SUFFIXES.contains(&curr) && prev_len >= 2 && !TAR_EXCLUDED_PREV.contains(&prev) {
        return Some("tar_comparative");
    }
    // 4. silent-heh + enclitic (خانه ای -> خانه‌ای)
    if prev.ends_with('ه')
        && prev_len >= 2
        && !HEH_EY_EXCLUDED_PREV.contains(&prev)
        && HEH_EY_SUFFIXES.contains(&curr)
    {
        return Some("heh_ey");
    }
    None
}

pub fn apply_space_boundary_zwnj(text_before_cursor: &str) -> Option<ZwnjSuggestion> {
    if !text_before_cursor.ends_with(' ') {
        return None;
    }
    let without_trailing = &text_before_cursor[..text_before_cursor.len() - 1];
    let trimmed = without_trailing.trim_end_matches(|c: char| !c.is_alphanumeric() && !is_persian_char(c));
    if trimmed.is_empty() || trimmed.len() != without_trailing.len() {
        return None;
    }

    let mut parts = trimmed.rsplitn(2, ' ');
    let curr = parts.next()?;
    let before_curr = parts.next()?;
    let prev = before_curr.rsplit(' ').next()?;
    if prev.is_empty() || curr.is_empty() {
        return None;
    }

    let norm_prev = normalize_persian_text(prev);
    let norm_curr = normalize_persian_text(curr);
    let rule = match_zwnj_rule(&norm_prev, &norm_curr)?;

    let end_char = without_trailing.chars().count();
    let span_chars = prev.chars().count() + 1 + curr.chars().count();
    let start_char = end_char.saturating_sub(span_chars);

    let mut replacement = String::with_capacity(norm_prev.len() + norm_curr.len() + ZWNJ.len_utf8());
    replacement.push_str(&norm_prev);
    replacement.push(ZWNJ);
    replacement.push_str(&norm_curr);

    Some(ZwnjSuggestion {
        start_char,
        end_char,
        replacement,
        rule,
    })
}

pub fn to_persian_digits(input: &str) -> String {
    let mut out = String::with_capacity(input.len());
    for ch in input.chars() {
        let mapped = match ch {
            '0'..='9' => char::from_u32(0x06F0 + (ch as u32 - '0' as u32)).unwrap_or(ch),
            '\u{0660}'..='\u{0669}' => {
                char::from_u32(0x06F0 + (ch as u32 - 0x0660)).unwrap_or(ch)
            }
            other => other,
        };
        out.push(mapped);
    }
    out
}

pub fn parse_localized_number(input: &str) -> Option<usize> {
    let mut digits = String::new();
    for ch in input.chars() {
        match ch {
            '0'..='9' => digits.push(ch),
            '\u{06F0}'..='\u{06F9}' => {
                digits.push(char::from_u32('0' as u32 + (ch as u32 - 0x06F0))?);
            }
            '\u{0660}'..='\u{0669}' => {
                digits.push(char::from_u32('0' as u32 + (ch as u32 - 0x0660))?);
            }
            ',' | '\u{066C}' | '_' | ' ' | '\t' | '\n' | '\r' | '\u{00A0}' => {}
            _ => return None,
        }
    }
    if digits.is_empty() {
        None
    } else {
        digits.parse::<usize>().ok()
    }
}

fn clean_text_field(text: &mut String, report: &mut HygieneReport) {
    let normalized = normalize_with_report(text, report);
    let tokens: Vec<&str> = normalized.split(' ').collect();
    if tokens.len() < 2 {
        *text = normalized;
        return;
    }

    let mut out = String::with_capacity(normalized.len());
    let mut i = 0;
    while i < tokens.len() {
        if i + 1 < tokens.len() && match_zwnj_rule(tokens[i], tokens[i + 1]).is_some() {
            out.push_str(tokens[i]);
            out.push(ZWNJ);
            out.push_str(tokens[i + 1]);
            report.zwnj_inserted += 1;
            i += 2;
        } else {
            out.push_str(tokens[i]);
            i += 1;
        }
        if i < tokens.len() {
            out.push(' ');
        }
    }
    *text = out;
}

fn clean_block(block: &mut ScriptBlock, report: &mut HygieneReport) {
    clean_text_field(&mut block.text, report);
    if let Some(ref mut syn) = block.synopsis {
        clean_text_field(syn, report);
    }
    if let Some(ref mut cols) = block.dual_columns {
        for b in &mut cols.0 {
            clean_block(b, report);
        }
        for b in &mut cols.1 {
            clean_block(b, report);
        }
    }
}

pub fn clean_document_hygiene(doc: &mut ScriptDocument) -> HygieneReport {
    let mut report = HygieneReport::default();
    clean_text_field(&mut doc.title_page.title, &mut report);
    if let Some(ref mut sub) = doc.title_page.subtitle {
        clean_text_field(sub, &mut report);
    }
    clean_text_field(&mut doc.title_page.author, &mut report);
    if let Some(ref mut ad) = doc.title_page.adaptor_or_translator {
        clean_text_field(ad, &mut report);
    }
    for block in &mut doc.blocks {
        clean_block(block, &mut report);
    }
    for beat in &mut doc.beats {
        clean_text_field(&mut beat.title, &mut report);
        clean_text_field(&mut beat.body, &mut report);
    }
    report
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::model::{ElementKind, LayoutStyle, PaperSize, ScriptBlock, ScriptMode, TitlePage};

    #[test]
    fn normalizes_arabic_yeh_kaf_and_duplicate_zwnj() {
        let input = "كتابِ سارا و يادگار\u{200C}\u{200C}های او در آغوشِ مصطفى";
        let got = normalize_persian_text(input);
        assert!(!got.contains('\u{064A}'));
        assert!(!got.contains('\u{0649}'));
        assert!(!got.contains('\u{0643}'));
        assert!(!got.contains("\u{200C}\u{200C}"));
        assert!(got.contains("کتاب"));
        assert!(got.contains("یادگار\u{200C}های"));
        assert!(got.contains("مصطفی"));
    }

    #[test]
    fn converts_persian_quotes_to_guillemets_and_preserves_latin() {
        assert_eq!(normalize_persian_text("گفت \"سلام دنیا\""), "گفت «سلام دنیا»");
        assert_eq!(
            normalize_persian_text("He said \"hello world\""),
            "He said \"hello world\""
        );
    }

    #[test]
    fn space_boundary_zwnj_rules_and_char_offsets() {
        let s1 = apply_space_boundary_zwnj("من می روم ").expect("mi_prefix");
        assert_eq!(s1.rule, "mi_prefix");
        assert_eq!(s1.replacement, "می\u{200C}روم");
        assert_eq!(s1.start_char, 3);
        assert_eq!(s1.end_char, 9);

        let s2 = apply_space_boundary_zwnj("نمی توانم ").expect("mi_prefix neg");
        assert_eq!(s2.rule, "mi_prefix");
        assert_eq!(s2.replacement, "نمی\u{200C}توانم");

        let s3 = apply_space_boundary_zwnj("کتاب ها ").expect("ha_plural");
        assert_eq!(s3.rule, "ha_plural");
        assert_eq!(s3.replacement, "کتاب\u{200C}ها");

        let s4 = apply_space_boundary_zwnj("بزرگ تر ").expect("tar_comparative");
        assert_eq!(s4.rule, "tar_comparative");
        assert_eq!(s4.replacement, "بزرگ\u{200C}تر");

        let s5 = apply_space_boundary_zwnj("خانه ای ").expect("heh_ey");
        assert_eq!(s5.rule, "heh_ey");
        assert_eq!(s5.replacement, "خانه\u{200C}ای");
    }

    #[test]
    fn space_boundary_zwnj_respects_exception_lexicon_and_boundaries() {
        assert_eq!(apply_space_boundary_zwnj("می روم"), None);
        assert_eq!(apply_space_boundary_zwnj("می ناب "), None);
        assert_eq!(apply_space_boundary_zwnj("به ترین "), None);
        assert_eq!(apply_space_boundary_zwnj("بهترین "), None);
        assert_eq!(apply_space_boundary_zwnj("کهتر "), None);
        assert_eq!(apply_space_boundary_zwnj("در ها "), None);
        assert_eq!(apply_space_boundary_zwnj("به ای "), None);
        assert_eq!(apply_space_boundary_zwnj("go home "), None);
    }

    #[test]
    fn digit_conversion_and_postel_parsing() {
        assert_eq!(to_persian_digits("صفحه 12 از ٠٩"), "صفحه ۱۲ از ۰۹");
        assert_eq!(parse_localized_number("۱٬۲۳۴"), Some(1234));
        assert_eq!(parse_localized_number(" 1,234 "), Some(1234));
        assert_eq!(parse_localized_number("٤٢"), Some(42));
        assert_eq!(parse_localized_number("abc"), None);
    }

    #[test]
    fn clean_document_hygiene_updates_blocks_and_dual_columns() {
        let mut doc = ScriptDocument {
            id: "d".into(),
            mode: ScriptMode::Screenplay,
            layout_style: LayoutStyle::FinalDraftRtlBlock,
            font_preset: "vazirmatn".into(),
            paper_size: PaperSize::A4,
            watermark_text: None,
            title_page: TitlePage {
                title: "كتاب \"شب\"".into(),
                subtitle: None,
                author: "سارا".into(),
                adaptor_or_translator: None,
                contact: None,
                draft_date: None,
                copyright_note: None,
                cast_list: None,
                notes: None,
            },
            blocks: vec![ScriptBlock {
                id: "1".into(),
                kind: ElementKind::DualDialogue,
                text: String::new(),
                scene_number: None,
                synopsis: None,
                color_tag: None,
                dual_columns: Some(Box::new((
                    vec![ScriptBlock {
                        id: "1l".into(),
                        kind: ElementKind::Dialogue,
                        text: "من مي روم به خانه ای".into(),
                        scene_number: None,
                        synopsis: None,
                        color_tag: None,
                        dual_columns: None,
                        dir: None,
                        spans: None,
                    }],
                    vec![ScriptBlock {
                        id: "1r".into(),
                        kind: ElementKind::Dialogue,
                        text: "کتاب\u{200C}\u{200C}ها اینجا است".into(),
                        scene_number: None,
                        synopsis: None,
                        color_tag: None,
                        dual_columns: None,
                        dir: None,
                        spans: None,
                    }],
                ))),
                dir: None,
                spans: None,
            }],
            beats: vec![],
            custom_smart_type: vec![],
            script_direction: crate::model::ScriptDirection::Rtl,
            template_id: "final_draft_rtl_block".into(),
            custom_template: None,
        };

        let report = clean_document_hygiene(&mut doc);
        assert!(report.yeh_kaf_normalized >= 2);
        assert!(report.guillemets_converted >= 1);
        assert!(report.zwnj_inserted >= 2);
        assert!(report.duplicate_zwnj_collapsed >= 1);
        assert_eq!(doc.title_page.title, "کتاب «شب»");

        let (left, right) = doc.blocks[0].dual_columns.as_deref().unwrap();
        assert_eq!(left[0].text, "من می\u{200C}روم به خانه\u{200C}ای");
        assert_eq!(right[0].text, "کتاب\u{200C}ها اینجا است");
    }
}
