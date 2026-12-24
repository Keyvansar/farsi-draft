//! Unified Script AST, Template definitions, and canonical shared `LayoutPreset` geometry for Farsi Draft.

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

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "snake_case")]
pub enum ScriptDirection {
    #[default]
    Rtl,
    Ltr,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "snake_case")]
pub enum BlockDirection {
    #[default]
    Auto,
    Rtl,
    Ltr,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum InlineMark {
    Bold,
    Italic,
    Underline,
    Highlight,
    InlineParenthetical,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum DialogueLayout {
    StackedBlock,
    InlineHangingColumn,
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

impl ScriptDirection {
    pub fn as_str(&self) -> &'static str {
        match self {
            Self::Rtl => "rtl",
            Self::Ltr => "ltr",
        }
    }

    pub fn parse_str(s: &str) -> Option<Self> {
        match s {
            "rtl" => Some(Self::Rtl),
            "ltr" => Some(Self::Ltr),
            _ => None,
        }
    }
}

impl BlockDirection {
    pub fn as_str(&self) -> &'static str {
        match self {
            Self::Auto => "auto",
            Self::Rtl => "rtl",
            Self::Ltr => "ltr",
        }
    }

    pub fn parse_str(s: &str) -> Option<Self> {
        match s {
            "auto" => Some(Self::Auto),
            "rtl" => Some(Self::Rtl),
            "ltr" => Some(Self::Ltr),
            _ => None,
        }
    }
}

impl InlineMark {
    pub fn as_str(&self) -> &'static str {
        match self {
            Self::Bold => "bold",
            Self::Italic => "italic",
            Self::Underline => "underline",
            Self::Highlight => "highlight",
            Self::InlineParenthetical => "inline_parenthetical",
        }
    }

    pub fn parse_str(s: &str) -> Option<Self> {
        match s {
            "bold" => Some(Self::Bold),
            "italic" => Some(Self::Italic),
            "underline" => Some(Self::Underline),
            "highlight" => Some(Self::Highlight),
            "inline_parenthetical" => Some(Self::InlineParenthetical),
            _ => None,
        }
    }
}

