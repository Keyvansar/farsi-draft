import { generateId, toPersianDigits } from "./persianLocal";
import type { DiffEntry, DiffReport, ElementKind, ScriptBlock } from "./types";

const PERSIAN_SUFFIXES = ["الف", "ب", "پ", "ت", "ث", "ج", "چ", "ح", "خ", "د"];

/**
 * Pure-TS block-level LCS redline diff engine matching `farsi_draft_core::diff::diff_blocks`.
 */
export function diffScriptBlocks(
  oldBlocks: readonly ScriptBlock[],
  newBlocks: readonly ScriptBlock[]
): DiffReport {
  const n = oldBlocks.length;
  const m = newBlocks.length;
  const dp: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));

  for (let i = n - 1; i >= 0; i -= 1) {
    for (let j = m - 1; j >= 0; j -= 1) {
      if (oldBlocks[i].kind === newBlocks[j].kind && oldBlocks[i].text === newBlocks[j].text) {
        dp[i][j] = dp[i + 1][j + 1] + 1;
      } else {
        dp[i][j] = Math.max(dp[i + 1][j], dp[i][j + 1]);
      }
    }
  }

  const raw: DiffEntry[] = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (oldBlocks[i].kind === newBlocks[j].kind && oldBlocks[i].text === newBlocks[j].text) {
      raw.push({
        status: "unchanged",
        kind: newBlocks[j].kind,
        old_text: oldBlocks[i].text,
        new_text: newBlocks[j].text,
        block_id: newBlocks[j].id,
      });
      i += 1;
      j += 1;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      raw.push({
        status: "removed",
        kind: oldBlocks[i].kind,
        old_text: oldBlocks[i].text,
        new_text: null,
        block_id: oldBlocks[i].id,
      });
      i += 1;
    } else {
      raw.push({
        status: "added",
        kind: newBlocks[j].kind,
        old_text: null,
        new_text: newBlocks[j].text,
        block_id: newBlocks[j].id,
      });
      j += 1;
    }
  }
  while (i < n) {
    raw.push({
      status: "removed",
      kind: oldBlocks[i].kind,
      old_text: oldBlocks[i].text,
      new_text: null,
      block_id: oldBlocks[i].id,
    });
    i += 1;
  }
  while (j < m) {
    raw.push({
      status: "added",
      kind: newBlocks[j].kind,
      old_text: null,
      new_text: newBlocks[j].text,
      block_id: newBlocks[j].id,
    });
    j += 1;
  }

  const entries: DiffEntry[] = [];
  for (let k = 0; k < raw.length; ) {
    if (
      k + 1 < raw.length &&
      raw[k].status === "removed" &&
      raw[k + 1].status === "added" &&
      raw[k].kind === raw[k + 1].kind
    ) {
      entries.push({
        status: "modified",
        kind: raw[k + 1].kind,
        old_text: raw[k].old_text,
        new_text: raw[k + 1].new_text,
        block_id: raw[k + 1].block_id,
      });
      k += 2;
    } else {
      entries.push(raw[k]);
      k += 1;
    }
  }

  let added_count = 0;
  let removed_count = 0;
  let modified_count = 0;
  let unchanged_count = 0;
  for (const e of entries) {
    if (e.status === "added") added_count += 1;
    else if (e.status === "removed") removed_count += 1;
    else if (e.status === "modified") modified_count += 1;
    else unchanged_count += 1;
  }

  return { entries, added_count, removed_count, modified_count, unchanged_count };
}

/**
 * Computes scene numbers respecting Scene Locking.
 * - When `scenesLocked` is false: assigns sequential numbers (۱, ۲, ۳ / 1, 2, 3).
 * - When `scenesLocked` is true: keeps every existing `scene_number` intact, and assigns
 *   suffixed production numbers (e.g. `۲ الف` / `2A`) to newly inserted unnumbered scenes.
 */
export function assignLockedSceneNumbers(
  blocks: readonly ScriptBlock[],
  scenesLocked: boolean,
  scriptDir: "rtl" | "ltr" = "rtl"
): ScriptBlock[] {
  const used = new Set<string>();
  if (scenesLocked) {
    for (const b of blocks) {
      if (b.kind === "scene_heading" && b.scene_number?.trim()) {
        used.add(b.scene_number.trim());
      }
    }
  }

  let seq = 0;
  let lastAssigned = "";

  return blocks.map((b) => {
    if (b.kind !== "scene_heading") return b;
    seq += 1;
    if (!scenesLocked) {
      const num = scriptDir === "rtl" ? toPersianDigits(String(seq)) : String(seq);
      lastAssigned = num;
      return b.scene_number === num ? b : { ...b, scene_number: num };
    }

    if (b.scene_number && b.scene_number.trim()) {
      lastAssigned = b.scene_number.trim();
      return b;
    }

    const base = lastAssigned || (scriptDir === "rtl" ? "۰" : "0");
    let candidate = "";
    for (let idx = 0; idx < 26; idx += 1) {
      const suffix =
        scriptDir === "rtl"
          ? PERSIAN_SUFFIXES[idx] ?? toPersianDigits(String(idx + 1))
          : String.fromCharCode(65 + idx);
      const next = scriptDir === "rtl" ? `${base} ${suffix}` : `${base}${suffix}`;
      if (!used.has(next)) {
        candidate = next;
        break;
      }
    }
    if (!candidate) {
      candidate = scriptDir === "rtl" ? toPersianDigits(String(seq)) : String(seq);
    }
    used.add(candidate);
    return { ...b, scene_number: candidate };
  });
}

