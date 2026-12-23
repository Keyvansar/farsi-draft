import { Extension, Node, mergeAttributes } from "@tiptap/core";
import { history, redo, undo } from "@tiptap/pm/history";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import type { Node as PmNode } from "@tiptap/pm/model";
import { generateId } from "../ipc/persianLocal";
import type { ElementKind, ScriptBlock } from "../ipc/types";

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
  text?: string;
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

  return {
    type: "scriptBlock",
    attrs: {
      id: block.id || generateId("blk"),
      kind: block.kind === "dual_dialogue" ? "dialogue" : block.kind,
      sceneNumber: block.scene_number ?? null,
      synopsis: block.synopsis ?? null,
      colorTag: block.color_tag ?? null,
    },
    content: block.text ? [{ type: "text", text: block.text }] : undefined,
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
    };
  }

  const kind: ElementKind = isElementKind(node.attrs.kind) ? node.attrs.kind : "action";
  return {
    id: typeof node.attrs.id === "string" && node.attrs.id ? node.attrs.id : generateId("blk"),
    kind,
    text: node.textContent,
    scene_number: typeof node.attrs.sceneNumber === "string" && node.attrs.sceneNumber ? node.attrs.sceneNumber : null,
    synopsis: typeof node.attrs.synopsis === "string" && node.attrs.synopsis ? node.attrs.synopsis : null,
    color_tag: typeof node.attrs.colorTag === "string" && node.attrs.colorTag ? node.attrs.colorTag : null,
    dual_columns: null,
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
