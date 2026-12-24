import { Extension } from "@tiptap/core";
import { closeHistory } from "@tiptap/pm/history";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import type { EditorState } from "@tiptap/pm/state";
import { applySpaceBoundaryZwnjLocal, isPersianChar } from "../ipc/persianLocal";
import type { ZwnjLexiconConfig } from "../ipc/types";

const ZWNJ = "\u200C";

export interface PendingZwnjRevert {
  from: number;
  to: number;
  originalText: string;
}

export const zwnjRevertPluginKey = new PluginKey<PendingZwnjRevert | null>("pendingZwnjRevert");
export const zwnjVisualPluginKey = new PluginKey<{ showDots: boolean; decorations: DecorationSet }>(
  "zwnjVisualOverlay"
);

function normalizeInputChunk(raw: string, charBefore: string): string {
  let out = "";
  for (const ch of raw) {
    if (ch === "\u064A" || ch === "\u0649") {
      out += "ی";
    } else if (ch === "\u0643") {
      out += "ک";
    } else if (ch === "\u06C0") {
      out += `ه${ZWNJ}`;
    } else if (ch === '"') {
      const prev = out.length > 0 ? out[out.length - 1] : charBefore;
      if (prev && isPersianChar(prev)) {
        out += "»";
      } else {
        out += "«";
      }
    } else {
      out += ch;
    }
  }
  return out;
}

function buildZwnjDecorations(doc: EditorState["doc"], showDots: boolean): DecorationSet {
  if (!showDots) return DecorationSet.empty;
  const decorations: Decoration[] = [];
  doc.descendants((node, pos) => {
    if (!node.isText || !node.text) return;
    let idx = node.text.indexOf(ZWNJ);
    while (idx !== -1) {
      const markerPos = pos + idx;
      decorations.push(
        Decoration.widget(
          markerPos,
          () => {
            const dot = document.createElement("span");
            dot.className = "zwnj-dot";
            dot.setAttribute("aria-hidden", "true");
            dot.title = "نیم‌فاصله";
            return dot;
          },
          { side: 0, ignoreSelection: true }
        )
      );
      idx = node.text.indexOf(ZWNJ, idx + 1);
    }
  });
  return DecorationSet.create(doc, decorations);
}

export interface PersianInputOptions {
  initialShowZwnjDots: boolean;
  getAutoZwnjEnabled?: () => boolean;
  getNormalizeEnabled?: () => boolean;
  getAutoInlineParenthetical?: () => boolean;
  getZwnjLexicon?: () => ZwnjLexiconConfig | undefined;
}

