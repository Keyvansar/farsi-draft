import { generateId, toPersianDigits } from "./persianLocal";
import type {
  BreakdownItemSummary,
  BreakdownReport,
  BreakdownSceneSummary,
  ContinuationConfig,
  DialogueTunerCue,
  FormatIssue,
  FormatLintReport,
  PaginationMap,
  ProductionTag,
  ScriptBlock,
  ScriptDocument,
  ScriptMode,
  StoryMapSegment,
  TagCategory,
} from "./types";

const ZWNJ = "\u200C";

export const DEFAULT_CONTINUATION_CONFIG: ContinuationConfig = {
  more_label_fa: "(ادامه دارد)",
  contd_label_fa: "(ادامه)",
  more_label_en: "(MORE)",
  contd_label_en: "(CONT'D)",
  auto_contd_after_action: true,
  show_scene_continued: false,
};

export function resolveContinuationConfig(
  doc?: Pick<ScriptDocument, "continuation_config"> | null
): ContinuationConfig {
  const raw = doc?.continuation_config;
  return {
    more_label_fa: raw?.more_label_fa?.trim() || DEFAULT_CONTINUATION_CONFIG.more_label_fa,
    contd_label_fa: raw?.contd_label_fa?.trim() || DEFAULT_CONTINUATION_CONFIG.contd_label_fa,
    more_label_en: raw?.more_label_en?.trim() || DEFAULT_CONTINUATION_CONFIG.more_label_en,
    contd_label_en: raw?.contd_label_en?.trim() || DEFAULT_CONTINUATION_CONFIG.contd_label_en,
    auto_contd_after_action:
      typeof raw?.auto_contd_after_action === "boolean"
        ? raw.auto_contd_after_action
        : DEFAULT_CONTINUATION_CONFIG.auto_contd_after_action,
    show_scene_continued:
      typeof raw?.show_scene_continued === "boolean"
        ? raw.show_scene_continued
        : DEFAULT_CONTINUATION_CONFIG.show_scene_continued,
  };
}

export function resolveContinuationLabels(doc: ScriptDocument): {
  more: string;
  contd: string;
} {
  const cfg = resolveContinuationConfig(doc);
  const isLtr = doc.script_direction === "ltr";
  return {
    more: isLtr ? cfg.more_label_en : cfg.more_label_fa,
    contd: isLtr ? cfg.contd_label_en : cfg.contd_label_fa,
  };
}

/* ============================================================================
 * 1. Inline Alternate Takes (Any ScriptBlock)
 * ========================================================================== */

export function getBlockAlternates(block: ScriptBlock): {
  takes: string[];
  activeIndex: number;
} {
  if (!block.alternates || block.alternates.length <= 1) {
    return { takes: [block.text], activeIndex: 0 };
  }
  const idx = Math.max(
    0,
    Math.min(block.alternates.length - 1, block.active_alternate_index ?? 0)
  );
  const takes = [...block.alternates];
  takes[idx] = block.text;
  return { takes, activeIndex: idx };
}

export function addBlockAlternate(
  block: ScriptBlock,
  initialText?: string
): ScriptBlock {
  const { takes, activeIndex } = getBlockAlternates(block);
  const nextTakes = [...takes];
  nextTakes[activeIndex] = block.text;
  const newTake = initialText !== undefined ? initialText : block.text;
  nextTakes.push(newTake);
  const nextIndex = nextTakes.length - 1;
  return {
    ...block,
    text: newTake,
    spans: null,
    alternates: nextTakes,
    active_alternate_index: nextIndex,
  };
}

export function cycleBlockAlternate(
  block: ScriptBlock,
  delta: 1 | -1
): ScriptBlock {
  const { takes, activeIndex } = getBlockAlternates(block);
  if (takes.length <= 1) return block;
  const nextTakes = [...takes];
  nextTakes[activeIndex] = block.text;
  const nextIndex = (activeIndex + delta + nextTakes.length) % nextTakes.length;
  return {
    ...block,
    text: nextTakes[nextIndex] ?? "",
    spans: null,
    alternates: nextTakes,
    active_alternate_index: nextIndex,
  };
}

