import { Extension } from "@tiptap/core";
import { toggleMark } from "@tiptap/pm/commands";
import { TextSelection } from "@tiptap/pm/state";
import type { EditorState, Transaction } from "@tiptap/pm/state";
import type { Editor } from "@tiptap/core";
import { generateId } from "../ipc/persianLocal";
import type { BlockDirection, ElementKind, InlineMark, ScriptMode } from "../ipc/types";

export interface KeymapStateMachineOptions {
  getMode: () => ScriptMode;
  isPopoverOpen: () => boolean;
}

function getActiveScriptBlock(state: EditorState) {
  const { $from } = state.selection;
  for (let d = $from.depth; d > 0; d -= 1) {
    const node = $from.node(d);
    if (node.type.name === "scriptBlock") {
      return {
        node,
        pos: $from.before(d),
        end: $from.after(d),
        depth: d,
        parent: $from.node(d - 1),
        kind: (node.attrs.kind || "action") as ElementKind,
        text: node.textContent,
        inDual: $from.node(d - 1).type.name === "dualDialogueColumn",
      };
    }
  }
  return null;
}

function setBlockKind(editor: Editor, nextKind: ElementKind): boolean {
  const active = getActiveScriptBlock(editor.state);
  if (!active) return false;
  const tr: Transaction = editor.state.tr.setNodeMarkup(active.pos, undefined, {
    ...active.node.attrs,
    kind: nextKind,
  });
  editor.view.dispatch(tr.scrollIntoView());
  return true;
}

function toggleInlineMark(
  editor: Editor,
  markName: InlineMark | "inlineParenthetical"
): boolean {
  const pmName = markName === "inline_parenthetical" ? "inlineParenthetical" : markName;
  const markType = editor.state.schema.marks[pmName];
  if (!markType) return false;
  return toggleMark(markType)(editor.state, editor.view.dispatch);
}

function setBlockDirection(editor: Editor, dir: BlockDirection): boolean {
  const { state } = editor;
  const { from, to } = state.selection;
  const tr = state.tr;
  let modified = false;
  state.doc.nodesBetween(from, to, (node, pos) => {
    if (node.type.name === "scriptBlock") {
      tr.setNodeMarkup(pos, undefined, {
        ...node.attrs,
        dir,
      });
      modified = true;
      return false;
    }
    return true;
  });
  if (!modified) {
    const active = getActiveScriptBlock(state);
    if (!active) return false;
    tr.setNodeMarkup(active.pos, undefined, {
      ...active.node.attrs,
      dir,
    });
    modified = true;
  }
  editor.view.dispatch(tr.scrollIntoView());
  return true;
}

function getActiveMarks(editor: Editor): InlineMark[] {
  const out: InlineMark[] = [];
  if (editor.isActive("bold")) out.push("bold");
  if (editor.isActive("italic")) out.push("italic");
  if (editor.isActive("underline")) out.push("underline");
  if (editor.isActive("highlight")) out.push("highlight");
  if (editor.isActive("inlineParenthetical")) out.push("inline_parenthetical");
  return out;
}

function getActiveBlockDir(editor: Editor): BlockDirection | null {
  const active = getActiveScriptBlock(editor.state);
  if (!active) return null;
  const raw = active.node.attrs.dir;
  return raw === "auto" || raw === "rtl" || raw === "ltr" ? raw : null;
}

function nextKindOnEnter(kind: ElementKind, isEmpty: boolean): { convertCurrent?: ElementKind; insertNext?: ElementKind } {
  switch (kind) {
    case "act_heading":
      return { insertNext: "scene_heading" };
    case "scene_heading":
      return { insertNext: "action" };
    case "action":
      return { insertNext: "action" };
    case "character":
      return isEmpty ? { convertCurrent: "action" } : { insertNext: "dialogue" };
    case "dialogue":
      return isEmpty ? { convertCurrent: "action" } : { insertNext: "character" };
    case "parenthetical":
      return { insertNext: "dialogue" };
    case "stage_direction":
      return { insertNext: "action" };
    case "transition":
      return { insertNext: "scene_heading" };
    case "shot":
      return { insertNext: "action" };
    default:
      return { insertNext: "action" };
  }
}

