import type {
  ElementGeometry,
  ElementStyleSpec,
  LayoutPreset,
  LayoutStyle,
  PaperSize,
  ScriptDocument,
  TemplateDefinition,
} from "./types";

export const STYLE_ELEMENT_KEYS = [
  "act_heading",
  "scene_heading",
  "action",
  "character",
  "parenthetical",
  "inline_parenthetical",
  "dialogue",
  "stage_direction",
  "transition",
  "shot",
] as const;

export type StyleElementKey = (typeof STYLE_ELEMENT_KEYS)[number];

export function isValidElementStyleKey(key: string): key is StyleElementKey {
  return (STYLE_ELEMENT_KEYS as readonly string[]).includes(key);
}

function baseStyle(fontSizePt: number, lineHeightRatio: number): ElementStyleSpec {
  return {
    font_family: null,
    latin_font_family: null,
    font_size_pt: fontSizePt,
    bold: false,
    italic: false,
    underline: false,
    align: "start",
    indent_start_mm: 0,
    indent_end_mm: 0,
    space_before_pt: 0,
    space_after_pt: 4.0,
    line_height_ratio: lineHeightRatio,
    keep_with_next: false,
    muted: false,
  };
}

function fontFamilyName(fontPreset: string): string {
  return fontPreset.toLowerCase() === "parastoo" ? "Parastoo" : "Vazirmatn";
}

export function buildFinalDraftRtlBlockTemplate(
  paperSize: PaperSize = "a4",
  fontFamily = "Vazirmatn"
): TemplateDefinition {
  const page_width_mm = paperSize === "a4" ? 210.0 : 215.9;
  const page_height_mm = paperSize === "a4" ? 297.0 : 279.4;
  const margin_top_mm = 25.0;
  const margin_bottom_mm = 25.0;
  const margin_inline_start_mm = 32.0;
  const margin_inline_end_mm = 22.0;
  const printableW = page_width_mm - margin_inline_start_mm - margin_inline_end_mm;
  const s = printableW / 156.0;

  return {
    id: "final_draft_rtl_block",
    name_fa: "قالب مدرن فیلمنامه",
    name_en: "Modern Screenplay (RTL)",
    is_builtin: true,
    base_mode: "screenplay",
    paper_size: paperSize,
    default_direction: "rtl",
    per_block_auto_dir: false,
    page_width_mm,
    page_height_mm,
    margin_top_mm,
    margin_bottom_mm,
    margin_inline_start_mm,
    margin_inline_end_mm,
    default_font_family: fontFamily,
    default_latin_font_family: "IBM Plex Sans",
    dialogue_layout: "stacked_block",
    speaker_column_mm: 0.0,
    speaker_gutter_mm: 0.0,
    speaker_suffix: "",
    auto_inline_parenthetical: false,
    act_heading: {
      ...baseStyle(14.0, 1.8),
      bold: true,
      underline: true,
      align: "center",
      space_before_pt: 14.0,
      space_after_pt: 10.0,
      keep_with_next: true,
    },
    scene_heading: {
      ...baseStyle(12.0, 1.8),
      bold: true,
      space_before_pt: 12.0,
      space_after_pt: 5.5,
      keep_with_next: true,
    },
    action: {
      ...baseStyle(12.0, 1.8),
      space_before_pt: 4.0,
      space_after_pt: 6.5,
    },
    character: {
      ...baseStyle(12.0, 1.8),
      bold: true,
      align: "center",
      indent_start_mm: 52.0 * s,
      indent_end_mm: 38.0 * s,
      space_before_pt: 9.0,
      space_after_pt: 2.0,
      keep_with_next: true,
    },
    parenthetical: {
      ...baseStyle(12.0, 1.8),
      indent_start_mm: 40.0 * s,
      indent_end_mm: 36.0 * s,
      space_before_pt: 1.0,
      space_after_pt: 1.5,
      keep_with_next: true,
    },
    inline_parenthetical: {
      ...baseStyle(10.5, 1.8),
      italic: true,
      muted: true,
    },
    dialogue: {
      ...baseStyle(12.0, 1.8),
      indent_start_mm: 28.0 * s,
      indent_end_mm: 28.0 * s,
      space_before_pt: 2.0,
      space_after_pt: 5.5,
    },
    stage_direction: {
      ...baseStyle(12.0, 1.8),
      italic: true,
      space_before_pt: 4.0,
      space_after_pt: 6.5,
    },
    transition: {
      ...baseStyle(12.0, 1.8),
      bold: true,
      align: "end",
      space_before_pt: 7.0,
      space_after_pt: 9.5,
    },
    shot: {
      ...baseStyle(12.0, 1.8),
      bold: true,
      space_before_pt: 9.5,
      space_after_pt: 5.0,
      keep_with_next: true,
    },
  };
}

