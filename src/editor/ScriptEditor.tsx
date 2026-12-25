import {
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  forwardRef,
  type CSSProperties,
  type MouseEvent as ReactMouseEvent,
} from "react";
import { Editor, Extension } from "@tiptap/core";
import { selectAll as pmSelectAll } from "@tiptap/pm/commands";
import { redo as pmRedo, undo as pmUndo } from "@tiptap/pm/history";
import { Plugin, PluginKey, TextSelection } from "@tiptap/pm/state";
import type { EditorState } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import { ipc } from "../ipc/client";
import { generateId, resolveTextDirection } from "../ipc/persianLocal";
import { buildTemplateCssVars } from "../ipc/templates";
import type {
  BlockDirection,
  ElementKind,
  InlineMark,
  LayoutPreset,
  PaginationMap,
  ProductionTag,
  RevisionSet,
  ScriptBlock,
  ScriptMode,
  ScriptNote,
  SmartTypeCategory,
  TagCategory,
  TemplateDefinition,
  ZwnjLexiconConfig,
} from "../ipc/types";
import type { Locale } from "../i18n/messages";
import { formatNumber, MESSAGES, toPersianDigits } from "../i18n/messages";
import {
  blocksToPmDoc,
  BoldMark,
  DocNode,
  DualDialogueColumnNode,
  DualDialogueNode,
  HighlightMark,
  HistoryExtension,
  InlineParentheticalMark,
  ItalicMark,
  pmDocToBlocks,
  ScriptBlockNode,
  TextNode,
  UnderlineMark,
  UniqueBlockIdExtension,
} from "./schema";
import {
  getActiveBlockDir,
  getActiveMarks,
  getActiveScriptBlock,
  KeymapStateMachineExtension,
  setBlockDirection,
  setBlockKind,
  toggleDualDialogue,
  toggleInlineMark,
} from "./KeymapStateMachineExtension";
import { PersianInputExtension, zwnjVisualPluginKey } from "./PersianInputExtension";
import {
  PaginatedCanvasExtension,
  paginationPluginKey,
  type PageRunningHeaderMeta,
} from "./PaginatedCanvasLayout";
import { SmartTypePopover } from "./SmartTypePopover";

export interface ScriptEditorHandle {
  focusBlockById: (blockId: string) => void;
  setActiveElementKind: (kind: ElementKind) => void;
  replaceBlocks: (blocks: ScriptBlock[]) => void;
  focus: () => void;
  toggleMark: (mark: InlineMark) => void;
  setBlockDir: (dir: BlockDirection) => void;
  toggleDualDialogue: () => void;
  insertBlockAfter: (kind: ElementKind, text?: string) => void;
  undo: () => void;
  redo: () => void;
  selectAll: () => void;
  findAll: (query: string) => number;
  findStep: (query: string, delta: 1 | -1) => { current: number; total: number };
  replaceCurrent: (query: string, replacement: string) => { current: number; total: number };
  replaceAll: (query: string, replacement: string) => number;
  getTextStats: () => { characters: number; words: number };
}

export interface SelectionMeta {
  activeMarks: InlineMark[];
  activeBlockDir: BlockDirection | null;
}

export interface ScriptEditorProps {
  docVersion: number;
  initialBlocks: ScriptBlock[];
  mode: ScriptMode;
  preset: LayoutPreset;
  fontPreset: string;
  pagination: PaginationMap;
  paginatedMode: boolean;
  showZwnjDots: boolean;
  locale: Locale;
  dir: "rtl" | "ltr";
  scriptDir?: "rtl" | "ltr";
  template?: TemplateDefinition;
  autoZwnjEnabled?: boolean;
  normalizeEnabled?: boolean;
  zwnjLexicon?: ZwnjLexiconConfig;
  typewriterScroll?: boolean;
  notes?: ScriptNote[];
  revisions?: RevisionSet[];
  activeRevisionId?: string | null;
  highlightedCharacter?: string | null;
  tags?: ProductionTag[];
  tagCategories?: TagCategory[];
  tagModeActive?: boolean;
  zoomPercent?: number;
  scriptTitle?: string;
  draftDate?: string | null;
  onBlocksChange: (blocks: ScriptBlock[]) => void;
  onActiveKindChange: (kind: ElementKind) => void;
  onActiveBlockChange?: (blockId: string | null) => void;
  onSelectionMetaChange?: (meta: SelectionMeta) => void;
  onRequestAddNote?: (blockId: string) => void;
  onStoreAlternate?: (blockId: string) => void;
  onCycleAlternate?: (blockId: string, delta: 1 | -1) => void;
  onRemoveAlternate?: (blockId: string) => void;
  onSetBlockCheat?: (blockId: string, deltaOrReset: -1 | 0 | 1) => void;
  onToggleBookmark?: (blockId: string) => void;
  onAddTag?: (tag: Omit<ProductionTag, "id">) => void;
  onTagAllOccurrences?: (categoryId: string, phrase: string) => void;
}

interface SmartQueryContext {
  category: SmartTypeCategory;
  prefix: string;
  replaceFrom: number;
  replaceTo: number;
  sceneIdx: number;
}

export interface BlockDirMeta {
  scriptDir: "rtl" | "ltr";
  perBlockAutoDir: boolean;
}

export const blockDirPluginKey = new PluginKey<{
  meta: BlockDirMeta;
  decorations: DecorationSet;
}>("blockDirectionDecorations");

interface FindRange {
  from: number;
  to: number;
}

interface FindHighlightMeta {
  matches: FindRange[];
  activeIndex: number;
}

export const findHighlightPluginKey = new PluginKey<
  FindHighlightMeta & { decorations: DecorationSet }
>("findHighlightDecorations");

function buildBlockDirDecorations(doc: EditorState["doc"], meta: BlockDirMeta): DecorationSet {
  const decorations: Decoration[] = [];
  doc.descendants((node, pos) => {
    if (node.type.name === "scriptBlock") {
      const rawDir = node.attrs.dir;
      let eff: "rtl" | "ltr";
      if (rawDir === "rtl" || rawDir === "ltr") {
        eff = rawDir;
      } else if (rawDir === "auto" || (rawDir == null && meta.perBlockAutoDir)) {
        eff = resolveTextDirection(node.textContent, meta.scriptDir);
      } else {
        eff = meta.scriptDir;
      }
      decorations.push(
        Decoration.node(pos, pos + node.nodeSize, {
          dir: eff,
          "data-block-dir": eff,
        })
      );
      return false;
    }
    return true;
  });
  return DecorationSet.create(doc, decorations);
}

const BlockDirExtension = Extension.create<{ initialMeta: BlockDirMeta }>({
  name: "blockDirectionDecorations",
  addOptions() {
    return {
      initialMeta: { scriptDir: "rtl", perBlockAutoDir: true },
    };
  },
  addProseMirrorPlugins() {
    const initialMeta = this.options.initialMeta;
    return [
      new Plugin({
        key: blockDirPluginKey,
        state: {
          init(_config, state) {
            return {
              meta: initialMeta,
              decorations: buildBlockDirDecorations(state.doc, initialMeta),
            };
          },
          apply(tr, prev, _oldState, newState) {
            const incoming = tr.getMeta(blockDirPluginKey) as BlockDirMeta | undefined;
            const nextMeta = incoming ?? prev.meta;
            if (incoming || tr.docChanged) {
              return {
                meta: nextMeta,
                decorations: buildBlockDirDecorations(newState.doc, nextMeta),
              };
            }
            return prev;
          },
        },
        props: {
          decorations(state) {
            return blockDirPluginKey.getState(state)?.decorations ?? DecorationSet.empty;
          },
        },
      }),
    ];
  },
});

function buildFindDecorations(
  doc: EditorState["doc"],
  matches: FindRange[],
  activeIndex: number
): DecorationSet {
  if (matches.length === 0) return DecorationSet.empty;
  const decos = matches.map((m, idx) =>
    Decoration.inline(m.from, m.to, {
      class: idx === activeIndex ? "find-match find-match--active" : "find-match",
    })
  );
  return DecorationSet.create(doc, decos);
}

export interface StudioOverlaysMeta {
  notes: ScriptNote[];
  revisions: RevisionSet[];
  highlightedCharacter: string | null;
  tags: ProductionTag[];
  tagCategories: TagCategory[];
  locale: Locale;
}

export const studioOverlaysPluginKey = new PluginKey<{
  meta: StudioOverlaysMeta;
  decorations: DecorationSet;
}>("studioOverlaysDecorations");

const revisionStampPluginKey = new PluginKey("revisionAutoStamp");

function normalizeCharacterKey(raw: string): string {
  return raw
    .replace(/\([^)]*\)/g, "")
    .replace(/[:：]/g, "")
    .replace(/[\u064A\u0649]/g, "ی")
    .replace(/\u0643/g, "ک")
    .trim()
    .toLowerCase();
}

function codepointOffsetToUtf16(text: string, cpIndex: number): number {
  if (cpIndex <= 0) return 0;
  let utf16 = 0;
  let cp = 0;
  for (const ch of text) {
    if (cp >= cpIndex) break;
    utf16 += ch.length;
    cp += 1;
  }
  return utf16;
}