export function removeActiveAlternate(block: ScriptBlock): ScriptBlock {
  const { takes, activeIndex } = getBlockAlternates(block);
  if (takes.length <= 1) {
    return { ...block, alternates: null, active_alternate_index: null };
  }
  const nextTakes = takes.filter((_, i) => i !== activeIndex);
  const nextIndex = Math.min(activeIndex, nextTakes.length - 1);
  const nextText = nextTakes[nextIndex] ?? "";
  return {
    ...block,
    text: nextText,
    spans: null,
    alternates: nextTakes.length > 1 ? nextTakes : null,
    active_alternate_index: nextTakes.length > 1 ? nextIndex : null,
  };
}

export function clampCheatLevel(value: number | null | undefined): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return 0;
  return Math.max(-2, Math.min(2, Math.round(value)));
}

/* ============================================================================
 * 2. Dialogue Tuner (Isolated Character Voice Stream)
 * ========================================================================== */

function normalizeSpeakerKey(raw: string): string {
  return raw
    .replace(/[\u064A\u0649]/g, "ی")
    .replace(/\u0643/g, "ک")
    .replace(/\s*\([^)]*\)\s*/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

export function countWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).filter(Boolean).length;
}

export function buildDialogueTunerStream(
  blocks: readonly ScriptBlock[],
  pagination: PaginationMap | null,
  characterName: string
): DialogueTunerCue[] {
  const targetKey = normalizeSpeakerKey(characterName);
  if (!targetKey) return [];

  const pageByBlock = new Map<string, number>();
  if (pagination) {
    for (const loc of pagination.block_locations) {
      pageByBlock.set(loc.block_id, loc.start_page);
    }
  }

  const cues: DialogueTunerCue[] = [];
  let currentSceneHeading = "";
  let currentSceneNumber: string | null = null;
  let currentSpeakerKey = "";
  let currentCharBlockId = "";
  let pendingParenthetical: string | null = null;

  for (const block of blocks) {
    if (block.kind === "ghost_beat" || block.omitted) continue;
    if (block.kind === "scene_heading") {
      currentSceneHeading = block.text.trim();
      currentSceneNumber = block.scene_number;
      currentSpeakerKey = "";
      currentCharBlockId = "";
      pendingParenthetical = null;
      continue;
    }
    if (block.kind === "character") {
      currentSpeakerKey = normalizeSpeakerKey(block.text);
      currentCharBlockId = block.id;
      pendingParenthetical = null;
      continue;
    }
    if (block.kind === "parenthetical") {
      if (currentSpeakerKey === targetKey) {
        pendingParenthetical = block.text.trim();
      }
      continue;
    }
    if (block.kind === "dialogue") {
      if (currentSpeakerKey === targetKey) {
        cues.push({
          block_id: block.id,
          character_block_id: currentCharBlockId,
          scene_heading: currentSceneHeading,
          scene_number: currentSceneNumber,
          page_number: pageByBlock.get(block.id) ?? 1,
          parenthetical: pendingParenthetical,
          text: block.text,
          word_count: countWords(block.text),
        });
        pendingParenthetical = null;
      }
      continue;
    }
    if (block.kind === "dual_dialogue" && block.dual_columns) {
      for (const col of block.dual_columns) {
        let colKey = "";
        let colCharId = "";
        let colParen: string | null = null;
        for (const inner of col) {
          if (inner.kind === "character") {
            colKey = normalizeSpeakerKey(inner.text);
            colCharId = inner.id;
            colParen = null;
          } else if (inner.kind === "parenthetical" && colKey === targetKey) {
            colParen = inner.text.trim();
          } else if (inner.kind === "dialogue" && colKey === targetKey) {
            cues.push({
              block_id: inner.id,
              character_block_id: colCharId,
              scene_heading: currentSceneHeading,
              scene_number: currentSceneNumber,
              page_number: pageByBlock.get(block.id) ?? 1,
              parenthetical: colParen,
              text: inner.text,
              word_count: countWords(inner.text),
            });
            colParen = null;
          }
        }
      }
      currentSpeakerKey = "";
      pendingParenthetical = null;
      continue;
    }
    currentSpeakerKey = "";
    pendingParenthetical = null;
  }

  return cues;
}