export function buildIranianClassicInlineTemplate(
  paperSize: PaperSize = "a4",
  fontFamily = "Parastoo"
): TemplateDefinition {
  const page_width_mm = paperSize === "a4" ? 210.0 : 215.9;
  const page_height_mm = paperSize === "a4" ? 297.0 : 279.4;
  const margin_top_mm = 25.0;
  const margin_bottom_mm = 25.0;
  const margin_inline_start_mm = 32.0;
  const margin_inline_end_mm = 22.0;
  const printableW = page_width_mm - margin_inline_start_mm - margin_inline_end_mm;
  const speakerW = 34.0;
  const gutterW = 4.0;
  const dialStart = speakerW + gutterW;

  return {
    id: "iranian_classic_inline",
    name_fa: "قالب کلاسیک ایرانی (خانه سینما)",
    name_en: "Iranian Classic Inline",
    is_builtin: true,
    base_mode: "stage_play",
    paper_size: paperSize,
    default_direction: "rtl",
    per_block_auto_dir: false,
    page_width_mm,
    page_height_mm,
    margin_top_mm,
    margin_bottom_mm,
    margin_inline_start_mm,
    margin_inline_end_mm,
    default_font_family: fontFamily,
    default_latin_font_family: "IBM Plex Sans",
    dialogue_layout: "inline_hanging_column",
    speaker_column_mm: speakerW,
    speaker_gutter_mm: gutterW,
    speaker_suffix: ":",
    auto_inline_parenthetical: true,
    act_heading: {
      ...baseStyle(14.0, 1.8),
      bold: true,
      underline: true,
      align: "center",
      space_before_pt: 14.0,
      space_after_pt: 10.0,
      keep_with_next: true,
    },
    scene_heading: {
      ...baseStyle(12.0, 1.8),
      bold: true,
      space_before_pt: 12.0,
      space_after_pt: 5.5,
      keep_with_next: true,
    },
    action: {
      ...baseStyle(12.0, 1.8),
      space_before_pt: 4.0,
      space_after_pt: 6.5,
    },
    character: {
      ...baseStyle(12.0, 1.8),
      bold: true,
      align: "start",
      indent_start_mm: 0.0,
      indent_end_mm: printableW - speakerW,
      space_before_pt: 6.5,
      space_after_pt: 2.0,
      keep_with_next: true,
    },
    parenthetical: {
      ...baseStyle(12.0, 1.8),
      indent_start_mm: dialStart,
      indent_end_mm: 0.0,
      space_before_pt: 1.0,
      space_after_pt: 1.5,
      keep_with_next: true,
    },
    inline_parenthetical: {
      ...baseStyle(10.5, 1.8),
      italic: true,
      muted: true,
    },
    dialogue: {
      ...baseStyle(12.0, 1.8),
      indent_start_mm: dialStart,
      indent_end_mm: 0.0,
      space_before_pt: 0.0,
      space_after_pt: 5.5,
    },
    stage_direction: {
      ...baseStyle(12.0, 1.8),
      italic: true,
      indent_start_mm: 8.0,
      indent_end_mm: 8.0,
      space_before_pt: 4.0,
      space_after_pt: 6.5,
    },
    transition: {
      ...baseStyle(12.0, 1.8),
      bold: true,
      align: "end",
      space_before_pt: 7.0,
      space_after_pt: 9.5,
    },
    shot: {
      ...baseStyle(12.0, 1.8),
      bold: true,
      space_before_pt: 9.5,
      space_after_pt: 5.0,
      keep_with_next: true,
    },
  };
}

