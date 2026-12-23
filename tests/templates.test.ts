import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  BUILTIN_TEMPLATES,
  buildTemplateCssVars,
  getBuiltinTemplate,
  resolveEffectiveTemplate,
  templateToLayoutPreset,
} from "../src/ipc/templates";
import type { ScriptDocument, TemplateDefinition } from "../src/ipc/types";

function makeDoc(overrides: Partial<ScriptDocument> = {}): ScriptDocument {
  return {
    id: "doc-test",
    mode: "stage_play",
    layout_style: "iranian_classic_inline",
    font_preset: "vazirmatn",
    paper_size: "a4",
    watermark_text: null,
    script_direction: "rtl",
    template_id: "moscow_stage_play",
    custom_template: null,
    title_page: {
      title: "تست",
      subtitle: null,
      author: "",
      adaptor_or_translator: null,
      contact: null,
      draft_date: null,
      copyright_note: null,
      cast_list: null,
      notes: null,
    },
    blocks: [],
    beats: [],
    custom_smart_type: [],
    ...overrides,
  };
}

describe("Template resolution & paper size sync", () => {
  it("provides all 4 built-in templates", () => {
    const ids = BUILTIN_TEMPLATES.map((t) => t.id);
    assert.deepEqual(ids, [
      "final_draft_rtl_block",
      "iranian_classic_inline",
      "moscow_stage_play",
      "documentary_multilingual",
    ]);
  });

  it("updates page dimensions when doc.paper_size changes on fixed built-in templates", () => {
    const moscowLetter = resolveEffectiveTemplate(
      makeDoc({ template_id: "moscow_stage_play", paper_size: "letter" })
    );
    assert.equal(moscowLetter.paper_size, "letter");
    assert.equal(moscowLetter.page_width_mm, 215.9);
    assert.equal(moscowLetter.page_height_mm, 279.4);

    const docuLetter = resolveEffectiveTemplate(
      makeDoc({ template_id: "documentary_multilingual", paper_size: "letter" })
    );
    assert.equal(docuLetter.paper_size, "letter");
    assert.equal(docuLetter.page_width_mm, 215.9);
    assert.equal(docuLetter.page_height_mm, 279.4);
  });

  it("updates page dimensions when doc.paper_size changes on custom_template", () => {
    const base = getBuiltinTemplate("moscow_stage_play");
    assert.ok(base);
    const custom: TemplateDefinition = {
      ...base,
      id: "tpl-custom-1",
      name_fa: "قالب سفارشی من",
      name_en: "My Custom Template",
      is_builtin: false,
      paper_size: "a4",
    };

    const resolved = resolveEffectiveTemplate(
      makeDoc({
        template_id: custom.id,
        custom_template: custom,
        paper_size: "letter",
      })
    );
    assert.equal(resolved.id, "tpl-custom-1");
    assert.equal(resolved.paper_size, "letter");
    assert.equal(resolved.page_width_mm, 215.9);
    assert.equal(resolved.page_height_mm, 279.4);
  });
});

describe("buildTemplateCssVars style fidelity", () => {
  it("emits distinct CSS vars for parenthetical vs dialogue, LTR fonts, muted colors, and hanging indents", () => {
    const moscow = getBuiltinTemplate("moscow_stage_play");
    assert.ok(moscow);
    const edited: TemplateDefinition = {
      ...moscow,
      dialogue: {
        ...moscow.dialogue,
        font_size_pt: 13,
        indent_start_mm: 48,
      },
      parenthetical: {
        ...moscow.parenthetical,
        font_size_pt: 9,
        italic: true,
        muted: true,
        indent_start_mm: 52,
      },
      stage_direction: {
        ...moscow.stage_direction,
        font_family: "B Nazanin",
        latin_font_family: "Calibri",
        indent_start_mm: 24,
      },
    };

    const preset = templateToLayoutPreset(edited);
    const vars = buildTemplateCssVars(edited, preset);

    assert.equal(vars["--el-dial-size"], "13pt");
    assert.equal(vars["--el-paren-size"], "9pt");
    assert.equal(vars["--el-paren-style"], "italic");
    assert.equal(vars["--el-paren-color"], "var(--color-text-secondary)");
    assert.equal(vars["--el-dial-color"], "var(--color-page-sheet-ink)");
    assert.equal(vars["--el-act-color"], "var(--color-text-accent)");
    assert.equal(vars["--tpl-dial-hang-indent"], "48mm");
    assert.equal(vars["--tpl-paren-hang-indent"], "52mm");
    assert.ok(vars["--el-stage-font"].startsWith("'B Nazanin'"));
    assert.ok(vars["--el-stage-font-ltr"].startsWith("'Calibri'"));
    assert.equal(vars["--el-stage-indent-start"], "24mm");
    assert.equal(vars["--el-inline-paren-color"], "var(--color-text-secondary)");
  });

  it("handles speaker suffix escaping and stacked vs hanging layout presets", () => {
    const classic = getBuiltinTemplate("iranian_classic_inline");
    assert.ok(classic);
    const classicVars = buildTemplateCssVars(classic, templateToLayoutPreset(classic));
    assert.equal(classicVars["--tpl-speaker-suffix"], '":"');
    assert.equal(classicVars["--tpl-speaker-col"], "34mm");
    assert.equal(classicVars["--tpl-speaker-gutter"], "4mm");

    const modern = getBuiltinTemplate("final_draft_rtl_block");
    assert.ok(modern);
    const modernPreset = templateToLayoutPreset(modern);
    assert.equal(modernPreset.speaker_column_mm, null);
    assert.equal(modernPreset.style, "final_draft_rtl_block");
  });
});
