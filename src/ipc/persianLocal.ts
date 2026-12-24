import type {
  AppSettings,
  ShortcutActionId,
  ZwnjLexiconConfig,
  ZwnjSuggestion,
} from "./types";

const ZWNJ = "\u200C";

const MI_EXCLUDED_NEXT = new Set([
  "و", "ناب", "کهن", "سرخ", "در", "از", "به", "با", "که", "یا", "است", "بود", "تا", "بر",
  "را", "این", "آن",
]);

const HA_SUFFIXES = new Set([
  "ها", "های", "هایی", "هایم", "هایت", "هایش", "هایمان", "هایتان", "هایشان",
]);

const HA_EXCLUDED_PREV = new Set(["در", "از", "به", "با", "تا", "و", "یا", "که", "بر", "را"]);
const TAR_SUFFIXES = new Set(["تر", "ترین", "تری", "ترند", "ترم"]);
const TAR_EXCLUDED_PREV = new Set(["به", "که", "مه", "کم", "بیش"]);
const HEH_EY_SUFFIXES = new Set(["ای", "ام", "ات", "اش", "ایم", "اید", "اند"]);
const HEH_EY_EXCLUDED_PREV = new Set(["به", "که", "نه", "ده", "مه", "چه", "سه", "ته"]);

const PERSIAN_DIGITS = ["۰", "۱", "۲", "۳", "۴", "۵", "۶", "۷", "۸", "۹"];

export const DEFAULT_KEYBINDINGS: Record<ShortcutActionId, string> = {
  commandPalette: "Ctrl+K",
  findReplace: "Ctrl+F",
  toggleInspector: "Ctrl+Shift+I",
  addNote: "Ctrl+Alt+N",
  toggleTypewriter: "Ctrl+Shift+T",
  runHygiene: "Ctrl+Shift+K",
  openSettings: "Ctrl+,",
  quickPdf: "Ctrl+P",
  storeAlternate: "Ctrl+Alt+A",
  toggleBookmark: "Ctrl+Alt+B",
  toggleSplitPane: "Ctrl+Alt+S",
  toggleStoryMap: "Ctrl+Shift+Y",
  openFormatAssistant: "Ctrl+Alt+F",
};

export const DEFAULT_APP_SETTINGS: AppSettings = {
  schema_version: 1,
  locale: "fa",
  theme: "light",
  zoom_percent: 100,
  show_zwnj_dots: false,
  auto_zwnj_enabled: true,
  normalize_enabled: true,
  typewriter_scroll: false,
  daily_word_goal: 1000,
  default_sprint_minutes: 25,
  story_map_open: false,
  split_pane_mode: "none",
  split_ratio: 56,
  zwnj_lexicon: {
    deny_words: [],
    custom_joins: ["خوش آمدید", "برنامه ریزی", "فیلم نامه", "نمایش نامه"],
  },
  autosave: {
    enabled: true,
    debounce_ms: 450,
    auto_snapshot_interval_min: 15,
    max_snapshots: 50,
  },
  keybindings: { ...DEFAULT_KEYBINDINGS },
};