impl DialogueLayout {
    pub fn as_str(&self) -> &'static str {
        match self {
            Self::StackedBlock => "stacked_block",
            Self::InlineHangingColumn => "inline_hanging_column",
        }
    }

    pub fn parse_str(s: &str) -> Option<Self> {
        match s {
            "stacked_block" => Some(Self::StackedBlock),
            "inline_hanging_column" => Some(Self::InlineHangingColumn),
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

pub fn default_template_id_for_layout(style: LayoutStyle) -> &'static str {
    match style {
        LayoutStyle::FinalDraftRtlBlock => "final_draft_rtl_block",
        LayoutStyle::IranianClassicInline => "iranian_classic_inline",
    }
}

fn default_template_id() -> String {
    "final_draft_rtl_block".to_string()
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
    GhostBeat,      // یادداشت ساختاری غیرچاپی
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum TextAlign {
    Start,
    Center,
    End,
    Justify,
}

impl TextAlign {
    pub fn as_str(&self) -> &'static str {
        match self {
            Self::Start => "start",
            Self::Center => "center",
            Self::End => "end",
            Self::Justify => "justify",
        }
    }

    pub fn parse_str(s: &str) -> Option<Self> {
        match s {
            "start" => Some(Self::Start),
            "center" => Some(Self::Center),
            "end" => Some(Self::End),
            "justify" => Some(Self::Justify),
            _ => None,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct TextSpan {
    pub text: String,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub marks: Vec<InlineMark>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct ElementStyleSpec {
    #[serde(default)]
    pub font_family: Option<String>,
    #[serde(default)]
    pub latin_font_family: Option<String>,
    pub font_size_pt: f32,
    pub bold: bool,
    pub italic: bool,
    pub underline: bool,
    pub align: TextAlign,
    pub indent_start_mm: f32,
    pub indent_end_mm: f32,
    pub space_before_pt: f32,
    pub space_after_pt: f32,
    pub line_height_ratio: f32,
    pub keep_with_next: bool,
    pub muted: bool,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct TemplateDefinition {
    pub id: String,
    pub name_fa: String,
    pub name_en: String,
    pub is_builtin: bool,
    pub base_mode: ScriptMode,
    pub paper_size: PaperSize,
    pub default_direction: ScriptDirection,
    pub per_block_auto_dir: bool,
    pub page_width_mm: f32,
    pub page_height_mm: f32,
    pub margin_top_mm: f32,
    pub margin_bottom_mm: f32,
    pub margin_inline_start_mm: f32,
    pub margin_inline_end_mm: f32,
    pub default_font_family: String,
    pub default_latin_font_family: String,
    pub dialogue_layout: DialogueLayout,
    pub speaker_column_mm: f32,
    pub speaker_gutter_mm: f32,
    pub speaker_suffix: String,
    pub auto_inline_parenthetical: bool,
    pub act_heading: ElementStyleSpec,
    pub scene_heading: ElementStyleSpec,
    pub action: ElementStyleSpec,
    pub character: ElementStyleSpec,
    pub parenthetical: ElementStyleSpec,
    pub inline_parenthetical: ElementStyleSpec,
    pub dialogue: ElementStyleSpec,
    pub stage_direction: ElementStyleSpec,
    pub transition: ElementStyleSpec,
    pub shot: ElementStyleSpec,
}

fn base_style(font_size_pt: f32, line_height_ratio: f32) -> ElementStyleSpec {
    ElementStyleSpec {
        font_family: None,
        latin_font_family: None,
        font_size_pt,
        bold: false,
        italic: false,
        underline: false,
        align: TextAlign::Start,
        indent_start_mm: 0.0,
        indent_end_mm: 0.0,
        space_before_pt: 0.0,
        space_after_pt: 4.0,
        line_height_ratio,
        keep_with_next: false,
        muted: false,
    }
}

fn template_final_draft_rtl_block(paper_size: PaperSize, font_family: &str) -> TemplateDefinition {
    let (page_width_mm, page_height_mm) = match paper_size {
        PaperSize::A4 => (210.0, 297.0),
        PaperSize::Letter => (215.9, 279.4),
    };
    let margin_top_mm = 25.0;
    let margin_bottom_mm = 25.0;
    let margin_inline_start_mm = 32.0;
    let margin_inline_end_mm = 22.0;
    let printable_w = page_width_mm - margin_inline_start_mm - margin_inline_end_mm;
    let s = printable_w / 156.0;

    let mut act_heading = base_style(14.0, 1.8);
    act_heading.bold = true;
    act_heading.underline = true;
    act_heading.align = TextAlign::Center;
    act_heading.space_before_pt = 14.0;
    act_heading.space_after_pt = 10.0;
    act_heading.keep_with_next = true;

    let mut scene_heading = base_style(12.0, 1.8);
    scene_heading.bold = true;
    scene_heading.space_before_pt = 12.0;
    scene_heading.space_after_pt = 5.5;
    scene_heading.keep_with_next = true;

    let mut action = base_style(12.0, 1.8);
    action.space_before_pt = 4.0;
    action.space_after_pt = 6.5;

    let mut character = base_style(12.0, 1.8);
    character.bold = true;
    character.align = TextAlign::Center;
    character.indent_start_mm = 52.0 * s;
    character.indent_end_mm = 38.0 * s;
    character.space_before_pt = 9.0;
    character.space_after_pt = 2.0;
    character.keep_with_next = true;

    let mut parenthetical = base_style(12.0, 1.8);
    parenthetical.indent_start_mm = 40.0 * s;
    parenthetical.indent_end_mm = 36.0 * s;
    parenthetical.space_before_pt = 1.0;
    parenthetical.space_after_pt = 1.5;
    parenthetical.keep_with_next = true;

    let mut inline_parenthetical = base_style(10.5, 1.8);
    inline_parenthetical.italic = true;
    inline_parenthetical.muted = true;

    let mut dialogue = base_style(12.0, 1.8);
    dialogue.indent_start_mm = 28.0 * s;
    dialogue.indent_end_mm = 28.0 * s;
    dialogue.space_before_pt = 2.0;
    dialogue.space_after_pt = 5.5;

    let mut stage_direction = base_style(12.0, 1.8);
    stage_direction.italic = true;
    stage_direction.space_before_pt = 4.0;
    stage_direction.space_after_pt = 6.5;

    let mut transition = base_style(12.0, 1.8);
    transition.bold = true;
    transition.align = TextAlign::End;
    transition.space_before_pt = 7.0;
    transition.space_after_pt = 9.5;

    let mut shot = base_style(12.0, 1.8);
    shot.bold = true;
    shot.space_before_pt = 9.5;
    shot.space_after_pt = 5.0;
    shot.keep_with_next = true;

    TemplateDefinition {
        id: "final_draft_rtl_block".to_string(),
        name_fa: "قالب مدرن فیلمنامه".to_string(),
        name_en: "Modern Screenplay (RTL)".to_string(),
        is_builtin: true,
        base_mode: ScriptMode::Screenplay,
        paper_size,
        default_direction: ScriptDirection::Rtl,
        per_block_auto_dir: false,
        page_width_mm,
        page_height_mm,
        margin_top_mm,
        margin_bottom_mm,
        margin_inline_start_mm,
        margin_inline_end_mm,
        default_font_family: font_family.to_string(),
        default_latin_font_family: "IBM Plex Sans".to_string(),
        dialogue_layout: DialogueLayout::StackedBlock,
        speaker_column_mm: 0.0,
        speaker_gutter_mm: 0.0,
        speaker_suffix: String::new(),
        auto_inline_parenthetical: false,
        act_heading,
        scene_heading,
        action,
        character,
        parenthetical,
        inline_parenthetical,
        dialogue,
        stage_direction,
        transition,
        shot,
    }
}

fn template_iranian_classic_inline(paper_size: PaperSize, font_family: &str) -> TemplateDefinition {
    let (page_width_mm, page_height_mm) = match paper_size {
        PaperSize::A4 => (210.0, 297.0),
        PaperSize::Letter => (215.9, 279.4),
    };
    let margin_top_mm = 25.0;
    let margin_bottom_mm = 25.0;
    let margin_inline_start_mm = 32.0;
    let margin_inline_end_mm = 22.0;
    let printable_w = page_width_mm - margin_inline_start_mm - margin_inline_end_mm;
    let speaker_w = 34.0;
    let gutter_w = 4.0;
    let dial_start = speaker_w + gutter_w;

    let mut act_heading = base_style(14.0, 1.8);
    act_heading.bold = true;
    act_heading.underline = true;
    act_heading.align = TextAlign::Center;
    act_heading.space_before_pt = 14.0;
    act_heading.space_after_pt = 10.0;
    act_heading.keep_with_next = true;

    let mut scene_heading = base_style(12.0, 1.8);
    scene_heading.bold = true;
    scene_heading.space_before_pt = 12.0;
    scene_heading.space_after_pt = 5.5;
    scene_heading.keep_with_next = true;

    let mut action = base_style(12.0, 1.8);
    action.space_before_pt = 4.0;
    action.space_after_pt = 6.5;

    let mut character = base_style(12.0, 1.8);
    character.bold = true;
    character.align = TextAlign::Start;
    character.indent_start_mm = 0.0;
    character.indent_end_mm = printable_w - speaker_w;
    character.space_before_pt = 6.5;
    character.space_after_pt = 2.0;
    character.keep_with_next = true;

    let mut parenthetical = base_style(12.0, 1.8);
    parenthetical.indent_start_mm = dial_start;
    parenthetical.indent_end_mm = 0.0;
    parenthetical.space_before_pt = 1.0;
    parenthetical.space_after_pt = 1.5;
    parenthetical.keep_with_next = true;

    let mut inline_parenthetical = base_style(10.5, 1.8);
    inline_parenthetical.italic = true;
    inline_parenthetical.muted = true;

    let mut dialogue = base_style(12.0, 1.8);
    dialogue.indent_start_mm = dial_start;
    dialogue.indent_end_mm = 0.0;
    dialogue.space_before_pt = 0.0;
    dialogue.space_after_pt = 5.5;

    let mut stage_direction = base_style(12.0, 1.8);
    stage_direction.italic = true;
    stage_direction.indent_start_mm = 8.0;
    stage_direction.indent_end_mm = 8.0;
    stage_direction.space_before_pt = 4.0;
    stage_direction.space_after_pt = 6.5;

    let mut transition = base_style(12.0, 1.8);
    transition.bold = true;
    transition.align = TextAlign::End;
    transition.space_before_pt = 7.0;
    transition.space_after_pt = 9.5;

    let mut shot = base_style(12.0, 1.8);
    shot.bold = true;
    shot.space_before_pt = 9.5;
    shot.space_after_pt = 5.0;
    shot.keep_with_next = true;

    TemplateDefinition {
        id: "iranian_classic_inline".to_string(),
        name_fa: "قالب کلاسیک ایرانی (خانه سینما)".to_string(),
        name_en: "Iranian Classic Inline".to_string(),
        is_builtin: true,
        base_mode: ScriptMode::StagePlay,
        paper_size,
        default_direction: ScriptDirection::Rtl,
        per_block_auto_dir: false,
        page_width_mm,
        page_height_mm,
        margin_top_mm,
        margin_bottom_mm,
        margin_inline_start_mm,
        margin_inline_end_mm,
        default_font_family: font_family.to_string(),
        default_latin_font_family: "IBM Plex Sans".to_string(),
        dialogue_layout: DialogueLayout::InlineHangingColumn,
        speaker_column_mm: speaker_w,
        speaker_gutter_mm: gutter_w,
        speaker_suffix: ":".to_string(),
        auto_inline_parenthetical: true,
        act_heading,
        scene_heading,
        action,
        character,
        parenthetical,
        inline_parenthetical,
        dialogue,
        stage_direction,
        transition,
        shot,
    }
}

fn template_moscow_stage_play() -> TemplateDefinition {
    let page_width_mm = 210.0;
    let page_height_mm = 297.0;
    let margin = 25.0;
    let printable_w = page_width_mm - margin - margin;
    let speaker_w = 26.0;
    let gutter_w = 5.0;
    let dial_start = speaker_w + gutter_w;

    let mut act_heading = base_style(16.0, 1.6);
    act_heading.bold = true;
    act_heading.align = TextAlign::Center;
    act_heading.space_before_pt = 18.0;
    act_heading.space_after_pt = 12.0;
    act_heading.keep_with_next = true;

    let mut scene_heading = base_style(16.0, 1.6);
    scene_heading.bold = true;
    scene_heading.align = TextAlign::Start;
    scene_heading.space_before_pt = 18.0;
    scene_heading.space_after_pt = 10.0;
    scene_heading.keep_with_next = true;

    let mut action = base_style(11.0, 1.75);
    action.space_before_pt = 4.0;
    action.space_after_pt = 6.0;

    let mut character = base_style(12.0, 1.75);
    character.bold = false;
    character.align = TextAlign::Start;
    character.indent_start_mm = 0.0;
    character.indent_end_mm = printable_w - speaker_w;
    character.space_before_pt = 0.0;
    character.space_after_pt = 2.0;
    character.keep_with_next = true;

    let mut parenthetical = base_style(9.5, 1.6);
    parenthetical.italic = true;
    parenthetical.indent_start_mm = dial_start;
    parenthetical.indent_end_mm = 0.0;
    parenthetical.space_before_pt = 1.0;
    parenthetical.space_after_pt = 2.0;
    parenthetical.keep_with_next = true;

    let mut inline_parenthetical = base_style(9.5, 1.75);
    inline_parenthetical.italic = true;
    inline_parenthetical.muted = true;

    let mut dialogue = base_style(12.0, 1.75);
    dialogue.indent_start_mm = dial_start;
    dialogue.indent_end_mm = 0.0;
    dialogue.space_before_pt = 0.0;
    dialogue.space_after_pt = 6.0;

    let mut stage_direction = base_style(9.5, 1.65);
    stage_direction.italic = true;
    stage_direction.indent_start_mm = 20.0;
    stage_direction.indent_end_mm = 0.0;
    stage_direction.space_before_pt = 6.0;
    stage_direction.space_after_pt = 6.0;

    let mut transition = base_style(11.0, 1.75);
    transition.bold = true;
    transition.align = TextAlign::End;
    transition.space_before_pt = 8.0;
    transition.space_after_pt = 8.0;

    let mut shot = base_style(12.0, 1.75);
    shot.bold = true;
    shot.keep_with_next = true;

    TemplateDefinition {
        id: "moscow_stage_play".to_string(),
        name_fa: "نمایشنامه مسکو (بی‌لوتوس)".to_string(),
        name_en: "Moscow Stage Play (B Lotus)".to_string(),
        is_builtin: true,
        base_mode: ScriptMode::StagePlay,
        paper_size: PaperSize::A4,
        default_direction: ScriptDirection::Rtl,
        per_block_auto_dir: false,
        page_width_mm,
        page_height_mm,
        margin_top_mm: margin,
        margin_bottom_mm: margin,
        margin_inline_start_mm: margin,
        margin_inline_end_mm: margin,
        default_font_family: "B Lotus".to_string(),
        default_latin_font_family: "IBM Plex Sans".to_string(),
        dialogue_layout: DialogueLayout::InlineHangingColumn,
        speaker_column_mm: speaker_w,
        speaker_gutter_mm: gutter_w,
        speaker_suffix: String::new(),
        auto_inline_parenthetical: true,
        act_heading,
        scene_heading,
        action,
        character,
        parenthetical,
        inline_parenthetical,
        dialogue,
        stage_direction,
        transition,
        shot,
    }
}

fn template_documentary_multilingual() -> TemplateDefinition {
    let page_width_mm = 210.0;
    let page_height_mm = 297.0;
    let margin = 25.0;
    let printable_w = page_width_mm - margin - margin;
    let speaker_w = 28.0;
    let gutter_w = 5.0;
    let dial_start = speaker_w + gutter_w;

    let mut act_heading = base_style(16.0, 1.6);
    act_heading.bold = true;
    act_heading.align = TextAlign::Center;
    act_heading.space_before_pt = 18.0;
    act_heading.space_after_pt = 12.0;
    act_heading.keep_with_next = true;

    let mut scene_heading = base_style(16.0, 1.6);
    scene_heading.bold = true;
    scene_heading.align = TextAlign::Start;
    scene_heading.space_before_pt = 18.0;
    scene_heading.space_after_pt = 10.0;
    scene_heading.keep_with_next = true;

    let mut action = base_style(11.0, 1.75);
    action.space_before_pt = 4.0;
    action.space_after_pt = 6.0;

    let mut character = base_style(12.0, 1.75);
    character.bold = true;
    character.align = TextAlign::Start;
    character.indent_start_mm = 0.0;
    character.indent_end_mm = printable_w - speaker_w;
    character.space_before_pt = 0.0;
    character.space_after_pt = 2.0;
    character.keep_with_next = true;

    let mut parenthetical = base_style(9.0, 1.6);
    parenthetical.italic = true;
    parenthetical.indent_start_mm = dial_start;
    parenthetical.indent_end_mm = 0.0;
    parenthetical.space_before_pt = 1.0;
    parenthetical.space_after_pt = 2.0;
    parenthetical.keep_with_next = true;

    let mut inline_parenthetical = base_style(9.0, 1.75);
    inline_parenthetical.italic = true;
    inline_parenthetical.muted = true;

    let mut dialogue = base_style(12.0, 1.75);
    dialogue.indent_start_mm = dial_start;
    dialogue.indent_end_mm = 0.0;
    dialogue.space_before_pt = 0.0;
    dialogue.space_after_pt = 6.0;

    let mut stage_direction = base_style(9.5, 1.65);
    stage_direction.italic = true;
    stage_direction.indent_start_mm = 20.0;
    stage_direction.indent_end_mm = 0.0;
    stage_direction.space_before_pt = 6.0;
    stage_direction.space_after_pt = 6.0;

    let mut transition = base_style(11.0, 1.75);
    transition.bold = true;
    transition.align = TextAlign::End;
    transition.space_before_pt = 8.0;
    transition.space_after_pt = 8.0;

    let mut shot = base_style(12.0, 1.75);
    shot.bold = true;
    shot.keep_with_next = true;

    TemplateDefinition {
        id: "documentary_multilingual".to_string(),
        name_fa: "نمایشنامه مستند (چندزبانه)".to_string(),
        name_en: "The Documentary (Multilingual)".to_string(),
        is_builtin: true,
        base_mode: ScriptMode::StagePlay,
        paper_size: PaperSize::A4,
        default_direction: ScriptDirection::Rtl,
        per_block_auto_dir: true,
        page_width_mm,
        page_height_mm,
        margin_top_mm: margin,
        margin_bottom_mm: margin,
        margin_inline_start_mm: margin,
        margin_inline_end_mm: margin,
        default_font_family: "B Lotus".to_string(),
        default_latin_font_family: "Calibri".to_string(),
        dialogue_layout: DialogueLayout::InlineHangingColumn,
        speaker_column_mm: speaker_w,
        speaker_gutter_mm: gutter_w,
        speaker_suffix: String::new(),
        auto_inline_parenthetical: true,
        act_heading,
        scene_heading,
        action,
        character,
        parenthetical,
        inline_parenthetical,
        dialogue,
        stage_direction,
        transition,
        shot,
    }
}

pub fn builtin_templates() -> Vec<TemplateDefinition> {
    vec![
        template_final_draft_rtl_block(PaperSize::A4, "Vazirmatn"),
        template_iranian_classic_inline(PaperSize::A4, "Parastoo"),
        template_moscow_stage_play(),
        template_documentary_multilingual(),
    ]
}

impl TemplateDefinition {
    pub fn builtin_by_id(id: &str) -> Option<Self> {
        builtin_templates().into_iter().find(|t| t.id == id)
    }

    pub fn style_for_kind(&self, kind: ElementKind) -> &ElementStyleSpec {
        match kind {
            ElementKind::ActHeading => &self.act_heading,
            ElementKind::SceneHeading => &self.scene_heading,
            ElementKind::Action => &self.action,
            ElementKind::Character => &self.character,
            ElementKind::Parenthetical => &self.parenthetical,
            ElementKind::Dialogue | ElementKind::DualDialogue => &self.dialogue,
            ElementKind::StageDirection => &self.stage_direction,
            ElementKind::Transition => &self.transition,
            ElementKind::Shot => &self.shot,
            ElementKind::GhostBeat => &self.action,
        }
    }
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
        let tpl = match style {
            LayoutStyle::FinalDraftRtlBlock => template_final_draft_rtl_block(paper_size, "Vazirmatn"),
            LayoutStyle::IranianClassicInline => template_iranian_classic_inline(paper_size, "Parastoo"),
        };
        Self::from_template(&tpl)
    }

    pub fn from_template(tpl: &TemplateDefinition) -> Self {
        let style = match tpl.dialogue_layout {
            DialogueLayout::StackedBlock => LayoutStyle::FinalDraftRtlBlock,
            DialogueLayout::InlineHangingColumn => LayoutStyle::IranianClassicInline,
        };
        let printable_width_mm =
            (tpl.page_width_mm - tpl.margin_inline_start_mm - tpl.margin_inline_end_mm).max(40.0);
        let lines_per_page = match tpl.paper_size {
            PaperSize::A4 => 32,
            PaperSize::Letter => 30,
        };

        let to_geom = |spec: &ElementStyleSpec| ElementGeometry {
            inset_start_mm: spec.indent_start_mm,
            inset_end_mm: spec.indent_end_mm,
            width_mm: (printable_width_mm - spec.indent_start_mm - spec.indent_end_mm).max(16.0),
            align: spec.align,
            bold: spec.bold,
        };

        let (speaker_column_mm, speaker_gutter_mm) = match tpl.dialogue_layout {
            DialogueLayout::InlineHangingColumn if tpl.speaker_column_mm > 0.0 => {
                (Some(tpl.speaker_column_mm), Some(tpl.speaker_gutter_mm))
            }
            _ => (None, None),
        };

        let body_font_pt = tpl.dialogue.font_size_pt.max(8.0);
        let line_height_ratio = tpl.dialogue.line_height_ratio.max(1.0);
        let line_height_mm = (body_font_pt * 0.352_778 * line_height_ratio).max(5.5);

        Self {
            style,
            paper_size: tpl.paper_size,
            page_width_mm: tpl.page_width_mm,
            page_height_mm: tpl.page_height_mm,
            margin_top_mm: tpl.margin_top_mm,
            margin_bottom_mm: tpl.margin_bottom_mm,
            margin_inline_start_mm: tpl.margin_inline_start_mm,
            margin_inline_end_mm: tpl.margin_inline_end_mm,
            printable_width_mm,
            body_font_pt,
            line_height_ratio,
            line_height_mm,
            lines_per_page,
            keep_with_next_min_lines: 2,
            speaker_column_mm,
            speaker_gutter_mm,
            scene_heading: to_geom(&tpl.scene_heading),
            action: to_geom(&tpl.action),
            character: to_geom(&tpl.character),
            parenthetical: to_geom(&tpl.parenthetical),
            dialogue: to_geom(&tpl.dialogue),
            stage_direction: to_geom(&tpl.stage_direction),
            transition: to_geom(&tpl.transition),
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
    #[serde(default)]
    pub dir: Option<BlockDirection>,
    #[serde(default)]
    pub spans: Option<Vec<TextSpan>>,
    #[serde(default)]
    pub omitted: bool,
    #[serde(default)]
    pub revision_id: Option<String>,
    #[serde(default)]
    pub alternates: Option<Vec<String>>,
    #[serde(default)]
    pub active_alternate_index: Option<usize>,
    #[serde(default)]
    pub cheat_level: Option<i8>,
    #[serde(default)]
    pub bookmark_label: Option<String>,
}

impl Default for ScriptBlock {
    fn default() -> Self {
        Self {
            id: String::new(),
            kind: ElementKind::Action,
            text: String::new(),
            scene_number: None,
            synopsis: None,
            color_tag: None,
            dual_columns: None,
            dir: None,
            spans: None,
            omitted: false,
            revision_id: None,
            alternates: None,
            active_alternate_index: None,
            cheat_level: None,
            bookmark_label: None,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ScriptNote {
    pub id: String,
    pub block_id: String,
    pub body: String,
    pub color: String,
    #[serde(default)]
    pub resolved: bool,
    pub created_at_utc: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct RevisionSet {
    pub id: String,
    pub name: String,
    pub color: String,
    pub date_label: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct TagCategory {
    pub id: String,
    pub name_fa: String,
    pub name_en: String,
    pub color: String,
    pub scope: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ProductionTag {
    pub id: String,
    pub block_id: String,
    pub category_id: String,
    pub label: String,
    pub start_char: usize,
    pub end_char: usize,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ContinuationConfig {
    pub more_label_fa: String,
    pub contd_label_fa: String,
    pub more_label_en: String,
    pub contd_label_en: String,
    pub auto_contd_after_action: bool,
    pub show_scene_continued: bool,
}

impl Default for ContinuationConfig {
    fn default() -> Self {
        Self {
            more_label_fa: "(ادامه دارد)".to_string(),
            contd_label_fa: "(ادامه)".to_string(),
            more_label_en: "(MORE)".to_string(),
            contd_label_en: "(CONT'D)".to_string(),
            auto_contd_after_action: true,
            show_scene_continued: false,
        }
    }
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

#[derive(Debug, Clone, PartialEq, Default, Serialize, Deserialize)]
pub struct TitlePage {
    pub title: String,
    pub subtitle: Option<String>,
    pub author: String,
    pub adaptor_or_translator: Option<String>,
    pub contact: Option<String>,
    pub draft_date: Option<String>,
    pub copyright_note: Option<String>,
    #[serde(default)]
    pub cast_list: Option<String>,
    #[serde(default)]
    pub notes: Option<String>,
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
    #[serde(default)]
    pub script_direction: ScriptDirection,
    #[serde(default = "default_template_id")]
    pub template_id: String,
    #[serde(default)]
    pub custom_template: Option<TemplateDefinition>,
    #[serde(default)]
    pub notes: Vec<ScriptNote>,
    #[serde(default)]
    pub revisions: Vec<RevisionSet>,
    #[serde(default)]
    pub active_revision_id: Option<String>,
    #[serde(default)]
    pub scenes_locked: bool,
    #[serde(default)]
    pub tags: Vec<ProductionTag>,
    #[serde(default)]
    pub tag_categories: Option<Vec<TagCategory>>,
    #[serde(default)]
    pub continuation_config: Option<ContinuationConfig>,
}

impl Default for ScriptDocument {
    fn default() -> Self {
        Self {
            id: String::new(),
            mode: ScriptMode::Screenplay,
            layout_style: LayoutStyle::FinalDraftRtlBlock,
            font_preset: "vazirmatn".to_string(),
            paper_size: PaperSize::A4,
            watermark_text: None,
            title_page: TitlePage::default(),
            blocks: Vec::new(),
            beats: Vec::new(),
            custom_smart_type: Vec::new(),
            script_direction: ScriptDirection::Rtl,
            template_id: default_template_id(),
            custom_template: None,
            notes: Vec::new(),
            revisions: Vec::new(),
            active_revision_id: None,
            scenes_locked: false,
            tags: Vec::new(),
            tag_categories: None,
            continuation_config: None,
        }
    }
}

fn is_rtl_strong_char(c: char) -> bool {
    matches!(
        c,
        '\u{0590}'..='\u{08FF}' | '\u{FB50}'..='\u{FDFF}' | '\u{FE70}'..='\u{FEFF}'
    )
}

fn detect_text_direction(text: &str, fallback: ScriptDirection) -> ScriptDirection {
    for c in text.chars() {
        if is_rtl_strong_char(c) {
            return ScriptDirection::Rtl;
        }
        if c.is_ascii_alphabetic() || (c.is_alphabetic() && !is_rtl_strong_char(c)) {
            return ScriptDirection::Ltr;
        }
    }
    fallback
}

impl ScriptDocument {
    pub fn effective_template(&self) -> TemplateDefinition {
        let apply_paper = |mut tpl: TemplateDefinition| -> TemplateDefinition {
            if tpl.paper_size != self.paper_size {
                tpl.paper_size = self.paper_size;
                tpl.page_width_mm = match self.paper_size {
                    PaperSize::A4 => 210.0,
                    PaperSize::Letter => 215.9,
                };
                tpl.page_height_mm = match self.paper_size {
                    PaperSize::A4 => 297.0,
                    PaperSize::Letter => 279.4,
                };
            }
            tpl
        };
        if let Some(ref custom) = self.custom_template {
            return apply_paper(custom.clone());
        }
        if let Some(tpl) = TemplateDefinition::builtin_by_id(&self.template_id) {
            if self.template_id == "final_draft_rtl_block" && self.paper_size != tpl.paper_size {
                return template_final_draft_rtl_block(
                    self.paper_size,
                    font_family_name(&self.font_preset),
                );
            }
            if self.template_id == "iranian_classic_inline" && self.paper_size != tpl.paper_size {
                return template_iranian_classic_inline(
                    self.paper_size,
                    font_family_name(&self.font_preset),
                );
            }
            return apply_paper(tpl);
        }
        let font = font_family_name(&self.font_preset);
        match self.layout_style {
            LayoutStyle::FinalDraftRtlBlock => {
                template_final_draft_rtl_block(self.paper_size, font)
            }
            LayoutStyle::IranianClassicInline => {
                template_iranian_classic_inline(self.paper_size, font)
            }
        }
    }

    pub fn resolve_block_dir(
        &self,
        block: &ScriptBlock,
        tpl: &TemplateDefinition,
    ) -> ScriptDirection {
        match block.dir {
            Some(BlockDirection::Rtl) => ScriptDirection::Rtl,
            Some(BlockDirection::Ltr) => ScriptDirection::Ltr,
            None | Some(BlockDirection::Auto) => {
                if tpl.per_block_auto_dir {
                    detect_text_direction(&block.text, self.script_direction)
                } else {
                    self.script_direction
                }
            }
        }
    }

    /// Returns `(more_label, contd_label)` honoring `continuation_config` and `script_direction`.
    pub fn continuation_labels(&self) -> (String, String) {
        let cfg = self.continuation_config.clone().unwrap_or_default();
        match self.script_direction {
            ScriptDirection::Ltr => {
                let more = if cfg.more_label_en.trim().is_empty() {
                    "(MORE)".to_string()
                } else {
                    cfg.more_label_en
                };
                let contd = if cfg.contd_label_en.trim().is_empty() {
                    "(CONT'D)".to_string()
                } else {
                    cfg.contd_label_en
                };
                (more, contd)
            }
            ScriptDirection::Rtl => {
                let more = if cfg.more_label_fa.trim().is_empty() {
                    "(ادامه دارد)".to_string()
                } else {
                    cfg.more_label_fa
                };
                let contd = if cfg.contd_label_fa.trim().is_empty() {
                    "(ادامه)".to_string()
                } else {
                    cfg.contd_label_fa
                };
                (more, contd)
            }
        }
    }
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
        dir: None,
        spans: None,
        omitted: false,
        revision_id: None,
        alternates: None,
        active_alternate_index: None,
        cheat_level: None,
        bookmark_label: None,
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
            cast_list: None,
            notes: None,
        },
        blocks: vec![ScriptBlock {
            id: new_id(),
            kind: ElementKind::SceneHeading,
            text: String::new(),
            scene_number: Some("۱".to_string()),
            ..Default::default()
        }],
        beats: vec![],
        custom_smart_type: vec![],
        script_direction: ScriptDirection::Rtl,
        template_id: default_template_id_for_layout(layout_style).to_string(),
        custom_template: None,
        ..Default::default()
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
        dir: None,
        spans: None,
        ..Default::default()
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
            cast_list: None,
            notes: None,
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
        script_direction: ScriptDirection::Rtl,
        template_id: default_template_id_for_layout(LayoutStyle::FinalDraftRtlBlock).to_string(),
        custom_template: None,
        ..Default::default()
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
            cast_list: None,
            notes: None,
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
        script_direction: ScriptDirection::Rtl,
        template_id: default_template_id_for_layout(LayoutStyle::IranianClassicInline).to_string(),
        custom_template: None,
        ..Default::default()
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
    fn builtin_templates_match_exact_specs() {
        let all = builtin_templates();
        assert_eq!(all.len(), 4);

        let fd = TemplateDefinition::builtin_by_id("final_draft_rtl_block").unwrap();
        assert_eq!(fd.dialogue_layout, DialogueLayout::StackedBlock);
        assert_eq!(fd.default_font_family, "Vazirmatn");
        assert!(!fd.per_block_auto_dir);
        assert!(!fd.auto_inline_parenthetical);

        let ir = TemplateDefinition::builtin_by_id("iranian_classic_inline").unwrap();
        assert_eq!(ir.dialogue_layout, DialogueLayout::InlineHangingColumn);
        assert_eq!(ir.default_font_family, "Parastoo");
        assert_eq!(ir.speaker_column_mm, 34.0);
        assert_eq!(ir.speaker_gutter_mm, 4.0);
        assert_eq!(ir.speaker_suffix, ":");
        assert!(ir.character.bold);
        assert!(ir.auto_inline_parenthetical);

        let moscow = TemplateDefinition::builtin_by_id("moscow_stage_play").unwrap();
        assert_eq!(moscow.base_mode, ScriptMode::StagePlay);
        assert_eq!(moscow.default_font_family, "B Lotus");
        assert_eq!(moscow.default_latin_font_family, "IBM Plex Sans");
        assert!(!moscow.per_block_auto_dir);
        assert!(!moscow.character.bold);
        assert!(approx_eq(moscow.speaker_column_mm, 26.0));
        assert!(approx_eq(moscow.speaker_gutter_mm, 5.0));
        assert_eq!(moscow.speaker_suffix, "");
        assert!(approx_eq(moscow.dialogue.indent_start_mm, 31.0));
        assert!(approx_eq(moscow.dialogue.line_height_ratio, 1.75));
        assert!(approx_eq(moscow.dialogue.space_after_pt, 6.0));
        assert!(approx_eq(moscow.inline_parenthetical.font_size_pt, 9.5));
        assert!(moscow.inline_parenthetical.italic);
        assert!(approx_eq(moscow.stage_direction.indent_start_mm, 20.0));
        assert!(approx_eq(moscow.stage_direction.font_size_pt, 9.5));
        assert!(moscow.stage_direction.italic);
        assert!(approx_eq(moscow.scene_heading.font_size_pt, 16.0));
        assert!(moscow.scene_heading.bold);

        let docu = TemplateDefinition::builtin_by_id("documentary_multilingual").unwrap();
        assert_eq!(docu.base_mode, ScriptMode::StagePlay);
        assert!(docu.per_block_auto_dir);
        assert_eq!(docu.default_font_family, "B Lotus");
        assert_eq!(docu.default_latin_font_family, "Calibri");
        assert!(docu.character.bold);
        assert!(approx_eq(docu.speaker_column_mm, 28.0));
        assert!(approx_eq(docu.speaker_gutter_mm, 5.0));
        assert_eq!(docu.speaker_suffix, "");
        assert!(approx_eq(docu.dialogue.indent_start_mm, 33.0));
        assert!(approx_eq(docu.inline_parenthetical.font_size_pt, 9.0));
        assert!(approx_eq(docu.stage_direction.indent_start_mm, 20.0));
        assert!(approx_eq(docu.scene_heading.font_size_pt, 16.0));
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
                cast_list: Some("سارا، رضا".into()),
                notes: Some("یادداشت صحنه".into()),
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
                    dir: Some(BlockDirection::Rtl),
                    spans: Some(vec![TextSpan {
                        text: "داخلی. کافه نادری - شب".into(),
                        marks: vec![InlineMark::Bold],
                    }]),
                    alternates: Some(vec![
                        "داخلی. کافه نادری - شب".into(),
                        "داخلی. کافه نادری - غروب".into(),
                    ]),
                    active_alternate_index: Some(0),
                    bookmark_label: Some("نقطه شروع".into()),
                    ..Default::default()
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
                            ..Default::default()
                        }],
                        vec![ScriptBlock {
                            id: "b2r".into(),
                            kind: ElementKind::Dialogue,
                            text: "باید بریم.".into(),
                            ..Default::default()
                        }],
                    ))),
                    ..Default::default()
                },
                ScriptBlock {
                    id: "b3".into(),
                    kind: ElementKind::GhostBeat,
                    text: "تاکید بر سکوت پیش از خروج".into(),
                    ..Default::default()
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
            script_direction: ScriptDirection::Rtl,
            template_id: "iranian_classic_inline".into(),
            custom_template: None,
            notes: vec![ScriptNote {
                id: "n1".into(),
                block_id: "b1".into(),
                body: "نورپردازی گرم".into(),
                color: "brass".into(),
                resolved: false,
                created_at_utc: "2026-12-24T00:00:00Z".into(),
            }],
            revisions: vec![RevisionSet {
                id: "rev1".into(),
                name: "نسخه آبی".into(),
                color: "blue".into(),
                date_label: "دی ۱۴۰۵".into(),
            }],
            active_revision_id: Some("rev1".into()),
            scenes_locked: true,
            tags: vec![ProductionTag {
                id: "tg1".into(),
                block_id: "b1".into(),
                category_id: "props".into(),
                label: "فنجان چای".into(),
                start_char: 0,
                end_char: 5,
            }],
            tag_categories: None,
            continuation_config: Some(ContinuationConfig::default()),
        };

        let json = serde_json::to_string(&doc).expect("serialize");
        let parsed: ScriptDocument = serde_json::from_str(&json).expect("deserialize");
        assert_eq!(parsed, doc);
    }
}
