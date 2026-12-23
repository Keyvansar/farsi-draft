//! SmartType prefix & current-scene proximity index for Persian/bilingual scripts.

use std::collections::HashMap;

use serde::{Deserialize, Serialize};

use crate::model::{ElementKind, ScriptBlock, ScriptDocument, ScriptMode};
use crate::persian::normalize_persian_text;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum SmartTypeCategory {
    SceneIntro,
    Location,
    TimeOfDay,
    Character,
    Transition,
}

#[derive(Debug, Clone, Default)]
struct EntryMeta {
    count: usize,
    last_scene_idx: usize,
    scenes: Vec<usize>,
    order_hint: usize,
}

#[derive(Debug, Clone, Default)]
pub struct SmartTypeIndex {
    scene_intros: HashMap<String, EntryMeta>,
    locations: HashMap<String, EntryMeta>,
    times: HashMap<String, EntryMeta>,
    characters: HashMap<String, EntryMeta>,
    transitions: HashMap<String, EntryMeta>,
}

const DEFAULT_INTROS_SCREENPLAY: &[&str] = &["داخلی.", "خارجی.", "داخلی/خارجی."];
const DEFAULT_INTROS_STAGE: &[&str] = &["پرده", "صحنه", "داخلی.", "خارجی."];
const DEFAULT_TIMES: &[&str] = &["روز", "شب", "گرگ\u{200C}ومیش", "سحر", "غروب", "ادامه", "لحظاتی بعد"];
const DEFAULT_TRANSITIONS: &[&str] = &[
    "برش به:",
    "برش ناگهانی به:",
    "محو در سیاهی.",
    "حل شدن در:",
    "تاریکی صحنه.",
];

pub fn strip_character_extension(raw: &str) -> String {
    let norm = normalize_persian_text(raw);
    let mut cleaned = norm.trim();
    if let Some(paren_idx) = cleaned.find('(') {
        cleaned = cleaned[..paren_idx].trim();
    }
    cleaned = cleaned.trim_end_matches(':').trim_end_matches('：').trim();
    cleaned.to_string()
}

pub fn parse_scene_heading_parts(raw: &str) -> (Option<String>, Option<String>, Option<String>) {
    let norm = normalize_persian_text(raw);
    let s = norm.trim();
    if s.is_empty() {
        return (None, None, None);
    }

    let mut intro: Option<String> = None;
    let mut rest = s;
    for candidate in &["داخلی/خارجی.", "داخلی.", "خارجی.", "INT./EXT.", "INT.", "EXT."] {
        if let Some(stripped) = rest.strip_prefix(candidate) {
            intro = Some((*candidate).to_string());
            rest = stripped.trim();
            break;
        }
    }

    let (loc_raw, time_raw) = if let Some((l, t)) = rest.rsplit_once(['-', '–', '—']) {
        (l.trim(), Some(t.trim()))
    } else {
        (rest.trim(), None)
    };

    let loc = if loc_raw.is_empty() {
        None
    } else {
        Some(loc_raw.to_string())
    };
    let time = time_raw.and_then(|t| if t.is_empty() { None } else { Some(t.to_string()) });
    (intro, loc, time)
}

fn record_entry(map: &mut HashMap<String, EntryMeta>, value: &str, scene_idx: usize, order_hint: usize) {
    let key = value.trim();
    if key.is_empty() {
        return;
    }
    let meta = map.entry(key.to_string()).or_default();
    meta.count += 1;
    meta.last_scene_idx = meta.last_scene_idx.max(scene_idx);
    if !meta.scenes.contains(&scene_idx) {
        meta.scenes.push(scene_idx);
    }
    if meta.order_hint == 0 {
        meta.order_hint = order_hint;
    }
}

fn seed_defaults(map: &mut HashMap<String, EntryMeta>, items: &[&str]) {
    for (i, item) in items.iter().enumerate() {
        map.entry((*item).to_string()).or_insert_with(|| EntryMeta {
            count: 0,
            last_scene_idx: 0,
            scenes: vec![],
            order_hint: i + 1,
        });
    }
}