export function sanitizeAppSettings(raw?: Partial<AppSettings> | null): AppSettings {
  const base = structuredClone(DEFAULT_APP_SETTINGS);
  if (!raw || typeof raw !== "object") return base;
  const denyWords = Array.isArray(raw.zwnj_lexicon?.deny_words)
    ? raw.zwnj_lexicon.deny_words.map((w) => String(w).trim()).filter(Boolean)
    : base.zwnj_lexicon.deny_words;
  const customJoins = Array.isArray(raw.zwnj_lexicon?.custom_joins)
    ? raw.zwnj_lexicon.custom_joins.map((w) => String(w).trim()).filter((w) => w.includes(" "))
    : base.zwnj_lexicon.custom_joins;

  const keybindings: Record<ShortcutActionId, string> = { ...DEFAULT_KEYBINDINGS };
  if (raw.keybindings && typeof raw.keybindings === "object") {
    for (const k of Object.keys(DEFAULT_KEYBINDINGS) as ShortcutActionId[]) {
      const val = raw.keybindings[k];
      if (typeof val === "string" && val.trim()) {
        keybindings[k] = val.trim();
      }
    }
  }

  return {
    schema_version: 1,
    locale: raw.locale === "en" ? "en" : "fa",
    theme: raw.theme === "dark" ? "dark" : "light",
    zoom_percent:
      typeof raw.zoom_percent === "number" && Number.isFinite(raw.zoom_percent)
        ? Math.max(75, Math.min(150, Math.round(raw.zoom_percent)))
        : 100,
    show_zwnj_dots: typeof raw.show_zwnj_dots === "boolean" ? raw.show_zwnj_dots : false,
    auto_zwnj_enabled: typeof raw.auto_zwnj_enabled === "boolean" ? raw.auto_zwnj_enabled : true,
    normalize_enabled: typeof raw.normalize_enabled === "boolean" ? raw.normalize_enabled : true,
    typewriter_scroll: typeof raw.typewriter_scroll === "boolean" ? raw.typewriter_scroll : false,
    daily_word_goal:
      typeof raw.daily_word_goal === "number" && Number.isFinite(raw.daily_word_goal)
        ? Math.max(100, Math.min(20000, Math.round(raw.daily_word_goal)))
        : 1000,
    default_sprint_minutes:
      typeof raw.default_sprint_minutes === "number" && Number.isFinite(raw.default_sprint_minutes)
        ? Math.max(5, Math.min(120, Math.round(raw.default_sprint_minutes)))
        : 25,
    story_map_open: typeof raw.story_map_open === "boolean" ? raw.story_map_open : false,
    split_pane_mode:
      raw.split_pane_mode === "beat_board" || raw.split_pane_mode === "index_cards"
        ? raw.split_pane_mode
        : "none",
    split_ratio:
      typeof raw.split_ratio === "number" && Number.isFinite(raw.split_ratio)
        ? Math.max(32, Math.min(68, Math.round(raw.split_ratio)))
        : 56,
    zwnj_lexicon: {
      deny_words: Array.from(new Set(denyWords)),
      custom_joins: Array.from(new Set(customJoins)),
    },
    autosave: {
      enabled:
        typeof raw.autosave?.enabled === "boolean" ? raw.autosave.enabled : base.autosave.enabled,
      debounce_ms:
        typeof raw.autosave?.debounce_ms === "number" && Number.isFinite(raw.autosave.debounce_ms)
          ? Math.max(150, Math.min(5000, Math.round(raw.autosave.debounce_ms)))
          : base.autosave.debounce_ms,
      auto_snapshot_interval_min:
        typeof raw.autosave?.auto_snapshot_interval_min === "number" &&
        Number.isFinite(raw.autosave.auto_snapshot_interval_min)
          ? Math.max(0, Math.min(240, Math.round(raw.autosave.auto_snapshot_interval_min)))
          : base.autosave.auto_snapshot_interval_min,
      max_snapshots:
        typeof raw.autosave?.max_snapshots === "number" &&
        Number.isFinite(raw.autosave.max_snapshots)
          ? Math.max(5, Math.min(200, Math.round(raw.autosave.max_snapshots)))
          : base.autosave.max_snapshots,
    },
    keybindings,
  };
}

export function formatKeyboardEventToBinding(e: KeyboardEvent): string | null {
  const key = e.key;
  if (["Control", "Shift", "Alt", "Meta"].includes(key)) return null;
  const parts: string[] = [];
  if (e.ctrlKey || e.metaKey) parts.push("Ctrl");
  if (e.shiftKey) parts.push("Shift");
  if (e.altKey) parts.push("Alt");
  const normalizedKey = key.length === 1 ? key.toUpperCase() : key;
  parts.push(normalizedKey);
  return parts.join("+");
}

export function matchesShortcut(e: KeyboardEvent, binding: string | undefined): boolean {
  if (!binding) return false;
  const tokens = binding
    .split("+")
    .map((s) => s.trim())
    .filter(Boolean);
  if (tokens.length === 0) return false;

  const needCtrl = tokens.some((t) => t.toLowerCase() === "ctrl" || t.toLowerCase() === "mod");
  const needShift = tokens.some((t) => t.toLowerCase() === "shift");
  const needAlt = tokens.some((t) => t.toLowerCase() === "alt");
  const mainKey = tokens[tokens.length - 1];

  const hasCtrl = e.ctrlKey || e.metaKey;
  if (hasCtrl !== needCtrl || e.shiftKey !== needShift || e.altKey !== needAlt) {
    return false;
  }
  return e.key.toLowerCase() === mainKey.toLowerCase();
}

let fallbackSeq = 0;

export function generateId(prefix = "blk"): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  fallbackSeq += 1;
  return `${prefix}-${Date.now().toString(36)}-${fallbackSeq.toString(36)}`;
}

export function toPersianDigits(input: string): string {
  return input.replace(/[0-9]/g, (d) => PERSIAN_DIGITS[Number(d)] ?? d);
}

export function isPersianChar(ch: string): boolean {
  const cp = ch.codePointAt(0) ?? 0;
  return (cp >= 0x0600 && cp <= 0x06ff) || (cp >= 0xfb50 && cp <= 0xfdff) || (cp >= 0xfe70 && cp <= 0xfeff);
}

/**
 * Determines strong text direction from first strong RTL/Latin character.
 * Returns `fallbackDir` when text is empty or contains only neutral chars (spaces, digits, punctuation).
 */