function buildStudioOverlayDecorations(
  doc: EditorState["doc"],
  meta: StudioOverlaysMeta
): DecorationSet {
  const revColorMap = new Map<string, string>();
  for (const rev of meta.revisions) {
    revColorMap.set(rev.id, rev.color);
  }
  const noteCountMap = new Map<string, number>();
  for (const note of meta.notes) {
    if (!note.resolved) {
      noteCountMap.set(note.block_id, (noteCountMap.get(note.block_id) ?? 0) + 1);
    }
  }
  const tagCatMap = new Map<string, TagCategory>();
  for (const cat of meta.tagCategories) {
    tagCatMap.set(cat.id, cat);
  }
  const tagsByBlock = new Map<string, ProductionTag[]>();
  for (const tag of meta.tags) {
    const arr = tagsByBlock.get(tag.block_id) ?? [];
    arr.push(tag);
    tagsByBlock.set(tag.block_id, arr);
  }

  const targetChar = meta.highlightedCharacter
    ? normalizeCharacterKey(meta.highlightedCharacter)
    : null;

  const decorations: Decoration[] = [];
  let inTargetSpeech = false;

  doc.descendants((node, pos) => {
    if (node.type.name === "scriptBlock") {
      const attrs: Record<string, string> = {};
      const blockId = typeof node.attrs.id === "string" ? node.attrs.id : "";
      const revId = typeof node.attrs.revisionId === "string" ? node.attrs.revisionId : "";
      const kind = typeof node.attrs.kind === "string" ? node.attrs.kind : "action";

      if (revId && revColorMap.has(revId)) {
        attrs["data-revision-color"] = revColorMap.get(revId)!;
      }
      const noteCount = blockId ? noteCountMap.get(blockId) ?? 0 : 0;
      if (noteCount > 0) {
        attrs["data-note-count"] = String(noteCount);
      }

      if (targetChar) {
        if (kind === "character") {
          inTargetSpeech = normalizeCharacterKey(node.textContent) === targetChar;
          attrs[inTargetSpeech ? "data-char-match" : "data-char-dim"] = "true";
        } else if (kind === "dialogue" || kind === "parenthetical") {
          attrs[inTargetSpeech ? "data-char-match" : "data-char-dim"] = "true";
        } else {
          inTargetSpeech = false;
          if (kind !== "scene_heading" && kind !== "act_heading") {
            attrs["data-char-dim"] = "true";
          }
        }
      }

      if (Object.keys(attrs).length > 0) {
        decorations.push(Decoration.node(pos, pos + node.nodeSize, attrs));
      }

      // Inline Production Tag spans
      const blockTags = blockId ? tagsByBlock.get(blockId) : undefined;
      if (blockTags && blockTags.length > 0 && node.textContent.length > 0) {
        const text = node.textContent;
        for (const tag of blockTags) {
          const fromRel = codepointOffsetToUtf16(text, tag.start_char);
          const toRel = codepointOffsetToUtf16(text, tag.end_char);
          if (toRel > fromRel && toRel <= text.length) {
            const cat = tagCatMap.get(tag.category_id);
            const catLabel = cat
              ? meta.locale === "fa"
                ? cat.name_fa
                : cat.name_en
              : tag.category_id;
            decorations.push(
              Decoration.inline(pos + 1 + fromRel, pos + 1 + toRel, {
                class: "script-tag-span",
                "data-tag-color": cat?.color ?? "slate",
                "data-tag-id": tag.id,
                "data-tag-label": catLabel,
                title: `${catLabel}: ${tag.label}`,
              })
            );
          }
        }
      }

      // Inline Alternate Take margin cycler widget (‹ 2/3 ›)
      const alternates = Array.isArray(node.attrs.alternates)
        ? (node.attrs.alternates as string[])
        : null;
      if (blockId && alternates && alternates.length > 1) {
        const total = alternates.length;
        const activeIdx =
          typeof node.attrs.activeAlternateIndex === "number"
            ? Math.max(0, Math.min(total - 1, node.attrs.activeAlternateIndex))
            : 0;
        const widgetLocale = meta.locale;
        const widget = Decoration.widget(
          pos + node.nodeSize - 1,
          () => {
            const wrap = document.createElement("span");
            wrap.className = "alt-cycler-widget";
            wrap.contentEditable = "false";
            wrap.dataset.altBlockId = blockId;
            wrap.setAttribute("dir", "ltr");

            const prevBtn = document.createElement("button");
            prevBtn.type = "button";
            prevBtn.className = "alt-cycler-btn";
            prevBtn.dataset.altAction = "prev";
            prevBtn.dataset.altBlockId = blockId;
            prevBtn.textContent = "‹";
            prevBtn.setAttribute(
              "aria-label",
              widgetLocale === "fa" ? "برداشت قبلی" : "Previous alternate take"
            );

            const countSpan = document.createElement("span");
            countSpan.className = "alt-cycler-count";
            countSpan.textContent = `${formatNumber(activeIdx + 1, widgetLocale)}/${formatNumber(total, widgetLocale)}`;

            const nextBtn = document.createElement("button");
            nextBtn.type = "button";
            nextBtn.className = "alt-cycler-btn";
            nextBtn.dataset.altAction = "next";
            nextBtn.dataset.altBlockId = blockId;
            nextBtn.textContent = "›";
            nextBtn.setAttribute(
              "aria-label",
              widgetLocale === "fa" ? "برداشت بعدی" : "Next alternate take"
            );

            const addBtn = document.createElement("button");
            addBtn.type = "button";
            addBtn.className = "alt-cycler-btn alt-cycler-btn--add";
            addBtn.dataset.altAction = "add";
            addBtn.dataset.altBlockId = blockId;
            addBtn.textContent = "+";
            addBtn.setAttribute(
              "aria-label",
              widgetLocale === "fa" ? "افزودن متن جایگزین جدید" : "Add new alternate take"
            );

            const delBtn = document.createElement("button");
            delBtn.type = "button";
            delBtn.className = "alt-cycler-btn alt-cycler-btn--del";
            delBtn.dataset.altAction = "delete";
            delBtn.dataset.altBlockId = blockId;
            delBtn.textContent = "×";
            delBtn.setAttribute(
              "aria-label",
              widgetLocale === "fa" ? "حذف برداشت فعلی" : "Delete current alternate take"
            );

            wrap.append(prevBtn, countSpan, nextBtn, addBtn, delBtn);
            return wrap;
          },
          {
            side: 1,
            key: `alt:${blockId}:${activeIdx}/${total}:${widgetLocale}`,
            stopEvent: () => true,
          }
        );
        decorations.push(widget);
      }

      return false;
    }
    return true;
  });

  return DecorationSet.create(doc, decorations);
}

const StudioOverlaysExtension = Extension.create<{ initialMeta: StudioOverlaysMeta }>({
  name: "studioOverlaysDecorations",
  addOptions() {
    return {
      initialMeta: {
        notes: [],
        revisions: [],
        highlightedCharacter: null,
        tags: [],
        tagCategories: [],
        locale: "fa",
      },
    };
  },
  addProseMirrorPlugins() {
    const initialMeta = this.options.initialMeta;
    return [
      new Plugin({
        key: studioOverlaysPluginKey,
        state: {
          init(_config, state) {
            return {
              meta: initialMeta,
              decorations: buildStudioOverlayDecorations(state.doc, initialMeta),
            };
          },
          apply(tr, prev, _oldState, newState) {
            const incoming = tr.getMeta(studioOverlaysPluginKey) as StudioOverlaysMeta | undefined;
            const nextMeta = incoming ?? prev.meta;
            if (incoming || tr.docChanged) {
              return {
                meta: nextMeta,
                decorations: buildStudioOverlayDecorations(newState.doc, nextMeta),
              };
            }
            return prev;
          },
        },
        props: {
          decorations(state) {
            return studioOverlaysPluginKey.getState(state)?.decorations ?? DecorationSet.empty;
          },
        },
      }),
    ];
  },
});

const RevisionStampExtension = Extension.create<{
  getActiveRevisionId: () => string | null;
  isSuppressed: () => boolean;
}>({
  name: "revisionAutoStamp",
  addOptions() {
    return {
      getActiveRevisionId: () => null,
      isSuppressed: () => false,
    };
  },
  addProseMirrorPlugins() {
    const options = this.options;
    return [
      new Plugin({
        key: revisionStampPluginKey,
        appendTransaction(transactions, _oldState, newState) {
          if (options.isSuppressed()) return null;
          const activeRev = options.getActiveRevisionId();
          if (!activeRev) return null;
          if (!transactions.some((tr) => tr.docChanged && tr.getMeta("addToHistory") !== false)) {
            return null;
          }
          const active = getActiveScriptBlock(newState);
          if (!active || active.node.attrs.revisionId === activeRev) return null;
          const tr = newState.tr
            .setNodeMarkup(active.pos, undefined, {
              ...active.node.attrs,
              revisionId: activeRev,
            })
            .setMeta("addToHistory", false);
          return tr;
        },
      }),
    ];
  },
});

