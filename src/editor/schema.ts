import { Extension, Mark, Node, mergeAttributes } from "@tiptap/core";
import { history, redo, undo } from "@tiptap/pm/history";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import type { Node as PmNode } from "@tiptap/pm/model";
import { generateId } from "../ipc/persianLocal";
import type { BlockDirection, ElementKind, InlineMark, ScriptBlock, TextSpan } from "../ipc/types";

export const VALID_ELEMENT_KINDS: readonly ElementKind[] = [
  "act_heading",
  "scene_heading",
  "action",
  "character",
  "parenthetical",
  "dialogue",
  "dual_dialogue",
  "stage_direction",
  "transition",
  "shot",
  "ghost_beat",
];

function isElementKind(value: unknown): value is ElementKind {
  return typeof value === "string" && (VALID_ELEMENT_KINDS as readonly string[]).includes(value);
}

export const DocNode = Node.create({
  name: "doc",
  topNode: true,
  content: "(scriptBlock | dualDialogue)+",
});

export const TextNode = Node.create({
  name: "text",
  group: "inline",
});

export const BoldMark = Mark.create({
  name: "bold",
  parseHTML() {
    return [{ tag: "strong" }, { tag: "b" }];
  },
  renderHTML() {
    return ["strong", 0];
  },
});

export const ItalicMark = Mark.create({
  name: "italic",
  parseHTML() {
    return [{ tag: "em" }, { tag: "i" }];
  },
  renderHTML() {
    return ["em", 0];
  },
});

export const UnderlineMark = Mark.create({
  name: "underline",
  parseHTML() {
    return [{ tag: "u" }];
  },
  renderHTML() {
    return ["u", 0];
  },
});

export const HighlightMark = Mark.create({
  name: "highlight",
  parseHTML() {
    return [{ tag: "mark" }];
  },
  renderHTML() {
    return ["mark", { class: "script-highlight" }, 0];
  },
});

export const InlineParentheticalMark = Mark.create({
  name: "inlineParenthetical",
  parseHTML() {
    return [{ tag: "span.inline-parenthetical" }];
  },
  renderHTML() {
    return ["span", { class: "inline-parenthetical" }, 0];
  },
});

export const ScriptBlockNode = Node.create({
  name: "scriptBlock",
  group: "block",
  content: "inline*",
  defining: true,
  addAttributes() {
    return {
      id: {
        default: "",
        parseHTML: (el) => el.getAttribute("data-block-id") || "",
        renderHTML: (attrs) => ({ "data-block-id": attrs.id || "" }),
      },
      kind: {
        default: "action" as ElementKind,
        parseHTML: (el) => {
          const raw = el.getAttribute("data-kind");
          return isElementKind(raw) ? raw : "action";
        },
        renderHTML: (attrs) => ({ "data-kind": attrs.kind }),
      },
      sceneNumber: {
        default: null as string | null,
        parseHTML: (el) => el.getAttribute("data-scene-number") || null,
        renderHTML: (attrs) =>
          attrs.sceneNumber ? { "data-scene-number": attrs.sceneNumber } : {},
      },
      synopsis: {
        default: null as string | null,
        parseHTML: () => null,
        renderHTML: () => ({}),
      },
      colorTag: {
        default: null as string | null,
        parseHTML: (el) => el.getAttribute("data-color-tag") || null,
        renderHTML: (attrs) =>
          attrs.colorTag ? { "data-color-tag": attrs.colorTag } : {},
      },
      dir: {
        default: null as BlockDirection | null,
        parseHTML: (el) => {
          const raw = el.getAttribute("data-dir-mode");
          return raw === "auto" || raw === "rtl" || raw === "ltr" ? raw : null;
        },
        renderHTML: (attrs) =>
          attrs.dir ? { "data-dir-mode": attrs.dir } : {},
      },
      omitted: {
        default: false,
        parseHTML: (el) => el.getAttribute("data-omitted") === "true",
        renderHTML: (attrs) => (attrs.omitted ? { "data-omitted": "true" } : {}),
      },
      revisionId: {
        default: null as string | null,
        parseHTML: (el) => el.getAttribute("data-revision-id") || null,
        renderHTML: (attrs) =>
          attrs.revisionId ? { "data-revision-id": attrs.revisionId } : {},
      },
      alternates: {
        default: null as string[] | null,
        parseHTML: () => null,
        renderHTML: (attrs) =>
          Array.isArray(attrs.alternates) && attrs.alternates.length > 1
            ? { "data-alt-count": String(attrs.alternates.length) }
            : {},
      },
      activeAlternateIndex: {
        default: null as number | null,
        parseHTML: () => null,
        renderHTML: (attrs) =>
          typeof attrs.activeAlternateIndex === "number" &&
          Array.isArray(attrs.alternates) &&
          attrs.alternates.length > 1
            ? { "data-alt-index": String(attrs.activeAlternateIndex) }
            : {},
      },
      cheatLevel: {
        default: 0,
        parseHTML: (el) => Number(el.getAttribute("data-cheat-level") || 0) || 0,
        renderHTML: (attrs) =>
          typeof attrs.cheatLevel === "number" && attrs.cheatLevel !== 0
            ? { "data-cheat-level": String(attrs.cheatLevel) }
            : {},
      },
      bookmarkLabel: {
        default: null as string | null,
        parseHTML: (el) => el.getAttribute("data-bookmark") || null,
        renderHTML: (attrs) =>
          attrs.bookmarkLabel ? { "data-bookmark": attrs.bookmarkLabel } : {},
      },
    };
  },
  parseHTML() {
    return [{ tag: 'div[data-script-block="true"]' }];
  },
  renderHTML({ HTMLAttributes }) {
    const kind = isElementKind(HTMLAttributes["data-kind"])
      ? HTMLAttributes["data-kind"]
      : "action";
    return [
      "div",
      mergeAttributes(HTMLAttributes, {
        "data-script-block": "true",
        class: `script-block script-block--${kind}`,
      }),
      0,
    ];
  },
});