impl SmartTypeIndex {
    fn index_block(&mut self, block: &ScriptBlock, scene_idx: usize, seq: &mut usize) {
        *seq += 1;
        match block.kind {
            ElementKind::SceneHeading => {
                let (intro, loc, time) = parse_scene_heading_parts(&block.text);
                if let Some(i) = intro {
                    record_entry(&mut self.scene_intros, &i, scene_idx, *seq);
                }
                if let Some(l) = loc {
                    record_entry(&mut self.locations, &l, scene_idx, *seq);
                }
                if let Some(t) = time {
                    record_entry(&mut self.times, &t, scene_idx, *seq);
                }
            }
            ElementKind::Character => {
                let name = strip_character_extension(&block.text);
                record_entry(&mut self.characters, &name, scene_idx, *seq);
            }
            ElementKind::Transition => {
                let norm = normalize_persian_text(&block.text);
                record_entry(&mut self.transitions, &norm, scene_idx, *seq);
            }
            ElementKind::DualDialogue => {
                if let Some(ref cols) = block.dual_columns {
                    for b in &cols.0 {
                        self.index_block(b, scene_idx, seq);
                    }
                    for b in &cols.1 {
                        self.index_block(b, scene_idx, seq);
                    }
                }
            }
            _ => {}
        }
    }

    pub fn from_document(doc: &ScriptDocument) -> Self {
        let mut idx = Self::default();
        match doc.mode {
            ScriptMode::Screenplay => seed_defaults(&mut idx.scene_intros, DEFAULT_INTROS_SCREENPLAY),
            ScriptMode::StagePlay => seed_defaults(&mut idx.scene_intros, DEFAULT_INTROS_STAGE),
        }
        seed_defaults(&mut idx.times, DEFAULT_TIMES);
        seed_defaults(&mut idx.transitions, DEFAULT_TRANSITIONS);

        let mut scene_idx: usize = 0;
        let mut seen_scene = false;
        let mut seq: usize = 100;
        for block in &doc.blocks {
            if block.kind == ElementKind::SceneHeading {
                if seen_scene {
                    scene_idx += 1;
                }
                seen_scene = true;
            }
            idx.index_block(block, scene_idx, &mut seq);
        }

        for (cat, val) in &doc.custom_smart_type {
            let norm_val = normalize_persian_text(val);
            seq += 1;
            match cat.to_ascii_lowercase().as_str() {
                "scene_intro" | "intro" => record_entry(&mut idx.scene_intros, &norm_val, 0, seq),
                "location" => record_entry(&mut idx.locations, &norm_val, 0, seq),
                "time_of_day" | "time" => record_entry(&mut idx.times, &norm_val, 0, seq),
                "character" => record_entry(&mut idx.characters, &strip_character_extension(&norm_val), 0, seq),
                "transition" => record_entry(&mut idx.transitions, &norm_val, 0, seq),
                _ => {}
            }
        }
        idx
    }