function nextKindOnTab(kind: ElementKind, isEmpty: boolean): ElementKind | null {
  switch (kind) {
    case "scene_heading":
      return isEmpty ? "transition" : "action";
    case "action":
      return isEmpty ? "character" : "character";
    case "character":
      return isEmpty ? "transition" : "transition";
    case "dialogue":
      return "parenthetical";
    case "parenthetical":
      return "dialogue";
    case "transition":
      return "action";
    case "stage_direction":
      return "character";
    case "ghost_beat":
      return "action";
    default:
      return null;
  }
}

function prevKindOnShiftTab(kind: ElementKind): ElementKind | null {
  switch (kind) {
    case "parenthetical":
      return "dialogue";
    case "dialogue":
      return "character";
    case "character":
      return "action";
    case "action":
      return "scene_heading";
    case "transition":
      return "character";
    case "stage_direction":
      return "scene_heading";
    case "ghost_beat":
      return "action";
    default:
      return null;
  }
}

function toggleDualDialogue(editor: Editor): boolean {
  const { state } = editor;
  const { $from } = state.selection;
  const { schema } = state;

  // Unwrap if inside an existing dualDialogue node
  for (let d = $from.depth; d > 0; d -= 1) {
    const n = $from.node(d);
    if (n.type.name === "dualDialogue") {
      const pos = $from.before(d);
      const unwrapped: typeof n[] = [];
      n.forEach((col) => {
        col.forEach((blk) => {
          unwrapped.push(blk);
        });
      });
      const tr = state.tr.replaceWith(pos, pos + n.nodeSize, unwrapped);
      tr.setSelection(TextSelection.near(tr.doc.resolve(Math.min(pos + 1, tr.doc.content.size))));
      editor.view.dispatch(tr.scrollIntoView());
      return true;
    }
  }

  // Otherwise pair current top-level Character+Dialogue group with previous Character+Dialogue group
  const active = getActiveScriptBlock(state);
  if (!active || active.inDual) return false;

  const topBlocks: { node: typeof active.node; pos: number; end: number }[] = [];
  let cursor = 0;
  state.doc.forEach((node) => {
    topBlocks.push({ node, pos: cursor, end: cursor + node.nodeSize });
    cursor += node.nodeSize;
  });

  const activeIdx = topBlocks.findIndex((b) => b.pos === active.pos);
  if (activeIdx < 1) return false;

  // Locate start of current character+dialogue group
  let g2Start = activeIdx;
  while (
    g2Start > 0 &&
    (topBlocks[g2Start].node.attrs.kind === "dialogue" ||
      topBlocks[g2Start].node.attrs.kind === "parenthetical")
  ) {
    g2Start -= 1;
  }
  const g2End = Math.min(
    topBlocks.length - 1,
    activeIdx +
      (topBlocks[activeIdx].node.attrs.kind === "character" &&
      activeIdx + 1 < topBlocks.length &&
      topBlocks[activeIdx + 1].node.attrs.kind === "dialogue"
        ? 1
        : 0)
  );
  if (g2Start < 1) return false;
  if (topBlocks[g2Start].node.attrs.kind !== "character") return false;

  // Locate previous character+dialogue group immediately before g2Start
  const g1End = g2Start - 1;
  if (topBlocks[g1End].node.type.name !== "scriptBlock") return false;
  let g1Start = g1End;
  while (
    g1Start > 0 &&
    topBlocks[g1Start].node.type.name === "scriptBlock" &&
    (topBlocks[g1Start].node.attrs.kind === "dialogue" ||
      topBlocks[g1Start].node.attrs.kind === "parenthetical")
  ) {
    g1Start -= 1;
  }
  if (topBlocks[g1Start].node.attrs.kind !== "character") return false;

  const colStartBlocks = topBlocks.slice(g1Start, g1End + 1).map((b) => b.node);
  const colEndBlocks = topBlocks.slice(g2Start, g2End + 1).map((b) => b.node);

  const dualNode = schema.nodes.dualDialogue.create(
    { id: generateId("dual") },
    [
      schema.nodes.dualDialogueColumn.create({ column: "start" }, colStartBlocks),
      schema.nodes.dualDialogueColumn.create({ column: "end" }, colEndBlocks),
    ]
  );

  const from = topBlocks[g1Start].pos;
  const to = topBlocks[g2End].end;
  const tr = state.tr.replaceWith(from, to, dualNode);
  tr.setSelection(TextSelection.near(tr.doc.resolve(Math.min(from + 2, tr.doc.content.size))));
  editor.view.dispatch(tr.scrollIntoView());
  return true;
}

