import type { ZwnjSuggestion } from "./types";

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
 * Pure-TS mirror of `farsi_draft_core::persian::apply_space_boundary_zwnj`.
 * Synchronous (< 50µs) so ProseMirror typing never waits on async IPC.
 */
export function applySpaceBoundaryZwnjLocal(textBeforeCursor: string): ZwnjSuggestion | null {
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
