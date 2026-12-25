import { Extension } from "@tiptap/core";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import type { EditorState } from "@tiptap/pm/state";
import type { PaginationMap, RevisionColorId } from "../ipc/types";
import type { Locale } from "../i18n/messages";
import { toPersianDigits } from "../i18n/messages";

export interface PageRunningHeaderMeta {
  title: string;
  draftDate: string | null;
  revisionName: string | null;
  revisionColor: RevisionColorId | null;
  pageNumberStyle: "persian" | "latin";
}

export interface PaginationOverlayMeta {
  pagination: PaginationMap;
  paginatedMode: boolean;
  locale: Locale;
  runningHeader?: PageRunningHeaderMeta;
}

export const paginationPluginKey = new PluginKey<{
  meta: PaginationOverlayMeta;
  decorations: DecorationSet;
}>("paginationWidgets");

function formatSheetPageNumber(
  num: number,
  style: "persian" | "latin"
): string {
  return style === "persian" ? toPersianDigits(String(num)) : String(num);
}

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
  const rh = meta.runningHeader;
  const pageNumStyle = rh?.pageNumberStyle ?? (meta.locale === "fa" ? "persian" : "latin");

  for (let pIdx = 0; pIdx < meta.pagination.pages.length; pIdx += 1) {
    const page = meta.pagination.pages[pIdx];
    if (page.page_number > 1 && page.items.length > 0) {
      const firstItem = page.items[0];
      const anchor = blockPosById.get(firstItem.block_id);
      if (anchor && !emittedBreakPages.has(page.page_number)) {
        emittedBreakPages.add(page.page_number);
        const pageNumText = formatSheetPageNumber(page.page_number, pageNumStyle);
        const totalText = formatSheetPageNumber(meta.pagination.total_pages, pageNumStyle);
        const labelText =
          meta.locale === "fa"
            ? `صفحه ${pageNumText} از ${totalText}`
            : `Page ${pageNumText} of ${totalText}`;
        decorations.push(
          Decoration.widget(
            anchor.start,
            () => {
              const sheetBreak = document.createElement("div");
              sheetBreak.className = "page-sheet-break";
              sheetBreak.setAttribute("contenteditable", "false");
              sheetBreak.setAttribute("aria-hidden", "true");
              sheetBreak.setAttribute("data-page-number", String(page.page_number));
              if (rh?.revisionColor) {
                sheetBreak.setAttribute("data-revision-color", rh.revisionColor);
              }

              const bottomEdge = document.createElement("div");
              bottomEdge.className = "page-sheet-break__bottom-edge";

              const gutter = document.createElement("div");
              gutter.className = "page-sheet-break__gutter";

              const topHeader = document.createElement("div");
              topHeader.className = "page-sheet-break__top-header sheet-running-header";

              const lead = document.createElement("div");
              lead.className = "sheet-running-header__lead";
              const titleEl = document.createElement("span");
              titleEl.className = "sheet-running-header__title";
              titleEl.textContent =
                rh?.title?.trim() || (meta.locale === "fa" ? "بدون عنوان" : "Untitled");
              lead.appendChild(titleEl);

              if (rh?.draftDate?.trim()) {
                const dateEl = document.createElement("span");
                dateEl.className = "sheet-running-header__date";
                dateEl.textContent = rh.draftDate.trim();
                lead.appendChild(dateEl);
              }

              const metaGroup = document.createElement("div");
              metaGroup.className = "sheet-running-header__meta";
              if (rh?.revisionName && rh.revisionColor) {
                const revPill = document.createElement("span");
                revPill.className = "revision-header-pill";
                revPill.setAttribute("data-revision-color", rh.revisionColor);
                revPill.textContent = rh.revisionName;
                metaGroup.appendChild(revPill);
              }

              const badge = document.createElement("span");
              badge.className = "sheet-running-header__page";
              badge.textContent = labelText;
              metaGroup.appendChild(badge);

              topHeader.appendChild(lead);
              topHeader.appendChild(metaGroup);

              sheetBreak.appendChild(bottomEdge);
              sheetBreak.appendChild(gutter);
              sheetBreak.appendChild(topHeader);
              return sheetBreak;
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