/* ============================================================================
 * 3. Story Map Pacing Strip
 * ========================================================================== */

export function buildStoryMapSegments(
  blocks: readonly ScriptBlock[],
  pagination: PaginationMap | null
): StoryMapSegment[] {
  const locMap = new Map<string, { start_page: number; end_page: number; line_count: number }>();
  if (pagination) {
    for (const loc of pagination.block_locations) {
      locMap.set(loc.block_id, loc);
    }
  }

  const segments: StoryMapSegment[] = [];
  let currentAct: string | null = null;
  let actChangedSinceLastScene = false;
  let currentSeg: StoryMapSegment | null = null;

  for (const block of blocks) {
    if (block.kind === "ghost_beat") continue;
    if (block.kind === "act_heading") {
      currentAct = block.text.trim() || null;
      actChangedSinceLastScene = true;
      continue;
    }
    const loc = locMap.get(block.id);
    if (block.kind === "scene_heading") {
      if (currentSeg) {
        currentSeg.eighths = Math.max(1, Math.round((currentSeg.line_count / 32) * 8));
        segments.push(currentSeg);
      }
      currentSeg = {
        scene_block_id: block.id,
        scene_index: segments.length + 1,
        scene_number: block.scene_number,
        heading: block.text.trim(),
        act_title: currentAct,
        starts_new_act: actChangedSinceLastScene && segments.length > 0,
        start_page: loc?.start_page ?? 1,
        end_page: loc?.end_page ?? 1,
        line_count: Math.max(1, loc?.line_count ?? 1),
        eighths: 1,
        color_tag: block.color_tag,
        omitted: Boolean(block.omitted),
      };
      actChangedSinceLastScene = false;
    } else if (currentSeg) {
      if (loc) {
        currentSeg.end_page = Math.max(currentSeg.end_page, loc.end_page);
        currentSeg.line_count += Math.max(1, loc.line_count);
      } else {
        currentSeg.line_count += 1;
      }
    }
  }

  if (currentSeg) {
    currentSeg.eighths = Math.max(1, Math.round((currentSeg.line_count / 32) * 8));
    segments.push(currentSeg);
  }

  return segments;
}

/* ============================================================================
 * 4. Dual Theater & Film Production Tagging & Breakdown Reports
 * ========================================================================== */

export const DEFAULT_STAGE_TAG_CATEGORIES: TagCategory[] = [
  { id: "lighting", name_fa: "نورپردازی", name_en: "Lighting", color: "amber", scope: "stage_play" },
  { id: "sound_music", name_fa: "صدا و موسیقی", name_en: "Sound & Music", color: "cobalt", scope: "stage_play" },
  { id: "props", name_fa: "آکسسوار", name_en: "Props", color: "crimson", scope: "both" },
  { id: "costume_makeup", name_fa: "لباس و گریم", name_en: "Costume & Makeup", color: "violet", scope: "stage_play" },
  { id: "set_blocking", name_fa: "دکور و میزانسن", name_en: "Set & Blocking", color: "emerald", scope: "stage_play" },
  { id: "stage_fx", name_fa: "افکت صحنه", name_en: "Stage FX", color: "teal", scope: "stage_play" },
];

export const DEFAULT_FILM_TAG_CATEGORIES: TagCategory[] = [
  { id: "cast", name_fa: "بازیگران", name_en: "Cast", color: "crimson", scope: "screenplay" },
  { id: "extras", name_fa: "هنروران", name_en: "Extras", color: "slate", scope: "screenplay" },
  { id: "props", name_fa: "آکسسوار", name_en: "Props", color: "amber", scope: "both" },
  { id: "wardrobe", name_fa: "لباس و گریم", name_en: "Wardrobe & Makeup", color: "violet", scope: "screenplay" },
  { id: "vehicles", name_fa: "خودرو و وسیله", name_en: "Vehicles", color: "cobalt", scope: "screenplay" },
  { id: "stunts", name_fa: "بدلکاری و اکشن", name_en: "Stunts", color: "emerald", scope: "screenplay" },
  { id: "sfx_vfx", name_fa: "جلوه‌های ویژه و صدا", name_en: "SFX / VFX & Sound", color: "teal", scope: "screenplay" },
];