function buildMoscowStagePlayTemplate(): TemplateDefinition {
  const page_width_mm = 210.0;
  const page_height_mm = 297.0;
  const margin = 25.0;
  const printableW = page_width_mm - margin - margin;
  const speakerW = 26.0;
  const gutterW = 5.0;
  const dialStart = speakerW + gutterW;

  return {
    id: "moscow_stage_play",
    name_fa: "نمایشنامه مسکو (بی‌لوتوس)",
    name_en: "Moscow Stage Play (B Lotus)",
    is_builtin: true,
    base_mode: "stage_play",
    paper_size: "a4",
    default_direction: "rtl",
    per_block_auto_dir: false,
    page_width_mm,
    page_height_mm,
    margin_top_mm: margin,
    margin_bottom_mm: margin,
    margin_inline_start_mm: margin,
    margin_inline_end_mm: margin,
    default_font_family: "B Lotus",
    default_latin_font_family: "IBM Plex Sans",
    dialogue_layout: "inline_hanging_column",
    speaker_column_mm: speakerW,
    speaker_gutter_mm: gutterW,
    speaker_suffix: "",
    auto_inline_parenthetical: true,
    act_heading: {
      ...baseStyle(16.0, 1.6),
      bold: true,
      align: "center",
      space_before_pt: 18.0,
      space_after_pt: 12.0,
      keep_with_next: true,
    },
    scene_heading: {
      ...baseStyle(16.0, 1.6),
      bold: true,
      align: "start",
      space_before_pt: 18.0,
      space_after_pt: 10.0,
      keep_with_next: true,
    },
    action: {
      ...baseStyle(11.0, 1.75),
      space_before_pt: 4.0,
      space_after_pt: 6.0,
    },
    character: {
      ...baseStyle(12.0, 1.75),
      bold: false,
      align: "start",
      indent_start_mm: 0.0,
      indent_end_mm: printableW - speakerW,
      space_before_pt: 0.0,
      space_after_pt: 2.0,
      keep_with_next: true,
    },
    parenthetical: {
      ...baseStyle(9.5, 1.6),
      italic: true,
      indent_start_mm: dialStart,
      indent_end_mm: 0.0,
      space_before_pt: 1.0,
      space_after_pt: 2.0,
      keep_with_next: true,
    },
    inline_parenthetical: {
      ...baseStyle(9.5, 1.75),
      italic: true,
      muted: true,
    },
    dialogue: {
      ...baseStyle(12.0, 1.75),
      indent_start_mm: dialStart,
      indent_end_mm: 0.0,
      space_before_pt: 0.0,
      space_after_pt: 6.0,
    },
    stage_direction: {
      ...baseStyle(9.5, 1.65),
      italic: true,
      indent_start_mm: 20.0,
      indent_end_mm: 0.0,
      space_before_pt: 6.0,
      space_after_pt: 6.0,
    },
    transition: {
      ...baseStyle(11.0, 1.75),
      bold: true,
      align: "end",
      space_before_pt: 8.0,
      space_after_pt: 8.0,
    },
    shot: {
      ...baseStyle(12.0, 1.75),
      bold: true,
      keep_with_next: true,
    },
  };
}

