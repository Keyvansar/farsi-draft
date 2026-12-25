// Pure-TypeScript browser fallback mirroring Rust `farsi-draft-core` + `ProjectSession`
// for Vite web mode and Playwright E2E tests (where `__TAURI_INTERNALS__` is absent).

import {
  createBlankDocument,
  createStarterScreenplay,
  createStarterStagePlay,
} from "./starters";
import {
  applySpaceBoundaryZwnjLocal,
  DEFAULT_APP_SETTINGS,
  generateId,
  isPersianChar,
  sanitizeAppSettings,
  toPersianDigits,
} from "./persianLocal";
import { diffScriptBlocks, parseFountainText, parseMarkdownText } from "./diff";
import {
  clampCheatLevel,
  resolveContinuationConfig,
  resolveContinuationLabels,
} from "./studioTools";
import {
  BUILTIN_TEMPLATES,
  resolveEffectiveTemplate,
  templateToLayoutPreset,
} from "./templates";
import type {
  AppSettings,
  BeatCard,
  BlockPageSpan,
  CharacterReport,
  DiffReport,
  DocumentMetaPatch,
  ExportResultDto,
  FontCatalogEntry,
  FontDiagnosticItem,
  FontDiagnostics,
  HygieneReport,
  HygieneResponseDto,
  LayoutPreset,
  LayoutStyle,
  LocationStat,
  PagePreviewSvg,
  PageSlice,
  PaginationMap,
  PaperSize,
  PdfExportOptions,
  ProjectStateDto,
  ProjectTemplate,
  RecoverySlotInfo,
  RenderedPageItem,
  ScriptAnalytics,
  ScriptBlock,
  ScriptDocument,
  ScriptMode,
  SmartTypeCategory,
  SnapshotMeta,
  SyncResponseDto,
  TemplateDefinition,
  ZwnjSuggestion,
} from "./types";

const ZWNJ = "\u200C";
const STORAGE_DOC_KEY = "farsi-draft:doc:v1";
const STORAGE_SNAP_KEY = "farsi-draft:snapshots:v1";
const STORAGE_TEMPLATES_KEY = "farsi-draft:templates:v1";
const STORAGE_SETTINGS_KEY = "farsi-draft:app-settings:v1";
const STORAGE_RECOVERY_KEY = "farsi-draft:recovery:v1";
const MAX_SNAPSHOTS = 50;

const BROWSER_FONT_CATALOG: FontCatalogEntry[] = [
  { family: "Vazirmatn", is_bundled: true, has_bold: true, has_italic: false },
  { family: "Parastoo", is_bundled: true, has_bold: true, has_italic: false },
  { family: "IBM Plex Sans", is_bundled: true, has_bold: true, has_italic: false },
  { family: "B Lotus", is_bundled: false, has_bold: true, has_italic: false },
  { family: "B Nazanin", is_bundled: false, has_bold: true, has_italic: false },
  { family: "Calibri", is_bundled: false, has_bold: true, has_italic: true },
  { family: "B Mitra", is_bundled: false, has_bold: true, has_italic: false },
  { family: "Tahoma", is_bundled: false, has_bold: true, has_italic: false },
  { family: "Arial", is_bundled: false, has_bold: true, has_italic: true },
];

const DEFAULT_INTROS_SCREENPLAY = ["داخلی.", "خارجی.", "داخلی/خارجی."];
const DEFAULT_INTROS_STAGE = ["پرده", "صحنه", "داخلی.", "خارجی."];
const DEFAULT_TIMES = ["روز", "شب", `گرگ${ZWNJ}ومیش`, "سحر", "غروب", "ادامه", "لحظاتی بعد"];
const DEFAULT_TRANSITIONS = [
  "برش به:",
  "برش ناگهانی به:",
  "محو در سیاهی.",
  "حل شدن در:",
  "تاریکی صحنه.",
];

function normalizePersianTextWithCounts(input: string): {
  text: string;
  yehKafNormalized: number;
  guillemetsConverted: number;
  duplicateZwnjCollapsed: number;
} {
  let yehKafNormalized = 0;
  let duplicateZwnjCollapsed = 0;
  let guillemetsConverted = 0;
  let out = "";
  let prevZwnj = false;

  for (const ch of input) {
    if (ch === "\u064A" || ch === "\u0649") {
      out += "ی";
      yehKafNormalized += 1;
      prevZwnj = false;
    } else if (ch === "\u0643") {
      out += "ک";
      yehKafNormalized += 1;
      prevZwnj = false;
    } else if (ch === "\u06C0") {
      out += `ه${ZWNJ}`;
      yehKafNormalized += 1;
      prevZwnj = true;
    } else if (ch === ZWNJ) {
      if (prevZwnj) {
        duplicateZwnjCollapsed += 1;
      } else {
        out += ch;
        prevZwnj = true;
      }
    } else {
      out += ch;
      prevZwnj = false;
    }
  }

  // Pair ASCII double quotes around Persian spans into «...»
  const chars = Array.from(out);
  const result: string[] = [];
  let inQuote = false;
  for (let i = 0; i < chars.length; i += 1) {
    const ch = chars[i];
    if (ch === '"') {
      const nextHasFa = i + 1 < chars.length && isPersianChar(chars[i + 1]);
      const prevHasFa = i > 0 && isPersianChar(chars[i - 1]);
      if (inQuote && prevHasFa) {
        result.push("»");
        inQuote = false;
        guillemetsConverted += 1;
        continue;
      }
      if (!inQuote && nextHasFa) {
        result.push("«");
        inQuote = true;
        guillemetsConverted += 1;
        continue;
      }
    }
    result.push(ch);
  }

  return {
    text: result.join(""),
    yehKafNormalized,
    guillemetsConverted,
    duplicateZwnjCollapsed,
  };
}

export function normalizePersianText(input: string): string {
  return normalizePersianTextWithCounts(input).text;
}