    pub fn query(
        &self,
        category: SmartTypeCategory,
        prefix: &str,
        current_scene_idx: usize,
        limit: usize,
    ) -> Vec<String> {
        let map = match category {
            SmartTypeCategory::SceneIntro => &self.scene_intros,
            SmartTypeCategory::Location => &self.locations,
            SmartTypeCategory::TimeOfDay => &self.times,
            SmartTypeCategory::Character => &self.characters,
            SmartTypeCategory::Transition => &self.transitions,
        };
        let norm_prefix = normalize_persian_text(prefix).trim().to_lowercase();

        let mut matches: Vec<(&String, &EntryMeta)> = map
            .iter()
            .filter(|(k, _)| {
                if norm_prefix.is_empty() {
                    true
                } else {
                    k.to_lowercase().starts_with(&norm_prefix)
                }
            })
            .collect();

        matches.sort_by(|(ka, ma), (kb, mb)| match category {
            SmartTypeCategory::Character => {
                let da = ma
                    .scenes
                    .iter()
                    .map(|&s| s.abs_diff(current_scene_idx))
                    .min()
                    .unwrap_or(usize::MAX);
                let db = mb
                    .scenes
                    .iter()
                    .map(|&s| s.abs_diff(current_scene_idx))
                    .min()
                    .unwrap_or(usize::MAX);
                da.cmp(&db)
                    .then_with(|| mb.count.cmp(&ma.count))
                    .then_with(|| ka.cmp(kb))
            }
            SmartTypeCategory::Location => mb
                .last_scene_idx
                .cmp(&ma.last_scene_idx)
                .then_with(|| mb.count.cmp(&ma.count))
                .then_with(|| ka.cmp(kb)),
            _ => mb
                .count
                .cmp(&ma.count)
                .then_with(|| ma.order_hint.cmp(&mb.order_hint))
                .then_with(|| ka.cmp(kb)),
        });

        matches
            .into_iter()
            .take(limit)
            .map(|(k, _)| k.clone())
            .collect()
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::model::{ElementKind, LayoutStyle, PaperSize, ScriptBlock, ScriptMode, TitlePage};

    fn block(id: &str, kind: ElementKind, text: &str) -> ScriptBlock {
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

    fn base_doc(mode: ScriptMode, blocks: Vec<ScriptBlock>) -> ScriptDocument {
        ScriptDocument {
            id: "doc".into(),
            mode,
            layout_style: LayoutStyle::FinalDraftRtlBlock,
            font_preset: "vazirmatn".into(),
            paper_size: PaperSize::A4,
            watermark_text: None,
            title_page: TitlePage {
                title: "تست".into(),
                subtitle: None,
                author: "نویسنده".into(),
                adaptor_or_translator: None,
                contact: None,
                draft_date: None,
                copyright_note: None,
                cast_list: None,
                notes: None,
            },
            blocks,
            beats: vec![],
            custom_smart_type: vec![("character".into(), "نگهبان".into())],
            script_direction: crate::model::ScriptDirection::Rtl,
            template_id: "final_draft_rtl_block".into(),
            custom_template: None,
        }
    }

    #[test]
    fn stage_play_includes_act_and_scene_intros() {
        let doc = base_doc(ScriptMode::StagePlay, vec![]);
        let idx = SmartTypeIndex::from_document(&doc);
        let intros = idx.query(SmartTypeCategory::SceneIntro, "", 0, 10);
        assert!(intros.iter().any(|s| s.contains("پرده")));
        assert!(intros.iter().any(|s| s.contains("صحنه")));
    }

    #[test]
    fn extracts_locations_ranked_by_recency_and_frequency() {
        let doc = base_doc(
            ScriptMode::Screenplay,
            vec![
                block("s1", ElementKind::SceneHeading, "داخلی. کافه نادری - شب"),
                block("s2", ElementKind::SceneHeading, "خارجی. خیابان انقلاب - روز"),
                block("s3", ElementKind::SceneHeading, "داخلی. اتاق بازجویی - شب"),
            ],
        );
        let idx = SmartTypeIndex::from_document(&doc);
        let locs = idx.query(SmartTypeCategory::Location, "", 2, 10);
        assert_eq!(locs[0], "اتاق بازجویی");
        assert!(locs.contains(&"کافه نادری".to_string()));
        assert!(locs.contains(&"خیابان انقلاب".to_string()));
    }

    #[test]
    fn strips_character_extensions_and_ranks_by_scene_proximity() {
        let doc = base_doc(
            ScriptMode::Screenplay,
            vec![
                block("s0", ElementKind::SceneHeading, "داخلی. خانه - روز"),
                block("c1", ElementKind::Character, "سارا (صدای خارج از صحنه)"),
                block("c2", ElementKind::Character, "سارا:"),
                block("s1", ElementKind::SceneHeading, "داخلی. کافه - شب"),
                block("c3", ElementKind::Character, "رضا (V.O.)"),
                block("c4", ElementKind::Character, "رضا (ادامه)"),
            ],
        );
        let idx = SmartTypeIndex::from_document(&doc);
        let near_s1 = idx.query(SmartTypeCategory::Character, "", 1, 10);
        assert_eq!(near_s1[0], "رضا");
        assert!(near_s1.contains(&"سارا".to_string()));
        assert!(near_s1.contains(&"نگهبان".to_string()));
        assert!(!near_s1.iter().any(|c| c.contains("V.O.") || c.contains(':')));

        let near_s0 = idx.query(SmartTypeCategory::Character, "", 0, 10);
        assert_eq!(near_s0[0], "سارا");
    }

    #[test]
    fn normalizes_arabic_keyboard_prefix_on_query() {
        let doc = base_doc(
            ScriptMode::Screenplay,
            vec![
                block("s0", ElementKind::SceneHeading, "داخلی. کتابخانه - شب"),
                block("c1", ElementKind::Character, "کیان"),
            ],
        );
        let idx = SmartTypeIndex::from_document(&doc);
        assert_eq!(idx.query(SmartTypeCategory::Character, "كي", 0, 5), vec!["کیان"]);
        assert_eq!(idx.query(SmartTypeCategory::Location, "كتاب", 0, 5), vec!["کتابخانه"]);
    }
}