export const DualDialogueColumnNode = Node.create({
  name: "dualDialogueColumn",
  content: "scriptBlock+",
  isolating: true,
  addAttributes() {
    return {
      column: {
        default: "start",
        parseHTML: (el) => (el.getAttribute("data-column") === "end" ? "end" : "start"),
        renderHTML: (attrs) => ({ "data-column": attrs.column }),
      },
    };
  },
  parseHTML() {
    return [{ tag: 'div[data-dual-column]' }];
  },
  renderHTML({ HTMLAttributes }) {
    return [
      "div",
      mergeAttributes(HTMLAttributes, {
        "data-dual-column": HTMLAttributes["data-column"] || "start",
        class: "dual-dialogue-col",
      }),
      0,
    ];
  },
});

export const DualDialogueNode = Node.create({
  name: "dualDialogue",
  group: "block",
  content: "dualDialogueColumn dualDialogueColumn",
  isolating: true,
  addAttributes() {
    return {
      id: {
        default: "",
        parseHTML: (el) => el.getAttribute("data-block-id") || "",
        renderHTML: (attrs) => ({ "data-block-id": attrs.id || "" }),
      },
    };
  },
  parseHTML() {
    return [{ tag: 'div[data-dual-dialogue="true"]' }];
  },
  renderHTML({ HTMLAttributes }) {
    return [
      "div",
      mergeAttributes(HTMLAttributes, {
        "data-dual-dialogue": "true",
        class: "dual-dialogue-block",
      }),
      0,
    ];
  },
});

const uniqueIdKey = new PluginKey("uniqueBlockIds");

export const UniqueBlockIdExtension = Extension.create({
  name: "uniqueBlockIds",
  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: uniqueIdKey,
        appendTransaction(transactions, _oldState, newState) {
          if (!transactions.some((tr) => tr.docChanged)) return null;
          const seen = new Set<string>();
          const tr = newState.tr;
          let modified = false;
          newState.doc.descendants((node, pos) => {
            if (node.type.name === "scriptBlock" || node.type.name === "dualDialogue") {
              const id = typeof node.attrs.id === "string" ? node.attrs.id : "";
              if (!id || seen.has(id)) {
                const nextId = generateId(node.type.name === "dualDialogue" ? "dual" : "blk");
                seen.add(nextId);
                tr.setNodeMarkup(pos, undefined, { ...node.attrs, id: nextId });
                modified = true;
              } else {
                seen.add(id);
              }
            }
          });
          return modified ? tr.setMeta("addToHistory", false) : null;
        },
      }),
    ];
  },
});