function buildDocumentaryMultilingualTemplate(): TemplateDefinition {
  const page_width_mm = 210.0;
  const page_height_mm = 297.0;
  const margin = 25.0;
  const printableW = page_width_mm - margin - margin;
  const speakerW = 28.0;
  const gutterW = 5.0;
  const dialStart = speakerW + gutterW;

  return {
    id: "documentary_multilingual",
    name_fa: "نمایشنامه مستند (چندزبانه)",
    name_en: "The Documentary (Multilingual)",
    is_builtin: true,
    base_mode: "stage_play",
    paper_size: "a4",
    default_direction: "rtl",
    per_block_auto_dir: true,
    page_width_mm,
    page_height_mm,
    margin_top_mm: margin,
    margin_bottom_mm: margin,
    margin_inline_start_mm: margin,
    margin_inline_end_mm: margin,
    default_font_family: "B Lotus",
    default_latin_font_family: "Calibri",
    dialogue_layout: "inline_hanging_column",
    speaker_column_mm: speakerW,
    speaker_gutter_mm: gutterW,
    speaker_suffix: "",
    auto_inline_parenthetical: true,
    act_heading: {
      ...baseStyle(16.0, 1.6),
      bold: true,
      align: "center",
      space_before_pt: 18.0,
      space_after_pt: 12.0,
      keep_with_next: true,
    },
    scene_heading: {
      ...baseStyle(16.0, 1.6),
      bold: true,
      align: "start",
      space_before_pt: 18.0,
      space_after_pt: 10.0,
      keep_with_next: true,
    },
    action: {
      ...baseStyle(11.0, 1.75),
      space_before_pt: 4.0,
      space_after_pt: 6.0,
    },
    character: {
      ...baseStyle(12.0, 1.75),
      bold: true,
      align: "start",
      indent_start_mm: 0.0,
      indent_end_mm: printableW - speakerW,
      space_before_pt: 0.0,
      space_after_pt: 2.0,
      keep_with_next: true,
    },
    parenthetical: {
      ...baseStyle(9.0, 1.6),
      italic: true,
      indent_start_mm: dialStart,
      indent_end_mm: 0.0,
      space_before_pt: 1.0,
      space_after_pt: 2.0,
      keep_with_next: true,
    },
    inline_parenthetical: {
      ...baseStyle(9.0, 1.75),
      italic: true,
      muted: true,
    },
    dialogue: {
      ...baseStyle(12.0, 1.75),
      indent_start_mm: dialStart,
      indent_end_mm: 0.0,
      space_before_pt: 0.0,
      space_after_pt: 6.0,
    },
    stage_direction: {
      ...baseStyle(9.5, 1.65),
      italic: true,
      indent_start_mm: 20.0,
      indent_end_mm: 0.0,
      space_before_pt: 6.0,
      space_after_pt: 6.0,
    },
    transition: {
      ...baseStyle(11.0, 1.75),
      bold: true,
      align: "end",
      space_before_pt: 8.0,
      space_after_pt: 8.0,
    },
    shot: {
      ...baseStyle(12.0, 1.75),
      bold: true,
      keep_with_next: true,
    },
  };
}

export const BUILTIN_TEMPLATES: TemplateDefinition[] = [
  buildFinalDraftRtlBlockTemplate("a4", "Vazirmatn"),
  buildIranianClassicInlineTemplate("a4", "Parastoo"),
  buildMoscowStagePlayTemplate(),
  buildDocumentaryMultilingualTemplate(),
];

export function getBuiltinTemplate(id: string): TemplateDefinition | undefined {
  const found = BUILTIN_TEMPLATES.find((t) => t.id === id);
  return found ? structuredClone(found) : undefined;
}

function applyPaperSize(tpl: TemplateDefinition, paperSize: PaperSize): TemplateDefinition {
  if (tpl.paper_size === paperSize) return tpl;
  return {
    ...tpl,
    paper_size: paperSize,
    page_width_mm: paperSize === "a4" ? 210.0 : 215.9,
    page_height_mm: paperSize === "a4" ? 297.0 : 279.4,
  };
}

export function resolveEffectiveTemplate(
  doc: ScriptDocument,
  allTemplates?: TemplateDefinition[]
): TemplateDefinition {
  if (doc.custom_template) {
    return applyPaperSize(doc.custom_template, doc.paper_size);
  }
  const tplId = doc.template_id;
  if (tplId) {
    const fromAll = allTemplates?.find((t) => t.id === tplId);
    const matched = fromAll ?? BUILTIN_TEMPLATES.find((t) => t.id === tplId);
    if (matched) {
      if (tplId === "final_draft_rtl_block" && doc.paper_size !== matched.paper_size) {
        return buildFinalDraftRtlBlockTemplate(doc.paper_size, fontFamilyName(doc.font_preset));
      }
      if (tplId === "iranian_classic_inline" && doc.paper_size !== matched.paper_size) {
        return buildIranianClassicInlineTemplate(doc.paper_size, fontFamilyName(doc.font_preset));
      }
      return applyPaperSize(matched, doc.paper_size);
    }
  }
  const font = fontFamilyName(doc.font_preset);
  return doc.layout_style === "iranian_classic_inline"
    ? buildIranianClassicInlineTemplate(doc.paper_size, font)
    : buildFinalDraftRtlBlockTemplate(doc.paper_size, font);
}

