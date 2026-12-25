import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  addBlockAlternate,
  applyFormatIssueFix,
  buildBreakdownReport,
  buildDialogueTunerStream,
  buildStoryMapSegments,
  clampCheatLevel,
  cycleBlockAlternate,
  defaultTagCategoriesForMode,
  escapeTypstMarkup,
  exportBreakdownCsv,
  exportBreakdownMarkdown,
  getActiveTagCategories,
  getBlockAlternates,
  parseBatchRecipients,
  remapBlockTagsAfterEdit,
  removeActiveAlternate,
  resolveContinuationLabels,
  runFormatAssistant,
  sanitizeFilenameSegment,
  tagAllOccurrences,
} from "../src/ipc/studioTools";
import { getLayoutPreset, paginateDocumentLocal } from "../src/ipc/browserFallback";
import type { ScriptBlock, ScriptDocument } from "../src/ipc/types";

function makeBlock(
  id: string,
  kind: ScriptBlock["kind"],
  text: string,
  extra: Partial<ScriptBlock> = {}
): ScriptBlock {
  return {
    id,
    kind,
    text,
    ...extra,
  };
}

function makeDoc(blocks: ScriptBlock[], overrides: Partial<ScriptDocument> = {}): ScriptDocument {
  return {
    schema_version: 3,
    mode: "stage_play",
    layout_style: "classic_persian_stage",
    font_preset: "modern_vazir",
    paper_size: "a4",
    script_direction: "rtl",
    title_page: {
      title: "سایه‌های شب",
      subtitle: "",
      author: "کیوان",
      contact: "",
      draft_date: "۱۴۰۴",
      cast_list: [],
    },
    blocks,
    beats: [],
    custom_smart_type: {
      characters: [],
      locations: [],
      times: [],
      transitions: [],
    },
    ...overrides,
  };
}

describe("1. Inline Alternate Takes", () => {
  it("stores, cycles, and removes alternate takes cleanly across any block type", () => {
    const base = makeBlock("b1", "dialogue", "برداشت اول");
    const withAlt = addBlockAlternate(base, "برداشت دوم");
    assert.equal(withAlt.text, "برداشت دوم");
    assert.equal(withAlt.active_alternate_index, 1);
    assert.deepEqual(getBlockAlternates(withAlt).takes, ["برداشت اول", "برداشت دوم"]);

    const cycledBack = cycleBlockAlternate(withAlt, -1);
    assert.equal(cycledBack.text, "برداشت اول");
    assert.equal(cycledBack.active_alternate_index, 0);

    const cycledWrap = cycleBlockAlternate(cycledBack, -1);
    assert.equal(cycledWrap.text, "برداشت دوم");
    assert.equal(cycledWrap.active_alternate_index, 1);

    const removed = removeActiveAlternate(cycledWrap);
    assert.equal(removed.text, "برداشت اول");
    assert.equal(removed.alternates, null);
    assert.equal(removed.active_alternate_index, null);
  });
});

describe("2. Dialogue Tuner Stream", () => {
  it("extracts chronological character cues with parentheticals, scenes, and page numbers", () => {
    const blocks: ScriptBlock[] = [
      makeBlock("s1", "scene_heading", "داخلی. کافه — شب", { scene_number: "۱" }),
      makeBlock("c1", "character", "سارا"),
      makeBlock("p1", "parenthetical", "(آرام)"),
      makeBlock("d1", "dialogue", "تو هنوز منتظرش هستی؟"),
      makeBlock("c2", "character", "آرش"),
      makeBlock("d2", "dialogue", "بله، تا صبح اینجا می‌مانم."),
      makeBlock("s2", "scene_heading", "خارجی. خیابان — سپیده‌دم", { scene_number: "۲" }),
      makeBlock("c3", "character", "سارا (ادامه)"),
      makeBlock("d3", "dialogue", "بیا برگردیم."),
    ];
    const doc = makeDoc(blocks);
    const preset = getLayoutPreset("classic_persian_stage", "a4");
    const pagination = paginateDocumentLocal(doc, preset);

    const saraStream = buildDialogueTunerStream(blocks, pagination, "سارا");
    assert.equal(saraStream.length, 2);
    assert.equal(saraStream[0].block_id, "d1");
    assert.equal(saraStream[0].parenthetical, "(آرام)");
    assert.equal(saraStream[0].scene_number, "۱");
    assert.equal(saraStream[1].block_id, "d3");
    assert.equal(saraStream[1].scene_number, "۲");
  });
});