export function getLayoutPreset(style: LayoutStyle, paperSize: PaperSize): LayoutPreset {
  const isA4 = paperSize === "a4";
  const pageWidthMm = isA4 ? 210.0 : 215.9;
  const pageHeightMm = isA4 ? 297.0 : 279.4;
  const marginTopMm = 25.0;
  const marginBottomMm = 25.0;
  const marginStartMm = 32.0;
  const marginEndMm = 22.0;
  const printableWidthMm = pageWidthMm - marginStartMm - marginEndMm;
  const linesPerPage = isA4 ? 32 : 30;
  const scale = printableWidthMm / 156.0;

  if (style === "iranian_classic_inline") {
    const speakerMm = 34.0;
    const gutterMm = 4.0;
    const dialogueMm = printableWidthMm - speakerMm - gutterMm;
    return {
      style,
      paper_size: paperSize,
      page_width_mm: pageWidthMm,
      page_height_mm: pageHeightMm,
      margin_top_mm: marginTopMm,
      margin_bottom_mm: marginBottomMm,
      margin_inline_start_mm: marginStartMm,
      margin_inline_end_mm: marginEndMm,
      printable_width_mm: printableWidthMm,
      body_font_pt: 12.0,
      line_height_ratio: 1.8,
      line_height_mm: 7.6,
      lines_per_page: linesPerPage,
      keep_with_next_min_lines: 2,
      speaker_column_mm: speakerMm,
      speaker_gutter_mm: gutterMm,
      scene_heading: { inset_start_mm: 0, inset_end_mm: 0, width_mm: printableWidthMm, align: "start", bold: true },
      action: { inset_start_mm: 0, inset_end_mm: 0, width_mm: printableWidthMm, align: "start", bold: false },
      character: { inset_start_mm: 0, inset_end_mm: gutterMm + dialogueMm, width_mm: speakerMm, align: "start", bold: true },
      parenthetical: { inset_start_mm: speakerMm + gutterMm, inset_end_mm: 0, width_mm: dialogueMm, align: "start", bold: false },
      dialogue: { inset_start_mm: speakerMm + gutterMm, inset_end_mm: 0, width_mm: dialogueMm, align: "start", bold: false },
      stage_direction: { inset_start_mm: 8, inset_end_mm: 8, width_mm: printableWidthMm - 16, align: "start", bold: false },
      transition: { inset_start_mm: 0, inset_end_mm: 0, width_mm: printableWidthMm, align: "end", bold: true },
    };
  }

  return {
    style,
    paper_size: paperSize,
    page_width_mm: pageWidthMm,
    page_height_mm: pageHeightMm,
    margin_top_mm: marginTopMm,
    margin_bottom_mm: marginBottomMm,
    margin_inline_start_mm: marginStartMm,
    margin_inline_end_mm: marginEndMm,
    printable_width_mm: printableWidthMm,
    body_font_pt: 12.0,
    line_height_ratio: 1.8,
    line_height_mm: 7.6,
    lines_per_page: linesPerPage,
    keep_with_next_min_lines: 2,
    speaker_column_mm: null,
    speaker_gutter_mm: null,
    scene_heading: { inset_start_mm: 0, inset_end_mm: 0, width_mm: printableWidthMm, align: "start", bold: true },
    action: { inset_start_mm: 0, inset_end_mm: 0, width_mm: printableWidthMm, align: "start", bold: false },
    character: { inset_start_mm: 52 * scale, inset_end_mm: 38 * scale, width_mm: 66 * scale, align: "center", bold: true },
    parenthetical: { inset_start_mm: 40 * scale, inset_end_mm: 36 * scale, width_mm: 80 * scale, align: "center", bold: false },
    dialogue: { inset_start_mm: 28 * scale, inset_end_mm: 28 * scale, width_mm: 100 * scale, align: "start", bold: false },
    stage_direction: { inset_start_mm: 0, inset_end_mm: 0, width_mm: printableWidthMm, align: "start", bold: false },
    transition: { inset_start_mm: 0, inset_end_mm: 0, width_mm: printableWidthMm, align: "end", bold: true },
  };
}

function estimateCharsPerLine(widthMm: number, fontFamily: string, fontSizePt = 12): number {
  const lower = fontFamily.trim().toLowerCase();
  const baseGlyphMm =
    lower.includes("parastoo") || lower.includes("lotus") || lower.includes("nazanin")
      ? 2.08
      : lower.includes("mitra") || lower.includes("calibri")
      ? 2.0
      : 2.22;
  const scaled = Math.max(1.1, baseGlyphMm * (Math.max(6, Math.min(48, fontSizePt)) / 12));
  return Math.max(14, Math.floor(widthMm / scaled));
}

function wrapTextLines(text: string, charsPerLine: number): string[] {
  const trimmed = text.trim();
  if (!trimmed) return [""];
  const lines: string[] = [];
  for (const para of trimmed.split(/\r?\n/)) {
    const words = para.split(/\s+/).filter(Boolean);
    if (words.length === 0) {
      lines.push("");
      continue;
    }
    let current = "";
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (Array.from(candidate).length > charsPerLine && current) {
        lines.push(current);
        current = word;
      } else {
        current = candidate;
      }
    }
    if (current) lines.push(current);
  }
  return lines.length > 0 ? lines : [""];
}

function stripCharacterExtension(raw: string): string {
  return normalizePersianText(raw).replace(/\s*\([^)]*\)\s*/g, " ").trim();
}

export function paginateDocumentLocal(
  doc: ScriptDocument,
  allTemplates?: TemplateDefinition[]
): PaginationMap {
  const effectiveTpl = resolveEffectiveTemplate(doc, allTemplates);
  const preset = templateToLayoutPreset(effectiveTpl);
  const maxLines = preset.lines_per_page;
  const pages: PageSlice[] = [{ page_number: 1, items: [] }];
  const blockLocations: BlockPageSpan[] = [];
  let lineCursor = 0;
  let lastSpeaker = "";

  const pushNewPage = () => {
    pages.push({ page_number: pages.length + 1, items: [] });
    lineCursor = 0;
  };

  const addItem = (item: RenderedPageItem) => {
    pages[pages.length - 1].items.push(item);
    lineCursor += item.line_count;
  };

  const recordSpan = (span: BlockPageSpan) => {
    blockLocations.push(span);
  };

  const contLabels = resolveContinuationLabels(doc);

  for (let i = 0; i < doc.blocks.length; i += 1) {
    const block = doc.blocks[i];
    if (block.kind === "ghost_beat") {
      // Non-printing structural beat line: excluded from canonical page count by default
      recordSpan({
        block_id: block.id,
        start_page: pages.length,
        end_page: pages.length,
        start_line: lineCursor,
        line_count: 0,
      });
      continue;
    }
    if (block.kind === "character") {
      lastSpeaker = stripCharacterExtension(block.text) || block.text.trim();
    }

    let widthMm = preset.printable_width_mm;
    let spec = effectiveTpl.action;
    switch (block.kind) {
      case "act_heading":
        spec = effectiveTpl.act_heading;
        break;
      case "scene_heading":
        spec = effectiveTpl.scene_heading;
        break;
      case "character":
        widthMm = preset.character.width_mm;
        spec = effectiveTpl.character;
        break;
      case "parenthetical":
        widthMm = preset.parenthetical.width_mm;
        spec = effectiveTpl.parenthetical;
        break;
      case "dialogue":
        widthMm = preset.dialogue.width_mm;
        spec = effectiveTpl.dialogue;
        break;
      case "stage_direction":
        widthMm = preset.stage_direction.width_mm;
        spec = effectiveTpl.stage_direction;
        break;
      case "transition":
        spec = effectiveTpl.transition;
        break;
      case "shot":
        spec = effectiveTpl.shot;
        break;
      case "dual_dialogue":
        widthMm = Math.max(40, (preset.printable_width_mm - 6) / 2);
        spec = effectiveTpl.dialogue;
        break;
      default:
        widthMm = preset.printable_width_mm;
        spec = effectiveTpl.action;
    }

    const fontName = spec.font_family?.trim() || effectiveTpl.default_font_family;
    const cheat = clampCheatLevel(block.cheat_level);
    const effectiveFontPt = spec.font_size_pt * (1 + cheat * 0.025);
    const cpl = estimateCharsPerLine(widthMm, fontName, effectiveFontPt);
    let lineCount = 1;
    let wrapped: string[] = [block.text];

    if (block.kind === "dual_dialogue" && block.dual_columns) {
      const [colA, colB] = block.dual_columns;
      const linesA = colA.reduce((acc, b) => acc + wrapTextLines(b.text, cpl).length, 0);
      const linesB = colB.reduce((acc, b) => acc + wrapTextLines(b.text, cpl).length, 0);
      lineCount = Math.max(2, linesA, linesB);
    } else {
      wrapped = wrapTextLines(block.text, cpl);
      lineCount = wrapped.length;
    }
    if (cheat < 0 && lineCount > 2) {
      lineCount = Math.max(1, Math.floor(lineCount * (1 + cheat * 0.06)));
    } else if (cheat > 0 && lineCount >= 2) {
      lineCount = Math.ceil(lineCount * (1 + cheat * 0.06));
    }

    const gapBefore =
      lineCursor > 0 &&
      cheat > -2 &&
      (block.kind === "scene_heading" ||
        block.kind === "act_heading" ||
        block.kind === "character" ||
        block.kind === "transition" ||
        block.kind === "dual_dialogue")
        ? 1
        : 0;

    // Keep-with-next protection
    if (
      (block.kind === "scene_heading" ||
        block.kind === "act_heading" ||
        block.kind === "character" ||
        block.kind === "parenthetical") &&
      lineCursor > 0
    ) {
      const needed = gapBefore + lineCount + preset.keep_with_next_min_lines;
      if (lineCursor + needed > maxLines) {
        pushNewPage();
      }
    }

    const effectiveGap = lineCursor > 0 ? gapBefore : 0;

    if (block.kind === "dialogue" && lineCursor + effectiveGap + lineCount > maxLines) {
      const remaining = maxLines - (lineCursor + effectiveGap);
      if (remaining < 3) {
        pushNewPage();
      }
      let offset = 0;
      const startPage = pages.length;
      const startLine = lineCursor;
      while (offset < wrapped.length) {
        const spaceLeft = maxLines - lineCursor;
        const reserveMore = wrapped.length - offset > spaceLeft ? 1 : 0;
        const take = Math.max(1, Math.min(wrapped.length - offset, spaceLeft - reserveMore));
        const chunkText = wrapped.slice(offset, offset + take).join("\n");
        addItem({
          block_id: block.id,
          kind: block.kind,
          text: chunkText,
          line_start: lineCursor,
          line_count: take,
          is_continuation_header: false,
          is_more_marker: false,
        });
        offset += take;
        if (offset < wrapped.length) {
          addItem({
            block_id: block.id,
            kind: "parenthetical",
            text: contLabels.more,
            line_start: lineCursor,
            line_count: 1,
            is_continuation_header: false,
            is_more_marker: true,
          });
          pushNewPage();
          const contSpeaker = lastSpeaker
            ? `${lastSpeaker} ${contLabels.contd}`
            : contLabels.contd;
          addItem({
            block_id: block.id,
            kind: "character",
            text: contSpeaker,
            line_start: lineCursor,
            line_count: 1,
            is_continuation_header: true,
            is_more_marker: false,
          });
        }
      }
      recordSpan({
        block_id: block.id,
        start_page: startPage,
        end_page: pages.length,
        start_line: startLine,
        line_count: wrapped.length,
      });
      continue;
    }

    if (lineCursor > 0 && lineCursor + effectiveGap + lineCount > maxLines) {
      pushNewPage();
    } else if (effectiveGap > 0) {
      lineCursor += effectiveGap;
    }

    const startPage = pages.length;
    const startLine = lineCursor;
    addItem({
      block_id: block.id,
      kind: block.kind,
      text: block.text,
      line_start: lineCursor,
      line_count: lineCount,
      is_continuation_header: false,
      is_more_marker: false,
    });
    recordSpan({
      block_id: block.id,
      start_page: startPage,
      end_page: pages.length,
      start_line: startLine,
      line_count: lineCount,
    });
  }

  return {
    pages,
    total_pages: pages.length,
    block_locations: blockLocations,
  };
}