export const PersianInputExtension = Extension.create<PersianInputOptions>({
  name: "persianInput",
  addOptions() {
    return {
      initialShowZwnjDots: false,
      getAutoZwnjEnabled: () => true,
      getNormalizeEnabled: () => true,
      getAutoInlineParenthetical: () => true,
      getZwnjLexicon: () => undefined,
    };
  },
  addKeyboardShortcuts() {
    return {
      "Shift-Space": () => {
        const { state, view } = this.editor;
        if (view.composing) return false;
        view.dispatch(state.tr.insertText(ZWNJ, state.selection.from, state.selection.to));
        return true;
      },
      "Mod-Shift-2": () => {
        const { state, view } = this.editor;
        if (view.composing) return false;
        view.dispatch(state.tr.insertText(ZWNJ, state.selection.from, state.selection.to));
        return true;
      },
      Backspace: () => {
        const { state, view } = this.editor;
        if (view.composing) return false;
        const pending = zwnjRevertPluginKey.getState(state);
        if (
          pending &&
          state.selection.empty &&
          state.selection.from === pending.to &&
          pending.from >= 0 &&
          pending.to <= state.doc.content.size
        ) {
          const tr = state.tr
            .insertText(pending.originalText, pending.from, pending.to)
            .setMeta(zwnjRevertPluginKey, null);
          view.dispatch(closeHistory(tr));
          return true;
        }
        return false;
      },
    };
  },
  addProseMirrorPlugins() {
    const options = this.options;
    const initialShow = options.initialShowZwnjDots;

    const revertPlugin = new Plugin<PendingZwnjRevert | null>({
      key: zwnjRevertPluginKey,
      state: {
        init: () => null,
        apply(tr, prev) {
          const explicit = tr.getMeta(zwnjRevertPluginKey) as PendingZwnjRevert | null | undefined;
          if (explicit !== undefined) return explicit;
          // Clear one-shot revert marker on any subsequent document edit or selection move
          if (tr.docChanged || tr.selectionSet) return null;
          return prev;
        },
      },
      props: {
        handleDOMEvents: {
          compositionstart(view) {
            if (zwnjRevertPluginKey.getState(view.state)) {
              view.dispatch(view.state.tr.setMeta(zwnjRevertPluginKey, null));
            }
            return false;
          },
        },
        handleTextInput(view, from, to, text) {
          if (view.composing) return false;

          if (options.getNormalizeEnabled?.() !== false) {
            const $from = view.state.doc.resolve(from);
            const textBeforeInNode = $from.parent.textBetween(0, $from.parentOffset, "", "");
            const charBefore = textBeforeInNode.slice(-1);
            const normalized = normalizeInputChunk(text, charBefore);

            if (normalized !== text && text !== " ") {
              view.dispatch(view.state.tr.insertText(normalized, from, to));
              return true;
            }
          }

          if (text === ")" && options.getAutoInlineParenthetical?.() !== false) {
            const $from = view.state.doc.resolve(from);
            const inlineParenMark = view.state.schema.marks.inlineParenthetical;
            if (
              inlineParenMark &&
              $from.parent.type.name === "scriptBlock" &&
              $from.parent.attrs.kind === "dialogue"
            ) {
              // Insert `)` first in its own history step so Ctrl+Z removes only the styling mark
              view.dispatch(
                view.state.tr.insertText(")", from, to).setMeta(zwnjRevertPluginKey, null)
              );

              const afterState = view.state;
              const $cursor = afterState.selection.$from;
              const beforeCursor = $cursor.parent.textBetween(0, $cursor.parentOffset, "", "");
              const closeIdx = beforeCursor.lastIndexOf(")");
              if (closeIdx > 0) {
                const openIdx = beforeCursor.lastIndexOf("(", closeIdx - 1);
                if (openIdx !== -1) {
                  const inner = beforeCursor.slice(openIdx + 1, closeIdx);
                  if (inner.length >= 1 && !inner.includes("(") && !inner.includes(")")) {
                    const parentStart = $cursor.start();
                    const openDocPos = parentStart + openIdx;
                    const closeDocPos = parentStart + closeIdx + 1;
                    const markTr = closeHistory(
                      afterState.tr.addMark(openDocPos, closeDocPos, inlineParenMark.create())
                    ).removeStoredMark(inlineParenMark);
                    view.dispatch(markTr);
                  }
                }
              }
              return true;
            }
          }

          if (text === " ") {
            if (options.getAutoZwnjEnabled?.() === false) {
              return false;
            }
            // Insert space first in its own history step, then apply Auto-ZWNJ as a separate discrete step
            const insertSpaceTr = view.state.tr
              .insertText(" ", from, to)
              .setMeta(zwnjRevertPluginKey, null);
            view.dispatch(insertSpaceTr);

            const afterState = view.state;
            const $cursor = afterState.selection.$from;
            const beforeCursor = $cursor.parent.textBetween(0, $cursor.parentOffset, "", "");
            const suggestion = applySpaceBoundaryZwnjLocal(
              beforeCursor,
              options.getZwnjLexicon?.()
            );
            if (!suggestion) return true;

            const parentStart = $cursor.start();
            // Convert char (codepoint) offsets to UTF-16 indices for ProseMirror positions
            const chars = Array.from(beforeCursor);
            const utf16Start = chars.slice(0, suggestion.start_char).join("").length;
            const utf16End = chars.slice(0, suggestion.end_char).join("").length;
            const originalText = beforeCursor.slice(utf16Start, utf16End);

            const docFrom = parentStart + utf16Start;
            const docTo = parentStart + utf16End;
            const nextDocTo = docFrom + suggestion.replacement.length;

            const zwnjTr = closeHistory(
              afterState.tr.insertText(suggestion.replacement, docFrom, docTo)
            ).setMeta(zwnjRevertPluginKey, {
              from: docFrom,
              to: nextDocTo,
              originalText,
            } satisfies PendingZwnjRevert);
            view.dispatch(zwnjTr);
            return true;
          }

          return false;
        },
      },
    });

    const visualPlugin = new Plugin<{ showDots: boolean; decorations: DecorationSet }>({
      key: zwnjVisualPluginKey,
      state: {
        init(_config, state) {
          return {
            showDots: initialShow,
            decorations: buildZwnjDecorations(state.doc, initialShow),
          };
        },
        apply(tr, prev, _oldState, newState) {
          const metaShow = tr.getMeta(zwnjVisualPluginKey) as boolean | undefined;
          const nextShow = metaShow !== undefined ? metaShow : prev.showDots;
          if (metaShow !== undefined || tr.docChanged) {
            return {
              showDots: nextShow,
              decorations: buildZwnjDecorations(newState.doc, nextShow),
            };
          }
          return prev;
        },
      },
      props: {
        decorations(state) {
          return zwnjVisualPluginKey.getState(state)?.decorations ?? DecorationSet.empty;
        },
      },
    });

    return [revertPlugin, visualPlugin];
  },
});
