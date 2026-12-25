//! Deterministic WYSIWYG <-> Typst pagination engine consuming shared `LayoutPreset` geometry.

use serde::{Deserialize, Serialize};

use crate::fonts::measure_text_width_mm;
use crate::model::{
    DialogueLayout, ElementKind, LayoutPreset, ScriptBlock, ScriptDocument, TemplateDefinition,
};
use crate::smart_type::strip_character_extension;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct RenderedPageItem {
    pub block_id: String,
    pub kind: ElementKind,
    pub text: String,
    pub line_start: usize,
    pub line_count: usize,
    pub is_continuation_header: bool,
    pub is_more_marker: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct PageSlice {
    pub page_number: usize, // 1-based
    pub items: Vec<RenderedPageItem>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct BlockPageSpan {
    pub block_id: String,
    pub start_page: usize,
    pub end_page: usize,
    pub start_line: usize,
    pub line_count: usize,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct PaginationMap {
    pub pages: Vec<PageSlice>,
    pub total_pages: usize,
    pub block_locations: Vec<BlockPageSpan>,
}

fn column_width_mm(preset: &LayoutPreset, tpl: &TemplateDefinition, kind: ElementKind) -> f32 {
    if tpl.dialogue_layout == DialogueLayout::InlineHangingColumn
        && matches!(kind, ElementKind::Dialogue | ElementKind::Parenthetical)
    {
        let spec = tpl.style_for_kind(kind);
        let effective_start = spec
            .indent_start_mm
            .max(tpl.speaker_column_mm + tpl.speaker_gutter_mm);
        return (preset.printable_width_mm - effective_start - spec.indent_end_mm).max(16.0);
    }
    match kind {
        ElementKind::ActHeading | ElementKind::SceneHeading | ElementKind::Shot => {
            preset.scene_heading.width_mm
        }
        ElementKind::Action => preset.action.width_mm,
        ElementKind::Character => preset.character.width_mm,
        ElementKind::Parenthetical => preset.parenthetical.width_mm,
        ElementKind::Dialogue => preset.dialogue.width_mm,
        ElementKind::StageDirection => preset.stage_direction.width_mm,
        ElementKind::Transition => preset.transition.width_mm,
        ElementKind::DualDialogue => (preset.printable_width_mm - 6.0) / 2.0,
        ElementKind::GhostBeat => preset.action.width_mm,
    }
}

fn split_oversized_word(
    word: &str,
    cap_mm: f32,
    font_family: &str,
    font_size_pt: f32,
    bold: bool,
    out: &mut Vec<String>,
) -> (String, f32) {
    let mut chunk = String::new();
    let mut chunk_mm = 0.0f32;
    for ch in word.chars() {
        let mut buf = [0u8; 4];
        let ch_str = ch.encode_utf8(&mut buf);
        let ch_mm = measure_text_width_mm(ch_str, font_family, font_size_pt, bold);
        if !chunk.is_empty() && chunk_mm + ch_mm > cap_mm {
            out.push(chunk);
            chunk = String::from(ch);
            chunk_mm = ch_mm;
        } else {
            chunk.push(ch);
            chunk_mm += ch_mm;
        }
    }
    (chunk, chunk_mm)
}

fn wrap_lines_by_width(
    text: &str,
    max_width_mm: f32,
    font_family: &str,
    font_size_pt: f32,
    bold: bool,
) -> Vec<String> {
    let cap_mm = max_width_mm.max(16.0);
    let space_mm = measure_text_width_mm(" ", font_family, font_size_pt, bold);
    let mut lines = Vec::new();
    for para in text.split('\n') {
        let trimmed = para.trim();
        if trimmed.is_empty() {
            lines.push(String::new());
            continue;
        }
        let mut current = String::new();
        let mut current_mm = 0.0f32;
        for word in trimmed.split_whitespace() {
            let word_mm = measure_text_width_mm(word, font_family, font_size_pt, bold);
            if current.is_empty() {
                if word_mm <= cap_mm {
                    current.push_str(word);
                    current_mm = word_mm;
                } else {
                    let (rem, rem_mm) =
                        split_oversized_word(word, cap_mm, font_family, font_size_pt, bold, &mut lines);
                    current = rem;
                    current_mm = rem_mm;
                }
            } else if current_mm + space_mm + word_mm <= cap_mm {
                current.push(' ');
                current.push_str(word);
                current_mm += space_mm + word_mm;
            } else {
                lines.push(current);
                if word_mm <= cap_mm {
                    current = word.to_string();
                    current_mm = word_mm;
                } else {
                    let (rem, rem_mm) =
                        split_oversized_word(word, cap_mm, font_family, font_size_pt, bold, &mut lines);
                    current = rem;
                    current_mm = rem_mm;
                }
            }
        }
        if !current.is_empty() {
            lines.push(current);
        }
    }
    if lines.is_empty() {
        lines.push(String::new());
    }
    lines
}

fn estimate_block_lines(
    block: &ScriptBlock,
    preset: &LayoutPreset,
    tpl: &TemplateDefinition,
) -> Vec<String> {
    if block.omitted || block.kind == ElementKind::GhostBeat {
        return Vec::new();
    }
    if block.kind == ElementKind::DualDialogue {
        let (left_h, right_h) = if let Some(ref cols) = block.dual_columns {
            let lh: usize = cols
                .0
                .iter()
                .map(|b| estimate_block_lines(b, preset, tpl).len())
                .sum();
            let rh: usize = cols
                .1
                .iter()
                .map(|b| estimate_block_lines(b, preset, tpl).len())
                .sum();
            (lh, rh)
        } else {
            (1, 1)
        };
        let height = left_h.max(right_h).max(1);
        return vec![String::new(); height];
    }
    let spec = tpl.style_for_kind(block.kind);
    let font_name = spec
        .font_family
        .as_deref()
        .filter(|s| !s.trim().is_empty())
        .unwrap_or(&tpl.default_font_family);
    let cheat = block.cheat_level.unwrap_or(0).clamp(-2, 2) as f32;
    let effective_pt = spec.font_size_pt * (1.0 + cheat * 0.025);
    let width_mm = column_width_mm(preset, tpl, block.kind);
    wrap_lines_by_width(&block.text, width_mm, font_name, effective_pt, spec.bold)
}

fn new_page(page_number: usize) -> PageSlice {
    PageSlice {
        page_number,
        items: Vec::new(),
    }
}

fn push_item(pages: &mut Vec<PageSlice>, item: RenderedPageItem) {
    if let Some(page) = pages.last_mut() {
        page.items.push(item);
    } else {
        let mut page = new_page(1);
        page.items.push(item);
        pages.push(page);
    }
}

pub fn paginate_document(doc: &ScriptDocument) -> PaginationMap {
    let tpl = doc.effective_template();
    let preset = LayoutPreset::from_template(&tpl);
    let lpp = preset.lines_per_page.max(6);
    let keep_min = preset.keep_with_next_min_lines.max(1);

    let mut pages = vec![new_page(1)];
    let mut block_locations = Vec::new();
    let mut cur_line: usize = 0;
    let mut current_speaker: Option<String> = None;

    let wrapped: Vec<Vec<String>> = doc
        .blocks
        .iter()
        .map(|b| estimate_block_lines(b, &preset, &tpl))
        .collect();

    let (more_label, contd_label) = doc.continuation_labels();

    let mut i = 0;
    while i < doc.blocks.len() {
        let block = &doc.blocks[i];
        if block.omitted || block.kind == ElementKind::GhostBeat {
            let cur_page = pages.len();
            block_locations.push(BlockPageSpan {
                block_id: block.id.clone(),
                start_page: cur_page,
                end_page: cur_page,
                start_line: cur_line,
                line_count: 0,
            });
            i += 1;
            continue;
        }
        let lines = &wrapped[i];
        let count = lines.len().max(1);

        if block.kind == ElementKind::Character {
            current_speaker = Some(strip_character_extension(&block.text));
        } else if matches!(
            block.kind,
            ElementKind::SceneHeading | ElementKind::ActHeading | ElementKind::Transition
        ) {
            current_speaker = None;
        }

        // Keep-with-next rules (never orphan headings or character+parenthetical cues).
        let remaining = lpp.saturating_sub(cur_line);
        let needs_break = match block.kind {
            ElementKind::SceneHeading | ElementKind::ActHeading => {
                let needed = count + keep_min;
                cur_line > 0 && remaining < needed
            }
            ElementKind::Character => {
                let mut group_lines = count;
                let mut j = i + 1;
                if j < doc.blocks.len() && doc.blocks[j].kind == ElementKind::Parenthetical {
                    group_lines += wrapped[j].len().max(1);
                    j += 1;
                }
                let follow = if j < doc.blocks.len() && doc.blocks[j].kind == ElementKind::Dialogue {
                    wrapped[j].len().min(keep_min)
                } else {
                    0
                };
                cur_line > 0 && remaining < group_lines + follow
            }
            ElementKind::Parenthetical => {
                let follow = if i + 1 < doc.blocks.len()
                    && doc.blocks[i + 1].kind == ElementKind::Dialogue
                {
                    wrapped[i + 1].len().min(keep_min)
                } else {
                    0
                };
                cur_line > 0 && remaining < count + follow
            }
            _ => false,
        };

        if needs_break {
            pages.push(new_page(pages.len() + 1));
            cur_line = 0;
        }

        // Multi-page Dialogue splitting with (ادامه دارد) and {speaker} (ادامه).
        if block.kind == ElementKind::Dialogue && count > lpp.saturating_sub(cur_line) {
            let start_page = pages.len();
            let start_line = cur_line;
            let mut cursor = 0usize;
            let speaker_label = current_speaker
                .clone()
                .filter(|s| !s.is_empty())
                .unwrap_or_else(|| "شخصیت".to_string());

            while cursor < lines.len() {
                let avail = lpp.saturating_sub(cur_line);
                let left = lines.len() - cursor;

                if cursor > 0 && cur_line == 0 {
                    let cont_text = format!("{speaker_label} {contd_label}");
                    push_item(
                        &mut pages,
                        RenderedPageItem {
                            block_id: block.id.clone(),
                            kind: ElementKind::Character,
                            text: cont_text,
                            line_start: cur_line,
                            line_count: 1,
                            is_continuation_header: true,
                            is_more_marker: false,
                        },
                    );
                    cur_line += 1;
                }

                let avail_after_header = lpp.saturating_sub(cur_line);
                if left <= avail_after_header {
                    let chunk = lines[cursor..].join("\n");
                    push_item(
                        &mut pages,
                        RenderedPageItem {
                            block_id: block.id.clone(),
                            kind: ElementKind::Dialogue,
                            text: chunk,
                            line_start: cur_line,
                            line_count: left,
                            is_continuation_header: false,
                            is_more_marker: false,
                        },
                    );
                    cur_line += left;
                    break;
                }

                // Need >= 2 dialogue lines + 1 (ادامه دارد) line to split cleanly on this page.
                if avail_after_header < 3 && avail > 0 && cursor == 0 {
                    pages.push(new_page(pages.len() + 1));
                    cur_line = 0;
                    continue;
                }

                let take = avail_after_header.saturating_sub(1).max(1).min(left);
                let chunk = lines[cursor..cursor + take].join("\n");
                push_item(
                    &mut pages,
                    RenderedPageItem {
                        block_id: block.id.clone(),
                        kind: ElementKind::Dialogue,
                        text: chunk,
                        line_start: cur_line,
                        line_count: take,
                        is_continuation_header: false,
                        is_more_marker: false,
                    },
                );
                cur_line += take;
                cursor += take;

                if cursor < lines.len() {
                    push_item(
                        &mut pages,
                        RenderedPageItem {
                            block_id: block.id.clone(),
                            kind: ElementKind::Dialogue,
                            text: more_label.clone(),
                            line_start: cur_line,
                            line_count: 1,
                            is_continuation_header: false,
                            is_more_marker: true,
                        },
                    );
                    pages.push(new_page(pages.len() + 1));
                    cur_line = 0;
                }
            }

            block_locations.push(BlockPageSpan {
                block_id: block.id.clone(),
                start_page,
                end_page: pages.len(),
                start_line,
                line_count: count,
            });
            i += 1;
            continue;
        }

        // Standard single-item placement (overflows to next page if needed).
        if cur_line > 0 && cur_line + count > lpp {
            pages.push(new_page(pages.len() + 1));
            cur_line = 0;
        }

        let start_page = pages.len();
        let start_line = cur_line;
        push_item(
            &mut pages,
            RenderedPageItem {
                block_id: block.id.clone(),
                kind: block.kind,
                text: if block.kind == ElementKind::DualDialogue {
                    lines.join("")
                } else {
                    block.text.clone()
                },
                line_start: start_line,
                line_count: count,
                is_continuation_header: false,
                is_more_marker: false,
            },
        );
        cur_line += count;

        block_locations.push(BlockPageSpan {
            block_id: block.id.clone(),
            start_page,
            end_page: pages.len(),
            start_line,
            line_count: count,
        });
        i += 1;
    }

    let total_pages = pages.len();
    PaginationMap {
        pages,
        total_pages,
        block_locations,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::model::{
        default_template_id_for_layout, ElementKind, LayoutStyle, PaperSize, ScriptBlock,
        ScriptDirection, ScriptMode, TitlePage,
    };

    fn blk(id: &str, kind: ElementKind, text: &str) -> ScriptBlock {
        ScriptBlock {
            id: id.into(),
            kind,
            text: text.into(),
            ..Default::default()
        }
    }

    fn make_doc(style: LayoutStyle, blocks: Vec<ScriptBlock>) -> ScriptDocument {
        ScriptDocument {
            id: "d".into(),
            mode: ScriptMode::Screenplay,
            layout_style: style,
            font_preset: "vazirmatn".into(),
            paper_size: PaperSize::A4,
            title_page: TitlePage {
                title: "تست".into(),
                author: "سارا".into(),
                ..Default::default()
            },
            blocks,
            script_direction: ScriptDirection::Rtl,
            template_id: default_template_id_for_layout(style).into(),
            ..Default::default()
        }
    }

    #[test]
    fn empty_and_single_page_documents() {
        let empty = paginate_document(&make_doc(LayoutStyle::FinalDraftRtlBlock, vec![]));
        assert_eq!(empty.total_pages, 1);
        assert!(empty.pages[0].items.is_empty());

        let single = paginate_document(&make_doc(
            LayoutStyle::FinalDraftRtlBlock,
            vec![
                blk("s1", ElementKind::SceneHeading, "داخلی. اتاق - روز"),
                blk("a1", ElementKind::Action, "سارا پنجره را باز می‌کند."),
            ],
        ));
        assert_eq!(single.total_pages, 1);
        assert_eq!(single.block_locations.len(), 2);
    }

    #[test]
    fn scene_heading_orphan_pushes_to_next_page() {
        // 30 guaranteed single-line action blocks leave 2 lines on A4 (lpp=32),
        // which is fewer than scene_heading (1) + keep_with_next_min_lines (2).
        let mut blocks = Vec::new();
        for i in 0..30 {
            blocks.push(blk(&format!("a{i}"), ElementKind::Action, "یک خط کوتاه."));
        }
        blocks.push(blk("s2", ElementKind::SceneHeading, "داخلی. سالن - شب"));
        blocks.push(blk("a_after", ElementKind::Action, "چراغ روشن می‌شود."));

        let map = paginate_document(&make_doc(LayoutStyle::FinalDraftRtlBlock, blocks));
        let s2_loc = map.block_locations.iter().find(|b| b.block_id == "s2").unwrap();
        assert_eq!(s2_loc.start_page, 2);
    }

    #[test]
    fn character_and_parenthetical_push_together_with_dialogue() {
        let mut blocks = Vec::new();
        let line = "واژه ".repeat(11);
        for i in 0..14 {
            blocks.push(blk(&format!("f{i}"), ElementKind::Action, &line));
        }
        blocks.push(blk("c1", ElementKind::Character, "سارا"));
        blocks.push(blk("p1", ElementKind::Parenthetical, "(با تردید)"));
        blocks.push(blk("d1", ElementKind::Dialogue, &"سلام خوبی چخبر امروز هوا خوب است ".repeat(4)));

        let map = paginate_document(&make_doc(LayoutStyle::FinalDraftRtlBlock, blocks));
        let c1_loc = map.block_locations.iter().find(|b| b.block_id == "c1").unwrap();
        let p1_loc = map.block_locations.iter().find(|b| b.block_id == "p1").unwrap();
        assert_eq!(c1_loc.start_page, p1_loc.start_page);
        if c1_loc.start_page == 1 {
            assert!(map.pages[0].items.iter().any(|i| i.block_id == "d1" && i.line_count >= 2));
        } else {
            assert_eq!(c1_loc.start_page, 2);
        }
    }

    #[test]
    fn long_dialogue_splits_with_more_and_continued_markers() {
        let long_dialogue = "من امروز صبح خیلی زود از خواب بیدار شدم و به سمت کافه نادری رفتم تا تو را ببینم. ".repeat(28);
        let doc = make_doc(
            LayoutStyle::FinalDraftRtlBlock,
            vec![
                blk("s1", ElementKind::SceneHeading, "داخلی. کافه نادری - شب"),
                blk("c1", ElementKind::Character, "سارا (صدای خارج از صحنه)"),
                blk("d1", ElementKind::Dialogue, &long_dialogue),
            ],
        );
        let map = paginate_document(&doc);
        assert!(map.total_pages >= 2, "expected multi-page split");
        assert!(
            map.pages[0].items.iter().any(|i| i.is_more_marker && i.text == "(ادامه دارد)"),
            "expected (ادامه دارد) at bottom of page 1"
        );
        assert!(
            map.pages[1]
                .items
                .iter()
                .any(|i| i.is_continuation_header && i.text == "سارا (ادامه)"),
            "expected سارا (ادامه) at top of page 2"
        );
    }

    #[test]
    fn layout_preset_widths_affect_dialogue_line_count() {
        let dialogue = "امروز هوا خیلی خوب است و ما تصمیم گرفتیم برای قدم زدن به پارک برویم تا کمی صحبت کنیم. ".repeat(12);
        let blocks = vec![
            blk("c1", ElementKind::Character, "رضا"),
            blk("d1", ElementKind::Dialogue, &dialogue),
        ];
        let modern = paginate_document(&make_doc(LayoutStyle::FinalDraftRtlBlock, blocks.clone()));
        let classic = paginate_document(&make_doc(LayoutStyle::IranianClassicInline, blocks));
        let modern_lines = modern.block_locations.iter().find(|b| b.block_id == "d1").unwrap().line_count;
        let classic_lines = classic.block_locations.iter().find(|b| b.block_id == "d1").unwrap().line_count;
        assert!(
            classic_lines < modern_lines,
            "expected classic ({classic_lines}) < modern ({modern_lines})"
        );
    }

    #[test]
    fn ghost_beat_consumes_zero_lines_and_custom_continuations_apply() {
        let long_dialogue =
            "من امروز صبح خیلی زود از خواب بیدار شدم و به سمت کافه نادری رفتم تا تو را ببینم. "
                .repeat(28);
        let mut doc = make_doc(
            LayoutStyle::FinalDraftRtlBlock,
            vec![
                blk("g1", ElementKind::GhostBeat, "یادداشت ساختاری طولانی برای کارگردان"),
                blk("s1", ElementKind::SceneHeading, "داخلی. کافه - شب"),
                blk("c1", ElementKind::Character, "سارا"),
                blk("d1", ElementKind::Dialogue, &long_dialogue),
            ],
        );
        doc.continuation_config = Some(crate::model::ContinuationConfig {
            more_label_fa: "(بقیه در صفحه بعد)".into(),
            contd_label_fa: "(ادامه دیالوگ)".into(),
            ..Default::default()
        });
        let map = paginate_document(&doc);
        let g1_loc = map.block_locations.iter().find(|b| b.block_id == "g1").unwrap();
        assert_eq!(g1_loc.line_count, 0);
        assert!(
            map.pages[0]
                .items
                .iter()
                .any(|i| i.is_more_marker && i.text == "(بقیه در صفحه بعد)")
        );
        assert!(
            map.pages[1]
                .items
                .iter()
                .any(|i| i.is_continuation_header && i.text == "سارا (ادامه دیالوگ)")
        );
    }

    #[test]
    fn omitted_blocks_consume_zero_lines() {
        let mut omitted_blk = blk(
            "om1",
            ElementKind::Action,
            &"این یک صحنه حذف شده بسیار طولانی است که نباید صفحه را اشغال کند. ".repeat(20),
        );
        omitted_blk.omitted = true;
        let doc = make_doc(
            LayoutStyle::FinalDraftRtlBlock,
            vec![
                blk("s1", ElementKind::SceneHeading, "داخلی. اتاق - روز"),
                omitted_blk,
                blk("a1", ElementKind::Action, "سارا لبخند می‌زند."),
            ],
        );
        let map = paginate_document(&doc);
        let loc = map.block_locations.iter().find(|b| b.block_id == "om1").unwrap();
        assert_eq!(loc.line_count, 0);
        assert!(
            !map.pages
                .iter()
                .flat_map(|p| p.items.iter())
                .any(|i| i.block_id == "om1"),
            "omitted block must not emit a RenderedPageItem"
        );
    }
}