describe("3. Story Map Pacing Strip", () => {
  it("builds proportional scene segments with act breaks and omitted flags", () => {
    const blocks: ScriptBlock[] = [
      makeBlock("a1", "act_heading", "پرده اول"),
      makeBlock("s1", "scene_heading", "داخلی. اتاق — شب", { scene_number: "۱", color_tag: "crimson" }),
      makeBlock("act1", "action", "توضیح کوتاه صحنه اول."),
      makeBlock("a2", "act_heading", "پرده دوم"),
      makeBlock("s2", "scene_heading", "خارجی. حیاط — روز", { scene_number: "۲", omitted: true }),
      makeBlock("act2", "action", "توضیح صحنه دوم که حذف شده است."),
    ];
    const doc = makeDoc(blocks);
    const preset = getLayoutPreset("classic_persian_stage", "a4");
    const pagination = paginateDocumentLocal(doc, preset);

    const segments = buildStoryMapSegments(blocks, pagination);
    assert.equal(segments.length, 2);
    assert.equal(segments[0].scene_block_id, "s1");
    assert.equal(segments[0].act_title, "پرده اول");
    assert.equal(segments[0].color_tag, "crimson");
    assert.equal(segments[1].starts_new_act, true);
    assert.equal(segments[1].omitted, true);
    assert.ok(segments[0].eighths >= 1);
  });
});

describe("4. Ghost Beats, Cheat Tightening & Custom Continuations", () => {
  it("excludes ghost_beat blocks from pagination and respects custom continuation strings & cheat levels", () => {
    const blocks: ScriptBlock[] = [
      makeBlock("s1", "scene_heading", "داخلی. سالن — شب"),
      makeBlock("g1", "ghost_beat", "یادداشت ضرباهنگ غیرچاپی بسیار طولانی که نباید در صفحه‌بندی شمارش شود."),
      makeBlock("a1", "action", "توضیح صحنه اصلی.", { cheat_level: -2 }),
    ];
    const doc = makeDoc(blocks, {
      continuation_config: {
        more_label_fa: "(بقیه در صفحه بعد)",
        contd_label_fa: "(دنباله)",
        more_label_en: "(MORE...)",
        contd_label_en: "(CONT)",
        auto_contd_after_action: true,
        show_scene_continued: false,
      },
    });
    const preset = getLayoutPreset("classic_persian_stage", "a4");
    const pagination = paginateDocumentLocal(doc, preset);

    const ghostLoc = pagination.block_locations.find((loc) => loc.block_id === "g1");
    assert.equal(ghostLoc?.line_count, 0, "ghost_beat must consume zero page lines");
    assert.equal(
      pagination.pages.some((p) => p.items.some((item) => item.block_id === "g1")),
      false,
      "ghost_beat must not appear in printable page items"
    );
    assert.equal(
      pagination.block_locations.some((loc) => loc.block_id === "a1"),
      true
    );
    assert.equal(clampCheatLevel(-5), -2);
    assert.equal(clampCheatLevel(9), 2);
    const labels = resolveContinuationLabels(doc);
    assert.equal(labels.more, "(بقیه در صفحه بعد)");
    assert.equal(labels.contd, "(دنباله)");
  });
});