const FindHighlightExtension = Extension.create({
  name: "findHighlightDecorations",
  addProseMirrorPlugins() {
    return [
      new Plugin<FindHighlightMeta & { decorations: DecorationSet }>({
        key: findHighlightPluginKey,
        state: {
          init(): FindHighlightMeta & { decorations: DecorationSet } {
            return {
              matches: [],
              activeIndex: -1,
              decorations: DecorationSet.empty,
            };
          },
          apply(tr, prev, _oldState, newState) {
            const incoming = tr.getMeta(findHighlightPluginKey) as FindHighlightMeta | undefined;
            if (incoming) {
              return {
                matches: incoming.matches,
                activeIndex: incoming.activeIndex,
                decorations: buildFindDecorations(
                  newState.doc,
                  incoming.matches,
                  incoming.activeIndex
                ),
              };
            }
            if (tr.docChanged && prev.matches.length > 0) {
              return {
                ...prev,
                decorations: prev.decorations.map(tr.mapping, newState.doc),
              };
            }
            return prev;
          },
        },
        props: {
          decorations(state) {
            return findHighlightPluginKey.getState(state)?.decorations ?? DecorationSet.empty;
          },
        },
      }),
    ];
  },
});

/**
 * 1:1 UTF-16 length-preserving normalizer for Persian search (U+064A/U+0649 -> U+06CC, U+0643 -> U+06A9, ASCII lowercase).
 */
function normalizeForSearch(input: string): string {
  let out = "";
  for (let i = 0; i < input.length; i += 1) {
    const ch = input[i];
    if (ch === "\u064A" || ch === "\u0649") {
      out += "ی";
    } else if (ch === "\u0643") {
      out += "ک";
    } else {
      const lower = ch.toLowerCase();
      out += lower.length === 1 ? lower : ch;
    }
  }
  return out;
}

function findMatchesInDoc(doc: EditorState["doc"], query: string): FindRange[] {
  if (!query) return [];
  const normQuery = normalizeForSearch(query);
  if (!normQuery) return [];
  const matches: FindRange[] = [];
  doc.descendants((node, pos) => {
    if (node.type.name === "scriptBlock") {
      const normText = normalizeForSearch(node.textContent);
      let idx = normText.indexOf(normQuery);
      while (idx !== -1) {
        matches.push({
          from: pos + 1 + idx,
          to: pos + 1 + idx + normQuery.length,
        });
        idx = normText.indexOf(normQuery, idx + Math.max(1, normQuery.length));
      }
      return false;
    }
    return true;
  });
  return matches;
}

export { buildTemplateCssVars };

const CONTEXT_MENU_LABELS = {
  fa: {
    menuLabel: "منوی ویرایشگر",
    scene_heading: "عنوان صحنه",
    action: "توضیح صحنه",
    character: "شخصیت",
    parenthetical: "حالت بیان",
    dialogue: "دیالوگ",
    stage_direction: "توضیح اجرایی",
    transition: "انتقال صحنه",
    shot: "نما",
    ghost_beat: "یادداشت خطی (در چاپ نمی‌آید)",
    bold: "ضخیم",
    italic: "کج",
    underline: "زیرخط",
    highlight: "برجسته‌سازی",
    inline_parenthetical: "توضیح درون‌خطی",
    dual_dialogue: "دیالوگ دوتایی",
    dirAuto: "جهت خودکار",
    dirRtl: "راست‌به‌چپ",
    dirLtr: "چپ‌به‌راست",
    cut: "برش",
    copy: "کپی",
    paste: "جای‌گذاری",
  },
  en: {
    menuLabel: "Editor context menu",
    scene_heading: "Scene Heading",
    action: "Action",
    character: "Character",
    parenthetical: "Parenthetical",
    dialogue: "Dialogue",
    stage_direction: "Stage Direction",
    transition: "Transition",
    shot: "Shot",
    ghost_beat: "Beat Line (Non-Printing)",
    bold: "Bold",
    italic: "Italic",
    underline: "Underline",
    highlight: "Highlight",
    inline_parenthetical: "Inline Parenthetical",
    dual_dialogue: "Dual Dialogue",
    dirAuto: "Auto Direction",
    dirRtl: "RTL",
    dirLtr: "LTR",
    cut: "Cut",
    copy: "Copy",
    paste: "Paste",
  },
} as const;

const CONTEXT_ELEMENT_KINDS: readonly (keyof (typeof CONTEXT_MENU_LABELS)["fa"] & ElementKind)[] = [
  "scene_heading",
  "action",
  "character",
  "parenthetical",
  "dialogue",
  "stage_direction",
  "transition",
  "shot",
  "ghost_beat",
];

const CONTEXT_MARK_ITEMS: readonly { mark: InlineMark; key: keyof (typeof CONTEXT_MENU_LABELS)["fa"] }[] = [
  { mark: "bold", key: "bold" },
  { mark: "italic", key: "italic" },
  { mark: "underline", key: "underline" },
  { mark: "highlight", key: "highlight" },
  { mark: "inline_parenthetical", key: "inline_parenthetical" },
];

function detectSmartTypeContext(editor: Editor): SmartQueryContext | null {
  const { state } = editor;
  if (!state.selection.empty) return null;
  const active = getActiveScriptBlock(state);
  if (!active) return null;

  const { $from } = state.selection;
  const blockStart = $from.start();
  const textBefore = $from.parent.textBetween(0, $from.parentOffset, "", "");

  // Count scene index up to current block
  let sceneIdx = 0;
  state.doc.forEach((node, pos) => {
    if (pos <= active.pos && node.type.name === "scriptBlock" && node.attrs.kind === "scene_heading") {
      sceneIdx += 1;
    }
  });

  if (active.kind === "character") {
    return {
      category: "character",
      prefix: textBefore.trimStart(),
      replaceFrom: blockStart,
      replaceTo: blockStart + $from.parentOffset,
      sceneIdx,
    };
  }

  if (active.kind === "transition") {
    return {
      category: "transition",
      prefix: textBefore.trimStart(),
      replaceFrom: blockStart,
      replaceTo: blockStart + $from.parentOffset,
      sceneIdx,
    };
  }

  if (active.kind === "scene_heading") {
    const dashIdx = textBefore.lastIndexOf("-");
    if (dashIdx !== -1) {
      const afterDash = textBefore.slice(dashIdx + 1).trimStart();
      const offsetStart = textBefore.length - afterDash.length;
      return {
        category: "time_of_day",
        prefix: afterDash,
        replaceFrom: blockStart + offsetStart,
        replaceTo: blockStart + $from.parentOffset,
        sceneIdx,
      };
    }
    const dotIdx = textBefore.indexOf(".");
    if (dotIdx !== -1 && dotIdx <= 18) {
      const afterDot = textBefore.slice(dotIdx + 1).trimStart();
      const offsetStart = textBefore.length - afterDot.length;
      return {
        category: "location",
        prefix: afterDot,
        replaceFrom: blockStart + offsetStart,
        replaceTo: blockStart + $from.parentOffset,
        sceneIdx,
      };
    }
    return {
      category: "scene_intro",
      prefix: textBefore.trimStart(),
      replaceFrom: blockStart,
      replaceTo: blockStart + $from.parentOffset,
      sceneIdx,
    };
  }

  return null;
}

