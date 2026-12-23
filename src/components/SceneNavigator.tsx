import { useMemo, useState } from "react";
import { ArrowDown, ArrowUp, Plus } from "lucide-react";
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
}

interface NavEntry {
  kind: "act" | "scene";
  id: string;
  label: string;
  sceneNumber?: string;
  sceneOrderIdx?: number;
  pageNumber?: number;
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
}: SceneNavigatorProps) {
  const t = MESSAGES[locale];
  const [filter, setFilter] = useState("");

  const { entries, sceneIds } = useMemo(() => {
    const pageByBlock = new Map<string, number>();
    for (const loc of pagination.block_locations) {
      pageByBlock.set(loc.block_id, loc.start_page);
    }
    const list: NavEntry[] = [];
    const ids: string[] = [];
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
        });
      }
    }
    return { entries: list, sceneIds: ids };
  }, [blocks, pagination, locale, t]);

  const query = filter.trim().toLowerCase();
  const visibleEntries = useMemo(() => {
    if (!query) return entries;
    return entries.filter((e) => e.label.toLowerCase().includes(query));
  }, [entries, query]);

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
        dir={dir}
        lang={locale}
        aria-label={t.navigatorTitle}
        onKeyDown={(e) => {
          if (e.key === "Escape") onCloseDrawer(true);
        }}
      >
        <div className="navigator-header">
          <h2 className="navigator-title">{t.navigatorTitle}</h2>
          <span className="navigator-count">
            {t.sceneCountLabel(sceneIds.length)}
          </span>
        </div>

        <div className="navigator-filter-wrap">
          <input
            type="search"
            dir={resolveTextDirection(filter, dir)}
            className="navigator-filter"
            placeholder={t.navigatorFilterPlaceholder}
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          />
        </div>

        {sceneIds.length === 0 ? (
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
                <li key={entry.id} className="navigator-scene">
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
        )}
      </aside>
    </>
  );
}
