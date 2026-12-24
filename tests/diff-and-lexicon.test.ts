import test from "node:test";
import assert from "node:assert/strict";
import {
  assignLockedSceneNumbers,
  diffScriptBlocks,
  parseFountainText,
  parseMarkdownText,
} from "../src/ipc/diff";
import {
  applySpaceBoundaryZwnjLocal,
  matchesShortcut,
  sanitizeAppSettings,
} from "../src/ipc/persianLocal";
import type { ScriptBlock } from "../src/ipc/types";

function makeBlock(
  id: string,
  kind: ScriptBlock["kind"],
  text: string,
  scene_number: string | null = null
): ScriptBlock {
  return {
    id,
    kind,
    text,
    scene_number,
    synopsis: null,
    color_tag: null,
    dual_columns: null,
  };
}

test("diffScriptBlocks classifies unchanged, modified, added, and removed blocks", () => {
  const before = [
    makeBlock("1", "scene_heading", "داخلی. کافه - شب", "۱"),
    makeBlock("2", "action", "باران به شیشه می‌کوبد."),
    makeBlock("3", "character", "سارا"),
    makeBlock("4", "dialogue", "دیر آمدی."),
  ];
  const after = [
    makeBlock("1", "scene_heading", "داخلی. کافه - شب", "۱"),
    makeBlock("2", "action", "باران تند به شیشه می‌کوبد."),
    makeBlock("3", "character", "سارا"),
    makeBlock("4", "dialogue", "دیر آمدی."),
    makeBlock("5", "transition", "برش به:"),
  ];

  const report = diffScriptBlocks(before, after);
  assert.equal(report.unchanged_count, 3);
  assert.equal(report.modified_count, 1);
  assert.equal(report.added_count, 1);
  assert.equal(report.removed_count, 0);
  const mod = report.entries.find((e) => e.status === "modified");
  assert.equal(mod?.old_text, "باران به شیشه می‌کوبد.");
  assert.equal(mod?.new_text, "باران تند به شیشه می‌کوبد.");
});

test("assignLockedSceneNumbers preserves locked numbers and assigns Persian/Latin suffixes to inserted scenes", () => {
  const blocks = [
    makeBlock("s1", "scene_heading", "داخلی. اتاق - روز", "۱"),
    makeBlock("s2", "scene_heading", "خارجی. خیابان - شب", "۲"),
    makeBlock("s2a", "scene_heading", "داخلی. راهرو - شب", null),
    makeBlock("s2b", "scene_heading", "داخلی. پله - شب", null),
    makeBlock("s3", "scene_heading", "خارجی. پشت‌بام - شب", "۳"),
  ];

  const lockedRtl = assignLockedSceneNumbers(blocks, true, "rtl");
  assert.deepEqual(
    lockedRtl.map((b) => b.scene_number),
    ["۱", "۲", "۲ الف", "۲ ب", "۳"]
  );

  const lockedLtr = assignLockedSceneNumbers(
    blocks.map((b, i) => ({
      ...b,
      scene_number: i === 0 ? "1" : i === 1 ? "2" : i === 4 ? "3" : null,
    })),
    true,
    "ltr"
  );
  assert.deepEqual(
    lockedLtr.map((b) => b.scene_number),
    ["1", "2", "2A", "2B", "3"]
  );

  const unlocked = assignLockedSceneNumbers(lockedRtl, false, "rtl");
  assert.deepEqual(
    unlocked.map((b) => b.scene_number),
    ["۱", "۲", "۳", "۴", "۵"]
  );
});

test("applySpaceBoundaryZwnjLocal honors custom deny_words and custom_joins lexicon", () => {
  // Default rule joins "می روم " -> "می‌روم "
  const defaultJoin = applySpaceBoundaryZwnjLocal("می روم ");
  assert.equal(defaultJoin?.replacement, "می\u200Cروم ");

  // Custom deny-list suppresses joining
  const denied = applySpaceBoundaryZwnjLocal("می روم ", {
    deny_words: ["می روم"],
    custom_joins: [],
  });
  assert.equal(denied, null);

  // Custom join pair joins arbitrary two-word Persian compound
  const custom = applySpaceBoundaryZwnjLocal("فیلم نامه ", {
    deny_words: [],
    custom_joins: ["فیلم نامه"],
  });
  assert.equal(custom?.replacement, "فیلم\u200Cنامه ");
});

test("parseFountainText and parseMarkdownText import structured script blocks", () => {
  const fountain = `INT. CAFE - NIGHT

Rain taps the window.

SARA
(quietly)
You are late.

CUT TO:`;
  const fBlocks = parseFountainText(fountain);
  assert.deepEqual(
    fBlocks.map((b) => b.kind),
    ["scene_heading", "action", "character", "parenthetical", "dialogue", "transition"]
  );

  const md = `# پرده اول\n\n## داخلی. کافه - شب\n\n**سارا**\n\n> دیر آمدی.\n`;
  const mBlocks = parseMarkdownText(md);
  assert.deepEqual(
    mBlocks.map((b) => b.kind),
    ["act_heading", "scene_heading", "character", "dialogue"]
  );
});

test("sanitizeAppSettings clamps numeric bounds and matchesShortcut evaluates keybindings", () => {
  const sanitized = sanitizeAppSettings({
    zoom_percent: 999,
    daily_word_goal: -50,
    autosave: { enabled: true, debounce_ms: 50, auto_snapshot_interval_min: 500, max_snapshots: 1 },
  });
  assert.equal(sanitized.zoom_percent, 150);
  assert.equal(sanitized.daily_word_goal, 100);
  assert.equal(sanitized.autosave.debounce_ms, 150);
  assert.equal(sanitized.autosave.auto_snapshot_interval_min, 240);
  assert.equal(sanitized.autosave.max_snapshots, 5);

  const matchCtrlK = matchesShortcut(
    { ctrlKey: true, metaKey: false, shiftKey: false, altKey: false, key: "k", code: "KeyK" },
    "Ctrl+K"
  );
  assert.equal(matchCtrlK, true);

  const mismatchShift = matchesShortcut(
    { ctrlKey: true, metaKey: false, shiftKey: true, altKey: false, key: "k", code: "KeyK" },
    "Ctrl+K"
  );
  assert.equal(mismatchShift, false);
});