export function templateToLayoutPreset(tpl: TemplateDefinition): LayoutPreset {
  const style: LayoutStyle =
    tpl.dialogue_layout === "stacked_block"
      ? "final_draft_rtl_block"
      : "iranian_classic_inline";
  const printable_width_mm = Math.max(
    40.0,
    tpl.page_width_mm - tpl.margin_inline_start_mm - tpl.margin_inline_end_mm
  );
  const lines_per_page = tpl.paper_size === "a4" ? 32 : 30;

  const toGeom = (spec: ElementStyleSpec): ElementGeometry => ({
    inset_start_mm: spec.indent_start_mm,
    inset_end_mm: spec.indent_end_mm,
    width_mm: Math.max(16.0, printable_width_mm - spec.indent_start_mm - spec.indent_end_mm),
    align: spec.align,
    bold: spec.bold,
  });

  const hasInlineCol =
    tpl.dialogue_layout === "inline_hanging_column" && tpl.speaker_column_mm > 0;
  const speaker_column_mm = hasInlineCol ? tpl.speaker_column_mm : null;
  const speaker_gutter_mm = hasInlineCol ? tpl.speaker_gutter_mm : null;

  const body_font_pt = Math.max(8.0, tpl.dialogue.font_size_pt);
  const line_height_ratio = Math.max(1.0, tpl.dialogue.line_height_ratio);
  const line_height_mm = Math.max(5.5, body_font_pt * 0.352778 * line_height_ratio);

  return {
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
    scene_heading: toGeom(tpl.scene_heading),
    action: toGeom(tpl.action),
    character: toGeom(tpl.character),
    parenthetical: toGeom(tpl.parenthetical),
    dialogue: toGeom(tpl.dialogue),
    stage_direction: toGeom(tpl.stage_direction),
    transition: toGeom(tpl.transition),
  };
}