export const KeymapStateMachineExtension = Extension.create<KeymapStateMachineOptions>({
  name: "keymapStateMachine",
  addOptions() {
    return {
      getMode: () => "screenplay",
      isPopoverOpen: () => false,
    };
  },
  addKeyboardShortcuts() {
    return {
      Enter: () => {
        if (this.options.isPopoverOpen()) return true;
        const { state } = this.editor;
        const active = getActiveScriptBlock(state);
        if (!active) return false;

        const isEmpty = active.text.trim().length === 0;
        const transition = nextKindOnEnter(active.kind, isEmpty);
        if (transition.convertCurrent) {
          return setBlockKind(this.editor, transition.convertCurrent);
        }

        const nextKind = transition.insertNext ?? "action";
        const { $from } = state.selection;
        const atEnd = $from.parentOffset === $from.parent.content.size;
        const blockType = state.schema.nodes.scriptBlock;

        if (atEnd) {
          const newBlock = blockType.create({
            id: generateId("blk"),
            kind: nextKind,
            sceneNumber: null,
            synopsis: null,
            colorTag: null,
          });
          const tr = state.tr.insert(active.end, newBlock);
          tr.setSelection(TextSelection.create(tr.doc, active.end + 1));
          this.editor.view.dispatch(tr.scrollIntoView());
          return true;
        }

        // Split block mid-text and assign nextKind to the trailing half
        const tr = state.tr.split($from.pos, 1, [
          {
            type: blockType,
            attrs: {
              id: generateId("blk"),
              kind: nextKind,
              sceneNumber: null,
              synopsis: null,
              colorTag: null,
            },
          },
        ]);
        this.editor.view.dispatch(tr.scrollIntoView());
        return true;
      },

      Tab: () => {
        if (this.options.isPopoverOpen()) return true;
        const active = getActiveScriptBlock(this.editor.state);
        if (!active) return false;
        const next = nextKindOnTab(active.kind, active.text.trim().length === 0);
        if (!next) return false;
        return setBlockKind(this.editor, next);
      },

      "Shift-Tab": () => {
        if (this.options.isPopoverOpen()) return true;
        const active = getActiveScriptBlock(this.editor.state);
        if (!active) return false;
        const prev = prevKindOnShiftTab(active.kind);
        if (!prev) return false;
        return setBlockKind(this.editor, prev);
      },

      "Mod-1": () => setBlockKind(this.editor, "scene_heading"),
      "Mod-2": () => setBlockKind(this.editor, "action"),
      "Mod-3": () => setBlockKind(this.editor, "character"),
      "Mod-4": () => setBlockKind(this.editor, "parenthetical"),
      "Mod-5": () => setBlockKind(this.editor, "dialogue"),
      "Mod-6": () => setBlockKind(this.editor, "transition"),
      "Mod-7": () =>
        setBlockKind(
          this.editor,
          this.options.getMode() === "stage_play" ? "stage_direction" : "shot"
        ),
      "Mod-8": () => setBlockKind(this.editor, "ghost_beat"),
      "Mod-d": () => toggleDualDialogue(this.editor),
      "Mod-b": () => toggleInlineMark(this.editor, "bold"),
      "Mod-i": () => toggleInlineMark(this.editor, "italic"),
      "Mod-u": () => toggleInlineMark(this.editor, "underline"),
      "Mod-Shift-m": () => toggleInlineMark(this.editor, "highlight"),
      "Mod-Shift-p": () => toggleInlineMark(this.editor, "inlineParenthetical"),
      "Mod-Shift-r": () => setBlockDirection(this.editor, "rtl"),
      "Mod-Shift-l": () => setBlockDirection(this.editor, "ltr"),
      "Mod-Shift-a": () => setBlockDirection(this.editor, "auto"),
    };
  },
});

export {
  getActiveBlockDir,
  getActiveMarks,
  getActiveScriptBlock,
  setBlockDirection,
  setBlockKind,
  toggleDualDialogue,
  toggleInlineMark,
};
