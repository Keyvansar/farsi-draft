import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  BUILTIN_TEMPLATES,
  validateImportedTemplatePayload,
} from "../src/ipc/templates";

describe("validateImportedTemplatePayload", () => {
  it("accepts all built-in templates cleanly", () => {
    for (const tpl of BUILTIN_TEMPLATES) {
      const res = validateImportedTemplatePayload(structuredClone(tpl));
      assert.equal(res.ok, true, `expected ${tpl.id} to be valid`);
    }
  });

  it("rejects non-object and array payloads", () => {
    assert.equal(validateImportedTemplatePayload(null).ok, false);
    assert.equal(validateImportedTemplatePayload("hello").ok, false);
    assert.equal(validateImportedTemplatePayload([]).ok, false);
  });

  it("rejects null or missing element style specs", () => {
    const nullAction = structuredClone(BUILTIN_TEMPLATES[0]) as unknown as Record<string, unknown>;
    nullAction.action = null;
    const res1 = validateImportedTemplatePayload(nullAction);
    assert.equal(res1.ok, false);
    if (!res1.ok) assert.ok(res1.issues.some((i) => i.startsWith("action:")));

    const missingShot = structuredClone(BUILTIN_TEMPLATES[0]) as unknown as Record<string, unknown>;
    delete missingShot.shot;
    const res2 = validateImportedTemplatePayload(missingShot);
    assert.equal(res2.ok, false);
    if (!res2.ok) assert.ok(res2.issues.some((i) => i.startsWith("shot:")));
  });

  it("rejects out-of-range and non-finite numeric fields", () => {
    const badFontSize = structuredClone(BUILTIN_TEMPLATES[0]);
    badFontSize.dialogue.font_size_pt = 99;
    const res1 = validateImportedTemplatePayload(badFontSize);
    assert.equal(res1.ok, false);
    if (!res1.ok) assert.ok(res1.issues.some((i) => i.includes("dialogue.font_size_pt")));

    const nanMargin = structuredClone(BUILTIN_TEMPLATES[0]);
    nanMargin.margin_top_mm = Number.NaN;
    const res2 = validateImportedTemplatePayload(nanMargin);
    assert.equal(res2.ok, false);
    if (!res2.ok) assert.ok(res2.issues.some((i) => i.includes("margin_top_mm")));

    const infWidth = structuredClone(BUILTIN_TEMPLATES[0]);
    infWidth.page_width_mm = Number.POSITIVE_INFINITY;
    const res3 = validateImportedTemplatePayload(infWidth);
    assert.equal(res3.ok, false);
    if (!res3.ok) assert.ok(res3.issues.some((i) => i.includes("page_width_mm")));
  });

  it("enforces printable width/height and hanging-column invariants", () => {
    const tinyWidth = structuredClone(BUILTIN_TEMPLATES[0]);
    tinyWidth.page_width_mm = 110;
    tinyWidth.margin_inline_start_mm = 40;
    tinyWidth.margin_inline_end_mm = 40;
    const res1 = validateImportedTemplatePayload(tinyWidth);
    assert.equal(res1.ok, false);
    if (!res1.ok) assert.ok(res1.issues.some((i) => i.includes("printable_width_mm")));

    const hugeSpeaker = structuredClone(BUILTIN_TEMPLATES[1]);
    hugeSpeaker.page_width_mm = 180;
    hugeSpeaker.speaker_column_mm = 95;
    hugeSpeaker.speaker_gutter_mm = 25;
    const res2 = validateImportedTemplatePayload(hugeSpeaker);
    assert.equal(res2.ok, false);
    if (!res2.ok) assert.ok(res2.issues.some((i) => i.includes("speaker_column_mm")));
  });

  it("rejects invalid enum values", () => {
    const bad = structuredClone(BUILTIN_TEMPLATES[0]) as unknown as Record<string, unknown>;
    bad.paper_size = "tabloid";
    bad.dialogue_layout = "columns_99";
    const res = validateImportedTemplatePayload(bad);
    assert.equal(res.ok, false);
    if (!res.ok) {
      assert.ok(res.issues.some((i) => i.includes("paper_size")));
      assert.ok(res.issues.some((i) => i.includes("dialogue_layout")));
    }
  });
});