function mkBlock(kind: ElementKind, text: string): ScriptBlock {
  return {
    id: generateId("blk"),
    kind,
    text,
    scene_number: null,
    synopsis: null,
    color_tag: null,
    dual_columns: null,
  };
}

/**
 * Lightweight browser-side Fountain importer for Web Parity (supports Persian & English headings).
 */
export function parseFountainText(raw: string): ScriptBlock[] {
  const lines = raw.replace(/\r\n?/g, "\n").split("\n");
  const blocks: ScriptBlock[] = [];
  let i = 0;

  // Skip Fountain title-page header key:value block if present at top
  if (lines.length > 0 && /^[A-Za-z ]+:/.test(lines[0])) {
    while (i < lines.length && lines[i].trim() !== "") i += 1;
  }

  let inDialogue = false;
  while (i < lines.length) {
    const line = lines[i].trim();
    i += 1;
    if (!line) {
      inDialogue = false;
      continue;
    }
    if (line.startsWith("#")) {
      blocks.push(mkBlock("act_heading", line.replace(/^#+\s*/, "")));
      inDialogue = false;
      continue;
    }
    if (
      /^(INT\.|EXT\.|EST\.|INT\.\/EXT\.|I\/E\.|داخلی\.|خارجی\.|داخلی\/خارجی\.)/i.test(line) ||
      (line.startsWith(".") && line.length > 1 && !line.startsWith(".."))
    ) {
      blocks.push(mkBlock("scene_heading", line.startsWith(".") ? line.slice(1).trim() : line));
      inDialogue = false;
      continue;
    }
    if (
      (line.startsWith(">") && !line.endsWith("<")) ||
      (/^[A-Z0-9\s]+TO:$/.test(line) && !inDialogue) ||
      (/^(برش به:|برش ناگهانی به:|محو در سیاهی\.|حل شدن در:|تاریکی صحنه\.|تاریکی\.)$/.test(line) &&
        !inDialogue)
    ) {
      blocks.push(mkBlock("transition", line.startsWith(">") ? line.slice(1).trim() : line));
      inDialogue = false;
      continue;
    }
    if (inDialogue && line.startsWith("(") && line.endsWith(")")) {
      blocks.push(mkBlock("parenthetical", line));
      continue;
    }
    if (inDialogue) {
      blocks.push(mkBlock("dialogue", line));
      continue;
    }
    const nextLine = i < lines.length ? lines[i].trim() : "";
    const isExplicitChar = line.startsWith("@");
    const isUpperChar =
      line.length <= 42 &&
      nextLine.length > 0 &&
      (line === line.toUpperCase() || line.endsWith(":")) &&
      !/[.!?؟]$/.test(line);

    if (isExplicitChar || isUpperChar) {
      const name = line.replace(/^@/, "").replace(/:$/, "").trim();
      blocks.push(mkBlock("character", name));
      inDialogue = true;
      continue;
    }
    blocks.push(mkBlock("action", line));
  }

  return blocks.length > 0 ? blocks : [mkBlock("scene_heading", "داخلی. صحنه جدید - روز")];
}

/**
 * Lightweight browser-side Markdown script importer for Web Parity.
 */
export function parseMarkdownText(raw: string): ScriptBlock[] {
  const lines = raw.replace(/\r\n?/g, "\n").split("\n");
  const blocks: ScriptBlock[] = [];
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line === "---") continue;
    if (line.startsWith("# ")) {
      blocks.push(mkBlock("act_heading", line.slice(2).trim()));
    } else if (line.startsWith("## ") || line.startsWith("### ")) {
      blocks.push(mkBlock("scene_heading", line.replace(/^#+\s*/, "").trim()));
    } else if (/^\*\*[^*]+\*\*$/.test(line)) {
      blocks.push(mkBlock("character", line.slice(2, -2).trim()));
    } else if (line.startsWith("> ")) {
      blocks.push(mkBlock("dialogue", line.slice(2).trim()));
    } else if (/^_[^_]+_$/.test(line) || /^\*[^*]+\*$/.test(line)) {
      blocks.push(mkBlock("stage_direction", line.slice(1, -1).trim()));
    } else {
      blocks.push(mkBlock("action", line));
    }
  }
  return blocks.length > 0 ? blocks : [mkBlock("scene_heading", "داخلی. صحنه جدید - روز")];
}