export function defaultTagCategoriesForMode(mode: ScriptMode): TagCategory[] {
  return mode === "stage_play"
    ? DEFAULT_STAGE_TAG_CATEGORIES.map((c) => ({ ...c }))
    : DEFAULT_FILM_TAG_CATEGORIES.map((c) => ({ ...c }));
}

export function getActiveTagCategories(doc: Pick<ScriptDocument, "mode" | "tag_categories">): TagCategory[] {
  const defaults = defaultTagCategoriesForMode(doc.mode);
  if (!doc.tag_categories || doc.tag_categories.length === 0) {
    return defaults;
  }
  const byId = new Map<string, TagCategory>();
  for (const cat of defaults) byId.set(cat.id, cat);
  for (const cat of doc.tag_categories) {
    if (cat.scope === "both" || cat.scope === doc.mode) {
      byId.set(cat.id, cat);
    }
  }
  return Array.from(byId.values());
}

export function tagAllOccurrences(
  blocks: readonly ScriptBlock[],
  categoryId: string,
  phrase: string,
  existingTags: readonly ProductionTag[]
): ProductionTag[] {
  const needle = phrase.trim();
  if (!needle) return [...existingTags];
  const next = [...existingTags];

  for (const block of blocks) {
    if (block.omitted || block.kind === "ghost_beat" || !block.text) continue;
    let from = 0;
    while (from <= block.text.length - needle.length) {
      const idx = block.text.indexOf(needle, from);
      if (idx === -1) break;
      const startChar = Array.from(block.text.slice(0, idx)).length;
      const endChar = startChar + Array.from(needle).length;
      const dup = next.some(
        (t) =>
          t.block_id === block.id &&
          t.category_id === categoryId &&
          t.start_char === startChar &&
          t.end_char === endChar
      );
      if (!dup) {
        next.push({
          id: generateId("tag"),
          block_id: block.id,
          category_id: categoryId,
          label: needle,
          start_char: startChar,
          end_char: endChar,
        });
      }
      from = idx + needle.length;
    }
  }
  return next;
}

export function remapBlockTagsAfterEdit(
  tags: readonly ProductionTag[],
  blockId: string,
  newText: string
): ProductionTag[] {
  const chars = Array.from(newText);
  const out: ProductionTag[] = [];

  for (const tag of tags) {
    if (tag.block_id !== blockId) {
      out.push(tag);
      continue;
    }
    const sliced = chars.slice(tag.start_char, tag.end_char).join("");
    if (sliced === tag.label) {
      out.push(tag);
      continue;
    }
    // Reconcile moved phrase via closest substring match
    const foundIdx = newText.indexOf(tag.label);
    if (foundIdx >= 0) {
      const nextStart = Array.from(newText.slice(0, foundIdx)).length;
      const nextEnd = nextStart + Array.from(tag.label).length;
      out.push({ ...tag, start_char: nextStart, end_char: nextEnd });
    }
    // If phrase was completely deleted from the block, drop the stale tag cleanly
  }
  return out;
}