describe("5. Mode-Aware Production Tagging & Breakdown Reports", () => {
  it("switches presets between Theater and Film, tags all occurrences, remaps edits, and exports CSV/Markdown", () => {
    const stageCats = defaultTagCategoriesForMode("stage_play");
    const filmCats = defaultTagCategoriesForMode("screenplay");
    assert.ok(stageCats.some((c) => c.id === "lighting"));
    assert.ok(filmCats.some((c) => c.id === "sfx_vfx"));

    const blocks: ScriptBlock[] = [
      makeBlock("s1", "scene_heading", "داخلی. اتاق — شب", { scene_number: "۱" }),
      makeBlock("a1", "action", "چراغ نفتی روی میز می‌سوزد. صدای باران می‌آید."),
      makeBlock("s2", "scene_heading", "داخلی. راهرو — شب", { scene_number: "۲" }),
      makeBlock("a2", "action", "سارا چراغ نفتی را برمی‌دارد."),
    ];
    const tags = tagAllOccurrences(blocks, "props", "چراغ نفتی", []);
    assert.equal(tags.length, 2);
    assert.equal(tags[0].block_id, "a1");
    assert.equal(tags[1].block_id, "a2");

    // Remap after edit prepending text
    const remapped = remapBlockTagsAfterEdit(
      tags,
      "a1",
      "در تاریکی، چراغ نفتی روی میز می‌سوزد."
    );
    const updatedTag = remapped.find((t) => t.block_id === "a1");
    assert.ok(updatedTag);
    assert.equal(
      "در تاریکی، چراغ نفتی روی میز می‌سوزد.".slice(updatedTag.start_char, updatedTag.end_char),
      "چراغ نفتی"
    );

    const doc = makeDoc(blocks, { tags: remapped });
    assert.equal(getActiveTagCategories(doc).length, stageCats.length);
    const report = buildBreakdownReport(doc);
    assert.equal(report.total_tags, 2);
    assert.equal(report.by_category.props[0].count, 2);

    const csv = exportBreakdownCsv(report, "fa");
    assert.ok(csv.includes("چراغ نفتی"));
    const md = exportBreakdownMarkdown(report, "سایه‌های شب", "fa");
    assert.ok(md.includes("# فهرست عوامل و لوازم صحنه"));
    assert.ok(md.includes("چراغ نفتی"));
  });
});

describe("6. Format Assistant Linter & Auto-Fix", () => {
  it("detects orphan character cues, unclosed parentheticals, Arabic ي/ك drift, and applies safe auto-fixes", () => {
    const blocks: ScriptBlock[] = [
      makeBlock("s1", "scene_heading", ""),
      makeBlock("c1", "character", "سارا"),
      makeBlock("a1", "action", "متن با كاف و ياء عربي  و فاصله اضافه."),
      makeBlock("c2", "character", "آرش"),
      makeBlock("p1", "parenthetical", "(زمزمه"),
      makeBlock("d1", "dialogue", "سلام."),
    ];
    const doc = makeDoc(blocks);
    const report = runFormatAssistant(doc);

    assert.ok(report.issues.some((i) => i.code === "empty_scene_heading"));
    assert.ok(report.issues.some((i) => i.code === "orphan_character"));
    const parenIssue = report.issues.find((i) => i.code === "unclosed_parenthetical");
    assert.ok(parenIssue && parenIssue.auto_fixable);
    const hygieneIssue = report.issues.find((i) => i.code === "persian_hygiene");
    assert.ok(hygieneIssue && hygieneIssue.auto_fixable);

    let fixed = applyFormatIssueFix(blocks, parenIssue);
    assert.equal(fixed.find((b) => b.id === "p1")?.text, "(زمزمه)");

    fixed = applyFormatIssueFix(fixed, hygieneIssue);
    const cleanText = fixed.find((b) => b.id === "a1")?.text ?? "";
    assert.equal(cleanText.includes("ك"), false);
    assert.equal(cleanText.includes("ي"), false);
    assert.equal(cleanText.includes("  "), false);
  });
});

describe("7. Batch Watermark Recipients & Typst Escaping", () => {
  it("deduplicates recipient lists, sanitizes filenames, and escapes Typst markup safely", () => {
    const recipients = parseBatchRecipients("تهیه‌کننده\nکارگردان، بازیگر اول\nکارگردان\n  ");
    assert.deepEqual(recipients, ["تهیه‌کننده", "کارگردان", "بازیگر اول"]);

    assert.equal(sanitizeFilenameSegment("  علی/رضا: تست؟  "), "علی-رضا-تست");
    assert.equal(escapeTypstMarkup("Draft #1 [Confidential] @user \\test"), "Draft \\#1 \\[Confidential\\] \\@user \\\\test");
  });
});