export const HistoryExtension = Extension.create({
  name: "pmHistory",
  addProseMirrorPlugins() {
    return [history({ depth: 200, newGroupDelay: 400 })];
  },
  addKeyboardShortcuts() {
    return {
      "Mod-z": () => undo(this.editor.state, this.editor.view.dispatch),
      "Mod-y": () => redo(this.editor.state, this.editor.view.dispatch),
      "Mod-Shift-z": () => redo(this.editor.state, this.editor.view.dispatch),
    };
  },
});

export interface PmJsonNode {
  type: string;
  attrs?: Record<string, unknown>;
  content?: PmJsonNode[];
  marks?: { type: string; attrs?: Record<string, unknown> }[];
  text?: string;
}

const INLINE_MARK_TO_PM: Record<InlineMark, string> = {
  bold: "bold",
  italic: "italic",
  underline: "underline",
  highlight: "highlight",
  inline_parenthetical: "inlineParenthetical",
};

const PM_TO_INLINE_MARK: Record<string, InlineMark> = {
  bold: "bold",
  italic: "italic",
  underline: "underline",
  highlight: "highlight",
  inlineParenthetical: "inline_parenthetical",
};

function isBlockDirection(value: unknown): value is BlockDirection {
  return value === "auto" || value === "rtl" || value === "ltr";
}