export const ScriptEditor = forwardRef<ScriptEditorHandle, ScriptEditorProps>(
  function ScriptEditor(
    {
      docVersion,
      initialBlocks,
      mode,
      preset,
      fontPreset,
      pagination,
      paginatedMode,
      showZwnjDots,
      locale,
      dir,
      scriptDir,
      template,
      autoZwnjEnabled = true,
      normalizeEnabled = true,
      zwnjLexicon,
      typewriterScroll = false,
      notes = [],
      revisions = [],
      activeRevisionId = null,
      highlightedCharacter = null,
      tags = [],
      tagCategories = [],
      tagModeActive = false,
      zoomPercent = 100,
      scriptTitle = "",
      draftDate = null,
      onBlocksChange,
      onActiveKindChange,
      onActiveBlockChange,
      onSelectionMetaChange,
      onRequestAddNote,
      onStoreAlternate,
      onCycleAlternate,
      onRemoveAlternate,
      onSetBlockCheat,
      onToggleBookmark,
      onAddTag,
      onTagAllOccurrences,
    },
    ref
  ) {
    const effectiveScriptDir: "rtl" | "ltr" = scriptDir ?? dir;
    const perBlockAutoDir = template?.per_block_auto_dir ?? true;
    const autoInlineParenthetical = template?.auto_inline_parenthetical ?? true;

    const activeRevision = useMemo(
      () => revisions.find((r) => r.id === activeRevisionId) ?? null,
      [revisions, activeRevisionId]
    );

    const runningHeader = useMemo<PageRunningHeaderMeta>(
      () => ({
        title: scriptTitle,
        draftDate,
        revisionName: activeRevision?.name ?? null,
        revisionColor: activeRevision?.color ?? null,
        pageNumberStyle: locale === "fa" ? "persian" : "latin",
      }),
      [scriptTitle, draftDate, activeRevision, locale]
    );

    const scrollerRef = useRef<HTMLDivElement | null>(null);
    const mountRef = useRef<HTMLDivElement | null>(null);
    const editorRef = useRef<Editor | null>(null);
    const modeRef = useRef<ScriptMode>(mode);
    const autoZwnjRef = useRef(autoZwnjEnabled);
    const normalizeRef = useRef(normalizeEnabled);
    const zwnjLexiconRef = useRef<ZwnjLexiconConfig | undefined>(zwnjLexicon);
    const typewriterRef = useRef(typewriterScroll);
    const activeRevisionIdRef = useRef<string | null>(activeRevisionId);
    const autoInlineParenRef = useRef(autoInlineParenthetical);
    const tagModeActiveRef = useRef(tagModeActive);
    const onBlocksChangeRef = useRef(onBlocksChange);
    const onActiveKindChangeRef = useRef(onActiveKindChange);
    const onActiveBlockChangeRef = useRef(onActiveBlockChange);
    const onSelectionMetaChangeRef = useRef(onSelectionMetaChange);
    const lastMetaKeyRef = useRef<string>("");
    const lastActiveBlockIdRef = useRef<string | null>(null);
    const suppressUpdateRef = useRef(false);
    const lastLoadedVersionRef = useRef(docVersion);
    const lastFindQueryRef = useRef<string>("");
    const findIndexRef = useRef<number>(0);

    const [popoverOpen, setPopoverOpen] = useState(false);
    const [popoverItems, setPopoverItems] = useState<string[]>([]);
    const [popoverIndex, setPopoverIndex] = useState(0);
    const [popoverPos, setPopoverPos] = useState({ top: 120, inlineStart: 120 });
    const [isEmptyCanvas, setIsEmptyCanvas] = useState(
      initialBlocks.length <= 1 && (initialBlocks[0]?.text ?? "").trim().length === 0
    );
    const [tagAllMode, setTagAllMode] = useState(false);
    const [tagSelection, setTagSelection] = useState<{
      blockId: string;
      phrase: string;
      startChar: number;
      endChar: number;
      top: number;
      inlineStart: number;
    } | null>(null);

    const [contextMenu, setContextMenu] = useState<{
      open: boolean;
      top: number;
      inlineStart: number;
      activeKind: ElementKind;
      activeMarks: InlineMark[];
      activeBlockDir: BlockDirection | null;
      hasSelection: boolean;
      blockId: string | null;
      altCount: number;
      hasBookmark: boolean;
      cheatLevel: number;
    }>({
      open: false,
      top: 0,
      inlineStart: 0,
      activeKind: "action",
      activeMarks: [],
      activeBlockDir: null,
      hasSelection: false,
      blockId: null,
      altCount: 1,
      hasBookmark: false,
      cheatLevel: 0,
    });

    const popoverOpenRef = useRef(false);
    const popoverItemsRef = useRef<string[]>([]);
    const popoverIndexRef = useRef(0);
    const smartCtxRef = useRef<SmartQueryContext | null>(null);

    modeRef.current = mode;
    autoZwnjRef.current = autoZwnjEnabled;
    normalizeRef.current = normalizeEnabled;
    zwnjLexiconRef.current = zwnjLexicon;
    typewriterRef.current = typewriterScroll;
    activeRevisionIdRef.current = activeRevisionId;
    autoInlineParenRef.current = autoInlineParenthetical;
    tagModeActiveRef.current = tagModeActive;
    onBlocksChangeRef.current = onBlocksChange;
    onActiveKindChangeRef.current = onActiveKindChange;
    onActiveBlockChangeRef.current = onActiveBlockChange;
    onSelectionMetaChangeRef.current = onSelectionMetaChange;
    popoverOpenRef.current = popoverOpen;
    popoverItemsRef.current = popoverItems;
    popoverIndexRef.current = popoverIndex;

    const centerCaretForTypewriter = useCallback((ed: Editor) => {
      if (!typewriterRef.current) return;
      const scroller = scrollerRef.current;
      if (!scroller) return;
      try {
        const coords = ed.view.coordsAtPos(ed.state.selection.from);
        const rect = scroller.getBoundingClientRect();
        const targetY = rect.top + rect.height * 0.42;
        const delta = coords.top - targetY;
        if (Math.abs(delta) > 14) {
          scroller.scrollTop += delta;
        }
      } catch {
        // Ignore transient coordsAtPos failures during doc replacement
      }
    }, []);

    const emitActiveBlock = useCallback((ed: Editor) => {
      const cb = onActiveBlockChangeRef.current;
      if (!cb) return;
      const active = getActiveScriptBlock(ed.state);
      const id =
        active && typeof active.node.attrs.id === "string" && active.node.attrs.id
          ? active.node.attrs.id
          : null;
      if (id !== lastActiveBlockIdRef.current) {
        lastActiveBlockIdRef.current = id;
        cb(id);
      }
    }, []);

    const emitSelectionMeta = useCallback((ed: Editor) => {
      const cb = onSelectionMetaChangeRef.current;
      if (!cb) return;
      const activeMarks = getActiveMarks(ed);
      const activeBlockDir = getActiveBlockDir(ed);
      const nextKey = `${activeMarks.join(",")}|${activeBlockDir ?? "null"}`;
      if (nextKey !== lastMetaKeyRef.current) {
        lastMetaKeyRef.current = nextKey;
        cb({ activeMarks, activeBlockDir });
      }
    }, []);

    const closePopover = useCallback(() => {
      setPopoverOpen(false);
      setPopoverItems([]);
      setPopoverIndex(0);
      smartCtxRef.current = null;
    }, []);

    const closeContextMenu = useCallback(() => {
      setContextMenu((prev) => (prev.open ? { ...prev, open: false } : prev));
    }, []);

    const acceptSuggestion = useCallback(
      (value: string) => {
        const editor = editorRef.current;
        const ctx = smartCtxRef.current;
        if (!editor || !ctx) return;
        const needsTrailingSpace = ctx.category === "scene_intro";
        const inserted = needsTrailingSpace ? `${value} ` : value;
        editor.view.dispatch(
          editor.state.tr
            .insertText(inserted, ctx.replaceFrom, ctx.replaceTo)
            .scrollIntoView()
        );
        closePopover();
        editor.commands.focus();
      },
      [closePopover]
    );

    const refreshSmartType = useCallback(
      async (editor: Editor) => {
        const ctx = detectSmartTypeContext(editor);
        if (!ctx) {
          closePopover();
          return;
        }
        smartCtxRef.current = ctx;
        const shouldOpen =
          ctx.prefix.length > 0 ||
          ctx.category === "character" ||
          ctx.category === "scene_intro";
        if (!shouldOpen) {
          closePopover();
          return;
        }
        try {
          const items = await ipc.querySmartType(
            ctx.category,
            ctx.prefix,
            ctx.sceneIdx,
            8
          );
          if (smartCtxRef.current !== ctx) return;
          if (items.length === 0 || (items.length === 1 && items[0] === ctx.prefix)) {
            closePopover();
            return;
          }
          const coords = editor.view.coordsAtPos(editor.state.selection.from);
          const containerRect = mountRef.current?.getBoundingClientRect();
          const viewportWidth = window.innerWidth;
          const viewportHeight = window.innerHeight;
          const popWidth = 240;
          const popHeight = Math.min(260, items.length * 36 + 12);

          let top = coords.bottom + 6;
          if (top + popHeight > viewportHeight - 36) {
            top = Math.max(56, coords.top - popHeight - 6);
          }
          let inlineStart = dir === "rtl" ? viewportWidth - coords.right : coords.left;
          if (inlineStart + popWidth > viewportWidth - 16) {
            inlineStart = Math.max(12, viewportWidth - popWidth - 16);
          }
          if (containerRect && inlineStart < 12) inlineStart = 12;

          setPopoverPos({ top, inlineStart });
          setPopoverItems(items);
          setPopoverIndex(0);
          setPopoverOpen(true);
        } catch {
          closePopover();
        }
      },
      [closePopover, dir]
    );

    useEffect(() => {
      if (!mountRef.current) return;

      const editor = new Editor({
        element: mountRef.current,
        extensions: [
          DocNode,
          TextNode,
          BoldMark,
          ItalicMark,
          UnderlineMark,
          HighlightMark,
          InlineParentheticalMark,
          ScriptBlockNode,
          DualDialogueColumnNode,
          DualDialogueNode,
          UniqueBlockIdExtension,
          HistoryExtension,
          KeymapStateMachineExtension.configure({
            getMode: () => modeRef.current,
            isPopoverOpen: () => popoverOpenRef.current,
          }),
          PersianInputExtension.configure({
            initialShowZwnjDots: showZwnjDots,
            getAutoZwnjEnabled: () => autoZwnjRef.current,
            getNormalizeEnabled: () => normalizeRef.current,
            getAutoInlineParenthetical: () => autoInlineParenRef.current,
            getZwnjLexicon: () => zwnjLexiconRef.current,
          }),
          BlockDirExtension.configure({
            initialMeta: {
              scriptDir: effectiveScriptDir,
              perBlockAutoDir,
            },
          }),
          StudioOverlaysExtension.configure({
            initialMeta: {
              notes,
              revisions,
              highlightedCharacter,
              tags,
              tagCategories,
              locale,
            },
          }),
          RevisionStampExtension.configure({
            getActiveRevisionId: () => activeRevisionIdRef.current,
            isSuppressed: () => suppressUpdateRef.current,
          }),
          FindHighlightExtension,
          PaginatedCanvasExtension.configure({
            initialMeta: { pagination, paginatedMode, locale, runningHeader },
          }),
        ],
        content: blocksToPmDoc(initialBlocks),
        editorProps: {
          attributes: {
            class: "script-prosemirror",
            role: "textbox",
            "aria-multiline": "true",
            "aria-label": MESSAGES[locale].appName,
            spellcheck: "false",
          },
          handleKeyDown(_view, event) {
            if (!popoverOpenRef.current || popoverItemsRef.current.length === 0) {
              return false;
            }
            if (event.key === "ArrowDown") {
              event.preventDefault();
              setPopoverIndex((i) => (i + 1) % popoverItemsRef.current.length);
              return true;
            }
            if (event.key === "ArrowUp") {
              event.preventDefault();
              setPopoverIndex(
                (i) => (i - 1 + popoverItemsRef.current.length) % popoverItemsRef.current.length
              );
              return true;
            }
            if (event.key === "Enter" || event.key === "Tab") {
              event.preventDefault();
              const choice = popoverItemsRef.current[popoverIndexRef.current];
              if (choice) acceptSuggestion(choice);
              return true;
            }
            if (event.key === "Escape") {
              event.preventDefault();
              closePopover();
              return true;
            }
            return false;
          },
        },
        onSelectionUpdate({ editor: ed }) {
          const active = getActiveScriptBlock(ed.state);
          if (active) onActiveKindChangeRef.current(active.kind);
          emitActiveBlock(ed);
          emitSelectionMeta(ed);
          centerCaretForTypewriter(ed);
          if (tagModeActiveRef.current && !ed.state.selection.empty && active) {
            const { $from, $to } = ed.state.selection;
            if ($from.sameParent($to) && $from.parent.type.name === "scriptBlock") {
              const rawSelected = $from.parent.textBetween($from.parentOffset, $to.parentOffset, "", "");
              const trimmed = rawSelected.trim();
              const blockId = typeof active.node.attrs.id === "string" ? active.node.attrs.id : "";
              if (trimmed && blockId) {
                const leadSpaces = rawSelected.length - rawSelected.trimStart().length;
                const prefixUtf16 = $from.parent.textBetween(0, $from.parentOffset + leadSpaces, "", "");
                const startChar = Array.from(prefixUtf16).length;
                const endChar = startChar + Array.from(trimmed).length;
                try {
                  const coords = ed.view.coordsAtPos($from.pos);
                  const popW = 248;
                  const top = Math.max(58, Math.min(coords.bottom + 8, window.innerHeight - 240));
                  const rawInlineStart = dir === "rtl" ? window.innerWidth - coords.right : coords.left;
                  const inlineStart = Math.max(12, Math.min(rawInlineStart, window.innerWidth - popW - 12));
                  setTagSelection({ blockId, phrase: trimmed, startChar, endChar, top, inlineStart });
                } catch {
                  setTagSelection(null);
                }
              } else {
                setTagSelection(null);
              }
            } else {
              setTagSelection(null);
            }
          } else {
            setTagSelection(null);
          }
        },
        onTransaction({ editor: ed }) {
          emitSelectionMeta(ed);
        },
        onUpdate({ editor: ed }) {
          if (suppressUpdateRef.current) return;
          const active = getActiveScriptBlock(ed.state);
          if (active) onActiveKindChangeRef.current(active.kind);
          emitActiveBlock(ed);
          emitSelectionMeta(ed);
          const blocks = pmDocToBlocks(ed.state.doc);
          setIsEmptyCanvas(
            blocks.length <= 1 && (blocks[0]?.text ?? "").trim().length === 0
          );
          onBlocksChangeRef.current(blocks);
          void refreshSmartType(ed);
          centerCaretForTypewriter(ed);
        },
      });

      editorRef.current = editor;
      const active = getActiveScriptBlock(editor.state);
      if (active) onActiveKindChangeRef.current(active.kind);
      emitActiveBlock(editor);
      emitSelectionMeta(editor);

      return () => {
        editor.destroy();
        editorRef.current = null;
      };
      // Mount once; external updates flow through docVersion / plugin meta transactions.
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // Replace editor content when docVersion increments (Open/New/Restore/Hygiene/Reorder/Alternates)
    useEffect(() => {
      const editor = editorRef.current;
      if (!editor || docVersion === lastLoadedVersionRef.current) return;
      lastLoadedVersionRef.current = docVersion;

      const wasFocused = editor.isFocused;
      const prevActive = getActiveScriptBlock(editor.state);
      const prevBlockId = prevActive ? String(prevActive.node.attrs.id ?? "") : null;
      const prevOffset = prevActive ? editor.state.selection.$from.parentOffset : 0;

      suppressUpdateRef.current = true;
      editor.commands.setContent(blocksToPmDoc(initialBlocks), false);
      if (prevBlockId) {
        let restoredPos: number | null = null;
        editor.state.doc.descendants((node, pos) => {
          if (restoredPos !== null) return false;
          if (node.type.name === "scriptBlock" && String(node.attrs.id ?? "") === prevBlockId) {
            const clampedOffset = Math.min(prevOffset, node.content.size);
            restoredPos = pos + 1 + clampedOffset;
            return false;
          }
          return true;
        });
        if (restoredPos !== null) {
          try {
            const tr = editor.state.tr
              .setSelection(TextSelection.create(editor.state.doc, restoredPos))
              .setMeta("addToHistory", false);
            editor.view.dispatch(tr);
            if (wasFocused) {
              editor.view.focus();
            }
          } catch {
            // Keep default selection if position cannot be restored
          }
        }
      }
      suppressUpdateRef.current = false;
      setIsEmptyCanvas(
        initialBlocks.length <= 1 && (initialBlocks[0]?.text ?? "").trim().length === 0
      );
      closePopover();
      closeContextMenu();
      emitActiveBlock(editor);
      emitSelectionMeta(editor);
    }, [docVersion, initialBlocks, closePopover, closeContextMenu, emitActiveBlock, emitSelectionMeta]);

    // Update ZWNJ dot overlay visibility
    useEffect(() => {
      const editor = editorRef.current;
      if (!editor) return;
      editor.view.dispatch(
        editor.state.tr
          .setMeta(zwnjVisualPluginKey, showZwnjDots)
          .setMeta("addToHistory", false)
      );
    }, [showZwnjDots]);

    // Update Per-Block Direction decorations when scriptDir or template auto-dir changes
    useEffect(() => {
      const editor = editorRef.current;
      if (!editor) return;
      editor.view.dispatch(
        editor.state.tr
          .setMeta(blockDirPluginKey, {
            scriptDir: effectiveScriptDir,
            perBlockAutoDir,
          } satisfies BlockDirMeta)
          .setMeta("addToHistory", false)
      );
    }, [effectiveScriptDir, perBlockAutoDir]);

    // Update Pagination & Continue Markers overlay
    useEffect(() => {
      const editor = editorRef.current;
      if (!editor) return;
      editor.view.dispatch(
        editor.state.tr
          .setMeta(paginationPluginKey, {
            pagination,
            paginatedMode,
            locale,
            runningHeader,
          })
          .setMeta("addToHistory", false)
      );
    }, [pagination, paginatedMode, locale, runningHeader]);

    // Update Studio Overlays (revision change bars, note badges, character highlight, tags, alternates)
    useEffect(() => {
      const editor = editorRef.current;
      if (!editor) return;
      editor.view.dispatch(
        editor.state.tr
          .setMeta(studioOverlaysPluginKey, {
            notes,
            revisions,
            highlightedCharacter,
            tags,
            tagCategories,
            locale,
          } satisfies StudioOverlaysMeta)
          .setMeta("addToHistory", false)
      );
    }, [notes, revisions, highlightedCharacter, tags, tagCategories, locale]);

    useEffect(() => {
      if (!tagModeActive) setTagSelection(null);
    }, [tagModeActive]);

    // Close context menu on click-outside or Escape
    useEffect(() => {
      if (!contextMenu.open) return;
      const onPointerDown = (e: PointerEvent) => {
        const target = e.target as HTMLElement | null;
        if (!target?.closest("[data-editor-context-menu='true']")) {
          closeContextMenu();
        }
      };
      const onKeyDown = (e: KeyboardEvent) => {
        if (e.key === "Escape") {
          e.preventDefault();
          closeContextMenu();
          editorRef.current?.commands.focus();
        }
      };
      window.addEventListener("pointerdown", onPointerDown);
      window.addEventListener("keydown", onKeyDown);
      return () => {
        window.removeEventListener("pointerdown", onPointerDown);
        window.removeEventListener("keydown", onKeyDown);
      };
    }, [contextMenu.open, closeContextMenu]);

    useImperativeHandle(
      ref,
      () => ({
        focusBlockById(blockId: string) {
          const editor = editorRef.current;
          if (!editor) return;
          let targetPos: number | null = null;
          editor.state.doc.descendants((node, pos) => {
            if (targetPos !== null) return false;
            if (
              (node.type.name === "scriptBlock" || node.type.name === "dualDialogue") &&
              node.attrs.id === blockId
            ) {
              targetPos = pos + 1;
              return false;
            }
            return true;
          });
          if (targetPos !== null) {
            const safe = Math.min(targetPos, editor.state.doc.content.size);
            const tr = editor.state.tr.setSelection(
              TextSelection.near(editor.state.doc.resolve(safe))
            );
            editor.view.dispatch(tr.scrollIntoView());
            editor.commands.focus();
            const dom = editor.view.nodeDOM(Math.max(0, safe - 1)) as HTMLElement | null;
            dom?.scrollIntoView?.({ block: "center" });
          }
        },
        setActiveElementKind(kind: ElementKind) {
          const editor = editorRef.current;
          if (!editor) return;
          setBlockKind(editor, kind);
          onActiveKindChangeRef.current(kind);
          editor.commands.focus();
        },
        replaceBlocks(blocks: ScriptBlock[]) {
          const editor = editorRef.current;
          if (!editor) return;
          suppressUpdateRef.current = true;
          editor.commands.setContent(blocksToPmDoc(blocks), false);
          suppressUpdateRef.current = false;
          emitSelectionMeta(editor);
        },
        focus() {
          editorRef.current?.commands.focus();
        },
        toggleMark(mark: InlineMark) {
          const editor = editorRef.current;
          if (!editor) return;
          toggleInlineMark(editor, mark);
          editor.commands.focus();
        },
        setBlockDir(blockDir: BlockDirection) {
          const editor = editorRef.current;
          if (!editor) return;
          setBlockDirection(editor, blockDir);
          editor.commands.focus();
        },
        toggleDualDialogue() {
          const editor = editorRef.current;
          if (!editor) return;
          toggleDualDialogue(editor);
          editor.commands.focus();
        },
        insertBlockAfter(kind: ElementKind, text = "") {
          const editor = editorRef.current;
          if (!editor) return;
          const { state } = editor;
          const blockType = state.schema.nodes.scriptBlock;
          if (!blockType) return;
          const active = getActiveScriptBlock(state);
          const insertPos = active ? active.end : state.doc.content.size;
          const content = text ? state.schema.text(text) : undefined;
          const newBlock = blockType.create(
            {
              id: generateId("blk"),
              kind: kind === "dual_dialogue" ? "dialogue" : kind,
              sceneNumber: null,
              synopsis: null,
              colorTag: null,
              dir: null,
            },
            content
          );
          const tr = state.tr.insert(insertPos, newBlock);
          const cursorPos = Math.min(insertPos + 1 + text.length, tr.doc.content.size);
          tr.setSelection(TextSelection.create(tr.doc, cursorPos));
          editor.view.dispatch(tr.scrollIntoView());
          editor.commands.focus();
        },
        undo() {
          const editor = editorRef.current;
          if (!editor) return;
          pmUndo(editor.state, editor.view.dispatch);
          editor.commands.focus();
        },
        redo() {
          const editor = editorRef.current;
          if (!editor) return;
          pmRedo(editor.state, editor.view.dispatch);
          editor.commands.focus();
        },
        selectAll() {
          const editor = editorRef.current;
          if (!editor) return;
          pmSelectAll(editor.state, editor.view.dispatch);
          editor.commands.focus();
        },
        findAll(query: string) {
          const editor = editorRef.current;
          if (!editor) return 0;
          lastFindQueryRef.current = query;
          const matches = findMatchesInDoc(editor.state.doc, query);
          if (matches.length === 0) {
            findIndexRef.current = 0;
            editor.view.dispatch(
              editor.state.tr
                .setMeta(findHighlightPluginKey, { matches: [], activeIndex: -1 })
                .setMeta("addToHistory", false)
            );
            return 0;
          }
          findIndexRef.current = 0;
          const first = matches[0];
          const tr = editor.state.tr
            .setMeta(findHighlightPluginKey, { matches, activeIndex: 0 })
            .setSelection(TextSelection.create(editor.state.doc, first.from, first.to))
            .setMeta("addToHistory", false)
            .scrollIntoView();
          editor.view.dispatch(tr);
          return matches.length;
        },
        findStep(query: string, delta: 1 | -1) {
          const editor = editorRef.current;
          if (!editor) return { current: 0, total: 0 };
          const matches = findMatchesInDoc(editor.state.doc, query);
          if (matches.length === 0) {
            lastFindQueryRef.current = query;
            findIndexRef.current = 0;
            editor.view.dispatch(
              editor.state.tr
                .setMeta(findHighlightPluginKey, { matches: [], activeIndex: -1 })
                .setMeta("addToHistory", false)
            );
            return { current: 0, total: 0 };
          }
          let nextIdx: number;
          if (query !== lastFindQueryRef.current) {
            lastFindQueryRef.current = query;
            nextIdx = delta > 0 ? 0 : matches.length - 1;
          } else {
            nextIdx = (findIndexRef.current + delta + matches.length) % matches.length;
          }
          findIndexRef.current = nextIdx;
          const target = matches[nextIdx];
          const tr = editor.state.tr
            .setMeta(findHighlightPluginKey, { matches, activeIndex: nextIdx })
            .setSelection(TextSelection.create(editor.state.doc, target.from, target.to))
            .setMeta("addToHistory", false)
            .scrollIntoView();
          editor.view.dispatch(tr);
          return { current: nextIdx + 1, total: matches.length };
        },
        replaceCurrent(query: string, replacement: string) {
          const editor = editorRef.current;
          if (!editor) return { current: 0, total: 0 };
          const matches = findMatchesInDoc(editor.state.doc, query);
          if (matches.length === 0) {
            editor.view.dispatch(
              editor.state.tr
                .setMeta(findHighlightPluginKey, { matches: [], activeIndex: -1 })
                .setMeta("addToHistory", false)
            );
            return { current: 0, total: 0 };
          }
          const { from, to } = editor.state.selection;
          let targetIdx = matches.findIndex((m) => m.from === from && m.to === to);
          if (targetIdx === -1) {
            targetIdx = Math.min(Math.max(0, findIndexRef.current), matches.length - 1);
          }
          const target = matches[targetIdx];
          editor.view.dispatch(
            editor.state.tr.insertText(replacement, target.from, target.to).scrollIntoView()
          );

          const nextMatches = findMatchesInDoc(editor.state.doc, query);
          if (nextMatches.length === 0) {
            findIndexRef.current = 0;
            editor.view.dispatch(
              editor.state.tr
                .setMeta(findHighlightPluginKey, { matches: [], activeIndex: -1 })
                .setMeta("addToHistory", false)
            );
            return { current: 0, total: 0 };
          }
          const nextIdx = targetIdx % nextMatches.length;
          findIndexRef.current = nextIdx;
          const nextRange = nextMatches[nextIdx];
          editor.view.dispatch(
            editor.state.tr
              .setMeta(findHighlightPluginKey, { matches: nextMatches, activeIndex: nextIdx })
              .setSelection(
                TextSelection.create(editor.state.doc, nextRange.from, nextRange.to)
              )
              .setMeta("addToHistory", false)
              .scrollIntoView()
          );
          return { current: nextIdx + 1, total: nextMatches.length };
        },
        replaceAll(query: string, replacement: string) {
          const editor = editorRef.current;
          if (!editor) return 0;
          const matches = findMatchesInDoc(editor.state.doc, query);
          if (matches.length === 0) return 0;
          const tr = editor.state.tr;
          for (let i = matches.length - 1; i >= 0; i -= 1) {
            const m = matches[i];
            tr.insertText(replacement, m.from, m.to);
          }
          tr.setMeta(findHighlightPluginKey, { matches: [], activeIndex: -1 });
          editor.view.dispatch(tr.scrollIntoView());
          findIndexRef.current = 0;
          return matches.length;
        },
        getTextStats() {
          const editor = editorRef.current;
          if (!editor) return { characters: 0, words: 0 };
          let characters = 0;
          let words = 0;
          editor.state.doc.descendants((node) => {
            if (node.type.name === "scriptBlock") {
              const text = node.textContent;
              characters += text.length;
              const trimmed = text.trim();
              if (trimmed.length > 0) {
                words += trimmed.split(/\s+/).length;
              }
              return false;
            }
            return true;
          });
          return { characters, words };
        },
      }),
      [emitSelectionMeta]
    );

    const handleEditorContextMenu = useCallback(
      (e: ReactMouseEvent<HTMLDivElement>) => {
        const editor = editorRef.current;
        if (!editor) return;
        const target = e.target as HTMLElement | null;
        if (!target?.closest(".script-prosemirror")) return;
        e.preventDefault();

        const active = getActiveScriptBlock(editor.state);
        const menuWidth = 236;
        const menuHeight = 460;
        const top = Math.max(8, Math.min(e.clientY, window.innerHeight - menuHeight - 8));
        const rawInlineStart = dir === "rtl" ? window.innerWidth - e.clientX : e.clientX;
        const inlineStart = Math.max(
          8,
          Math.min(rawInlineStart, window.innerWidth - menuWidth - 8)
        );

        const blockId =
          active && typeof active.node.attrs.id === "string" ? active.node.attrs.id : null;
        const altCount =
          active && Array.isArray(active.node.attrs.alternates)
            ? active.node.attrs.alternates.length
            : 1;
        const hasBookmark = Boolean(
          active &&
            typeof active.node.attrs.bookmarkLabel === "string" &&
            active.node.attrs.bookmarkLabel.trim()
        );
        const cheatLevel =
          active && typeof active.node.attrs.cheatLevel === "number"
            ? active.node.attrs.cheatLevel
            : 0;

        setContextMenu({
          open: true,
          top,
          inlineStart,
          activeKind: active?.kind ?? "action",
          activeMarks: getActiveMarks(editor),
          activeBlockDir: getActiveBlockDir(editor),
          hasSelection: !editor.state.selection.empty,
          blockId,
          altCount,
          hasBookmark,
          cheatLevel,
        });
      },
      [dir]
    );

    const handleMountClick = useCallback(
      (e: ReactMouseEvent<HTMLDivElement>) => {
        const target = e.target as HTMLElement | null;
        const btn = target?.closest<HTMLButtonElement>("button[data-alt-action]");
        if (!btn) return;
        e.preventDefault();
        e.stopPropagation();
        const blockId = btn.dataset.altBlockId;
        const action = btn.dataset.altAction;
        if (!blockId || !action) return;
        if (action === "prev") onCycleAlternate?.(blockId, -1);
        else if (action === "next") onCycleAlternate?.(blockId, 1);
        else if (action === "add") onStoreAlternate?.(blockId);
        else if (action === "delete") onRemoveAlternate?.(blockId);
      },
      [onCycleAlternate, onRemoveAlternate, onStoreAlternate]
    );

    const runContextAction = useCallback(
      (fn: (ed: Editor) => void) => {
        const editor = editorRef.current;
        closeContextMenu();
        if (!editor) return;
        fn(editor);
        editor.commands.focus();
      },
      [closeContextMenu]
    );

    const handleClipboardAction = useCallback(
      (action: "cut" | "copy" | "paste") => {
        const editor = editorRef.current;
        closeContextMenu();
        if (!editor) return;
        editor.commands.focus();
        const { state } = editor;
        const { from, to, empty } = state.selection;
        const selectedText = empty ? "" : state.doc.textBetween(from, to, "\n", "");

        if (action === "copy") {
          if (!selectedText) return;
          const ok = document.execCommand("copy");
          if (!ok) {
            void navigator.clipboard?.writeText?.(selectedText).catch(() => {});
          }
          return;
        }

        if (action === "cut") {
          if (!selectedText) return;
          const ok = document.execCommand("cut");
          if (!ok) {
            void navigator.clipboard?.writeText?.(selectedText).catch(() => {});
            editor.view.dispatch(state.tr.deleteSelection().scrollIntoView());
          }
          return;
        }

        if (navigator.clipboard?.readText) {
          void navigator.clipboard
            .readText()
            .then((txt) => {
              if (!txt) return;
              const current = editor.state;
              editor.view.dispatch(
                current.tr
                  .insertText(txt, current.selection.from, current.selection.to)
                  .scrollIntoView()
              );
            })
            .catch(() => {
              document.execCommand("paste");
            });
        } else {
          document.execCommand("paste");
        }
      },
      [closeContextMenu]
    );

    const t = MESSAGES[locale];
    const cm = CONTEXT_MENU_LABELS[locale];

    const sheetStyle = useMemo(() => {
      const baseVars: Record<string, string> = template
        ? buildTemplateCssVars(template, preset)
        : {
            "--preset-page-width": `${preset.page_width_mm}mm`,
            "--preset-page-min-height": `${preset.page_height_mm}mm`,
            "--preset-margin-top": `${preset.margin_top_mm}mm`,
            "--preset-margin-bottom": `${preset.margin_bottom_mm}mm`,
            "--preset-margin-start": `${preset.margin_inline_start_mm}mm`,
            "--preset-margin-end": `${preset.margin_inline_end_mm}mm`,
            "--preset-char-start": `${preset.character.inset_start_mm}mm`,
            "--preset-char-end": `${preset.character.inset_end_mm}mm`,
            "--preset-char-width": `${preset.character.width_mm}mm`,
            "--preset-paren-start": `${preset.parenthetical.inset_start_mm}mm`,
            "--preset-paren-end": `${preset.parenthetical.inset_end_mm}mm`,
            "--preset-paren-width": `${preset.parenthetical.width_mm}mm`,
            "--preset-dial-start": `${preset.dialogue.inset_start_mm}mm`,
            "--preset-dial-end": `${preset.dialogue.inset_end_mm}mm`,
            "--preset-dial-width": `${preset.dialogue.width_mm}mm`,
            "--preset-stage-start": `${preset.stage_direction.inset_start_mm}mm`,
            "--preset-stage-end": `${preset.stage_direction.inset_end_mm}mm`,
            "--preset-speaker-col": `${preset.speaker_column_mm ?? 34}mm`,
            "--preset-speaker-gutter": `${preset.speaker_gutter_mm ?? 4}mm`,
          };
      baseVars["--canvas-zoom"] = String(zoomPercent / 100);
      if (zoomPercent !== 100) {
        baseVars.zoom = `${zoomPercent}%`;
      }
      return baseVars as CSSProperties;
    }, [preset, template, zoomPercent]);

    return (
      <div
        ref={scrollerRef}
        className={
          [
            "canvas-scroller",
            paginatedMode ? "canvas-scroller--paginated" : "canvas-scroller--focus",
            typewriterScroll ? "canvas-scroller--typewriter" : "",
            highlightedCharacter ? "canvas-scroller--char-filter" : "",
          ]
            .filter(Boolean)
            .join(" ")
        }
        dir={effectiveScriptDir}
        lang={effectiveScriptDir === "rtl" ? "fa" : "en"}
      >
        <div
          className="script-sheet"
          data-tour="script-canvas"
          dir={effectiveScriptDir}
          data-layout-style={preset.style}
          data-font-preset={fontPreset}
          data-view={paginatedMode ? "paginated" : "focus"}
          data-paper={template?.paper_size ?? preset.paper_size}
          data-dialogue-layout={template?.dialogue_layout}
          data-speaker-suffix={template?.speaker_suffix}
          data-per-block-auto-dir={template ? String(template.per_block_auto_dir) : undefined}
          style={sheetStyle}
        >
          {paginatedMode && (
            <div className="sheet-header sheet-running-header" aria-hidden="true">
              <div className="sheet-running-header__lead">
                <span className="sheet-running-header__title">
                  {runningHeader.title.trim() ||
                    (locale === "fa" ? "بدون عنوان" : "Untitled")}
                </span>
                {runningHeader.draftDate?.trim() && (
                  <span className="sheet-running-header__date">
                    {runningHeader.draftDate.trim()}
                  </span>
                )}
              </div>
              <div className="sheet-running-header__meta">
                {runningHeader.revisionName && runningHeader.revisionColor && (
                  <span
                    className="revision-header-pill"
                    data-revision-color={runningHeader.revisionColor}
                  >
                    {runningHeader.revisionName}
                  </span>
                )}
                <span className="sheet-running-header__page">
                  {locale === "fa"
                    ? `صفحه ${toPersianDigits("1")} از ${formatNumber(pagination.total_pages, locale)}`
                    : `Page 1 of ${pagination.total_pages}`}
                </span>
              </div>
            </div>
          )}

          {isEmptyCanvas && (
            <div className="empty-canvas-hint" aria-live="polite">
              <span>{t.emptyCanvasHint}</span>{" "}
              <span dir="ltr" className="kbd-hint">
                Enter / Tab / Shift+Space
              </span>
            </div>
          )}

          <div
            ref={mountRef}
            className="script-editor-mount"
            data-tag-mode={tagModeActive ? "true" : "false"}
            onContextMenu={handleEditorContextMenu}
            onClick={handleMountClick}
          />
        </div>

        {tagModeActive && tagSelection && tagCategories.length > 0 && (
          <div
            className="tag-selection-popover"
            role="dialog"
            aria-label={locale === "fa" ? "برچسب‌گذاری تولید" : "Production Tagging"}
            dir={dir}
            style={{
              position: "fixed",
              insetBlockStart: `${tagSelection.top}px`,
              insetInlineStart: `${tagSelection.inlineStart}px`,
              zIndex: 1010,
            }}
          >
            <div className="tag-popover-header">
              <span className="tag-popover-phrase">«{tagSelection.phrase.slice(0, 28)}»</span>
              <label className="tag-popover-all-toggle">
                <input
                  type="checkbox"
                  checked={tagAllMode}
                  onChange={(e) => setTagAllMode(e.target.checked)}
                />
                <span>{locale === "fa" ? "همه تکرارها" : "Tag All"}</span>
              </label>
            </div>
            <div className="tag-popover-grid">
              {tagCategories.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  className="tag-popover-btn"
                  data-tag-color={cat.color}
                  onClick={() => {
                    if (tagAllMode) {
                      onTagAllOccurrences?.(cat.id, tagSelection.phrase);
                    } else {
                      onAddTag?.({
                        block_id: tagSelection.blockId,
                        category_id: cat.id,
                        label: tagSelection.phrase,
                        start_char: tagSelection.startChar,
                        end_char: tagSelection.endChar,
                      });
                    }
                    setTagSelection(null);
                  }}
                >
                  <span className="tag-color-dot" data-tag-color={cat.color} aria-hidden="true" />
                  <span>{locale === "fa" ? cat.name_fa : cat.name_en}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        <SmartTypePopover
          open={popoverOpen}
          items={popoverItems}
          activeIndex={popoverIndex}
          position={popoverPos}
          dir={dir}
          locale={locale}
          onSelect={acceptSuggestion}
          onHover={setPopoverIndex}
          onClose={closePopover}
        />

        {contextMenu.open && (
          <ul
            role="menu"
            aria-label={cm.menuLabel}
            data-editor-context-menu="true"
            className="context-menu"
            dir={dir}
            style={{
              position: "fixed",
              insetBlockStart: `${contextMenu.top}px`,
              insetInlineStart: `${contextMenu.inlineStart}px`,
              zIndex: 1000,
              minInlineSize: "224px",
              maxBlockSize: "calc(100vh - 16px)",
              overflowY: "auto",
              margin: 0,
              padding: "var(--space-1)",
              listStyle: "none",
              backgroundColor: "var(--color-surface-overlay)",
              border: "1px solid var(--color-border-subtle)",
              borderRadius: "var(--radius-2)",
              boxShadow: "0 8px 24px oklch(0 0 0 / 0.28)",
            }}
          >
            {CONTEXT_ELEMENT_KINDS.map((kind) => (
              <li key={kind} role="none">
                <button
                  type="button"
                  role="menuitemradio"
                  aria-checked={contextMenu.activeKind === kind}
                  className={
                    contextMenu.activeKind === kind
                      ? "dropdown-item dropdown-item--selected"
                      : "dropdown-item"
                  }
                  onClick={() =>
                    runContextAction((ed) => {
                      setBlockKind(ed, kind);
                      onActiveKindChangeRef.current(kind);
                    })
                  }
                >
                  <span>{cm[kind]}</span>
                </button>
              </li>
            ))}

            <li role="separator" className="context-menu-separator" />

            {CONTEXT_MARK_ITEMS.map(({ mark, key }) => {
              const active = contextMenu.activeMarks.includes(mark);
              return (
                <li key={mark} role="none">
                  <button
                    type="button"
                    role="menuitemcheckbox"
                    aria-checked={active}
                    className={active ? "dropdown-item dropdown-item--selected" : "dropdown-item"}
                    onClick={() => runContextAction((ed) => toggleInlineMark(ed, mark))}
                  >
                    <span>{cm[key]}</span>
                  </button>
                </li>
              );
            })}

            <li role="separator" className="context-menu-separator" />

            <li role="none">
              <button
                type="button"
                role="menuitem"
                className="dropdown-item"
                onClick={() => runContextAction((ed) => toggleDualDialogue(ed))}
              >
                <span>{cm.dual_dialogue}</span>
              </button>
            </li>

            {onRequestAddNote && (
              <li role="none">
                <button
                  type="button"
                  role="menuitem"
                  className="dropdown-item"
                  onClick={() => {
                    const id = contextMenu.blockId;
                    closeContextMenu();
                    if (id) onRequestAddNote(id);
                  }}
                >
                  <span>{locale === "fa" ? "افزودن یادداشت روی این پاراگراف" : "Add Note on Block"}</span>
                </button>
              </li>
            )}

            {(onStoreAlternate || onToggleBookmark || onSetBlockCheat) && (
              <li role="separator" className="context-menu-separator" />
            )}

            {onStoreAlternate && contextMenu.blockId && (
              <>
                <li role="none">
                  <button
                    type="button"
                    role="menuitem"
                    className="dropdown-item"
                    onClick={() => {
                      const id = contextMenu.blockId!;
                      closeContextMenu();
                      onStoreAlternate(id);
                    }}
                  >
                    <span>
                      {locale === "fa"
                        ? "افزودن متن جایگزین"
                        : "Store Alternate Take"}
                    </span>
                  </button>
                </li>
                {contextMenu.altCount > 1 && onCycleAlternate && (
                  <li role="none">
                    <button
                      type="button"
                      role="menuitem"
                      className="dropdown-item"
                      onClick={() => {
                        const id = contextMenu.blockId!;
                        closeContextMenu();
                        onCycleAlternate(id, 1);
                      }}
                    >
                      <span>
                        {locale === "fa" ? "متن جایگزین بعدی" : "Cycle Next Alternate"}
                      </span>
                    </button>
                  </li>
                )}
                {contextMenu.altCount > 1 && onRemoveAlternate && (
                  <li role="none">
                    <button
                      type="button"
                      role="menuitem"
                      className="dropdown-item"
                      onClick={() => {
                        const id = contextMenu.blockId!;
                        closeContextMenu();
                        onRemoveAlternate(id);
                      }}
                    >
                      <span>
                        {locale === "fa" ? "حذف برداشت فعلی" : "Delete Current Take"}
                      </span>
                    </button>
                  </li>
                )}
              </>
            )}

            {onToggleBookmark && contextMenu.blockId && (
              <li role="none">
                <button
                  type="button"
                  role="menuitem"
                  className="dropdown-item"
                  onClick={() => {
                    const id = contextMenu.blockId!;
                    closeContextMenu();
                    onToggleBookmark(id);
                  }}
                >
                  <span>
                    {contextMenu.hasBookmark
                      ? locale === "fa"
                        ? "حذف نشانک این پاراگراف"
                        : "Remove Bookmark"
                      : locale === "fa"
                      ? "نشانک‌گذاری این پاراگراف"
                      : "Bookmark Block"}
                  </span>
                </button>
              </li>
            )}

            {onSetBlockCheat && contextMenu.blockId && (
              <>
                <li role="none">
                  <button
                    type="button"
                    role="menuitem"
                    className="dropdown-item"
                    disabled={contextMenu.cheatLevel <= -2}
                    onClick={() => {
                      const id = contextMenu.blockId!;
                      closeContextMenu();
                      onSetBlockCheat(id, -1);
                    }}
                  >
                    <span>
                      {locale === "fa"
                        ? "فشرده‌کردن فاصله خط"
                        : "Tighten Block Spacing (-)"}
                    </span>
                  </button>
                </li>
                <li role="none">
                  <button
                    type="button"
                    role="menuitem"
                    className="dropdown-item"
                    disabled={contextMenu.cheatLevel >= 2}
                    onClick={() => {
                      const id = contextMenu.blockId!;
                      closeContextMenu();
                      onSetBlockCheat(id, 1);
                    }}
                  >
                    <span>
                      {locale === "fa"
                        ? "بازکردن فاصله خط"
                        : "Loosen Block Spacing (+)"}
                    </span>
                  </button>
                </li>
                {contextMenu.cheatLevel !== 0 && (
                  <li role="none">
                    <button
                      type="button"
                      role="menuitem"
                      className="dropdown-item"
                      onClick={() => {
                        const id = contextMenu.blockId!;
                        closeContextMenu();
                        onSetBlockCheat(id, 0);
                      }}
                    >
                      <span>
                        {locale === "fa" ? "بازنشانی فاصله خط" : "Reset Block Spacing"}
                      </span>
                    </button>
                  </li>
                )}
              </>
            )}

            <li role="separator" className="context-menu-separator" />

            {(
              [
                ["auto", cm.dirAuto],
                ["rtl", cm.dirRtl],
                ["ltr", cm.dirLtr],
              ] as const
            ).map(([dirVal, label]) => {
              const active =
                contextMenu.activeBlockDir === dirVal ||
                (dirVal === "auto" && contextMenu.activeBlockDir === null);
              return (
                <li key={dirVal} role="none">
                  <button
                    type="button"
                    role="menuitemradio"
                    aria-checked={active}
                    className={active ? "dropdown-item dropdown-item--selected" : "dropdown-item"}
                    onClick={() => runContextAction((ed) => setBlockDirection(ed, dirVal))}
                  >
                    <span>{label}</span>
                  </button>
                </li>
              );
            })}

            <li role="separator" className="context-menu-separator" />

            <li role="none">
              <button
                type="button"
                role="menuitem"
                className="dropdown-item"
                disabled={!contextMenu.hasSelection}
                onClick={() => handleClipboardAction("cut")}
              >
                <span>{cm.cut}</span>
              </button>
            </li>
            <li role="none">
              <button
                type="button"
                role="menuitem"
                className="dropdown-item"
                disabled={!contextMenu.hasSelection}
                onClick={() => handleClipboardAction("copy")}
              >
                <span>{cm.copy}</span>
              </button>
            </li>
            <li role="none">
              <button
                type="button"
                role="menuitem"
                className="dropdown-item"
                onClick={() => handleClipboardAction("paste")}
              >
                <span>{cm.paste}</span>
              </button>
            </li>
          </ul>
        )}
      </div>
    );
  }
);
