import { useCallback, useEffect, useImperativeHandle, useRef, useState, forwardRef } from "react";
import { Editor } from "@tiptap/core";
import { TextSelection } from "@tiptap/pm/state";
import { ipc } from "../ipc/client";
import type {
  ElementKind,
  LayoutPreset,
  PaginationMap,
  ScriptBlock,
  ScriptMode,
  SmartTypeCategory,
} from "../ipc/types";
import type { Locale } from "../i18n/messages";
import { formatNumber, MESSAGES } from "../i18n/messages";
import {
  blocksToPmDoc,
  DocNode,
  DualDialogueColumnNode,
  DualDialogueNode,
  HistoryExtension,
  pmDocToBlocks,
  ScriptBlockNode,
  TextNode,
  UniqueBlockIdExtension,
} from "./schema";
import {
  getActiveScriptBlock,
  KeymapStateMachineExtension,
  setBlockKind,
} from "./KeymapStateMachineExtension";
import { PersianInputExtension, zwnjVisualPluginKey } from "./PersianInputExtension";
import { PaginatedCanvasExtension, paginationPluginKey } from "./PaginatedCanvasLayout";
import { SmartTypePopover } from "./SmartTypePopover";

export interface ScriptEditorHandle {
  focusBlockById: (blockId: string) => void;
  setActiveElementKind: (kind: ElementKind) => void;
  replaceBlocks: (blocks: ScriptBlock[]) => void;
  focus: () => void;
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
  onBlocksChange: (blocks: ScriptBlock[]) => void;
  onActiveKindChange: (kind: ElementKind) => void;
}

interface SmartQueryContext {
  category: SmartTypeCategory;
  prefix: string;
  replaceFrom: number;
  replaceTo: number;
  sceneIdx: number;
}

function detectSmartTypeContext(
  editor: Editor
): SmartQueryContext | null {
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
      onBlocksChange,
      onActiveKindChange,
    },
    ref
  ) {
    const mountRef = useRef<HTMLDivElement | null>(null);
    const editorRef = useRef<Editor | null>(null);
    const modeRef = useRef<ScriptMode>(mode);
    const onBlocksChangeRef = useRef(onBlocksChange);
    const onActiveKindChangeRef = useRef(onActiveKindChange);
    const suppressUpdateRef = useRef(false);
    const lastLoadedVersionRef = useRef(docVersion);

    const [popoverOpen, setPopoverOpen] = useState(false);
    const [popoverItems, setPopoverItems] = useState<string[]>([]);
    const [popoverIndex, setPopoverIndex] = useState(0);
    const [popoverPos, setPopoverPos] = useState({ top: 120, inlineStart: 120 });
    const [isEmptyCanvas, setIsEmptyCanvas] = useState(
      initialBlocks.length <= 1 && (initialBlocks[0]?.text ?? "").trim().length === 0
    );

    const popoverOpenRef = useRef(false);
    const popoverItemsRef = useRef<string[]>([]);
    const popoverIndexRef = useRef(0);
    const smartCtxRef = useRef<SmartQueryContext | null>(null);

    modeRef.current = mode;
    onBlocksChangeRef.current = onBlocksChange;
    onActiveKindChangeRef.current = onActiveKindChange;
    popoverOpenRef.current = popoverOpen;
    popoverItemsRef.current = popoverItems;
    popoverIndexRef.current = popoverIndex;

    const closePopover = useCallback(() => {
      setPopoverOpen(false);
      setPopoverItems([]);
      setPopoverIndex(0);
      smartCtxRef.current = null;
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
        // Only auto-open for non-empty prefix OR empty character/scene_intro cue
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
          }),
          PaginatedCanvasExtension.configure({
            initialMeta: { pagination, paginatedMode, locale },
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
        },
        onUpdate({ editor: ed }) {
          if (suppressUpdateRef.current) return;
          const active = getActiveScriptBlock(ed.state);
          if (active) onActiveKindChangeRef.current(active.kind);
          const blocks = pmDocToBlocks(ed.state.doc);
          setIsEmptyCanvas(
            blocks.length <= 1 && (blocks[0]?.text ?? "").trim().length === 0
          );
          onBlocksChangeRef.current(blocks);
          void refreshSmartType(ed);
        },
      });

      editorRef.current = editor;
      const active = getActiveScriptBlock(editor.state);
      if (active) onActiveKindChangeRef.current(active.kind);

      return () => {
        editor.destroy();
        editorRef.current = null;
      };
      // Mount once; external updates flow through docVersion / plugin meta transactions.
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // Replace editor content when docVersion increments (Open/New/Restore/Hygiene/Reorder)
    useEffect(() => {
      const editor = editorRef.current;
      if (!editor || docVersion === lastLoadedVersionRef.current) return;
      lastLoadedVersionRef.current = docVersion;
      suppressUpdateRef.current = true;
      editor.commands.setContent(blocksToPmDoc(initialBlocks), false);
      suppressUpdateRef.current = false;
      setIsEmptyCanvas(
        initialBlocks.length <= 1 && (initialBlocks[0]?.text ?? "").trim().length === 0
      );
      closePopover();
    }, [docVersion, initialBlocks, closePopover]);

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

    // Update Pagination & Continue Markers overlay
    useEffect(() => {
      const editor = editorRef.current;
      if (!editor) return;
      editor.view.dispatch(
        editor.state.tr
          .setMeta(paginationPluginKey, { pagination, paginatedMode, locale })
          .setMeta("addToHistory", false)
      );
    }, [pagination, paginatedMode, locale]);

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
        },
        focus() {
          editorRef.current?.commands.focus();
        },
      }),
      []
    );

    const t = MESSAGES[locale];
    const presetStyle = {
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
    } as React.CSSProperties;

    return (
      <div
        className={paginatedMode ? "canvas-scroller canvas-scroller--paginated" : "canvas-scroller canvas-scroller--focus"}
        dir={dir}
        lang={locale}
      >
        <div
          className="script-sheet"
          data-layout-style={preset.style}
          data-font-preset={fontPreset}
          data-view={paginatedMode ? "paginated" : "focus"}
          data-paper={preset.paper_size}
          style={presetStyle}
        >
          {paginatedMode && (
            <div className="sheet-header" aria-hidden="true">
              <span>{t.pageLabel(1)}</span>
              <span className="sheet-header-meta">
                {formatNumber(pagination.total_pages, locale)}
              </span>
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

          <div ref={mountRef} className="script-editor-mount" />
        </div>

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
      </div>
    );
  }
);