export function buildBreakdownReport(doc: ScriptDocument): BreakdownReport {
  const categories = getActiveTagCategories(doc);
  const tags = doc.tags ?? [];
  const tagsByBlock = new Map<string, ProductionTag[]>();
  for (const tag of tags) {
    const arr = tagsByBlock.get(tag.block_id) ?? [];
    arr.push(tag);
    tagsByBlock.set(tag.block_id, arr);
  }

  const byScene: BreakdownSceneSummary[] = [];
  let currentScene: BreakdownSceneSummary | null = null;
  const blockToSceneLabel = new Map<string, string>();

  for (const block of doc.blocks) {
    if (block.kind === "scene_heading") {
      currentScene = {
        scene_block_id: block.id,
        scene_number: block.scene_number,
        scene_heading: block.text.trim(),
        tags: [],
      };
      byScene.push(currentScene);
    }
    const sceneLabel = currentScene
      ? currentScene.scene_number || currentScene.scene_heading || "—"
      : "—";
    blockToSceneLabel.set(block.id, sceneLabel);

    const bTags = tagsByBlock.get(block.id);
    if (bTags && bTags.length > 0 && currentScene) {
      currentScene.tags.push(...bTags);
    }
  }

  const byCategory: Record<string, BreakdownItemSummary[]> = {};
  for (const cat of categories) {
    byCategory[cat.id] = [];
  }

  const groupMap = new Map<string, BreakdownItemSummary>();
  for (const tag of tags) {
    const key = `${tag.category_id}::${tag.label.trim().toLowerCase()}`;
    const sceneLabel = blockToSceneLabel.get(tag.block_id) ?? "—";
    const existing = groupMap.get(key);
    if (existing) {
      existing.count += 1;
      if (!existing.scenes.includes(sceneLabel)) {
        existing.scenes.push(sceneLabel);
      }
    } else {
      const entry: BreakdownItemSummary = {
        label: tag.label.trim(),
        category_id: tag.category_id,
        count: 1,
        scenes: [sceneLabel],
      };
      groupMap.set(key, entry);
      if (!byCategory[tag.category_id]) byCategory[tag.category_id] = [];
      byCategory[tag.category_id].push(entry);
    }
  }

  for (const list of Object.values(byCategory)) {
    list.sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, "fa"));
  }

  return {
    categories,
    total_tags: tags.length,
    by_scene: byScene,
    by_category: byCategory,
  };
}

export function exportBreakdownCsv(report: BreakdownReport, locale: "fa" | "en"): string {
  const esc = (v: string) => `"${v.replace(/"/g, '""')}"`;
  const header =
    locale === "fa"
      ? ["دپارتمان", "عنصر", "تعداد", "صحنه‌ها"]
      : ["Department", "Item", "Count", "Scenes"];
  const rows = [header.map(esc).join(",")];
  for (const cat of report.categories) {
    const items = report.by_category[cat.id] ?? [];
    for (const item of items) {
      rows.push(
        [
          locale === "fa" ? cat.name_fa : cat.name_en,
          item.label,
          String(item.count),
          item.scenes.join(" | "),
        ]
          .map(esc)
          .join(",")
      );
    }
  }
  return "\uFEFF" + rows.join("\r\n");
}

export function exportBreakdownMarkdown(
  report: BreakdownReport,
  title: string,
  locale: "fa" | "en"
): string {
  const lines: string[] = [
    locale === "fa" ? `# فهرست عوامل و لوازم صحنه — ${title}` : `# Production Breakdown — ${title}`,
    "",
  ];
  for (const cat of report.categories) {
    const items = report.by_category[cat.id] ?? [];
    if (items.length === 0) continue;
    lines.push(`## ${locale === "fa" ? cat.name_fa : cat.name_en}`);
    for (const item of items) {
      lines.push(
        `- **${item.label}** (${item.count}) — ${item.scenes.join("، ")}`
      );
    }
    lines.push("");
  }
  return lines.join("\n");
}

/* ============================================================================
 * 5. Format Assistant (Deterministic Script Linter & 1-Click Repairs)
 * ========================================================================== */