export function resolveTextDirection(
  text: string,
  fallbackDir: "rtl" | "ltr"
): "rtl" | "ltr" {
  for (const ch of text) {
    const cp = ch.codePointAt(0) ?? 0;
    if (
      (cp >= 0x0590 && cp <= 0x08ff) ||
      (cp >= 0xfb50 && cp <= 0xfdff) ||
      (cp >= 0xfe70 && cp <= 0xfeff)
    ) {
      return "rtl";
    }
    if (
      (cp >= 0x0041 && cp <= 0x005a) ||
      (cp >= 0x0061 && cp <= 0x007a) ||
      (cp >= 0x00c0 && cp <= 0x024f)
    ) {
      return "ltr";
    }
  }
  return fallbackDir;
}

function isWordChar(ch: string): boolean {
  return isPersianChar(ch) || ch === ZWNJ;
}

/**
 * Pure-TS mirror of `farsi_draft_core::persian::apply_space_boundary_zwnj`
 * extended with user-editable `ZwnjLexiconConfig` (deny list + custom compound joins).
 * Synchronous (< 50µs) so ProseMirror typing never waits on async IPC.
 */
export function applySpaceBoundaryZwnjLocal(
  textBeforeCursor: string,
  lexicon?: ZwnjLexiconConfig | null
): ZwnjSuggestion | null {
  if (!textBeforeCursor.endsWith(" ")) return null;
  const trimmedEnd = textBeforeCursor.slice(0, -1);
  if (trimmedEnd.length === 0) return null;

  const chars = Array.from(trimmedEnd);
  let w2End = chars.length;
  while (w2End > 0 && chars[w2End - 1] === " ") w2End -= 1;
  if (w2End === 0) return null;

  let w2Start = w2End;
  while (w2Start > 0 && isWordChar(chars[w2Start - 1])) w2Start -= 1;
  const w2 = chars.slice(w2Start, w2End).join("");
  if (w2.length === 0 || w2.includes(ZWNJ)) return null;

  let spStart = w2Start;
  while (spStart > 0 && chars[spStart - 1] === " ") spStart -= 1;
  if (spStart === w2Start || spStart === 0) return null;

  let w1Start = spStart;
  while (w1Start > 0 && isWordChar(chars[w1Start - 1])) w1Start -= 1;
  const w1 = chars.slice(w1Start, spStart).join("");
  if (w1.length === 0) return null;

  const trailingSpaces = textBeforeCursor.length - trimmedEnd.length + (chars.length - w2End);
  const endOffset = Array.from(textBeforeCursor).length;
  const suffixSpace = " ".repeat(trailingSpaces);

  const pair = `${w1} ${w2}`;
  if (lexicon?.deny_words && lexicon.deny_words.length > 0) {
    const denied = new Set(lexicon.deny_words.map((w) => w.trim()));
    if (denied.has(w1) || denied.has(w2) || denied.has(pair)) {
      return null;
    }
  }

  if (lexicon?.custom_joins && lexicon.custom_joins.length > 0) {
    for (const rule of lexicon.custom_joins) {
      const clean = rule.trim().replace(/\s+/g, " ");
      if (clean === pair) {
        return {
          start_char: w1Start,
          end_char: endOffset,
          replacement: `${w1}${ZWNJ}${w2}${suffixSpace}`,
          rule: "custom_lexicon",
        };
      }
    }
  }

  if ((w1 === "می" || w1 === "نمی") && w2.length >= 2 && !MI_EXCLUDED_NEXT.has(w2)) {
    return {
      start_char: w1Start,
      end_char: endOffset,
      replacement: `${w1}${ZWNJ}${w2}${suffixSpace}`,
      rule: "mi_prefix",
    };
  }
  if (HA_SUFFIXES.has(w2) && w1.length >= 2 && !HA_EXCLUDED_PREV.has(w1) && !w1.endsWith(ZWNJ)) {
    return {
      start_char: w1Start,
      end_char: endOffset,
      replacement: `${w1}${ZWNJ}${w2}${suffixSpace}`,
      rule: "ha_plural",
    };
  }
  if (TAR_SUFFIXES.has(w2) && w1.length >= 2 && !TAR_EXCLUDED_PREV.has(w1) && !w1.endsWith(ZWNJ)) {
    return {
      start_char: w1Start,
      end_char: endOffset,
      replacement: `${w1}${ZWNJ}${w2}${suffixSpace}`,
      rule: "tar_comparative",
    };
  }
  if (
    HEH_EY_SUFFIXES.has(w2) &&
    w1.endsWith("ه") &&
    w1.length >= 2 &&
    !HEH_EY_EXCLUDED_PREV.has(w1) &&
    !w1.endsWith(ZWNJ)
  ) {
    return {
      start_char: w1Start,
      end_char: endOffset,
      replacement: `${w1}${ZWNJ}${w2}${suffixSpace}`,
      rule: "heh_ey",
    };
  }
  return null;
}