function quoteFontName(name: string): string {
  const trimmed = name.trim();
  if (!trimmed) return "";
  return /^['"].*['"]$/.test(trimmed) ? trimmed : `'${trimmed.replace(/'/g, "\\'")}'`;
}

export function buildRtlFontStack(faFont: string, latinFont: string): string {
  const fa = quoteFontName(faFont) || "'Vazirmatn'";
  const latin = quoteFontName(latinFont) || "'IBM Plex Sans'";
  if (latinFont.trim() === "IBM Plex Sans") {
    return `'IBM Plex Sans', ${fa}, 'Parastoo', 'Vazirmatn', sans-serif`;
  }
  return `${fa}, ${latin}, 'Parastoo', 'Vazirmatn', sans-serif`;
}

export function buildLtrFontStack(faFont: string, latinFont: string): string {
  const fa = quoteFontName(faFont) || "'Vazirmatn'";
  const latin = quoteFontName(latinFont) || "'IBM Plex Sans'";
  return `${latin}, ${fa}, 'IBM Plex Sans', 'Vazirmatn', sans-serif`;
}

export function buildTemplateCssVars(
  template: TemplateDefinition,
  preset: LayoutPreset
): Record<string, string> {
  const fallbackHangMm = Math.max(
    0,
    (template.speaker_column_mm || 0) + (template.speaker_gutter_mm || 0)
  );
  const dialHangMm =
    template.dialogue.indent_start_mm > 0 ? template.dialogue.indent_start_mm : fallbackHangMm;
  const parenHangMm =
    template.parenthetical.indent_start_mm > 0
      ? template.parenthetical.indent_start_mm
      : fallbackHangMm;

  const vars: Record<string, string> = {
    "--preset-page-width": `${template.page_width_mm || preset.page_width_mm}mm`,
    "--preset-page-min-height": `${template.page_height_mm || preset.page_height_mm}mm`,
    "--preset-margin-top": `${template.margin_top_mm ?? preset.margin_top_mm}mm`,
    "--preset-margin-bottom": `${template.margin_bottom_mm ?? preset.margin_bottom_mm}mm`,
    "--preset-margin-start": `${template.margin_inline_start_mm ?? preset.margin_inline_start_mm}mm`,
    "--preset-margin-end": `${template.margin_inline_end_mm ?? preset.margin_inline_end_mm}mm`,
    "--preset-char-start": `${preset.character.inset_start_mm}mm`,
    "--preset-char-end": `${preset.character.inset_end_mm}mm`,
    "--preset-char-width": `${preset.character.width_mm}mm`,
    "--preset-paren-start": `${preset.parenthetical.inset_start_mm}mm`,
    "--preset-paren-end": `${preset.parenthetical.inset_end_mm}mm`,
    "--preset-paren-width": `${preset.parenthetical.width_mm}mm`,
    "--preset-dial-start": `${preset.dialogue.inset_start_mm}mm`,
    "--preset-dial-end": `${preset.dialogue.inset_end_mm}mm`,
    "--preset-dial-width": `${preset.dialogue.width_mm}mm`,
    "--preset-stage-start": `${preset.stage_direction.inset_start_mm}mm`,
    "--preset-stage-end": `${preset.stage_direction.inset_end_mm}mm`,
    "--preset-speaker-col": `${template.speaker_column_mm ?? preset.speaker_column_mm ?? 34}mm`,
    "--preset-speaker-gutter": `${template.speaker_gutter_mm ?? preset.speaker_gutter_mm ?? 4}mm`,
    "--script-font-stack": buildRtlFontStack(
      template.default_font_family,
      template.default_latin_font_family
    ),
    "--script-font-stack-ltr": buildLtrFontStack(
      template.default_font_family,
      template.default_latin_font_family
    ),
    "--tpl-speaker-col": `${template.speaker_column_mm}mm`,
    "--tpl-speaker-gutter": `${template.speaker_gutter_mm}mm`,
    "--tpl-dial-hang-indent": `${dialHangMm}mm`,
    "--tpl-paren-hang-indent": `${parenHangMm}mm`,
    "--tpl-speaker-suffix": `"${template.speaker_suffix.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`,
  };

  const elementSpecs: readonly [string, ElementStyleSpec][] = [
    ["act", template.act_heading],
    ["scene", template.scene_heading],
    ["action", template.action],
    ["char", template.character],
    ["paren", template.parenthetical],
    ["inline-paren", template.inline_parenthetical],
    ["dial", template.dialogue],
    ["stage", template.stage_direction],
    ["trans", template.transition],
    ["shot", template.shot],
  ];

  for (const [key, s] of elementSpecs) {
    const elFa = s.font_family?.trim() || template.default_font_family;
    const elLatin = s.latin_font_family?.trim() || template.default_latin_font_family;
    vars[`--el-${key}-font`] = buildRtlFontStack(elFa, elLatin);
    vars[`--el-${key}-font-ltr`] = buildLtrFontStack(elFa, elLatin);
    vars[`--el-${key}-size`] = `${s.font_size_pt}pt`;
    vars[`--el-${key}-weight`] = s.bold ? "700" : "400";
    vars[`--el-${key}-style`] = s.italic ? "italic" : "normal";
    vars[`--el-${key}-decoration`] = s.underline ? "underline" : "none";
    vars[`--el-${key}-align`] = s.align;
    vars[`--el-${key}-color`] = s.muted
      ? "var(--color-text-secondary)"
      : key === "act"
      ? "var(--color-text-accent)"
      : "var(--color-page-sheet-ink)";
    vars[`--el-${key}-indent-start`] = `${s.indent_start_mm}mm`;
    vars[`--el-${key}-indent-end`] = `${s.indent_end_mm}mm`;
    vars[`--el-${key}-before`] = `${s.space_before_pt}pt`;
    vars[`--el-${key}-after`] = `${s.space_after_pt}pt`;
    vars[`--el-${key}-lh`] = String(s.line_height_ratio);
  }

  return vars;
}

