import { useMemo, useState } from "react";
import { ArrowDown, ArrowUp, Bookmark, Plus, X } from "lucide-react";
import { resolveTextDirection } from "../ipc/persianLocal";
import type { PaginationMap, ScriptBlock } from "../ipc/types";
import type { Locale } from "../i18n/messages";
import { formatNumber, MESSAGES } from "../i18n/messages";

export interface SceneNavigatorProps {
  open: boolean;
  blocks: ScriptBlock[];
  pagination: PaginationMap;
  locale: Locale;
  dir: "rtl" | "ltr";
  onCloseDrawer: (restoreFocus?: boolean) => void;
  onJumpToBlock: (blockId: string) => void;
  onReorderScenes: (sceneIds: string[]) => void;
  onAddFirstScene: () => void;
  onRemoveBookmark?: (blockId: string) => void;
}

interface NavEntry {
  kind: "act" | "scene";
  id: string;
  label: string;
  sceneNumber?: string;
  sceneOrderIdx?: number;
  pageNumber?: number;
  omitted?: boolean;
}

interface BookmarkEntry {
  blockId: string;
  label: string;
  preview: string;
  pageNumber: number;
}

export function SceneNavigator({
  open,
  blocks,
  pagination,
  locale,
  dir,
  onCloseDrawer,
  onJumpToBlock,
  onReorderScenes,
  onAddFirstScene,
  onRemoveBookmark,
}: SceneNavigatorProps) {
  const t = MESSAGES[locale];
  const isFa = locale === "fa";
  const [filter, setFilter] = useState("");
  const [navTab, setNavTab] = useState<"scenes" | "bookmarks">("scenes");

  const { entries, sceneIds, bookmarks } = useMemo(() => {
    const pageByBlock = new Map<string, number>();
    for (const loc of pagination.block_locations) {
      pageByBlock.set(loc.block_id, loc.start_page);
    }
    const list: NavEntry[] = [];
    const ids: string[] = [];
    const bmList: BookmarkEntry[] = [];

    for (const block of blocks) {
      if (block.kind === "act_heading") {
        list.push({
          kind: "act",
          id: block.id,
          label: block.text.trim() || t.actLabel(1),
        });
      } else if (block.kind === "scene_heading") {
        const idx = ids.length;
        ids.push(block.id);
        list.push({
          kind: "scene",
          id: block.id,
          label: block.text.trim() || t.untitled,
          sceneNumber: block.scene_number ?? formatNumber(idx + 1, locale),
          sceneOrderIdx: idx,
          pageNumber: pageByBlock.get(block.id) ?? 1,
          omitted: Boolean(block.omitted),
        });
      }
      if (block.bookmark_label && block.bookmark_label.trim()) {
        bmList.push({
          blockId: block.id,
          label: block.bookmark_label.trim(),
          preview: block.text.trim().slice(0, 56),
          pageNumber: pageByBlock.get(block.id) ?? 1,
        });
      }
    }
    return { entries: list, sceneIds: ids, bookmarks: bmList };
  }, [blocks, pagination, locale, t]);

  const query = filter.trim().toLowerCase();
  const visibleEntries = useMemo(() => {
    if (!query) return entries;
    return entries.filter((e) => e.label.toLowerCase().includes(query));
  }, [entries, query]);

  const visibleBookmarks = useMemo(() => {
    if (!query) return bookmarks;
    return bookmarks.filter(
      (b) =>
        b.label.toLowerCase().includes(query) ||
        b.preview.toLowerCase().includes(query)
    );
  }, [bookmarks, query]);

  const moveScene = (sceneIdx: number, delta: -1 | 1) => {
    const target = sceneIdx + delta;
    if (target < 0 || target >= sceneIds.length) return;
    const next = [...sceneIds];
    const [moved] = next.splice(sceneIdx, 1);
    next.splice(target, 0, moved);
    onReorderScenes(next);
  };

  if (!open) return null;

  return (
    <>
      <div
        className="drawer-backdrop"
        aria-hidden="true"
        onClick={() => onCloseDrawer(true)}
      />
      <aside
        className="scene-navigator"
        data-tour="scene-navigator"
        dir={dir}
        lang={locale}
        aria-label={t.navigatorTitle}
        onKeyDown={(e) => {
          if (e.key === "Escape") onCloseDrawer(true);
        }}
      >
        <div className="navigator-header">
          <h2 className="navigator-title">
            {navTab === "scenes"
              ? t.navigatorTitle
              : isFa
              ? "نشانک‌ها"
              : "Bookmarks"}
          </h2>
          <div className="navigator-header-end">
            <span className="navigator-count">
              {navTab === "scenes"
                ? t.sceneCountLabel(sceneIds.length)
                : isFa
                ? `${formatNumber(bookmarks.length, locale)} نشانک`
                : `${bookmarks.length}`}
            </span>
            <button
              type="button"
              className="icon-action-btn navigator-close-btn"
              onClick={() => onCloseDrawer(true)}
              aria-label={t.close}
              title={t.close}
            >
              <X size={16} aria-hidden="true" />
            </button>
          </div>
        </div>

        <div className="navigator-tabs" role="tablist" aria-label={isFa ? "بخش‌های فهرست صحنه‌ها" : "Navigator sections"}>
          <button
            type="button"
            role="tab"
            aria-selected={navTab === "scenes"}
            className={navTab === "scenes" ? "navigator-tab navigator-tab--active" : "navigator-tab"}
            onClick={() => setNavTab("scenes")}
          >
            <span>{isFa ? "صحنه‌ها" : "Scenes"}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={navTab === "bookmarks"}
            className={navTab === "bookmarks" ? "navigator-tab navigator-tab--active" : "navigator-tab"}
            onClick={() => setNavTab("bookmarks")}
          >
            <Bookmark size={12} aria-hidden="true" />
            <span>
              {isFa
                ? `نشانک‌ها (${formatNumber(bookmarks.length, locale)})`
                : `Bookmarks (${bookmarks.length})`}
            </span>
          </button>
        </div>

        <div className="navigator-filter-wrap">
          <input
            type="search"
            dir={resolveTextDirection(filter, dir)}
            className="navigator-filter"
            placeholder={
              navTab === "scenes"
                ? t.navigatorFilterPlaceholder
                : isFa
                ? "جستجو در نشانک‌ها..."
                : "Filter bookmarks..."
            }
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          />
        </div>

        {navTab === "scenes" ? (
          sceneIds.length === 0 ? (
            <div className="navigator-empty">
              <span>{t.navigatorEmpty}</span>
              <button
                type="button"
                className="tool-btn tool-btn--primary"
                onClick={onAddFirstScene}
              >
                <Plus size={15} aria-hidden="true" />
                <span>{t.navigatorAddFirstScene}</span>
              </button>
            </div>
          ) : (
            <ul className="navigator-list">
              {visibleEntries.map((entry) => {
                if (entry.kind === "act") {
                  return (
                    <li key={entry.id} className="navigator-act">
                      <bdi>{entry.label}</bdi>
                    </li>
                  );
                }
                const idx = entry.sceneOrderIdx ?? 0;
                return (
                  <li
                    key={entry.id}
                    className={
                      entry.omitted
                        ? "navigator-scene navigator-scene--omitted"
                        : "navigator-scene"
                    }
                  >
                    <button
                      type="button"
                      className="navigator-scene-btn"
                      onClick={() => onJumpToBlock(entry.id)}
                    >
                      <span className="navigator-scene-num">
                        {entry.sceneNumber}
                      </span>
                      <span className="navigator-scene-text">
                        <span className="navigator-scene-heading">
                          <bdi>{entry.label}</bdi>
                        </span>
                        <span className="navigator-scene-meta">
                          {t.pageLabel(entry.pageNumber ?? 1)}
                        </span>
                      </span>
                    </button>
                    {!query && sceneIds.length > 1 && (
                      <div className="navigator-reorder">
                        <button
                          type="button"
                          className="icon-mini-btn"
                          aria-label={t.moveSceneUp}
                          disabled={idx === 0}
                          onClick={() => moveScene(idx, -1)}
                        >
                          <ArrowUp size={12} aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          className="icon-mini-btn"
                          aria-label={t.moveSceneDown}
                          disabled={idx === sceneIds.length - 1}
                          onClick={() => moveScene(idx, 1)}
                        >
                          <ArrowDown size={12} aria-hidden="true" />
                        </button>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )
        ) : visibleBookmarks.length === 0 ? (
          <div className="navigator-empty">
            <span>
              {isFa
                ? "هنوز نشانکی ثبت نشده است. با راست‌کلیک روی هر پاراگراف یا Ctrl+Alt+B نشانک بسازید."
                : "No bookmarks yet. Right-click any block or press Ctrl+Alt+B to bookmark it."}
            </span>
          </div>
        ) : (
          <ul className="navigator-list">
            {visibleBookmarks.map((bm) => (
              <li key={bm.blockId} className="navigator-scene navigator-bookmark">
                <button
                  type="button"
                  className="navigator-scene-btn"
                  onClick={() => onJumpToBlock(bm.blockId)}
                >
                  <Bookmark size={13} className="navigator-bookmark-icon" aria-hidden="true" />
                  <span className="navigator-scene-text">
                    <span className="navigator-scene-heading">
                      <bdi>{bm.label}</bdi>
                    </span>
                    <span className="navigator-scene-meta">
                      {t.pageLabel(bm.pageNumber)}
                      {bm.preview ? ` · ${bm.preview}` : ""}
                    </span>
                  </span>
                </button>
                {onRemoveBookmark && (
                  <button
                    type="button"
                    className="icon-mini-btn"
                    aria-label={
                      isFa ? `حذف نشانک «${bm.label}»` : `Remove bookmark "${bm.label}"`
                    }
                    onClick={() => onRemoveBookmark(bm.blockId)}
                  >
                    <X size={12} aria-hidden="true" />
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </aside>
    </>
  );
}
