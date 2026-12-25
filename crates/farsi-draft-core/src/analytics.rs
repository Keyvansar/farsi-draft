//! Dual-metric Persian script timing (`~130` dialogue wpm, `~180` action wpm, `3s` scene establishment)
//! plus A4 page eighths, character report, and scene/location breakdown.

use std::collections::HashMap;

use serde::{Deserialize, Serialize};

use crate::model::{ElementKind, LayoutPreset, PaperSize, ScriptBlock, ScriptDocument};
use crate::pagination::paginate_document;
use crate::persian::to_persian_digits;
use crate::smart_type::{parse_scene_heading_parts, strip_character_extension};

const DIALOGUE_WPM: f64 = 130.0;
const ACTION_WPM: f64 = 180.0;
const SCENE_ESTABLISHMENT_SECS: f64 = 3.0;

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct CharacterReport {
    pub name: String,
    pub dialogue_blocks: usize,
    pub word_count: usize,
    pub speaking_seconds: u64,
    pub scene_indices: Vec<usize>,
    pub dialogue_share_percent: f32,
    pub longest_monologue_words: usize,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct LocationStat {
    pub name: String,
    pub scene_count: usize,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct ScriptAnalytics {
    pub paper_size: PaperSize,
    pub total_seconds: u64,
    pub formatted_duration_latin: String,
    pub formatted_duration_fa: String,
    pub total_pages: usize,
    pub page_eighths_whole: usize,
    pub page_eighths_rem: usize, // 0..=7
    pub formatted_page_eighths_fa: String,
    pub dialogue_words: usize,
    pub action_words: usize,
    pub total_scenes: usize,
    pub interior_count: usize,
    pub exterior_count: usize,
    pub int_ext_count: usize,
    pub day_count: usize,
    pub night_count: usize,
    pub other_time_count: usize,
    pub characters: Vec<CharacterReport>,
    pub locations: Vec<LocationStat>,
}

#[derive(Default)]
struct CharAcc {
    dialogue_blocks: usize,
    word_count: usize,
    scene_indices: Vec<usize>,
    longest_monologue_words: usize,
}

#[inline]
fn count_words(text: &str) -> usize {
    text.split_whitespace().filter(|w| !w.is_empty()).count()
}

fn format_mm_ss(total_seconds: u64) -> String {
    let mins = total_seconds / 60;
    let secs = total_seconds % 60;
    format!("{mins:02}:{secs:02}")
}

fn format_page_eighths_fa(whole: usize, rem: usize) -> String {
    match (whole, rem) {
        (0, 0) => "۰ صفحه".to_string(),
        (w, 0) => to_persian_digits(&format!("{w} صفحه")),
        (0, r) => to_persian_digits(&format!("{r}/8 صفحه")),
        (w, r) => to_persian_digits(&format!("{w} و {r}/8 صفحه")),
    }
}

fn process_block_sequence(
    blocks: &[ScriptBlock],
    scene_idx: usize,
    char_map: &mut HashMap<String, CharAcc>,
    dialogue_words: &mut usize,
    action_words: &mut usize,
    active_speaker: &mut Option<String>,
) {
    for block in blocks {
        match block.kind {
            ElementKind::Character => {
                let name = strip_character_extension(&block.text);
                if !name.is_empty() {
                    *active_speaker = Some(name);
                }
            }
            ElementKind::Dialogue => {
                let wc = count_words(&block.text);
                *dialogue_words += wc;
                if let Some(ref speaker) = *active_speaker {
                    let acc = char_map.entry(speaker.clone()).or_default();
                    acc.dialogue_blocks += 1;
                    acc.word_count += wc;
                    acc.longest_monologue_words = acc.longest_monologue_words.max(wc);
                    if !acc.scene_indices.contains(&scene_idx) {
                        acc.scene_indices.push(scene_idx);
                    }
                }
            }
            ElementKind::Action | ElementKind::StageDirection => {
                *action_words += count_words(&block.text);
            }
            ElementKind::DualDialogue => {
                if let Some(ref cols) = block.dual_columns {
                    let mut left_speaker = None;
                    let mut right_speaker = None;
                    process_block_sequence(
                        &cols.0,
                        scene_idx,
                        char_map,
                        dialogue_words,
                        action_words,
                        &mut left_speaker,
                    );
                    process_block_sequence(
                        &cols.1,
                        scene_idx,
                        char_map,
                        dialogue_words,
                        action_words,
                        &mut right_speaker,
                    );
                }
            }
            ElementKind::SceneHeading | ElementKind::ActHeading | ElementKind::Transition => {
                *active_speaker = None;
            }
            _ => {}
        }
    }
}

pub fn compute_analytics(doc: &ScriptDocument) -> ScriptAnalytics {
    let mut dialogue_words = 0usize;
    let mut action_words = 0usize;
    let mut total_scenes = 0usize;
    let mut interior_count = 0usize;
    let mut exterior_count = 0usize;
    let mut int_ext_count = 0usize;
    let mut day_count = 0usize;
    let mut night_count = 0usize;
    let mut other_time_count = 0usize;
    let mut loc_counts: HashMap<String, usize> = HashMap::new();
    let mut char_map: HashMap<String, CharAcc> = HashMap::new();
    let mut active_speaker: Option<String> = None;
    let mut in_omitted_scene = false;

    for block in &doc.blocks {
        if block.kind == ElementKind::SceneHeading {
            if block.omitted {
                in_omitted_scene = true;
                active_speaker = None;
                continue;
            }
            in_omitted_scene = false;
            total_scenes += 1;
            let scene_idx = total_scenes - 1;
            let (intro, loc, time) = parse_scene_heading_parts(&block.text);
            match intro.as_deref() {
                Some("داخلی/خارجی.") | Some("INT./EXT.") => int_ext_count += 1,
                Some("داخلی.") | Some("INT.") => interior_count += 1,
                Some("خارجی.") | Some("EXT.") => exterior_count += 1,
                _ => {}
            }
            if let Some(l) = loc {
                *loc_counts.entry(l).or_insert(0) += 1;
            }
            if let Some(t) = time {
                if t.contains("روز") || t.eq_ignore_ascii_case("DAY") {
                    day_count += 1;
                } else if t.contains("شب") || t.eq_ignore_ascii_case("NIGHT") {
                    night_count += 1;
                } else {
                    other_time_count += 1;
                }
            }
            active_speaker = None;
            let _ = scene_idx;
            continue;
        }
        if block.omitted || in_omitted_scene || block.kind == ElementKind::GhostBeat {
            continue;
        }
        let current_scene = total_scenes.saturating_sub(1);
        process_block_sequence(
            std::slice::from_ref(block),
            current_scene,
            &mut char_map,
            &mut dialogue_words,
            &mut action_words,
            &mut active_speaker,
        );
    }

    let total_secs_f = (dialogue_words as f64 / DIALOGUE_WPM) * 60.0
        + (action_words as f64 / ACTION_WPM) * 60.0
        + (total_scenes as f64 * SCENE_ESTABLISHMENT_SECS);
    let total_seconds = total_secs_f.round() as u64;
    let formatted_duration_latin = format_mm_ss(total_seconds);
    let formatted_duration_fa = to_persian_digits(&formatted_duration_latin);

    let pagination = paginate_document(doc);
    let preset = LayoutPreset::from_template(&doc.effective_template());
    let lpp = preset.lines_per_page.max(1);
    let occupied_lines: usize = pagination
        .pages
        .iter()
        .map(|p| p.items.iter().map(|i| i.line_count).sum::<usize>())
        .sum();
    let total_eighths = if occupied_lines == 0 {
        0
    } else {
        ((occupied_lines as f64 / lpp as f64) * 8.0).ceil() as usize
    };
    let page_eighths_whole = total_eighths / 8;
    let page_eighths_rem = total_eighths % 8;
    let formatted_page_eighths_fa = format_page_eighths_fa(page_eighths_whole, page_eighths_rem);

    let total_char_words: usize = char_map.values().map(|c| c.word_count).sum();
    let mut characters: Vec<CharacterReport> = char_map
        .into_iter()
        .map(|(name, acc)| {
            let speaking_seconds = ((acc.word_count as f64 / DIALOGUE_WPM) * 60.0).round() as u64;
            let dialogue_share_percent = if total_char_words == 0 {
                0.0
            } else {
                (acc.word_count as f32 / total_char_words as f32) * 100.0
            };
            CharacterReport {
                name,
                dialogue_blocks: acc.dialogue_blocks,
                word_count: acc.word_count,
                speaking_seconds,
                scene_indices: acc.scene_indices,
                dialogue_share_percent,
                longest_monologue_words: acc.longest_monologue_words,
            }
        })
        .collect();
    characters.sort_by(|a, b| b.word_count.cmp(&a.word_count).then_with(|| a.name.cmp(&b.name)));

    let mut locations: Vec<LocationStat> = loc_counts
        .into_iter()
        .map(|(name, scene_count)| LocationStat { name, scene_count })
        .collect();
    locations.sort_by(|a, b| b.scene_count.cmp(&a.scene_count).then_with(|| a.name.cmp(&b.name)));

    ScriptAnalytics {
        paper_size: doc.paper_size,
        total_seconds,
        formatted_duration_latin,
        formatted_duration_fa,
        total_pages: pagination.total_pages,
        page_eighths_whole,
        page_eighths_rem,
        formatted_page_eighths_fa,
        dialogue_words,
        action_words,
        total_scenes,
        interior_count,
        exterior_count,
        int_ext_count,
        day_count,
        night_count,
        other_time_count,
        characters,
        locations,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::model::{
        ElementKind, LayoutStyle, PaperSize, ScriptBlock, ScriptDirection, ScriptMode, TitlePage,
    };

    fn blk(id: &str, kind: ElementKind, text: &str) -> ScriptBlock {
        ScriptBlock {
            id: id.into(),
            kind,
            text: text.into(),
            ..Default::default()
        }
    }

    fn doc_with(blocks: Vec<ScriptBlock>) -> ScriptDocument {
        ScriptDocument {
            id: "d".into(),
            mode: ScriptMode::Screenplay,
            layout_style: LayoutStyle::FinalDraftRtlBlock,
            font_preset: "vazirmatn".into(),
            paper_size: PaperSize::A4,
            watermark_text: None,
            title_page: TitlePage {
                title: "فیلم".into(),
                author: "سارا".into(),
                ..Default::default()
            },
            blocks,
            script_direction: ScriptDirection::Rtl,
            template_id: "final_draft_rtl_block".into(),
            ..Default::default()
        }
    }

    #[test]
    fn dual_metric_persian_timing_matches_exact_formula() {
        let dlg_130 = "سلام ".repeat(130);
        let act_180 = "راه ".repeat(180);
        let doc = doc_with(vec![
            blk("s1", ElementKind::SceneHeading, "داخلی. کافه - شب"),
            blk("c1", ElementKind::Character, "سارا"),
            blk("d1", ElementKind::Dialogue, &dlg_130),
            blk("s2", ElementKind::SceneHeading, "خارجی. خیابان - روز"),
            blk("a1", ElementKind::Action, &act_180),
        ]);
        let a = compute_analytics(&doc);
        assert_eq!(a.dialogue_words, 130);
        assert_eq!(a.action_words, 180);
        assert_eq!(a.total_scenes, 2);
        assert_eq!(a.total_seconds, 126);
        assert_eq!(a.formatted_duration_latin, "02:06");
        assert_eq!(a.formatted_duration_fa, "۰۲:۰۶");
    }

    #[test]
    fn character_report_includes_dual_dialogue_and_longest_monologue() {
        let doc = doc_with(vec![
            blk("s1", ElementKind::SceneHeading, "داخلی. اتاق - روز"),
            blk("c1", ElementKind::Character, "سارا"),
            blk("d1", ElementKind::Dialogue, "یک دو سه چهار پنج شش"),
            ScriptBlock {
                id: "dual1".into(),
                kind: ElementKind::DualDialogue,
                text: String::new(),
                scene_number: None,
                synopsis: None,
                color_tag: None,
                dual_columns: Some(Box::new((
                    vec![
                        blk("dl1c", ElementKind::Character, "سارا (ادامه)"),
                        blk("dl1d", ElementKind::Dialogue, "هفت هشت"),
                    ],
                    vec![
                        blk("dr1c", ElementKind::Character, "رضا"),
                        blk("dr1d", ElementKind::Dialogue, "نه ده"),
                    ],
                ))),
                dir: None,
                spans: None,
                ..Default::default()
            },
        ]);
        let a = compute_analytics(&doc);
        assert_eq!(a.characters.len(), 2);
        assert_eq!(a.characters[0].name, "سارا");
        assert_eq!(a.characters[0].word_count, 8);
        assert_eq!(a.characters[0].longest_monologue_words, 6);
        assert_eq!(a.characters[1].name, "رضا");
        assert_eq!(a.characters[1].word_count, 2);
        let share_sum: f32 = a.characters.iter().map(|c| c.dialogue_share_percent).sum();
        assert!((share_sum - 100.0).abs() < 0.2);
    }

    #[test]
    fn scene_and_location_breakdown_counts_accurately() {
        let doc = doc_with(vec![
            blk("s1", ElementKind::SceneHeading, "داخلی. کافه نادری - شب"),
            blk("s2", ElementKind::SceneHeading, "خارجی. خیابان انقلاب - روز"),
            blk("s3", ElementKind::SceneHeading, "داخلی. کافه نادری - غروب"),
            blk("s4", ElementKind::SceneHeading, "داخلی/خارجی. ماشین - شب"),
        ]);
        let a = compute_analytics(&doc);
        assert_eq!(a.total_scenes, 4);
        assert_eq!(a.interior_count, 2);
        assert_eq!(a.exterior_count, 1);
        assert_eq!(a.int_ext_count, 1);
        assert_eq!(a.night_count, 2);
        assert_eq!(a.day_count, 1);
        assert_eq!(a.other_time_count, 1);
        assert_eq!(a.locations[0].name, "کافه نادری");
        assert_eq!(a.locations[0].scene_count, 2);
    }

    #[test]
    fn formats_persian_page_eighths() {
        let doc = doc_with(vec![
            blk("s1", ElementKind::SceneHeading, "داخلی. خانه - روز"),
            blk("a1", ElementKind::Action, "سکوت."),
        ]);
        let a = compute_analytics(&doc);
        assert!(a.total_pages >= 1);
        assert!(a.page_eighths_whole > 0 || a.page_eighths_rem > 0);
        assert!(!a.formatted_page_eighths_fa.is_empty());
    }

    #[test]
    fn ghost_beats_and_omitted_scenes_are_excluded_from_timing() {
        let mut omitted_scene = blk("s2", ElementKind::SceneHeading, "خارجی. خیابان - شب");
        omitted_scene.omitted = true;
        let doc = doc_with(vec![
            blk("s1", ElementKind::SceneHeading, "داخلی. اتاق - روز"),
            blk("g1", ElementKind::GhostBeat, "یادداشت ساختاری غیرچاپی با چند کلمه اضافه"),
            blk("a1", ElementKind::Action, "یک دو سه"),
            omitted_scene,
            blk("c_om", ElementKind::Character, "رضا"),
            blk("d_om", ElementKind::Dialogue, "این دیالوگ نباید شمارش شود."),
        ]);
        let a = compute_analytics(&doc);
        assert_eq!(a.total_scenes, 1);
        assert_eq!(a.action_words, 3);
        assert_eq!(a.dialogue_words, 0);
        assert!(a.characters.is_empty());
    }

    #[test]
    fn analytics_tracks_paper_size_and_effective_template() {
        let mut doc = doc_with(vec![
            blk("s1", ElementKind::SceneHeading, "داخلی. اتاق - روز"),
            blk("a1", ElementKind::Action, "یک دو سه چهار پنج"),
        ]);
        doc.paper_size = PaperSize::Letter;
        let a = compute_analytics(&doc);
        assert_eq!(a.paper_size, PaperSize::Letter);

        doc.paper_size = PaperSize::A4;
        let b = compute_analytics(&doc);
        assert_eq!(b.paper_size, PaperSize::A4);
    }
}