export type TemplateValidationResult =
  | { ok: true; template: TemplateDefinition }
  | { ok: false; issues: string[] };

const ALLOWED_MODES = new Set(["screenplay", "stage_play"]);
const ALLOWED_DIALOGUE_LAYOUTS = new Set(["stacked_block", "inline_hanging_column"]);
const ALLOWED_DIRS = new Set(["rtl", "ltr"]);
const ALLOWED_PAPER_SIZES = new Set(["a4", "letter"]);
const ALLOWED_ALIGNS = new Set(["start", "center", "end"]);
const ALLOWED_SCENE_NUM_POS = new Set(["inline_start", "inline_end", "both", "none"]);
const ALLOWED_PAGE_NUM_STYLE = new Set(["persian", "latin"]);

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function isFiniteInRange(v: unknown, min: number, max: number): v is number {
  return typeof v === "number" && Number.isFinite(v) && v >= min && v <= max;
}

function isValidOptionalString(v: unknown, maxLen: number): boolean {
  if (v === null || v === undefined) return true;
  return typeof v === "string" && v.length <= maxLen;
}

function validateElementSpec(
  key: StyleElementKey,
  raw: unknown,
  issues: string[]
): void {
  if (!isPlainObject(raw)) {
    issues.push(`${key}: expected object`);
    return;
  }
  if (!isValidOptionalString(raw.font_family, 120)) {
    issues.push(`${key}.font_family: invalid string`);
  }
  if (!isValidOptionalString(raw.latin_font_family, 120)) {
    issues.push(`${key}.latin_font_family: invalid string`);
  }
  if (!isFiniteInRange(raw.font_size_pt, 6, 48)) {
    issues.push(`${key}.font_size_pt: expected 6..48`);
  }
  if (!isFiniteInRange(raw.indent_start_mm, 0, 150)) {
    issues.push(`${key}.indent_start_mm: expected 0..150`);
  }
  if (!isFiniteInRange(raw.indent_end_mm, 0, 150)) {
    issues.push(`${key}.indent_end_mm: expected 0..150`);
  }
  if (!isFiniteInRange(raw.space_before_pt, 0, 72)) {
    issues.push(`${key}.space_before_pt: expected 0..72`);
  }
  if (!isFiniteInRange(raw.space_after_pt, 0, 72)) {
    issues.push(`${key}.space_after_pt: expected 0..72`);
  }
  if (!isFiniteInRange(raw.line_height_ratio, 1, 3)) {
    issues.push(`${key}.line_height_ratio: expected 1..3`);
  }
  if (typeof raw.align !== "string" || !ALLOWED_ALIGNS.has(raw.align)) {
    issues.push(`${key}.align: expected start|center|end`);
  }
  for (const boolKey of ["bold", "italic", "underline", "keep_with_next"] as const) {
    if (typeof raw[boolKey] !== "boolean") {
      issues.push(`${key}.${boolKey}: expected boolean`);
    }
  }
  if (raw.muted !== undefined && typeof raw.muted !== "boolean") {
    issues.push(`${key}.muted: expected boolean`);
  }
}

