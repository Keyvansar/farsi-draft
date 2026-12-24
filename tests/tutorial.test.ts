import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  clampStepIndex,
  getChapterMeta,
  getStepAudioSrc,
  loadTutorialProgress,
  saveTutorialProgress,
  TUTORIAL_CHAPTERS,
  TUTORIAL_STEPS,
  TUTORIAL_STORAGE_KEY,
} from "../src/tutorial/tutorialSteps";
import {
  computePopoverLayout,
  computeSpotlightCutout,
} from "../src/tutorial/tutorialGeometry";

describe("Interactive Tutorial catalog & audio-ready manifest", () => {
  it("defines unique bilingual steps with audio narration scripts and zero Arabic yeh/kaf leaks", () => {
    assert.ok(TUTORIAL_STEPS.length >= 10, "Should introduce all major parts of the app");
    const ids = new Set<string>();
    const audioKeys = new Set<string>();
    const chapterIds = new Set(TUTORIAL_CHAPTERS.map((c) => c.id));

    const chapterOrder = new Map(TUTORIAL_CHAPTERS.map((c, i) => [c.id, i]));
    let lastChapterOrder = -1;

    for (const step of TUTORIAL_STEPS) {
      assert.equal(ids.has(step.id), false, `Duplicate step id: ${step.id}`);
      ids.add(step.id);

      assert.equal(
        audioKeys.has(step.narration.audio_key),
        false,
        `Duplicate audio_key: ${step.narration.audio_key}`
      );
      audioKeys.add(step.narration.audio_key);

      assert.ok(chapterIds.has(step.chapter), `Invalid chapter: ${step.chapter}`);
      const currOrder = chapterOrder.get(step.chapter) ?? -1;
      assert.ok(
        currOrder >= lastChapterOrder,
        `Tutorial step ${step.id} chapter order regressed`
      );
      lastChapterOrder = currOrder;
      assert.ok(step.title_fa.trim().length > 0);
      assert.ok(step.title_en.trim().length > 0);
      assert.ok(step.body_fa.trim().length > 20);
      assert.ok(step.body_en.trim().length > 20);
      assert.ok(step.narration.script_fa.trim().length > 20);
      assert.ok(step.narration.script_en.trim().length > 20);
      assert.ok(step.narration.estimated_seconds > 0);

      // Verify zero Arabic yeh/kaf/alef-maksura codepoint leaks in Persian strings
      const faAll = [
        step.title_fa,
        step.body_fa,
        step.tip_fa,
        step.narration.script_fa,
        step.tryAction?.label_fa ?? "",
      ].join(" ");
      assert.equal(
        /[\u064A\u0649\u0643]/.test(faAll),
        false,
        `Arabic yeh/kaf leak detected in tutorial step ${step.id}`
      );
    }
  });

  it("resolves per-locale audio sources cleanly when attached later", () => {
    const sample = {
      ...TUTORIAL_STEPS[0],
      narration: {
        ...TUTORIAL_STEPS[0].narration,
        audio_src_fa: "/audio/tour_01_fa.mp3",
        audio_src_en: null,
      },
    };
    assert.equal(getStepAudioSrc(sample, "fa"), "/audio/tour_01_fa.mp3");
    assert.equal(getStepAudioSrc(sample, "en"), null);
    assert.equal(getStepAudioSrc(TUTORIAL_STEPS[0], "fa"), null);
    assert.equal(getChapterMeta("production").title_en, "Production & Export");
  });

  it("clamps step indices and persists sanitized progress cleanly", () => {
    assert.equal(clampStepIndex(-5), 0);
    assert.equal(clampStepIndex(999), TUTORIAL_STEPS.length - 1);
    assert.equal(clampStepIndex(Number.NaN), 0);

    const backing = new Map<string, string>();
    const fakeStorage = {
      getItem: (k: string) => backing.get(k) ?? null,
      setItem: (k: string, v: string) => {
        backing.set(k, v);
      },
    };

    saveTutorialProgress(
      {
        completed: false,
        lastStepIndex: 4,
        completedStepIds: ["welcome", "menu-bar", "welcome", "non-existent-id"],
      },
      fakeStorage
    );
    assert.ok(backing.has(TUTORIAL_STORAGE_KEY));

    const loaded = loadTutorialProgress(fakeStorage);
    assert.equal(loaded.completed, false);
    assert.equal(loaded.lastStepIndex, 4);
    assert.deepEqual(loaded.completedStepIds, ["welcome", "menu-bar"]);
  });
});

describe("Interactive Tutorial spotlight & popover geometry", () => {
  it("clamps spotlight cutouts within viewport bounds", () => {
    const cutout = computeSpotlightCutout(
      { top: 0, left: 0, width: 1440, height: 36 },
      { width: 1440, height: 900 }
    );
    assert.ok(cutout);
    assert.ok(cutout.x >= 4);
    assert.ok(cutout.y >= 4);
    assert.ok(cutout.x + cutout.width <= 1436);
  });

  it("places anchored cards inside viewport bounds in both RTL and LTR without clipping", () => {
    const vp = { width: 1440, height: 900 };
    const card = { width: 420, height: 360 };

    // RTL navigator sits on the right side (left: 1200, width: 240)
    const navCutout = computeSpotlightCutout(
      { top: 88, left: 1200, width: 240, height: 780 },
      vp
    );
    const rtlLayout = computePopoverLayout(navCutout, "inline-end", vp, card, "rtl");
    assert.equal(rtlLayout.mode, "anchored");
    assert.ok(rtlLayout.left >= 16);
    assert.ok(rtlLayout.left + card.width <= navCutout!.x, "RTL inline-end card should sit to the left of right-docked navigator");

    // LTR navigator sits on the left side (left: 0, width: 240)
    const ltrCutout = computeSpotlightCutout(
      { top: 88, left: 0, width: 240, height: 780 },
      vp
    );
    const ltrLayout = computePopoverLayout(ltrCutout, "inline-end", vp, card, "ltr");
    assert.equal(ltrLayout.mode, "anchored");
    assert.ok(ltrLayout.left >= ltrCutout!.x + ltrCutout!.width, "LTR inline-end card should sit to the right of left-docked navigator");
  });

  it("switches cleanly to bottom-sheet mode on narrow mobile screens", () => {
    const vp = { width: 390, height: 844 };
    const card = { width: 358, height: 360 };
    const cutout = computeSpotlightCutout(
      { top: 0, left: 0, width: 390, height: 40 },
      vp
    );
    const mobileLayout = computePopoverLayout(cutout, "bottom", vp, card, "rtl");
    assert.equal(mobileLayout.mode, "bottom-sheet");
  });
});
