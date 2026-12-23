//! Unified Script AST and canonical shared `LayoutPreset` geometry for Farsi Draft.

use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ScriptMode {
    Screenplay, // فیلمنامه
    StagePlay,  // نمایشنامه
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum LayoutStyle {
    FinalDraftRtlBlock,   // Centered character & dialogue column (RTL mirror)
    IranianClassicInline, // خانه سینما / Traditional Persian play (34mm right speaker column)
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum PaperSize {
    A4,
    Letter,
}

impl ScriptMode {
    pub fn as_str(&self) -> &'static str {
        match self {
            Self::Screenplay => "screenplay",
            Self::StagePlay => "stage_play",
        }
    }

    pub fn parse_str(s: &str) -> Option<Self> {
        match s {
            "screenplay" => Some(Self::Screenplay),
            "stage_play" => Some(Self::StagePlay),
            _ => None,
        }
    }
}

impl LayoutStyle {
    pub fn as_str(&self) -> &'static str {
        match self {
            Self::FinalDraftRtlBlock => "final_draft_rtl_block",
            Self::IranianClassicInline => "iranian_classic_inline",
        }
    }

    pub fn parse_str(s: &str) -> Option<Self> {
        match s {
            "final_draft_rtl_block" => Some(Self::FinalDraftRtlBlock),
            "iranian_classic_inline" => Some(Self::IranianClassicInline),
            _ => None,
        }
    }
}

impl PaperSize {
    pub fn as_str(&self) -> &'static str {
        match self {
            Self::A4 => "a4",
            Self::Letter => "letter",
        }
    }

    pub fn parse_str(s: &str) -> Option<Self> {
        match s {
            "a4" => Some(Self::A4),
            "letter" => Some(Self::Letter),
            _ => None,
        }
    }
}