function parseSceneHeadingParts(raw: string): [string | null, string | null, string | null] {
  const norm = normalizePersianText(raw).trim();
  if (!norm) return [null, null, null];
  let intro: string | null = null;
  let rest = norm;
  const dotIdx = norm.indexOf(".");
  if (dotIdx > 0 && dotIdx <= 18) {
    intro = norm.slice(0, dotIdx + 1).trim();
    rest = norm.slice(dotIdx + 1).trim();
  }
  const dashParts = rest.split(/\s*[-–—]\s*/);
  const location = dashParts[0]?.trim() || null;
  const time = dashParts.length > 1 ? dashParts[dashParts.length - 1].trim() || null : null;
  return [intro, location, time];
}

function querySmartTypeLocal(
  doc: ScriptDocument,
  category: SmartTypeCategory,
  prefix: string,
  currentSceneIdx: number,
  limit: number
): string[] {
  const map = new Map<string, { count: number; lastScene: number; scenes: Set<number> }>();
  const bump = (value: string, sceneIdx: number) => {
    const clean = normalizePersianText(value).trim();
    if (!clean) return;
    const existing = map.get(clean);
    if (existing) {
      existing.count += 1;
      existing.lastScene = Math.max(existing.lastScene, sceneIdx);
      existing.scenes.add(sceneIdx);
    } else {
      map.set(clean, { count: 1, lastScene: sceneIdx, scenes: new Set([sceneIdx]) });
    }
  };

  if (category === "scene_intro") {
    const defaults = doc.mode === "stage_play" ? DEFAULT_INTROS_STAGE : DEFAULT_INTROS_SCREENPLAY;
    defaults.forEach((v) => bump(v, 0));
  } else if (category === "time_of_day") {
    DEFAULT_TIMES.forEach((v) => bump(v, 0));
  } else if (category === "transition") {
    DEFAULT_TRANSITIONS.forEach((v) => bump(v, 0));
  }

  let sceneIdx = 0;
  for (const block of doc.blocks) {
    if (block.kind === "scene_heading") {
      sceneIdx += 1;
      const [intro, loc, time] = parseSceneHeadingParts(block.text);
      if (category === "scene_intro" && intro) bump(intro, sceneIdx);
      if (category === "location" && loc) bump(loc, sceneIdx);
      if (category === "time_of_day" && time) bump(time, sceneIdx);
    } else if (category === "character" && block.kind === "character") {
      const name = stripCharacterExtension(block.text);
      if (name) bump(name, sceneIdx);
    } else if (category === "character" && block.kind === "dual_dialogue" && block.dual_columns) {
      for (const col of block.dual_columns) {
        for (const inner of col) {
          if (inner.kind === "character") {
            const name = stripCharacterExtension(inner.text);
            if (name) bump(name, sceneIdx);
          }
        }
      }
    } else if (category === "transition" && block.kind === "transition") {
      bump(block.text, sceneIdx);
    }
  }

  for (const [cat, val] of doc.custom_smart_type) {
    if (cat === category) bump(val, 0);
  }

  const normPrefix = normalizePersianText(prefix).trim();
  const entries = [...map.entries()].filter(([label]) =>
    normPrefix ? label.startsWith(normPrefix) || label.includes(normPrefix) : true
  );

  entries.sort((a, b) => {
    const [la, ma] = a;
    const [lb, mb] = b;
    const aStarts = normPrefix && la.startsWith(normPrefix) ? 1 : 0;
    const bStarts = normPrefix && lb.startsWith(normPrefix) ? 1 : 0;
    if (aStarts !== bStarts) return bStarts - aStarts;
    if (category === "character") {
      const aProx = ma.scenes.has(currentSceneIdx) ? 1 : 0;
      const bProx = mb.scenes.has(currentSceneIdx) ? 1 : 0;
      if (aProx !== bProx) return bProx - aProx;
      if (ma.lastScene !== mb.lastScene) return mb.lastScene - ma.lastScene;
    }
    if (ma.count !== mb.count) return mb.count - ma.count;
    return la.localeCompare(lb, "fa");
  });

  return entries.slice(0, limit).map(([label]) => label);
}