export function runFormatAssistant(doc: ScriptDocument): FormatLintReport {
  const issues: FormatIssue[] = [];
  const blocks = doc.blocks;

  // Build canonical character frequency map to catch spelling / punctuation drift
  const charCounts = new Map<string, Map<string, number>>();
  for (const b of blocks) {
    if (b.kind !== "character" || b.omitted) continue;
    const raw = b.text.trim();
    if (!raw) continue;
    const key = normalizeSpeakerKey(raw);
    if (!key) continue;
    const variants = charCounts.get(key) ?? new Map<string, number>();
    variants.set(raw, (variants.get(raw) ?? 0) + 1);
    charCounts.set(key, variants);
  }
  const canonicalCharByKey = new Map<string, string>();
  for (const [key, variants] of charCounts.entries()) {
    let best = "";
    let bestCount = -1;
    for (const [label, count] of variants.entries()) {
      const clean = label.replace(/[\u064A\u0649]/g, "ی").replace(/\u0643/g, "ک").trim();
      if (count > bestCount || (count === bestCount && label === clean)) {
        best = clean;
        bestCount = count;
      }
    }
    if (best) canonicalCharByKey.set(key, best);
  }

  let currentSceneLabel = "—";
  let sceneIndex = 0;

  for (let i = 0; i < blocks.length; i += 1) {
    const b = blocks[i];
    if (b.omitted || b.kind === "ghost_beat") continue;

    if (b.kind === "scene_heading") {
      sceneIndex += 1;
      currentSceneLabel = b.scene_number
        ? `صحنه ${b.scene_number}`
        : `صحنه ${toPersianDigits(String(sceneIndex))}`;
      if (!b.text.trim()) {
        issues.push({
          id: `empty-scene:${b.id}`,
          code: "empty_scene_heading",
          severity: "warning",
          block_id: b.id,
          scene_label: currentSceneLabel,
          title_fa: "عنوان صحنه خالی است",
          title_en: "Empty scene heading",
          detail_fa: "این سربرگ صحنه هیچ متنی ندارد.",
          detail_en: "This scene heading block contains no text.",
          auto_fixable: false,
        });
      }
    }

    // Rule 1: Orphan Character cue (no dialogue or parenthetical following)
    if (b.kind === "character") {
      let nextReal: ScriptBlock | null = null;
      for (let j = i + 1; j < blocks.length; j += 1) {
        if (!blocks[j].omitted && blocks[j].kind !== "ghost_beat") {
          nextReal = blocks[j];
          break;
        }
      }
      if (!nextReal || (nextReal.kind !== "dialogue" && nextReal.kind !== "parenthetical")) {
        issues.push({
          id: `orphan-char:${b.id}`,
          code: "orphan_character",
          severity: "warning",
          block_id: b.id,
          scene_label: currentSceneLabel,
          title_fa: "شخصیت بدون دیالوگ",
          title_en: "Orphan character cue",
          detail_fa: `پس از «${b.text.trim() || "شخصیت"}» هیچ دیالوگ یا پرانتزی نیامده است.`,
          detail_en: `Character "${b.text.trim() || "Character"}" is not followed by dialogue.`,
          auto_fixable: false,
        });
      }

      // Rule 2: Character spelling / Arabic-letter drift
      const raw = b.text.trim();
      const key = normalizeSpeakerKey(raw);
      const canonical = canonicalCharByKey.get(key);
      if (raw && canonical && raw !== canonical && !raw.includes("(")) {
        issues.push({
          id: `char-drift:${b.id}`,
          code: "character_spelling_drift",
          severity: "warning",
          block_id: b.id,
          scene_label: currentSceneLabel,
          title_fa: "ناهماهنگی املای نام شخصیت",
          title_en: "Inconsistent character spelling",
          detail_fa: `«${raw}» با نام معیار «${canonical}» تفاوت دارد.`,
          detail_en: `"${raw}" differs from canonical "${canonical}".`,
          auto_fixable: true,
          suggested_text: canonical,
        });
      }
    }

    // Rule 3: Unclosed parenthetical
    if (b.kind === "parenthetical") {
      const trimmed = b.text.trim();
      if (trimmed && (!trimmed.startsWith("(") || !trimmed.endsWith(")"))) {
        const inner = trimmed.replace(/^\(+/, "").replace(/\)+$/, "").trim();
        issues.push({
          id: `paren:${b.id}`,
          code: "unclosed_parenthetical",
          severity: "warning",
          block_id: b.id,
          scene_label: currentSceneLabel,
          title_fa: "پرانتز ناقص در توضیح حالت",
          title_en: "Unclosed parenthetical",
          detail_fa: "توضیح داخل پرانتز باید با «(» شروع و با «)» پایان یابد.",
          detail_en: "Parenthetical lines should be enclosed in parentheses.",
          auto_fixable: true,
          suggested_text: `(${inner})`,
        });
      }
    }

    // Rule 4: Persian typography hygiene (Arabic U+064A/U+0643/U+0649, double spaces, double ZWNJ)
    if (/[\u064A\u0649\u0643\u06C0]| {2,}|\u200C{2,}/.test(b.text)) {
      const cleaned = b.text
        .replace(/[\u064A\u0649]/g, "ی")
        .replace(/\u0643/g, "ک")
        .replace(/\u06C0/g, `ه${ZWNJ}`)
        .replace(/\u200C{2,}/g, ZWNJ)
        .replace(/ {2,}/g, " ");
      issues.push({
        id: `hygiene:${b.id}`,
        code: "persian_hygiene",
        severity: "info",
        block_id: b.id,
        scene_label: currentSceneLabel,
        title_fa: "نیاز به اصلاح نگارش فارسی",
        title_en: "Persian typography hygiene issue",
        detail_fa: "وجود «ی/ک» عربی، فاصله تکراری یا نیم‌فاصله مضاعف در این پاراگراف.",
        detail_en: "Contains Arabic yeh/kaf, duplicate spaces, or repeated ZWNJ.",
        auto_fixable: true,
        suggested_text: cleaned,
      });
    }

    // Rule 5: Overly dense action block (> 80 words)
    if (b.kind === "action" && countWords(b.text) > 80) {
      issues.push({
        id: `dense-action:${b.id}`,
        code: "dense_action_block",
        severity: "info",
        block_id: b.id,
        scene_label: currentSceneLabel,
        title_fa: "پاراگراف توضیح صحنه طولانی",
        title_en: "Long unbroken action block",
        detail_fa: `این پاراگراف ${toPersianDigits(String(countWords(b.text)))} واژه دارد؛ شکستن آن خوانایی صفحه را بالا می‌برد.`,
        detail_en: `This action paragraph has ${countWords(b.text)} words; consider splitting for pacing.`,
        auto_fixable: false,
      });
    }
  }

  let warning_count = 0;
  let info_count = 0;
  let auto_fixable_count = 0;
  for (const issue of issues) {
    if (issue.severity === "warning") warning_count += 1;
    else info_count += 1;
    if (issue.auto_fixable) auto_fixable_count += 1;
  }

  return { issues, warning_count, info_count, auto_fixable_count };
}