function sameMarks(a: InlineMark[] | undefined, b: InlineMark[] | undefined): boolean {
  const la = a?.length ?? 0;
  const lb = b?.length ?? 0;
  if (la !== lb) return false;
  if (!a || !b) return true;
  for (let i = 0; i < la; i += 1) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

function blockToPmJson(block: ScriptBlock): PmJsonNode {
  if (block.kind === "dual_dialogue" && block.dual_columns) {
    const [colStart, colEnd] = block.dual_columns;
    const ensureNonEmpty = (items: ScriptBlock[]): ScriptBlock[] =>
      items.length > 0
        ? items
        : [
            {
              id: generateId("blk"),
              kind: "dialogue",
              text: "",
              scene_number: null,
              synopsis: null,
              color_tag: null,
              dual_columns: null,
              dir: null,
              spans: null,
            },
          ];
    return {
      type: "dualDialogue",
      attrs: { id: block.id || generateId("dual") },
      content: [
        {
          type: "dualDialogueColumn",
          attrs: { column: "start" },
          content: ensureNonEmpty(colStart).map((b) => blockToPmJson(b)),
        },
        {
          type: "dualDialogueColumn",
          attrs: { column: "end" },
          content: ensureNonEmpty(colEnd).map((b) => blockToPmJson(b)),
        },
      ],
    };
  }

  let content: PmJsonNode[] | undefined;
  if (block.spans && block.spans.length > 0) {
    const spanNodes: PmJsonNode[] = [];
    for (const span of block.spans) {
      if (!span.text) continue;
      const pmMarks = (span.marks ?? [])
        .map((m) => INLINE_MARK_TO_PM[m])
        .filter(Boolean)
        .map((type) => ({ type }));
      spanNodes.push(
        pmMarks.length > 0
          ? { type: "text", text: span.text, marks: pmMarks }
          : { type: "text", text: span.text }
      );
    }
    if (spanNodes.length > 0) {
      content = spanNodes;
    }
  }
  if (!content && block.text) {
    content = [{ type: "text", text: block.text }];
  }

  return {
    type: "scriptBlock",
    attrs: {
      id: block.id || generateId("blk"),
      kind: block.kind === "dual_dialogue" ? "dialogue" : block.kind,
      sceneNumber: block.scene_number ?? null,
      synopsis: block.synopsis ?? null,
      colorTag: block.color_tag ?? null,
      dir: isBlockDirection(block.dir) ? block.dir : null,
      omitted: Boolean(block.omitted),
      revisionId: block.revision_id ?? null,
      alternates:
        Array.isArray(block.alternates) && block.alternates.length > 1
          ? [...block.alternates]
          : null,
      activeAlternateIndex:
        typeof block.active_alternate_index === "number"
          ? block.active_alternate_index
          : null,
      cheatLevel: typeof block.cheat_level === "number" ? block.cheat_level : 0,
      bookmarkLabel: block.bookmark_label ?? null,
    },
    content,
  };
}

export function blocksToPmDoc(blocks: ScriptBlock[]): PmJsonNode {
  const safeBlocks: ScriptBlock[] =
    blocks.length > 0
      ? blocks
      : [
          {
            id: generateId("sc"),
            kind: "scene_heading",
            text: "",
            scene_number: "۱",
            synopsis: null,
            color_tag: null,
            dual_columns: null,
            dir: null,
            spans: null,
          },
        ];
  return {
    type: "doc",
    content: safeBlocks.map(blockToPmJson),
  };
}

function pmNodeToBlock(node: PmNode): ScriptBlock {
  if (node.type.name === "dualDialogue") {
    const colStart: ScriptBlock[] = [];
    const colEnd: ScriptBlock[] = [];
    node.forEach((col, _offset, idx) => {
      const target = idx === 0 ? colStart : colEnd;
      col.forEach((child) => {
        if (child.type.name === "scriptBlock") {
          target.push(pmNodeToBlock(child));
        }
      });
    });
    return {
      id: typeof node.attrs.id === "string" && node.attrs.id ? node.attrs.id : generateId("dual"),
      kind: "dual_dialogue",
      text: "",
      scene_number: null,
      synopsis: null,
      color_tag: null,
      dual_columns: [colStart, colEnd],
      dir: null,
      spans: null,
    };
  }

  const kind: ElementKind = isElementKind(node.attrs.kind) ? node.attrs.kind : "action";
  const dir: BlockDirection | null = isBlockDirection(node.attrs.dir) ? node.attrs.dir : null;

  const mergedSpans: TextSpan[] = [];
  let hasAnyMarks = false;
  node.forEach((child) => {
    if (!child.isText || !child.text) return;
    const marks = child.marks
      .map((m) => PM_TO_INLINE_MARK[m.type.name])
      .filter((m): m is InlineMark => Boolean(m))
      .sort();
    if (marks.length > 0) hasAnyMarks = true;

    const prev = mergedSpans[mergedSpans.length - 1];
    if (prev && sameMarks(prev.marks, marks)) {
      prev.text += child.text;
    } else {
      mergedSpans.push(marks.length > 0 ? { text: child.text, marks } : { text: child.text });
    }
  });

  return {
    id: typeof node.attrs.id === "string" && node.attrs.id ? node.attrs.id : generateId("blk"),
    kind,
    text: node.textContent,
    scene_number: typeof node.attrs.sceneNumber === "string" && node.attrs.sceneNumber ? node.attrs.sceneNumber : null,
    synopsis: typeof node.attrs.synopsis === "string" && node.attrs.synopsis ? node.attrs.synopsis : null,
    color_tag: typeof node.attrs.colorTag === "string" && node.attrs.colorTag ? node.attrs.colorTag : null,
    dual_columns: null,
    dir,
    spans: hasAnyMarks ? mergedSpans : null,
    omitted: node.attrs.omitted === true ? true : undefined,
    revision_id: typeof node.attrs.revisionId === "string" && node.attrs.revisionId ? node.attrs.revisionId : null,
    alternates: (() => {
      const raw = node.attrs.alternates;
      if (!Array.isArray(raw) || raw.length <= 1) return null;
      const takes = raw.map((x) => String(x));
      const idx =
        typeof node.attrs.activeAlternateIndex === "number"
          ? Math.max(0, Math.min(takes.length - 1, node.attrs.activeAlternateIndex))
          : 0;
      takes[idx] = node.textContent;
      return takes;
    })(),
    active_alternate_index:
      Array.isArray(node.attrs.alternates) && node.attrs.alternates.length > 1
        ? typeof node.attrs.activeAlternateIndex === "number"
          ? Math.max(0, Math.min(node.attrs.alternates.length - 1, node.attrs.activeAlternateIndex))
          : 0
        : null,
    cheat_level:
      typeof node.attrs.cheatLevel === "number" && node.attrs.cheatLevel !== 0
        ? Math.max(-2, Math.min(2, Math.round(node.attrs.cheatLevel)))
        : null,
    bookmark_label:
      typeof node.attrs.bookmarkLabel === "string" && node.attrs.bookmarkLabel.trim()
        ? node.attrs.bookmarkLabel.trim()
        : null,
  };
}

export function pmDocToBlocks(doc: PmNode): ScriptBlock[] {
  const out: ScriptBlock[] = [];
  doc.forEach((node) => {
    if (node.type.name === "scriptBlock" || node.type.name === "dualDialogue") {
      out.push(pmNodeToBlock(node));
    }
  });
  return out;
}
