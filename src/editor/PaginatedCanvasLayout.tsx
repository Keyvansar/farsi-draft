import { Extension } from "@tiptap/core";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import type { EditorState } from "@tiptap/pm/state";
import type { PaginationMap } from "../ipc/types";
import type { Locale } from "../i18n/messages";
import { formatNumber } from "../i18n/messages";

export interface PaginationOverlayMeta {
  pagination: PaginationMap;
  paginatedMode: boolean;
  locale: Locale;
}

export const paginationPluginKey = new PluginKey<{
  meta: PaginationOverlayMeta;
  decorations: DecorationSet;
}>("paginationWidgets");

function buildPaginationDecorations(
  doc: EditorState["doc"],
  meta: PaginationOverlayMeta
): DecorationSet {
  if (!meta.paginatedMode || !meta.pagination.pages.length) {
    return DecorationSet.empty;
  }

  const blockPosById = new Map<string, { start: number; end: number }>();
  doc.forEach((node, pos) => {
    const id = typeof node.attrs.id === "string" ? node.attrs.id : "";
    if (id) blockPosById.set(id, { start: pos, end: pos + node.nodeSize });
  });

  const decorations: Decoration[] = [];
  const emittedBreakPages = new Set<number>();

  for (let pIdx = 0; pIdx < meta.pagination.pages.length; pIdx += 1) {
    const page = meta.pagination.pages[pIdx];
    if (page.page_number > 1 && page.items.length > 0) {
      const firstItem = page.items[0];
      const anchor = blockPosById.get(firstItem.block_id);
      if (anchor && !emittedBreakPages.has(page.page_number)) {
        emittedBreakPages.add(page.page_number);
        const pageNumText = formatNumber(page.page_number, meta.locale);
        const labelText =
          meta.locale === "fa" ? `صفحه ${pageNumText}` : `Page ${pageNumText}`;
        decorations.push(
          Decoration.widget(
            anchor.start,
            () => {
              const divider = document.createElement("div");
              divider.className = "page-break-widget";
              divider.setAttribute("contenteditable", "false");
              divider.setAttribute("aria-hidden", "true");
              const badge = document.createElement("span");
              badge.className = "page-break-badge";
              badge.textContent = labelText;
              divider.appendChild(badge);
              return divider;
            },
            { side: -1, ignoreSelection: true }
          )
        );
      }
    }

    for (const item of page.items) {
      const anchor = blockPosById.get(item.block_id);
      if (!anchor) continue;
      if (item.is_more_marker) {
        decorations.push(
          Decoration.widget(
            anchor.end,
            () => {
              const el = document.createElement("div");
              el.className = "pagination-marker pagination-marker--more";
              el.setAttribute("contenteditable", "false");
              el.textContent = item.text || "(ادامه دارد)";
              return el;
            },
            { side: 1, ignoreSelection: true }
          )
        );
      } else if (item.is_continuation_header) {
        decorations.push(
          Decoration.widget(
            anchor.start,
            () => {
              const el = document.createElement("div");
              el.className = "pagination-marker pagination-marker--contd";
              el.setAttribute("contenteditable", "false");
              el.textContent = item.text;
              return el;
            },
            { side: -1, ignoreSelection: true }
          )
        );
      }
    }
  }

  return DecorationSet.create(doc, decorations);
}

export const PaginatedCanvasExtension = Extension.create<{
  initialMeta: PaginationOverlayMeta;
}>({
  name: "paginatedCanvasOverlay",
  addOptions() {
    return {
      initialMeta: {
        pagination: { pages: [], total_pages: 1, block_locations: [] },
        paginatedMode: true,
        locale: "fa" as Locale,
      },
    };
  },
  addProseMirrorPlugins() {
    const initialMeta = this.options.initialMeta;
    return [
      new Plugin({
        key: paginationPluginKey,
        state: {
          init(_config, state) {
            return {
              meta: initialMeta,
              decorations: buildPaginationDecorations(state.doc, initialMeta),
            };
          },
          apply(tr, prev, _old, newState) {
            const incoming = tr.getMeta(paginationPluginKey) as PaginationOverlayMeta | undefined;
            const nextMeta = incoming ?? prev.meta;
            if (incoming || tr.docChanged) {
              return {
                meta: nextMeta,
                decorations: buildPaginationDecorations(newState.doc, nextMeta),
              };
            }
            return prev;
          },
        },
        props: {
          decorations(state) {
            return paginationPluginKey.getState(state)?.decorations ?? DecorationSet.empty;
          },
        },
      }),
    ];
  },
});