export function applyFormatIssueFix(
  blocks: readonly ScriptBlock[],
  issue: FormatIssue
): ScriptBlock[] {
  if (!issue.auto_fixable || issue.suggested_text === undefined) return [...blocks];
  const nextText = issue.suggested_text;
  return blocks.map((b) => {
    if (b.id !== issue.block_id) return b;
    const { takes, activeIndex } = getBlockAlternates(b);
    const updatedAlternates =
      takes.length > 1
        ? takes.map((t, idx) => (idx === activeIndex ? nextText : t))
        : b.alternates;
    return {
      ...b,
      text: nextText,
      spans: null,
      alternates: updatedAlternates ?? null,
    };
  });
}

/* ============================================================================
 * 6. Batch Recipient Watermarking Helpers
 * ========================================================================== */

export function parseBatchRecipients(raw: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of raw.split(/[\r\n,،]+/)) {
    const clean = part.trim();
    if (!clean || seen.has(clean)) continue;
    seen.add(clean);
    out.push(clean);
  }
  return out;
}

export function sanitizeFilenameSegment(raw: string): string {
  const cleaned = raw
    .trim()
    .replace(/[\\/:*?"<>|؟]+/g, "-")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-+|-+$/g, "")
    .replace(/^\.+/, "")
    .slice(0, 64);
  return cleaned || "copy";
}

export function escapeTypstMarkup(raw: string): string {
  return raw.replace(/([\\#\[\]@"$*_`<>])/g, "\\$1");
}
