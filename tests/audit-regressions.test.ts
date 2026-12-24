import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { browserFallback, computeAnalyticsLocal } from "../src/ipc/browserFallback";
import { runFormatAssistant } from "../src/ipc/studioTools";
import { createBlankDocument } from "../src/ipc/starters";
import type { PaginationMap, ScriptBlock } from "../src/ipc/types";

const EMPTY_PAGINATION: PaginationMap = {
  total_pages: 1,
  page_eighths: 4,
  pages: [],
  block_locations: [],
};

describe("Audit regression suite", () => {
  it("excludes all dialogue and action blocks inside omitted scenes from analytics", () => {
    const doc = createBlankDocument("screenplay", "final_draft_rtl_block");
    const blocks: ScriptBlock[] = [
      {
        id: "sc-1",
        kind: "scene_heading",
        text: "داخلی. کافه - روز",
        scene_number: "۱",
        synopsis: null,
        color_tag: null,
        dual_columns: null,
        omitted: false,
      },
      {
        id: "act-1",
        kind: "action",
        text: "سارا روی صندلی می‌نشیند.",
        scene_number: null,
        synopsis: null,
        color_tag: null,
        dual_columns: null,
      },
      {
        id: "ch-1",
        kind: "character",
        text: "سارا",
        scene_number: null,
        synopsis: null,
        color_tag: null,
        dual_columns: null,
      },
      {
        id: "dl-1",
        kind: "dialogue",
        text: "این دیالوگ باید شمارش شود.",
        scene_number: null,
        synopsis: null,
        color_tag: null,
        dual_columns: null,
      },
      {
        id: "sc-2",
        kind: "scene_heading",
        text: "خارجی. خیابان - شب",
        scene_number: "۲",
        synopsis: null,
        color_tag: null,
        dual_columns: null,
        omitted: true,
      },
      {
        id: "act-2",
        kind: "action",
        text: "این کنش داخل صحنه حذف‌شده است و نباید شمارش شود.",
        scene_number: null,
        synopsis: null,
        color_tag: null,
        dual_columns: null,
      },
      {
        id: "ch-2",
        kind: "character",
        text: "امیر",
        scene_number: null,
        synopsis: null,
        color_tag: null,
        dual_columns: null,
      },
      {
        id: "dl-2",
        kind: "dialogue",
        text: "دیالوگ داخل صحنه حذف‌شده نباید در گزارش شخصیت باشد.",
        scene_number: null,
        synopsis: null,
        color_tag: null,
        dual_columns: null,
      },
      {
        id: "gb-1",
        kind: "ghost_beat",
        text: "ضرب‌آهنگ شبح غیرچاپی",
        scene_number: null,
        synopsis: null,
        color_tag: null,
        dual_columns: null,
      },
      {
        id: "sc-3",
        kind: "scene_heading",
        text: "داخلی. خانه - شب",
        scene_number: "۳",
        synopsis: null,
        color_tag: null,
        dual_columns: null,
        omitted: false,
      },
      {
        id: "act-3",
        kind: "action",
        text: "چراغ روشن می‌شود.",
        scene_number: null,
        synopsis: null,
        color_tag: null,
        dual_columns: null,
      },
    ];
    doc.blocks = blocks;

    const analytics = computeAnalyticsLocal(doc, EMPTY_PAGINATION);
    assert.equal(analytics.total_scenes, 2, "Only non-omitted scenes should be counted");
    assert.equal(analytics.characters.length, 1, "Speaker inside omitted scene must be excluded");
    assert.equal(analytics.characters[0]?.name, "سارا");
    assert.equal(analytics.dialogue_words, 5, "Only non-omitted dialogue words should be counted");
    assert.equal(analytics.action_words, 7, "Only non-omitted action words should be counted");
    assert.equal(analytics.exterior_count, 0, "Omitted exterior scene must not count toward exterior_count");
  });

  it("produces zero literal Arabic yeh/kaf codepoints in Format Assistant Persian UI descriptions", () => {
    const doc = createBlankDocument("screenplay", "final_draft_rtl_block");
    doc.blocks = [
      {
        id: "b1",
        kind: "action",
        text: "متن با \u064A و \u0643 عربی",
        scene_number: null,
        synopsis: null,
        color_tag: null,
        dual_columns: null,
      },
    ];
    const report = runFormatAssistant(doc);
    const hygiene = report.issues.find((i) => i.code === "persian_hygiene");
    assert.ok(hygiene, "Expected Format Assistant to flag Arabic yeh/kaf in user text");
    assert.equal(
      /[\u064A\u0649\u0643]/.test(hygiene.detail_fa),
      false,
      "Persian UI detail_fa must never contain literal Arabic yeh/kaf codepoints"
    );
    assert.equal(
      /[\u064A\u0649\u0643]/.test(hygiene.title_fa),
      false,
      "Persian UI title_fa must never contain literal Arabic yeh/kaf codepoints"
    );
  });

  it("respects pdfOptions (ghost beats exclusion & batch recipients) without mutating document watermark", async () => {
    const state = await browserFallback.newProject("screenplay", "final_draft_rtl_block", "blank");
    await browserFallback.syncBlocksAndPaginate(
      [
        {
          id: "s1",
          kind: "scene_heading",
          text: "داخلی. اتاق - روز",
          scene_number: "۱",
          synopsis: null,
          color_tag: null,
          dual_columns: null,
        },
        {
          id: "g1",
          kind: "ghost_beat",
          text: "یادداشت شبح بسیار طولانی برای آزمون فیلتر پی‌دی‌اف در خروجی نهایی",
          scene_number: null,
          synopsis: null,
          color_tag: null,
          dual_columns: null,
        },
      ],
      { watermark_text: "ORIGINAL_WM" }
    );

    const noGhost = await browserFallback.exportDocument("pdf", "test.pdf", {
      include_title_page: true,
      include_scene_numbers: true,
      include_ghost_beats: false,
    });
    const withGhost = await browserFallback.exportDocument("pdf", "test.pdf", {
      include_title_page: true,
      include_scene_numbers: true,
      include_ghost_beats: true,
    });
    assert.ok(
      withGhost.byte_len > noGhost.byte_len,
      "Including ghost beats should increase exported payload size"
    );

    const batch = await browserFallback.exportDocument("pdf", "batch.pdf", {
      include_title_page: true,
      include_scene_numbers: true,
      include_ghost_beats: false,
      batch_recipients: ["کارگردان", "تهیه‌کننده", "بازیگر"],
    });
    assert.ok(
      batch.byte_len > noGhost.byte_len * 2,
      "Batch export should aggregate byte size across all recipients"
    );

    const after = await browserFallback.getProjectState();
    assert.equal(
      after.document.watermark_text,
      "ORIGINAL_WM",
      "Batch export must never overwrite document watermark_text"
    );
    assert.ok(state.document.id);
  });
});