export function validateImportedTemplatePayload(raw: unknown): TemplateValidationResult {
  const issues: string[] = [];
  if (!isPlainObject(raw)) {
    return { ok: false, issues: ["root: expected JSON object"] };
  }

  for (const reqStr of ["id", "name_fa", "name_en"] as const) {
    const val = raw[reqStr];
    if (typeof val !== "string" || val.trim().length === 0 || val.length > 120) {
      issues.push(`${reqStr}: expected non-empty string (<= 120 chars)`);
    }
  }
  for (const fontStr of ["default_font_family", "default_latin_font_family"] as const) {
    const val = raw[fontStr];
    if (typeof val !== "string" || val.trim().length === 0 || val.length > 120) {
      issues.push(`${fontStr}: expected non-empty string (<= 120 chars)`);
    }
  }
  if (typeof raw.base_mode !== "string" || !ALLOWED_MODES.has(raw.base_mode)) {
    issues.push("base_mode: expected screenplay|stage_play");
  }
  if (typeof raw.paper_size !== "string" || !ALLOWED_PAPER_SIZES.has(raw.paper_size)) {
    issues.push("paper_size: expected a4|letter");
  }
  if (
    typeof raw.default_direction !== "string" ||
    !ALLOWED_DIRS.has(raw.default_direction)
  ) {
    issues.push("default_direction: expected rtl|ltr");
  }
  if (
    typeof raw.dialogue_layout !== "string" ||
    !ALLOWED_DIALOGUE_LAYOUTS.has(raw.dialogue_layout)
  ) {
    issues.push("dialogue_layout: expected stacked_block|inline_hanging_column");
  }
  if (
    raw.scene_number_position !== undefined &&
    (typeof raw.scene_number_position !== "string" ||
      !ALLOWED_SCENE_NUM_POS.has(raw.scene_number_position))
  ) {
    issues.push("scene_number_position: invalid enum");
  }
  if (
    raw.page_number_style !== undefined &&
    (typeof raw.page_number_style !== "string" ||
      !ALLOWED_PAGE_NUM_STYLE.has(raw.page_number_style))
  ) {
    issues.push("page_number_style: expected persian|latin");
  }

  if (!isFiniteInRange(raw.page_width_mm, 100, 420)) {
    issues.push("page_width_mm: expected 100..420");
  }
  if (!isFiniteInRange(raw.page_height_mm, 140, 594)) {
    issues.push("page_height_mm: expected 140..594");
  }
  for (const mKey of [
    "margin_top_mm",
    "margin_bottom_mm",
    "margin_inline_start_mm",
    "margin_inline_end_mm",
  ] as const) {
    if (!isFiniteInRange(raw[mKey], 5, 80)) {
      issues.push(`${mKey}: expected 5..80`);
    }
  }
  if (!isFiniteInRange(raw.speaker_column_mm, 0, 100)) {
    issues.push("speaker_column_mm: expected 0..100");
  }
  if (!isFiniteInRange(raw.speaker_gutter_mm, 0, 30)) {
    issues.push("speaker_gutter_mm: expected 0..30");
  }
  if (
    typeof raw.speaker_suffix !== "string" ||
    raw.speaker_suffix.length > 16
  ) {
    issues.push("speaker_suffix: expected string (<= 16 chars)");
  }

  if (
    typeof raw.page_width_mm === "number" &&
    typeof raw.margin_inline_start_mm === "number" &&
    typeof raw.margin_inline_end_mm === "number"
  ) {
    const printableW =
      raw.page_width_mm - raw.margin_inline_start_mm - raw.margin_inline_end_mm;
    if (printableW < 40) {
      issues.push("printable_width_mm: must be >= 40mm");
    } else if (
      raw.dialogue_layout === "inline_hanging_column" &&
      typeof raw.speaker_column_mm === "number" &&
      typeof raw.speaker_gutter_mm === "number" &&
      raw.speaker_column_mm + raw.speaker_gutter_mm >= printableW - 20
    ) {
      issues.push("speaker_column_mm: leaves less than 20mm for dialogue");
    }
  }
  if (
    typeof raw.page_height_mm === "number" &&
    typeof raw.margin_top_mm === "number" &&
    typeof raw.margin_bottom_mm === "number" &&
    raw.page_height_mm - raw.margin_top_mm - raw.margin_bottom_mm < 80
  ) {
    issues.push("printable_height_mm: must be >= 80mm");
  }

  for (const key of STYLE_ELEMENT_KEYS) {
    validateElementSpec(key, raw[key], issues);
  }

  if (issues.length > 0) {
    return { ok: false, issues };
  }
  return { ok: true, template: raw as unknown as TemplateDefinition };
}