pub fn font_family_name(font_preset: &str) -> &'static str {
    if font_preset.eq_ignore_ascii_case("parastoo") {
        "Parastoo"
    } else {
        "Vazirmatn"
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ElementKind {
    ActHeading,     // پرده اول
    SceneHeading,   // داخلی. آپارتمان سارا - شب | صحنه اول
    Action,         // کنش / توضیح صحنه
    Character,      // نام شخصیت
    Parenthetical,  // (با تردید)
    Dialogue,       // دیالوگ
    DualDialogue,   // دیالوگ همزمان
    StageDirection, // میزانسن / دستور صحنه (Stage Play)
    Transition,     // برش به: / تاریکی صحنه.
    Shot,           // نمای نزدیک
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum TextAlign {
    Start,
    Center,
    End,
}

#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
pub struct ElementGeometry {
    pub inset_start_mm: f32,
    pub inset_end_mm: f32,
    pub width_mm: f32,
    pub align: TextAlign,
    pub bold: bool,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct LayoutPreset {
    pub style: LayoutStyle,
    pub paper_size: PaperSize,
    pub page_width_mm: f32,
    pub page_height_mm: f32,
    pub margin_top_mm: f32,
    pub margin_bottom_mm: f32,
    pub margin_inline_start_mm: f32,
    pub margin_inline_end_mm: f32,
    pub printable_width_mm: f32,
    pub body_font_pt: f32,
    pub line_height_ratio: f32,
    pub line_height_mm: f32,
    pub lines_per_page: usize,
    pub keep_with_next_min_lines: usize,
    pub speaker_column_mm: Option<f32>,
    pub speaker_gutter_mm: Option<f32>,
    pub scene_heading: ElementGeometry,
    pub action: ElementGeometry,
    pub character: ElementGeometry,
    pub parenthetical: ElementGeometry,
    pub dialogue: ElementGeometry,
    pub stage_direction: ElementGeometry,
    pub transition: ElementGeometry,
}

impl LayoutPreset {
    pub fn for_layout(style: LayoutStyle, paper_size: PaperSize) -> Self {
        let (page_width_mm, page_height_mm, lines_per_page) = match paper_size {
            PaperSize::A4 => (210.0, 297.0, 32),
            PaperSize::Letter => (215.9, 279.4, 30),
        };
        let margin_top_mm = 25.0;
        let margin_bottom_mm = 25.0;
        let margin_inline_start_mm = 32.0;
        let margin_inline_end_mm = 22.0;
        let printable_width_mm = page_width_mm - margin_inline_start_mm - margin_inline_end_mm;

        let full = ElementGeometry {
            inset_start_mm: 0.0,
            inset_end_mm: 0.0,
            width_mm: printable_width_mm,
            align: TextAlign::Start,
            bold: false,
        };
        let scene_heading = ElementGeometry { bold: true, ..full };
        let transition = ElementGeometry {
            align: TextAlign::End,
            ..full
        };

        let (speaker_column_mm, speaker_gutter_mm, character, parenthetical, dialogue, stage_direction) =
            match style {
                LayoutStyle::FinalDraftRtlBlock => {
                    let s = printable_width_mm / 156.0;
                    let character = ElementGeometry {
                        inset_start_mm: 52.0 * s,
                        inset_end_mm: 38.0 * s,
                        width_mm: 66.0 * s,
                        align: TextAlign::Center,
                        bold: true,
                    };
                    let parenthetical = ElementGeometry {
                        inset_start_mm: 40.0 * s,
                        inset_end_mm: 36.0 * s,
                        width_mm: 80.0 * s,
                        align: TextAlign::Start,
                        bold: false,
                    };
                    let dialogue = ElementGeometry {
                        inset_start_mm: 28.0 * s,
                        inset_end_mm: 28.0 * s,
                        width_mm: 100.0 * s,
                        align: TextAlign::Start,
                        bold: false,
                    };
                    (None, None, character, parenthetical, dialogue, full)
                }
                LayoutStyle::IranianClassicInline => {
                    let speaker_w = 34.0;
                    let gutter_w = 4.0;
                    let dialogue_start = speaker_w + gutter_w;
                    let dialogue_w = printable_width_mm - dialogue_start;
                    let character = ElementGeometry {
                        inset_start_mm: 0.0,
                        inset_end_mm: printable_width_mm - speaker_w,
                        width_mm: speaker_w,
                        align: TextAlign::Start,
                        bold: true,
                    };
                    let dialogue = ElementGeometry {
                        inset_start_mm: dialogue_start,
                        inset_end_mm: 0.0,
                        width_mm: dialogue_w,
                        align: TextAlign::Start,
                        bold: false,
                    };
                    let parenthetical = dialogue;
                    let stage_direction = ElementGeometry {
                        inset_start_mm: 8.0,
                        inset_end_mm: 8.0,
                        width_mm: printable_width_mm - 16.0,
                        align: TextAlign::Start,
                        bold: false,
                    };
                    (
                        Some(speaker_w),
                        Some(gutter_w),
                        character,
                        parenthetical,
                        dialogue,
                        stage_direction,
                    )
                }
            };

        Self {
            style,
            paper_size,
            page_width_mm,
            page_height_mm,
            margin_top_mm,
            margin_bottom_mm,
            margin_inline_start_mm,
            margin_inline_end_mm,
            printable_width_mm,
            body_font_pt: 12.0,
            line_height_ratio: 1.8,
            line_height_mm: 7.6,
            lines_per_page,
            keep_with_next_min_lines: 2,
            speaker_column_mm,
            speaker_gutter_mm,
            scene_heading,
            action: full,
            character,
            parenthetical,
            dialogue,
            stage_direction,
            transition,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct ScriptBlock {
    pub id: String,
    pub kind: ElementKind,
    pub text: String,
    pub scene_number: Option<String>,
    pub synopsis: Option<String>,
    pub color_tag: Option<String>,
    pub dual_columns: Option<Box<(Vec<ScriptBlock>, Vec<ScriptBlock>)>>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct BeatCard {
    pub id: String,
    pub title: String,
    pub body: String,
    pub act_lane: u8,
    pub x: f32,
    pub y: f32,
    pub color: String,
    pub linked_scene_id: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct TitlePage {
    pub title: String,
    pub subtitle: Option<String>,
    pub author: String,
    pub adaptor_or_translator: Option<String>,
    pub contact: Option<String>,
    pub draft_date: Option<String>,
    pub copyright_note: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct ScriptDocument {
    pub id: String,
    pub mode: ScriptMode,
    pub layout_style: LayoutStyle,
    pub font_preset: String,
    pub paper_size: PaperSize,
    pub watermark_text: Option<String>,
    pub title_page: TitlePage,
    pub blocks: Vec<ScriptBlock>,
    pub beats: Vec<BeatCard>,
    pub custom_smart_type: Vec<(String, String)>,
}

/// Generates a new UUID v4 string identifier for AST nodes and projects.
pub fn new_id() -> String {
    uuid::Uuid::new_v4().to_string()
}

fn make_block(id: &str, kind: ElementKind, text: &str) -> ScriptBlock {
    ScriptBlock {
        id: id.to_string(),
        kind,
        text: text.to_string(),
        scene_number: None,
        synopsis: None,
        color_tag: None,
        dual_columns: None,
    }
}

/// Creates a blank document ready to edit with one empty `SceneHeading` block.
pub fn blank_document(mode: ScriptMode, layout_style: LayoutStyle) -> ScriptDocument {
    let font_preset = match layout_style {
        LayoutStyle::IranianClassicInline => "parastoo",
        LayoutStyle::FinalDraftRtlBlock => "vazirmatn",
    };
    ScriptDocument {
        id: new_id(),
        mode,
        layout_style,
        font_preset: font_preset.to_string(),
        paper_size: PaperSize::A4,
        watermark_text: None,
        title_page: TitlePage {
            title: String::new(),
            subtitle: None,
            author: String::new(),
            adaptor_or_translator: None,
            contact: None,
            draft_date: None,
            copyright_note: None,
        },
        blocks: vec![ScriptBlock {
            id: new_id(),
            kind: ElementKind::SceneHeading,
            text: String::new(),
            scene_number: Some("۱".to_string()),
            synopsis: None,
            color_tag: None,
            dual_columns: None,
        }],
        beats: vec![],
        custom_smart_type: vec![],
    }
}

/// Bundled Persian starter screenplay (`فیلمنامه`).
pub fn starter_screenplay() -> ScriptDocument {
    let mut s1 = make_block("sp-sc-1", ElementKind::SceneHeading, "داخلی. کافه نادری - شب");
    s1.scene_number = Some("۱".to_string());
    s1.synopsis = Some("آرش و سارا پس از سه سال روبه‌روی هم می‌نشینند و درباره نامه گم‌شده حرف می‌زنند.".to_string());
    s1.color_tag = Some("crimson".to_string());

    let mut s2 = make_block("sp-sc-2", ElementKind::SceneHeading, "خارجی. خیابان جمهوری - شب");
    s2.scene_number = Some("۲".to_string());
    s2.synopsis = Some("سارا زیر باران به سوی ایستگاه مترو می‌دود و پاکت مهروموم‌شده را پنهان می‌کند.".to_string());
    s2.color_tag = Some("brass".to_string());

    let mut s3 = make_block("sp-sc-3", ElementKind::SceneHeading, "داخلی. آپارتمان سارا - سحر");
    s3.scene_number = Some("۳".to_string());
    s3.synopsis = Some("سارا پاکت را می‌گشاید؛ تنها یک کلید برنجی قدیمی داخل آن است.".to_string());
    s3.color_tag = Some("slate".to_string());

    let dual = ScriptBlock {
        id: "sp-dual-1".to_string(),
        kind: ElementKind::DualDialogue,
        text: String::new(),
        scene_number: None,
        synopsis: None,
        color_tag: None,
        dual_columns: Some(Box::new((
            vec![
                make_block("sp-dual-1-a1", ElementKind::Character, "سارا"),
                make_block("sp-dual-1-a2", ElementKind::Dialogue, "قرار نبود امروز بیایی!"),
            ],
            vec![
                make_block("sp-dual-1-b1", ElementKind::Character, "آرش"),
                make_block("sp-dual-1-b2", ElementKind::Dialogue, "چاره دیگری نداشتم؛ فقط گوش کن."),
            ],
        ))),
    };

    ScriptDocument {
        id: "starter-screenplay".to_string(),
        mode: ScriptMode::Screenplay,
        layout_style: LayoutStyle::FinalDraftRtlBlock,
        font_preset: "vazirmatn".to_string(),
        paper_size: PaperSize::A4,
        watermark_text: None,
        title_page: TitlePage {
            title: "چای سرد در کافه نادری".to_string(),
            subtitle: Some("فیلمنامه کوتاه".to_string()),
            author: "کیوان فرهادی".to_string(),
            adaptor_or_translator: None,
            contact: Some("دفتر تولید فیلمنامه، تهران".to_string()),
            draft_date: Some("زمستان ۱۴۰۵".to_string()),
            copyright_note: Some("نسخه نخست — تمام حقوق محفوظ است.".to_string()),
        },
        blocks: vec![
            s1,
            make_block(
                "sp-b-1",
                ElementKind::Action,
                "بخار آرام از دو فنجان چای تازه بالا می‌رود. ساعت دیواری کافه آرام تیک‌تاک می‌کند. سارا، آرام و محتاط، به پاکت کرم‌رنگ روی میز خیره شده است.",
            ),
            make_block("sp-b-2", ElementKind::Character, "آرش"),
            make_block("sp-b-3", ElementKind::Parenthetical, "(آهسته، بی‌آنکه سر بلند کند)"),
            make_block(
                "sp-b-4",
                ElementKind::Dialogue,
                "فکر می‌کردم دیگر این طرف‌ها نمی‌آیی. سه سال زمان کمی نیست، سارا.",
            ),
            make_block("sp-b-5", ElementKind::Character, "سارا"),
            make_block(
                "sp-b-6",
                ElementKind::Dialogue,
                "من فقط برای پس دادن «آن نامه» آمده‌ام. اگر بازش کرده بودی، همه چیز تمام می‌شد.",
            ),
            dual,
            make_block("sp-b-7", ElementKind::Transition, "برش به:"),
            s2,
            make_block(
                "sp-b-8",
                ElementKind::Action,
                "باران ریز روی سنگ‌فرش خیس خیابان می‌بارد. چراغ‌های نئون در چاله‌های آب می‌لرزند. سارا پاکت را زیر بارانی خاکستری‌اش می‌گذارد و تند قدم برمی‌دارد.",
            ),
            make_block("sp-b-9", ElementKind::Character, "سارا (صدای خارج از صحنه)"),
            make_block(
                "sp-b-10",
                ElementKind::Dialogue,
                "بعضی رازها نباید در نور روز خوانده شوند؛ اما تا سپیده‌دم هنوز چند ساعت فرصت هست.",
            ),
            make_block("sp-b-11", ElementKind::Transition, "حل شدن در:"),
            s3,
            make_block(
                "sp-b-12",
                ElementKind::Action,
                "نور کم‌رنگ آبی از لابه‌لای پرده تور به داخل می‌تابد. سارا پاکت را می‌گشاید. یک کلید برنجی قدیمی و یادداشتی کوتاه روی میز می‌افتد.",
            ),
            make_block("sp-b-13", ElementKind::Character, "سارا"),
            make_block("sp-b-14", ElementKind::Dialogue, "پس درِ انبار قدیم هنوز بسته نشده است؟"),
        ],
        beats: vec![
            BeatCard {
                id: "sp-beat-1".to_string(),
                title: "دیدار در کافه نادری".to_string(),
                body: "سارا با پاکت مهروموم‌شده می‌آید و آرش تلاش می‌کند گفت‌وگو را نگه دارد.".to_string(),
                act_lane: 1,
                x: 40.0,
                y: 48.0,
                color: "crimson".to_string(),
                linked_scene_id: Some("sp-sc-1".to_string()),
            },
            BeatCard {
                id: "sp-beat-2".to_string(),
                title: "گریز در باران".to_string(),
                body: "تردید سارا درباره افشای محتوای نامه در مسیر بازگشت به خانه.".to_string(),
                act_lane: 2,
                x: 40.0,
                y: 168.0,
                color: "brass".to_string(),
                linked_scene_id: Some("sp-sc-2".to_string()),
            },
            BeatCard {
                id: "sp-beat-3".to_string(),
                title: "کلید برنجی".to_string(),
                body: "کشف کلید انبار قدیم مسیر تازه داستان را برای پرده سوم می‌گشاید.".to_string(),
                act_lane: 3,
                x: 40.0,
                y: 288.0,
                color: "slate".to_string(),
                linked_scene_id: Some("sp-sc-3".to_string()),
            },
        ],
        custom_smart_type: vec![
            ("character".to_string(), "سارا".to_string()),
            ("character".to_string(), "آرش".to_string()),
            ("location".to_string(), "کافه نادری".to_string()),
        ],
    }
}

/// Bundled Persian starter stage play (`نمایشنامه`) in classic Iranian inline layout.
pub fn starter_stage_play() -> ScriptDocument {
    let mut sc1 = make_block("st-sc-1", ElementKind::SceneHeading, "صحنه اول: اتاق تمرین تئاتر");
    sc1.scene_number = Some("۱".to_string());
    sc1.synopsis = Some("مهدی و مینا پیش از اجرای نهایی درباره پایان‌بندی نمایش اختلاف نظر دارند.".to_string());
    sc1.color_tag = Some("crimson".to_string());

    let mut sc2 = make_block("st-sc-2", ElementKind::SceneHeading, "صحنه دوم: لبه سن زیر نور موضعی");
    sc2.scene_number = Some("۲".to_string());
    sc2.synopsis = Some("چراغ‌ها فرو می‌نشینند و مینا تک‌گویی نهایی را روی صحنه خالی اجرا می‌کند.".to_string());
    sc2.color_tag = Some("brass".to_string());

    ScriptDocument {
        id: "starter-stage-play".to_string(),
        mode: ScriptMode::StagePlay,
        layout_style: LayoutStyle::IranianClassicInline,
        font_preset: "parastoo".to_string(),
        paper_size: PaperSize::A4,
        watermark_text: None,
        title_page: TitlePage {
            title: "پرده آخر در سکوت".to_string(),
            subtitle: Some("نمایشنامه در یک پرده".to_string()),
            author: "نگار رضوی".to_string(),
            adaptor_or_translator: None,
            contact: Some("کارگاه نمایش شهر، تهران".to_string()),
            draft_date: Some("پاییز ۱۴۰۵".to_string()),
            copyright_note: Some("ویرایش اجرایی برای صحنه.".to_string()),
        },
        blocks: vec![
            make_block("st-act-1", ElementKind::ActHeading, "پرده اول"),
            sc1,
            make_block(
                "st-b-1",
                ElementKind::StageDirection,
                "(دو صندلی چوبی در مرکز صحنه قرار دارد. چراغ کاری بالای سر بازیگران روشن است. مهدی دفترچه یادداشت را ورق می‌زند.)",
            ),
            make_block("st-b-2", ElementKind::Character, "مهدی"),
            make_block(
                "st-b-3",
                ElementKind::Dialogue,
                "اگر در خط آخر سکوت کنی، تماشاگر خودش جمله ناتمام را در ذهنش می‌سازد.",
            ),
            make_block("st-b-4", ElementKind::Character, "مینا"),
            make_block("st-b-5", ElementKind::Parenthetical, "(با لبخند خسته)"),
            make_block(
                "st-b-6",
                ElementKind::Dialogue,
                "همیشه سکوت را به حرف زدن ترجیح می‌دهی. اما صحنه جای پنهان شدن نیست، مهدی.",
            ),
            sc2,
            make_block(
                "st-b-7",
                ElementKind::StageDirection,
                "(نور عمومی خاموش می‌شود و تنها یک دایره گرم روی مینا می‌ماند. صدای دور شهر آرام محو می‌شود.)",
            ),
            make_block("st-b-8", ElementKind::Character, "مینا"),
            make_block(
                "st-b-9",
                ElementKind::Dialogue,
                "وقتی پرده بیفتد، هیچ‌کس یادش نمی‌ماند کدام دیالوگ را از حفظ گفتیم؛ تنها لحظه‌ای می‌ماند که راست گفتیم.",
            ),
            make_block("st-b-10", ElementKind::Transition, "تاریکی صحنه."),
        ],
        beats: vec![
            BeatCard {
                id: "st-beat-1".to_string(),
                title: "تنش در تمرین آخر".to_string(),
                body: "برخورد نگاه مینا و مهدی درباره پایان نمایش.".to_string(),
                act_lane: 1,
                x: 40.0,
                y: 48.0,
                color: "crimson".to_string(),
                linked_scene_id: Some("st-sc-1".to_string()),
            },
            BeatCard {
                id: "st-beat-2".to_string(),
                title: "تک‌گویی زیر نور موضعی".to_string(),
                body: "مینا به حقیقت عاطفی شخصیت می‌رسد و صحنه در سکوت تمام می‌شود.".to_string(),
                act_lane: 3,
                x: 40.0,
                y: 168.0,
                color: "brass".to_string(),
                linked_scene_id: Some("st-sc-2".to_string()),
            },
        ],
        custom_smart_type: vec![
            ("character".to_string(), "مینا".to_string()),
            ("character".to_string(), "مهدی".to_string()),
        ],
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn approx_eq(a: f32, b: f32) -> bool {
        (a - b).abs() < 0.05
    }

    #[test]
    fn a4_final_draft_rtl_block_matches_locked_spec() {
        let p = LayoutPreset::for_layout(LayoutStyle::FinalDraftRtlBlock, PaperSize::A4);
        assert!(approx_eq(p.page_width_mm, 210.0));
        assert!(approx_eq(p.page_height_mm, 297.0));
        assert!(approx_eq(p.margin_top_mm, 25.0));
        assert!(approx_eq(p.margin_bottom_mm, 25.0));
        assert!(approx_eq(p.margin_inline_start_mm, 32.0));
        assert!(approx_eq(p.margin_inline_end_mm, 22.0));
        assert!(approx_eq(p.printable_width_mm, 156.0));
        assert!(approx_eq(p.body_font_pt, 12.0));
        assert!(approx_eq(p.line_height_ratio, 1.8));
        assert!(approx_eq(p.line_height_mm, 7.6));
        assert_eq!(p.lines_per_page, 32);
        assert_eq!(p.keep_with_next_min_lines, 2);
        assert_eq!(p.speaker_column_mm, None);
        assert_eq!(p.speaker_gutter_mm, None);

        assert!(approx_eq(p.scene_heading.width_mm, 156.0));
        assert!(approx_eq(p.action.width_mm, 156.0));
        assert!(approx_eq(p.stage_direction.width_mm, 156.0));
        assert!(approx_eq(p.character.inset_start_mm, 52.0));
        assert!(approx_eq(p.character.inset_end_mm, 38.0));
        assert!(approx_eq(p.character.width_mm, 66.0));
        assert_eq!(p.character.align, TextAlign::Center);
        assert!(p.character.bold);
        assert!(approx_eq(p.dialogue.inset_start_mm, 28.0));
        assert!(approx_eq(p.dialogue.inset_end_mm, 28.0));
        assert!(approx_eq(p.dialogue.width_mm, 100.0));
        assert!(approx_eq(p.parenthetical.inset_start_mm, 40.0));
        assert!(approx_eq(p.parenthetical.inset_end_mm, 36.0));
        assert!(approx_eq(p.parenthetical.width_mm, 80.0));
        assert_eq!(p.transition.align, TextAlign::End);
    }

    #[test]
    fn a4_iranian_classic_inline_matches_locked_spec() {
        let p = LayoutPreset::for_layout(LayoutStyle::IranianClassicInline, PaperSize::A4);
        assert!(approx_eq(p.printable_width_mm, 156.0));
        assert_eq!(p.speaker_column_mm, Some(34.0));
        assert_eq!(p.speaker_gutter_mm, Some(4.0));
        assert!(approx_eq(p.character.width_mm, 34.0));
        assert!(p.character.bold);
        assert!(approx_eq(p.dialogue.inset_start_mm, 38.0));
        assert!(approx_eq(p.dialogue.width_mm, 118.0));
        assert!(approx_eq(p.parenthetical.inset_start_mm, 38.0));
        assert!(approx_eq(p.parenthetical.width_mm, 118.0));
        assert!(approx_eq(p.stage_direction.inset_start_mm, 8.0));
        assert!(approx_eq(p.stage_direction.inset_end_mm, 8.0));
        assert!(approx_eq(p.stage_direction.width_mm, 140.0));
    }

    #[test]
    fn letter_scales_final_draft_and_expands_classic_dialogue() {
        let fd = LayoutPreset::for_layout(LayoutStyle::FinalDraftRtlBlock, PaperSize::Letter);
        assert!(approx_eq(fd.page_width_mm, 215.9));
        assert!(approx_eq(fd.page_height_mm, 279.4));
        assert!(approx_eq(fd.printable_width_mm, 161.9));
        assert_eq!(fd.lines_per_page, 30);
        let scale = 161.9 / 156.0;
        assert!(approx_eq(fd.dialogue.width_mm, 100.0 * scale));
        assert!(approx_eq(fd.character.width_mm, 66.0 * scale));

        let classic = LayoutPreset::for_layout(LayoutStyle::IranianClassicInline, PaperSize::Letter);
        assert_eq!(classic.speaker_column_mm, Some(34.0));
        assert_eq!(classic.speaker_gutter_mm, Some(4.0));
        assert!(approx_eq(classic.dialogue.width_mm, 123.9));
        assert_eq!(classic.lines_per_page, 30);
    }

    #[test]
    fn script_document_json_round_trip() {
        let doc = ScriptDocument {
            id: "doc-1".into(),
            mode: ScriptMode::StagePlay,
            layout_style: LayoutStyle::IranianClassicInline,
            font_preset: "parastoo".into(),
            paper_size: PaperSize::A4,
            watermark_text: Some("نسخه پیش‌نویس".into()),
            title_page: TitlePage {
                title: "کافه نادری".into(),
                subtitle: Some("نمایشنامه در دو پرده".into()),
                author: "سارا مرادی".into(),
                adaptor_or_translator: None,
                contact: Some("info@example.ir".into()),
                draft_date: Some("2026-12-22".into()),
                copyright_note: None,
            },
            blocks: vec![
                ScriptBlock {
                    id: "b1".into(),
                    kind: ElementKind::SceneHeading,
                    text: "داخلی. کافه نادری - شب".into(),
                    scene_number: Some("۱".into()),
                    synopsis: Some("آغاز دیدار".into()),
                    color_tag: Some("brass".into()),
                    dual_columns: None,
                },
                ScriptBlock {
                    id: "b2".into(),
                    kind: ElementKind::DualDialogue,
                    text: String::new(),
                    scene_number: None,
                    synopsis: None,
                    color_tag: None,
                    dual_columns: Some(Box::new((
                        vec![ScriptBlock {
                            id: "b2l".into(),
                            kind: ElementKind::Character,
                            text: "سارا".into(),
                            scene_number: None,
                            synopsis: None,
                            color_tag: None,
                            dual_columns: None,
                        }],
                        vec![ScriptBlock {
                            id: "b2r".into(),
                            kind: ElementKind::Dialogue,
                            text: "باید بریم.".into(),
                            scene_number: None,
                            synopsis: None,
                            color_tag: None,
                            dual_columns: None,
                        }],
                    ))),
                },
            ],
            beats: vec![BeatCard {
                id: "bt1".into(),
                title: "پرده اول".into(),
                body: "ورود شخصیت‌ها".into(),
                act_lane: 1,
                x: 12.5,
                y: 40.0,
                color: "crimson".into(),
                linked_scene_id: Some("b1".into()),
            }],
            custom_smart_type: vec![("character".into(), "کافه چی".into())],
        };

        let json = serde_json::to_string(&doc).expect("serialize");
        let parsed: ScriptDocument = serde_json::from_str(&json).expect("deserialize");
        assert_eq!(parsed, doc);
    }
}