function countWords(text: string): number {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

function formatDuration(totalSeconds: number): { latin: string; fa: string } {
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  const latin = `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  return { latin, fa: toPersianDigits(latin) };
}

export function computeAnalyticsLocal(
  doc: ScriptDocument,
  pagination: PaginationMap,
  allTemplates?: TemplateDefinition[]
): ScriptAnalytics {
  let dialogueWords = 0;
  let actionWords = 0;
  let totalScenes = 0;
  let interiorCount = 0;
  let exteriorCount = 0;
  let intExtCount = 0;
  let dayCount = 0;
  let nightCount = 0;
  let otherTimeCount = 0;

  const charMap = new Map<
    string,
    { blocks: number; words: number; scenes: Set<number>; longest: number }
  >();
  const locMap = new Map<string, number>();

  let currentScene = 0;
  let currentSpeaker = "";
  let inOmittedScene = false;

  for (const block of doc.blocks) {
    if (block.kind === "act_heading") {
      inOmittedScene = false;
      currentSpeaker = "";
      continue;
    }
    if (block.kind === "scene_heading") {
      inOmittedScene = Boolean(block.omitted);
      if (inOmittedScene) {
        currentSpeaker = "";
        continue;
      }
      currentScene += 1;
      totalScenes += 1;
      const [intro, loc, time] = parseSceneHeadingParts(block.text);
      if (intro) {
        if (intro.includes("داخلی/خارجی") || intro.toUpperCase().includes("INT/EXT")) intExtCount += 1;
        else if (intro.includes("داخلی") || intro.toUpperCase().includes("INT")) interiorCount += 1;
        else if (intro.includes("خارجی") || intro.toUpperCase().includes("EXT")) exteriorCount += 1;
      }
      if (loc) locMap.set(loc, (locMap.get(loc) ?? 0) + 1);
      if (time) {
        if (time.includes("روز") || time.includes("سحر") || time.toUpperCase().includes("DAY")) dayCount += 1;
        else if (time.includes("شب") || time.includes("غروب") || time.toUpperCase().includes("NIGHT")) nightCount += 1;
        else otherTimeCount += 1;
      } else {
        otherTimeCount += 1;
      }
    } else if (inOmittedScene || block.omitted || block.kind === "ghost_beat") {
      continue;
    } else if (block.kind === "character") {
      currentSpeaker = stripCharacterExtension(block.text);
    } else if (block.kind === "dialogue") {
      const wc = countWords(block.text);
      dialogueWords += wc;
      if (currentSpeaker) {
        const entry = charMap.get(currentSpeaker) ?? {
          blocks: 0,
          words: 0,
          scenes: new Set<number>(),
          longest: 0,
        };
        entry.blocks += 1;
        entry.words += wc;
        entry.scenes.add(currentScene);
        entry.longest = Math.max(entry.longest, wc);
        charMap.set(currentSpeaker, entry);
      }
    } else if (block.kind === "dual_dialogue" && block.dual_columns) {
      for (const col of block.dual_columns) {
        let sp = "";
        for (const inner of col) {
          if (inner.kind === "character") sp = stripCharacterExtension(inner.text);
          else if (inner.kind === "dialogue") {
            const wc = countWords(inner.text);
            dialogueWords += wc;
            if (sp) {
              const entry = charMap.get(sp) ?? {
                blocks: 0,
                words: 0,
                scenes: new Set<number>(),
                longest: 0,
              };
              entry.blocks += 1;
              entry.words += wc;
              entry.scenes.add(currentScene);
              entry.longest = Math.max(entry.longest, wc);
              charMap.set(sp, entry);
            }
          }
        }
      }
    } else if (block.kind === "action" || block.kind === "stage_direction") {
      actionWords += countWords(block.text);
    }
  }

  const dialogueSeconds = Math.round((dialogueWords / 130) * 60);
  const actionSeconds = Math.round((actionWords / 180) * 60);
  const totalSeconds = dialogueSeconds + actionSeconds + totalScenes * 3;
  const dur = formatDuration(totalSeconds);

  const preset = templateToLayoutPreset(resolveEffectiveTemplate(doc, allTemplates));
  const lastPage = pagination.pages[pagination.pages.length - 1];
  const lastPageLines = lastPage ? lastPage.items.reduce((sum, i) => sum + i.line_count, 0) : 0;
  const totalLines = (pagination.total_pages - 1) * preset.lines_per_page + lastPageLines;
  const totalEighths = Math.max(1, Math.round((totalLines / preset.lines_per_page) * 8));
  const whole = Math.floor(totalEighths / 8);
  const rem = totalEighths % 8;
  const formattedEighths = rem === 0
    ? `${toPersianDigits(String(whole))} صفحه`
    : `${toPersianDigits(String(whole))} و ${toPersianDigits(String(rem))}/۸ صفحه`;

  const characters: CharacterReport[] = [...charMap.entries()]
    .map(([name, info]) => ({
      name,
      dialogue_blocks: info.blocks,
      word_count: info.words,
      speaking_seconds: Math.round((info.words / 130) * 60),
      scene_indices: [...info.scenes].sort((a, b) => a - b),
      dialogue_share_percent: dialogueWords > 0 ? Math.round((info.words / dialogueWords) * 1000) / 10 : 0,
      longest_monologue_words: info.longest,
    }))
    .sort((a, b) => b.word_count - a.word_count);

  const locations: LocationStat[] = [...locMap.entries()]
    .map(([name, scene_count]) => ({ name, scene_count }))
    .sort((a, b) => b.scene_count - a.scene_count);

  return {
    paper_size: doc.paper_size,
    total_seconds: totalSeconds,
    formatted_duration_latin: dur.latin,
    formatted_duration_fa: dur.fa,
    total_pages: pagination.total_pages,
    page_eighths_whole: whole,
    page_eighths_rem: rem,
    formatted_page_eighths_fa: formattedEighths,
    dialogue_words: dialogueWords,
    action_words: actionWords,
    total_scenes: totalScenes,
    interior_count: interiorCount,
    exterior_count: exteriorCount,
    int_ext_count: intExtCount,
    day_count: dayCount,
    night_count: nightCount,
    other_time_count: otherTimeCount,
    characters,
    locations,
  };
}

interface StoredSnapshot extends SnapshotMeta {
  payload_json: string;
}

class BrowserSession {
  doc: ScriptDocument;
  filePath: string | null = null;
  dirty = false;
  snapshots: StoredSnapshot[] = [];
  customTemplates: TemplateDefinition[] = [];

  constructor() {
    this.customTemplates = this.loadCustomTemplates();
    this.doc = this.loadPersistedDoc();
    this.snapshots = this.loadSnapshots();
  }

  private normalizeLoadedDoc(parsed: ScriptDocument): ScriptDocument {
    const defaultTplId =
      parsed.layout_style === "iranian_classic_inline"
        ? "iranian_classic_inline"
        : "final_draft_rtl_block";
    return {
      ...parsed,
      script_direction: parsed.script_direction ?? "rtl",
      template_id: parsed.template_id ?? defaultTplId,
      custom_template: parsed.custom_template ?? null,
      notes: Array.isArray(parsed.notes) ? parsed.notes : [],
      revisions: Array.isArray(parsed.revisions) ? parsed.revisions : [],
      active_revision_id: parsed.active_revision_id ?? null,
      scenes_locked: Boolean(parsed.scenes_locked),
      tags: Array.isArray(parsed.tags) ? parsed.tags : [],
      tag_categories: Array.isArray(parsed.tag_categories) ? parsed.tag_categories : undefined,
      continuation_config: resolveContinuationConfig(parsed),
      title_page: {
        ...parsed.title_page,
        cast_list: parsed.title_page?.cast_list ?? null,
        notes: parsed.title_page?.notes ?? null,
      },
    };
  }

  private loadPersistedDoc(): ScriptDocument {
    try {
      const raw = localStorage.getItem(STORAGE_DOC_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as ScriptDocument;
        if (parsed && Array.isArray(parsed.blocks)) {
          return this.normalizeLoadedDoc(parsed);
        }
      }
    } catch {
      // Ignore corrupt localStorage and start from starter screenplay.
    }
    return createStarterScreenplay();
  }

  private loadCustomTemplates(): TemplateDefinition[] {
    try {
      const raw = localStorage.getItem(STORAGE_TEMPLATES_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as TemplateDefinition[];
        if (Array.isArray(parsed)) {
          return parsed.filter((t) => t && typeof t.id === "string" && !t.is_builtin);
        }
      }
    } catch {
      // Ignore corrupt template storage.
    }
    return [];
  }

  private persistCustomTemplates() {
    try {
      localStorage.setItem(STORAGE_TEMPLATES_KEY, JSON.stringify(this.customTemplates));
    } catch {
      // Storage quota exceeded — leave in memory.
    }
  }

  private loadSnapshots(): StoredSnapshot[] {
    try {
      const raw = localStorage.getItem(STORAGE_SNAP_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as StoredSnapshot[];
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // Ignore corrupt snapshot storage.
    }
    return [];
  }

  private persistDoc() {
    try {
      localStorage.setItem(STORAGE_DOC_KEY, JSON.stringify(this.doc));
    } catch {
      // Storage quota exceeded — leave in memory.
    }
  }

  private persistSnapshots() {
    try {
      localStorage.setItem(STORAGE_SNAP_KEY, JSON.stringify(this.snapshots));
    } catch {
      // Storage quota exceeded — leave in memory.
    }
  }

  listTemplates(): TemplateDefinition[] {
    return structuredClone([...BUILTIN_TEMPLATES, ...this.customTemplates]);
  }

  saveCustomTemplate(template: TemplateDefinition): TemplateDefinition[] {
    if (BUILTIN_TEMPLATES.some((t) => t.id === template.id)) {
      throw new Error(`cannot overwrite built-in template: ${template.id}`);
    }
    const clean: TemplateDefinition = {
      ...structuredClone(template),
      is_builtin: false,
    };
    const idx = this.customTemplates.findIndex((t) => t.id === clean.id);
    if (idx >= 0) {
      this.customTemplates[idx] = clean;
    } else {
      this.customTemplates.push(clean);
    }
    this.persistCustomTemplates();
    if (this.doc.custom_template?.id === clean.id) {
      this.doc.custom_template = structuredClone(clean);
    }
    return this.listTemplates();
  }

  deleteCustomTemplate(templateId: string): TemplateDefinition[] {
    if (BUILTIN_TEMPLATES.some((t) => t.id === templateId)) {
      throw new Error(`cannot delete built-in template: ${templateId}`);
    }
    const next = this.customTemplates.filter((t) => t.id !== templateId);
    if (next.length === this.customTemplates.length) {
      throw new Error(`template not found: ${templateId}`);
    }
    this.customTemplates = next;
    this.persistCustomTemplates();
    if (this.doc.template_id === templateId) {
      this.doc.template_id =
        this.doc.layout_style === "iranian_classic_inline"
          ? "iranian_classic_inline"
          : "final_draft_rtl_block";
    }
    if (this.doc.custom_template?.id === templateId) {
      this.doc.custom_template = null;
    }
    return this.listTemplates();
  }

  effectiveTemplate(): TemplateDefinition {
    return resolveEffectiveTemplate(this.doc, this.listTemplates());
  }

  effectivePreset(): LayoutPreset {
    return templateToLayoutPreset(this.effectiveTemplate());
  }

  stateDto(): ProjectStateDto {
    const allTemplates = this.listTemplates();
    const tpl = resolveEffectiveTemplate(this.doc, allTemplates);
    return {
      document: structuredClone(this.doc),
      pagination: paginateDocumentLocal(this.doc, allTemplates),
      preset: templateToLayoutPreset(tpl),
      template: structuredClone(tpl),
      file_path: this.filePath,
      dirty: this.dirty,
    };
  }

  newProject(
    mode: ScriptMode,
    layoutStyle: LayoutStyle,
    template?: ProjectTemplate,
    templateId?: string | null
  ): ProjectStateDto {
    if (template === "sample_screenplay") {
      this.doc = createStarterScreenplay();
      this.doc.id = generateId("doc");
    } else if (template === "sample_stage_play") {
      this.doc = createStarterStagePlay();
      this.doc.id = generateId("doc");
    } else {
      this.doc = createBlankDocument(mode, layoutStyle, templateId ?? undefined);
      if (templateId) {
        const matched = this.listTemplates().find((t) => t.id === templateId);
        if (matched) {
          this.doc.template_id = matched.id;
          this.doc.paper_size = matched.paper_size;
          this.doc.script_direction = matched.default_direction;
          this.doc.layout_style =
            matched.dialogue_layout === "stacked_block"
              ? "final_draft_rtl_block"
              : "iranian_classic_inline";
          this.doc.font_preset =
            matched.default_font_family.toLowerCase() === "parastoo" ? "parastoo" : "vazirmatn";
        }
      }
    }
    this.filePath = null;
    this.dirty = false;
    this.persistDoc();
    return this.stateDto();
  }

  saveProject(path?: string | null, document?: ScriptDocument | null): ProjectStateDto {
    if (document) this.doc = this.normalizeLoadedDoc(structuredClone(document));
    if (path) this.filePath = path;
    this.dirty = false;
    this.persistDoc();
    return this.stateDto();
  }

  listSnapshots(): SnapshotMeta[] {
    return this.snapshots.map(({ id, label, created_at_utc }) => ({ id, label, created_at_utc }));
  }

  createSnapshot(label: string): SnapshotMeta {
    const snap: StoredSnapshot = {
      id: generateId("snap"),
      label: label.trim() || "نسخه پشتیبان",
      created_at_utc: new Date().toISOString(),
      payload_json: JSON.stringify(this.doc),
    };
    this.snapshots.unshift(snap);
    if (this.snapshots.length > MAX_SNAPSHOTS) {
      this.snapshots = this.snapshots.slice(0, MAX_SNAPSHOTS);
    }
    this.persistSnapshots();
    return { id: snap.id, label: snap.label, created_at_utc: snap.created_at_utc };
  }

  restoreSnapshot(snapshotId: string): ProjectStateDto {
    const target = this.snapshots.find((s) => s.id === snapshotId);
    if (!target) throw new Error(`snapshot not found: ${snapshotId}`);
    this.createSnapshot("پیش از بازیابی نسخه");
    this.doc = this.normalizeLoadedDoc(JSON.parse(target.payload_json) as ScriptDocument);
    this.dirty = true;
    this.persistDoc();
    return this.stateDto();
  }

  compareSnapshot(snapshotId: string): DiffReport {
    const target = this.snapshots.find((s) => s.id === snapshotId);
    if (!target) throw new Error(`snapshot not found: ${snapshotId}`);
    const snapDoc = JSON.parse(target.payload_json) as ScriptDocument;
    return diffScriptBlocks(snapDoc.blocks ?? [], this.doc.blocks);
  }

  importWebFile(filename: string, content: string): ProjectStateDto {
    const lower = filename.trim().toLowerCase();
    if (lower.endsWith(".json") || lower.endsWith(".fdrst.json")) {
      const parsed = JSON.parse(content) as ScriptDocument;
      if (!parsed || !Array.isArray(parsed.blocks)) {
        throw new Error("invalid Farsi Draft JSON project file");
      }
      this.doc = this.normalizeLoadedDoc(parsed);
    } else if (lower.endsWith(".fountain")) {
      const blocks = parseFountainText(content);
      this.doc = {
        ...createBlankDocument("screenplay", "final_draft_rtl_block"),
        title_page: {
          ...createBlankDocument("screenplay", "final_draft_rtl_block").title_page,
          title: filename.replace(/\.fountain$/i, ""),
        },
        blocks,
      };
    } else if (lower.endsWith(".md") || lower.endsWith(".markdown")) {
      const blocks = parseMarkdownText(content);
      this.doc = {
        ...createBlankDocument("screenplay", "final_draft_rtl_block"),
        title_page: {
          ...createBlankDocument("screenplay", "final_draft_rtl_block").title_page,
          title: filename.replace(/\.(md|markdown)$/i, ""),
        },
        blocks,
      };
    } else {
      throw new Error("unsupported browser import format (use .fdrst.json, .fountain, or .md)");
    }
    this.filePath = filename;
    this.dirty = true;
    this.persistDoc();
    return this.stateDto();
  }

  getAppSettings(): AppSettings {
    try {
      const raw = localStorage.getItem(STORAGE_SETTINGS_KEY);
      if (raw) return sanitizeAppSettings(JSON.parse(raw) as Partial<AppSettings>);
    } catch {
      // Ignore corrupt storage
    }
    return structuredClone(DEFAULT_APP_SETTINGS);
  }

  updateAppSettings(next: AppSettings): AppSettings {
    const clean = sanitizeAppSettings(next);
    try {
      localStorage.setItem(STORAGE_SETTINGS_KEY, JSON.stringify(clean));
    } catch {
      // Ignore storage quota errors
    }
    if (this.snapshots.length > clean.autosave.max_snapshots) {
      this.snapshots = this.snapshots.slice(0, clean.autosave.max_snapshots);
      this.persistSnapshots();
    }
    return clean;
  }

  resetAppSettings(): AppSettings {
    return this.updateAppSettings(DEFAULT_APP_SETTINGS);
  }

  syncBlocksAndPaginate(blocks: ScriptBlock[], meta?: DocumentMetaPatch | null): SyncResponseDto {
    this.doc.blocks = structuredClone(blocks);
    if (meta) {
      if (meta.mode !== undefined) this.doc.mode = meta.mode;
      if (meta.layout_style !== undefined) this.doc.layout_style = meta.layout_style;
      if (meta.font_preset !== undefined) this.doc.font_preset = meta.font_preset;
      if (meta.paper_size !== undefined) this.doc.paper_size = meta.paper_size;
      if (meta.title_page !== undefined) this.doc.title_page = meta.title_page;
      if (meta.watermark_text !== undefined) this.doc.watermark_text = meta.watermark_text;
      if (meta.custom_smart_type !== undefined) this.doc.custom_smart_type = meta.custom_smart_type;
      if (meta.script_direction !== undefined) this.doc.script_direction = meta.script_direction;
      if (meta.notes !== undefined) this.doc.notes = structuredClone(meta.notes);
      if (meta.revisions !== undefined) this.doc.revisions = structuredClone(meta.revisions);
      if (meta.active_revision_id !== undefined) {
        this.doc.active_revision_id = meta.active_revision_id;
      }
      if (meta.scenes_locked !== undefined) this.doc.scenes_locked = meta.scenes_locked;
      if (meta.tags !== undefined) this.doc.tags = structuredClone(meta.tags);
      if (meta.tag_categories !== undefined) {
        this.doc.tag_categories = structuredClone(meta.tag_categories);
      }
      if (meta.continuation_config !== undefined) {
        this.doc.continuation_config = meta.continuation_config
          ? resolveContinuationConfig({ continuation_config: meta.continuation_config })
          : null;
      }
      if (meta.template_id !== undefined) {
        this.doc.template_id = meta.template_id;
        if (meta.custom_template === undefined) {
          this.doc.custom_template = null;
        }
      }
      if (meta.custom_template !== undefined) {
        this.doc.custom_template = structuredClone(meta.custom_template);
      }
      if (meta.paper_size !== undefined && this.doc.custom_template) {
        this.doc.custom_template.paper_size = meta.paper_size;
        this.doc.custom_template.page_width_mm = meta.paper_size === "a4" ? 210.0 : 215.9;
        this.doc.custom_template.page_height_mm = meta.paper_size === "a4" ? 297.0 : 279.4;
      }
    }
    this.dirty = true;
    this.persistDoc();
    const allTemplates = this.listTemplates();
    const tpl = resolveEffectiveTemplate(this.doc, allTemplates);
    return {
      pagination: paginateDocumentLocal(this.doc, allTemplates),
      preset: templateToLayoutPreset(tpl),
      template: structuredClone(tpl),
      dirty: this.dirty,
    };
  }

  updateCustomSmartType(entries: [string, string][]): ProjectStateDto {
    this.doc.custom_smart_type = structuredClone(entries);
    this.dirty = true;
    this.persistDoc();
    return this.stateDto();
  }

  runHygiene(): HygieneResponseDto {
    const report: HygieneReport = {
      yeh_kaf_normalized: 0,
      guillemets_converted: 0,
      zwnj_inserted: 0,
      duplicate_zwnj_collapsed: 0,
    };

    const cleanStr = (text: string): string => {
      const res = normalizePersianTextWithCounts(text);
      report.yeh_kaf_normalized += res.yehKafNormalized;
      report.guillemets_converted += res.guillemetsConverted;
      report.duplicate_zwnj_collapsed += res.duplicateZwnjCollapsed;
      // Apply space-boundary ZWNJ passes word by word
      const words = res.text.split(" ");
      let built = "";
      for (let i = 0; i < words.length; i += 1) {
        built += words[i];
        if (i < words.length - 1) {
          built += " ";
          const sug = applySpaceBoundaryZwnjLocal(built);
          if (sug) {
            const chars = Array.from(built);
            built = chars.slice(0, sug.start_char).join("") + sug.replacement + chars.slice(sug.end_char).join("");
            report.zwnj_inserted += 1;
          }
        }
      }
      return built;
    };

    const cleanBlock = (b: ScriptBlock) => {
      b.text = cleanStr(b.text);
      if (b.synopsis) b.synopsis = cleanStr(b.synopsis);
      if (b.dual_columns) {
        b.dual_columns[0].forEach(cleanBlock);
        b.dual_columns[1].forEach(cleanBlock);
      }
    };

    this.doc.blocks.forEach(cleanBlock);
    if (
      report.yeh_kaf_normalized > 0 ||
      report.guillemets_converted > 0 ||
      report.zwnj_inserted > 0 ||
      report.duplicate_zwnj_collapsed > 0
    ) {
      this.dirty = true;
      this.persistDoc();
    }

    const allTemplates = this.listTemplates();
    return {
      document: structuredClone(this.doc),
      pagination: paginateDocumentLocal(this.doc, allTemplates),
      preset: this.effectivePreset(),
      report,
      dirty: this.dirty,
    };
  }

  saveBeatBoard(beats: BeatCard[]): ProjectStateDto {
    this.doc.beats = structuredClone(beats);
    this.dirty = true;
    this.persistDoc();
    return this.stateDto();
  }

  linkBeatToScene(beatId: string, sceneId: string | null, createIfNone: boolean): ProjectStateDto {
    const beat = this.doc.beats.find((b) => b.id === beatId);
    if (!beat) throw new Error(`beat not found: ${beatId}`);
    let targetId = sceneId;
    if (!targetId && createIfNone) {
      targetId = generateId("sc");
      const count = this.doc.blocks.filter((b) => b.kind === "scene_heading").length + 1;
      this.doc.blocks.push({
        id: targetId,
        kind: "scene_heading",
        text: beat.title.trim() ? `داخلی. ${beat.title.trim()} - روز` : "داخلی. صحنه جدید - روز",
        scene_number: toPersianDigits(String(count)),
        synopsis: beat.body.trim() || null,
        color_tag: beat.color,
        dual_columns: null,
      });
      if (beat.body.trim()) {
        this.doc.blocks.push({
          id: generateId("act"),
          kind: "action",
          text: beat.body.trim(),
          scene_number: null,
          synopsis: null,
          color_tag: null,
          dual_columns: null,
        });
      }
    }
    beat.linked_scene_id = targetId;
    this.dirty = true;
    this.persistDoc();
    return this.stateDto();
  }

  reorderScenes(sceneIds: string[]): ProjectStateDto {
    const preamble: ScriptBlock[] = [];
    const chunks = new Map<string, ScriptBlock[]>();
    const orderBackup: string[] = [];
    const trailingActs: ScriptBlock[] = [];
    let currentId: string | null = null;
    let currentList: ScriptBlock[] = [];

    const flush = () => {
      if (currentId !== null) {
        chunks.set(currentId, currentList);
        orderBackup.push(currentId);
        currentId = null;
        currentList = [];
      }
    };

    for (const block of this.doc.blocks) {
      if (block.kind === "scene_heading") {
        flush();
        currentId = block.id;
        currentList = [block];
      } else if (block.kind === "act_heading") {
        flush();
        if (orderBackup.length === 0) preamble.push(block);
        else trailingActs.push(block);
      } else if (currentId !== null) {
        currentList.push(block);
      } else {
        preamble.push(block);
      }
    }
    flush();

    const placed = new Set<string>();
    const next: ScriptBlock[] = [...preamble];
    for (const id of sceneIds) {
      const ch = chunks.get(id);
      if (ch) {
        placed.add(id);
        next.push(...ch);
      }
    }
    for (const id of orderBackup) {
      if (!placed.has(id)) {
        const ch = chunks.get(id);
        if (ch) next.push(...ch);
      }
    }
    next.push(...trailingActs);
    this.doc.blocks = next;
    this.dirty = true;
    this.persistDoc();
    return this.stateDto();
  }

  exportMock(
    format: string,
    path: string,
    pdfOptions?: PdfExportOptions | null
  ): ExportResultDto {
    const includeGhosts = pdfOptions?.include_ghost_beats ?? false;
    const blocks =
      format === "pdf" && !includeGhosts
        ? this.doc.blocks.filter((b) => b.kind !== "ghost_beat")
        : this.doc.blocks;
    const payloadDoc =
      blocks === this.doc.blocks ? this.doc : { ...this.doc, blocks };
    const content =
      format === "fountain" || format === "md"
        ? blocks.map((b) => b.text).join("\n\n")
        : JSON.stringify(payloadDoc, null, 2);
    const recipients =
      format === "pdf" && pdfOptions?.batch_recipients && pdfOptions.batch_recipients.length > 0
        ? pdfOptions.batch_recipients
        : null;
    const encoder = new TextEncoder();
    if (recipients) {
      let totalBytes = 0;
      for (const recipient of recipients) {
        totalBytes += encoder.encode(content + `\n% watermark:${recipient}`).byteLength;
      }
      return { path, byte_len: totalBytes };
    }
    return { path, byte_len: encoder.encode(content).byteLength };
  }
}

let singleton: BrowserSession | null = null;
function getSession(): BrowserSession {
  if (!singleton) singleton = new BrowserSession();
  return singleton;
}

export const browserFallback = {
  appHealth: async (): Promise<string> => "ok",
  getProjectState: async (): Promise<ProjectStateDto> => getSession().stateDto(),
  newProject: async (
    mode: ScriptMode,
    layoutStyle: LayoutStyle,
    template?: ProjectTemplate,
    templateId?: string | null
  ): Promise<ProjectStateDto> => getSession().newProject(mode, layoutStyle, template, templateId),
  openProject: async (_path: string): Promise<ProjectStateDto> => getSession().stateDto(),
  saveProject: async (path?: string | null, document?: ScriptDocument | null): Promise<ProjectStateDto> =>
    getSession().saveProject(path, document),
  listSnapshots: async (): Promise<SnapshotMeta[]> => getSession().listSnapshots(),
  createSnapshot: async (label: string): Promise<SnapshotMeta> => getSession().createSnapshot(label),
  restoreSnapshot: async (snapshotId: string): Promise<ProjectStateDto> =>
    getSession().restoreSnapshot(snapshotId),
  compareSnapshot: async (snapshotId: string): Promise<DiffReport> =>
    getSession().compareSnapshot(snapshotId),
  syncBlocksAndPaginate: async (
    blocks: ScriptBlock[],
    meta?: DocumentMetaPatch | null
  ): Promise<SyncResponseDto> => getSession().syncBlocksAndPaginate(blocks, meta),
  querySmartType: async (
    category: SmartTypeCategory,
    prefix: string,
    currentSceneIdx: number,
    limit = 10
  ): Promise<string[]> => querySmartTypeLocal(getSession().doc, category, prefix, currentSceneIdx, limit),
  applyAutoZwnj: async (textBeforeCursor: string): Promise<ZwnjSuggestion | null> =>
    applySpaceBoundaryZwnjLocal(textBeforeCursor, getSession().getAppSettings().zwnj_lexicon),
  runDocumentHygiene: async (): Promise<HygieneResponseDto> => getSession().runHygiene(),
  saveBeatBoard: async (beats: BeatCard[]): Promise<ProjectStateDto> => getSession().saveBeatBoard(beats),
  linkBeatToScene: async (
    beatId: string,
    sceneId: string | null,
    createSceneIfNone: boolean
  ): Promise<ProjectStateDto> => getSession().linkBeatToScene(beatId, sceneId, createSceneIfNone),
  reorderScenes: async (sceneIds: string[]): Promise<ProjectStateDto> => getSession().reorderScenes(sceneIds),
  getScriptAnalytics: async (): Promise<ScriptAnalytics> => {
    const session = getSession();
    const allTemplates = session.listTemplates();
    return computeAnalyticsLocal(
      session.doc,
      paginateDocumentLocal(session.doc, allTemplates),
      allTemplates
    );
  },
  exportDocument: async (
    format: string,
    path: string,
    pdfOptions?: PdfExportOptions | null
  ): Promise<ExportResultDto> => getSession().exportMock(format, path, pdfOptions),
  importDocument: async (): Promise<ProjectStateDto> => getSession().stateDto(),
  importWebFile: async (filename: string, content: string): Promise<ProjectStateDto> =>
    getSession().importWebFile(filename, content),
  listSystemFonts: async (): Promise<FontCatalogEntry[]> => structuredClone(BROWSER_FONT_CATALOG),
  listTemplates: async (): Promise<TemplateDefinition[]> => getSession().listTemplates(),
  saveCustomTemplate: async (template: TemplateDefinition): Promise<TemplateDefinition[]> =>
    getSession().saveCustomTemplate(template),
  deleteCustomTemplate: async (templateId: string): Promise<TemplateDefinition[]> =>
    getSession().deleteCustomTemplate(templateId),
  updateCustomSmartType: async (entries: [string, string][]): Promise<ProjectStateDto> =>
    getSession().updateCustomSmartType(entries),
  getAppSettings: async (): Promise<AppSettings> => getSession().getAppSettings(),
  updateAppSettings: async (settings: AppSettings): Promise<AppSettings> =>
    getSession().updateAppSettings(settings),
  resetAppSettings: async (): Promise<AppSettings> => getSession().resetAppSettings(),
  checkRecovery: async (): Promise<RecoverySlotInfo | null> => {
    try {
      const raw = localStorage.getItem(STORAGE_RECOVERY_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as { slot?: RecoverySlotInfo; document?: ScriptDocument };
      return parsed?.slot && parsed?.document ? parsed.slot : null;
    } catch {
      return null;
    }
  },
  restoreRecovery: async (_slotId?: string | null): Promise<ProjectStateDto> => {
    const raw = localStorage.getItem(STORAGE_RECOVERY_KEY);
    if (!raw) {
      throw new Error("no recovery checkpoint found");
    }
    const parsed = JSON.parse(raw) as { slot: RecoverySlotInfo; document: ScriptDocument };
    const session = getSession();
    session.doc = structuredClone(parsed.document);
    session.filePath = null;
    session.dirty = true;
    localStorage.removeItem(STORAGE_RECOVERY_KEY);
    return session.stateDto();
  },
  discardRecovery: async (): Promise<void> => {
    localStorage.removeItem(STORAGE_RECOVERY_KEY);
  },
  validateTemplateFonts: async (
    template?: TemplateDefinition | null
  ): Promise<FontDiagnostics> => {
    const session = getSession();
    const tpl = template ?? resolveEffectiveTemplate(session.doc, session.listTemplates());
    return validateTemplateFontsLocal(tpl);
  },
  renderPagePreviewSvg: async (
    pageIndex: number,
    options?: PdfExportOptions | null
  ): Promise<PagePreviewSvg> => {
    const session = getSession();
    return renderPagePreviewSvgLocal(session.doc, pageIndex, options ?? null, session.listTemplates());
  },
};

function normalizeFontFuzzy(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[\s\-_]+/g, "")
    .trim();
}

function validateTemplateFontsLocal(tpl: TemplateDefinition): FontDiagnostics {
  const bundled = BROWSER_FONT_CATALOG.filter((f) => f.is_bundled);
  const availableExact = new Set(bundled.map((f) => f.family.toLowerCase()));
  const availableFuzzy = new Set(bundled.map((f) => normalizeFontFuzzy(f.family)));
  const classicHints = ["lotus", "nazanin", "zar", "mitra", "roya", "parastoo", "serif"];
  const seen = new Set<string>();
  const checked_families: string[] = [];
  const missing_fonts: FontDiagnosticItem[] = [];

  const check = (raw: string | null | undefined, role: "persian" | "latin") => {
    const trimmed = (raw ?? "").trim();
    if (!trimmed) return;
    const key = `${role}:${trimmed.toLowerCase()}`;
    if (seen.has(key)) return;
    seen.add(key);
    if (!checked_families.some((f) => f.toLowerCase() === trimmed.toLowerCase())) {
      checked_families.push(trimmed);
    }
    const fuzzy = normalizeFontFuzzy(trimmed);
    const found =
      availableExact.has(trimmed.toLowerCase()) ||
      (fuzzy.length > 0 && availableFuzzy.has(fuzzy));
    if (!found) {
      const fallback =
        role === "latin"
          ? "IBM Plex Sans"
          : classicHints.some((h) => fuzzy.includes(h))
          ? "Parastoo"
          : "Vazirmatn";
      missing_fonts.push({ family: trimmed, role, fallback });
    }
  };

  check(tpl.default_font_family, "persian");
  check(tpl.default_latin_font_family, "latin");
  for (const spec of [
    tpl.act_heading,
    tpl.scene_heading,
    tpl.action,
    tpl.character,
    tpl.parenthetical,
    tpl.inline_parenthetical,
    tpl.dialogue,
    tpl.stage_direction,
    tpl.transition,
    tpl.shot,
  ]) {
    check(spec.font_family, "persian");
    check(spec.latin_font_family, "latin");
  }

  return {
    checked_families,
    missing_fonts,
    all_available: missing_fonts.length === 0,
  };
}

function escapeXmlText(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function renderPagePreviewSvgLocal(
  doc: ScriptDocument,
  pageIndex: number,
  options: PdfExportOptions | null,
  allTemplates: TemplateDefinition[]
): PagePreviewSvg {
  const tpl = resolveEffectiveTemplate(doc, allTemplates);
  const pagination = paginateDocumentLocal(doc, allTemplates);
  const width_pt = Math.round(tpl.page_width_mm * 2.83465 * 100) / 100;
  const height_pt = Math.round(tpl.page_height_mm * 2.83465 * 100) / 100;
  const includeTitle = options?.include_title_page ?? true;
  const hasTitlePage =
    includeTitle &&
    Boolean(doc.title_page.title.trim() || doc.title_page.author.trim());
  const contentPages = Math.max(1, pagination.pages.length);
  const total_pages = contentPages + (hasTitlePage ? 1 : 0);
  const clamped = Math.max(0, Math.min(pageIndex, total_pages - 1));
  const isRtl = (doc.script_direction ?? tpl.default_direction) === "rtl";
  const textAnchor = isRtl ? "end" : "start";
  const marginX = tpl.margin_inline_start_mm * 2.83465;
  const marginEndX = width_pt - tpl.margin_inline_end_mm * 2.83465;
  const anchorX = isRtl ? marginEndX : marginX;
  const pageDir = isRtl ? "rtl" : "ltr";

  const lines: string[] = [];
  if (hasTitlePage && clamped === 0) {
    const title = escapeXmlText(doc.title_page.title || "بدون عنوان");
    const author = escapeXmlText(doc.title_page.author || "");
    const draftDate = escapeXmlText(doc.title_page.draft_date || "");
    lines.push(
      `<text x="${width_pt / 2}" y="${height_pt * 0.42}" font-family="Vazirmatn, sans-serif" font-size="22" font-weight="700" text-anchor="middle" direction="${pageDir}" fill="#1f1b18">${title}</text>`
    );
    if (author) {
      lines.push(
        `<text x="${width_pt / 2}" y="${height_pt * 0.49}" font-family="Vazirmatn, sans-serif" font-size="13" text-anchor="middle" direction="${pageDir}" fill="#5b534c">${author}</text>`
      );
    }
    if (draftDate) {
      lines.push(
        `<text x="${width_pt / 2}" y="${height_pt * 0.85}" font-family="Vazirmatn, sans-serif" font-size="11" text-anchor="middle" direction="${pageDir}" fill="#5b534c">${draftDate}</text>`
      );
    }
  } else {
    const contentIdx = hasTitlePage ? clamped - 1 : clamped;
    const slice = pagination.pages[contentIdx] ?? pagination.pages[0];
    const displayPageNum = hasTitlePage ? clamped : clamped + 1;
    const headerNum = escapeXmlText(
      isRtl ? toPersianDigits(String(displayPageNum)) : String(displayPageNum)
    );
    const headerTitle = escapeXmlText((doc.title_page.title || "").slice(0, 48));
    lines.push(
      `<text x="${marginX}" y="42" font-family="Vazirmatn, sans-serif" font-size="9.5" text-anchor="start" fill="#6b6259">${headerNum}.</text>`
    );
    if (headerTitle) {
      lines.push(
        `<text x="${marginEndX}" y="42" font-family="Vazirmatn, sans-serif" font-size="9.5" text-anchor="end" direction="${pageDir}" fill="#6b6259">${headerTitle}</text>`
      );
    }
    lines.push(
      `<line x1="${marginX}" y1="50" x2="${marginEndX}" y2="50" stroke="#d8cfc4" stroke-width="0.75" />`
    );

    let y = tpl.margin_top_mm * 2.83465 + 10;
    const maxY = height_pt - tpl.margin_bottom_mm * 2.83465;
    for (const item of slice?.items ?? []) {
      if (y > maxY) break;
      const clean = escapeXmlText(item.text.replace(/\s+/g, " ").trim().slice(0, 72));
      if (!clean) {
        y += 14;
        continue;
      }
      const isHeading = item.kind === "scene_heading" || item.kind === "act_heading";
      const isChar = item.kind === "character";
      const isMarker = item.is_more_marker || item.is_continuation_header;
      const fontSize = isHeading ? 12 : isMarker ? 9.5 : 10.5;
      const weight = isHeading || isChar ? "700" : "400";
      const fill = isMarker ? "#6b6259" : "#1f1b18";
      const x = isChar || isMarker ? width_pt / 2 : anchorX;
      const anchor = isChar || isMarker ? "middle" : textAnchor;
      lines.push(
        `<text x="${x}" y="${y}" font-family="Vazirmatn, sans-serif" font-size="${fontSize}" font-weight="${weight}" text-anchor="${anchor}" direction="${pageDir}" fill="${fill}">${clean}</text>`
      );
      y += Math.max(15, item.line_count * 14);
    }
  }

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width_pt} ${height_pt}" width="${width_pt}" height="${height_pt}"><rect x="0" y="0" width="${width_pt}" height="${height_pt}" fill="#fdfbf7" />${lines.join("")}</svg>`;
  return {
    page_index: clamped,
    total_pages,
    width_pt,
    height_pt,
    svg,
  };
}
