import { useMemo, useState } from "react";
import { ArrowLeft, ArrowRight, ExternalLink, Plus } from "lucide-react";
import { resolveTextDirection } from "../ipc/persianLocal";
import type { PaginationMap, ScriptBlock } from "../ipc/types";
import {
  CARD_COLOR_TAGS,
  formatNumber,
  MESSAGES,
  type CardColorTag,
  type Locale,
} from "../i18n/messages";

export interface IndexCardsViewProps {
  blocks: ScriptBlock[];
  pagination: PaginationMap;
  locale: Locale;
  dir: "rtl" | "ltr";
  onUpdateScene: (
    sceneId: string,
    patch: { text?: string; synopsis?: string | null; color_tag?: string | null }
  ) => void;
  onReorderScenes: (sceneIds: string[]) => void;
  onJumpToScene: (sceneId: string) => void;
  onAddScene: () => void;
}

interface SceneCardEntry {
  block: ScriptBlock;
  orderIndex: number;
  actTitle: string | null;
  pageNumber: number | null;
}

function isColorTag(value: string | null): value is CardColorTag {
  return value !== null && (CARD_COLOR_TAGS as readonly string[]).includes(value);
}

export function IndexCardsView({
  blocks,
  pagination,
  locale,
  dir,
  onUpdateScene,
  onReorderScenes,
  onJumpToScene,
  onAddScene,
}: IndexCardsViewProps) {
  const t = MESSAGES[locale];
  const [query, setQuery] = useState("");
  const [colorFilter, setColorFilter] = useState<CardColorTag | "all">("all");

  const pageMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const loc of pagination.block_locations) {
      map.set(loc.block_id, loc.start_page);
    }
    return map;
  }, [pagination.block_locations]);

  const allScenes = useMemo<SceneCardEntry[]>(() => {
    const entries: SceneCardEntry[] = [];
    let currentAct: string | null = null;
    for (const block of blocks) {
      if (block.kind === "act_heading") {
        currentAct = block.text.trim() || null;
      } else if (block.kind === "scene_heading") {
        entries.push({
          block,
          orderIndex: entries.length,
          actTitle: currentAct,
          pageNumber: pageMap.get(block.id) ?? null,
        });
      }
    }
    return entries;
  }, [blocks, pageMap]);

  const visibleScenes = useMemo(() => {
    const q = query.trim().toLowerCase();
    return allScenes.filter(({ block }) => {
      if (colorFilter !== "all" && block.color_tag !== colorFilter) return false;
      if (!q) return true;
      return (
        block.text.toLowerCase().includes(q) ||
        (block.synopsis ?? "").toLowerCase().includes(q)
      );
    });
  }, [allScenes, query, colorFilter]);

  const handleMove = (fromIdx: number, delta: -1 | 1) => {
    const toIdx = fromIdx + delta;
    if (toIdx < 0 || toIdx >= allScenes.length) return;
    const ids = allScenes.map((entry) => entry.block.id);
    const [moved] = ids.splice(fromIdx, 1);
    ids.splice(toIdx, 0, moved);
    onReorderScenes(ids);
  };

  const PrevIcon = dir === "rtl" ? ArrowRight : ArrowLeft;
  const NextIcon = dir === "rtl" ? ArrowLeft : ArrowRight;

  return (
    <section
      className="index-cards-view"
      dir={dir}
      lang={locale}
      aria-labelledby="index-cards-heading"
    >
      <header className="view-header">
        <div>
          <h2 id="index-cards-heading" className="view-title">
            {t.indexCardsTitle}{" "}
            <span className="view-count">({t.sceneCountLabel(allScenes.length)})</span>
          </h2>
          <p className="view-subtitle">{t.indexCardsSubtitle}</p>
        </div>

        <button type="button" className="modal-btn modal-btn--primary" onClick={onAddScene}>
          <Plus size={16} aria-hidden="true" />
          <span>{t.indexCardsAddScene}</span>
        </button>
      </header>

      <div className="view-controls">
        <input
          type="search"
          dir={resolveTextDirection(query, dir)}
          className="form-input view-search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t.indexCardsFilterPlaceholder}
          aria-label={t.indexCardsFilterPlaceholder}
        />

        <div className="color-filter-bar" role="group" aria-label={t.colorTagLabel}>
          <button
            type="button"
            className={
              colorFilter === "all"
                ? "filter-chip filter-chip--active"
                : "filter-chip"
            }
            aria-pressed={colorFilter === "all"}
            onClick={() => setColorFilter("all")}
          >
            {t.allColors}
          </button>
          {CARD_COLOR_TAGS.map((tag) => (
            <button
              key={tag}
              type="button"
              className={
                colorFilter === tag
                  ? "filter-chip filter-chip--active"
                  : "filter-chip"
              }
              aria-pressed={colorFilter === tag}
              onClick={() => setColorFilter(tag)}
            >
              <span className="swatch-dot" data-swatch={tag} aria-hidden="true" />
              <span>{t.colorNames[tag]}</span>
            </button>
          ))}
        </div>
      </div>

      {allScenes.length === 0 ? (
        <div className="empty-state-panel">
          <p>{t.indexCardsEmpty}</p>
          <button type="button" className="modal-btn modal-btn--primary" onClick={onAddScene}>
            <Plus size={16} aria-hidden="true" />
            <span>{t.navigatorAddFirstScene}</span>
          </button>
        </div>
      ) : visibleScenes.length === 0 ? (
        <div className="empty-state-panel">
          <p>{t.indexCardsEmpty}</p>
        </div>
      ) : (
        <div className="cards-grid">
          {visibleScenes.map(({ block, orderIndex, actTitle, pageNumber }) => {
            const activeTag = isColorTag(block.color_tag) ? block.color_tag : "none";
            const sceneNum = block.scene_number || formatNumber(orderIndex + 1, locale);
            return (
              <article
                key={block.id}
                className="index-card"
                data-color-tag={block.color_tag ?? ""}
                data-scene-card-id={block.id}
              >
                <div className="index-card-top">
                  <div className="index-card-badges">
                    <span className="scene-badge">{sceneNum}</span>
                    {pageNumber !== null && (
                      <span className="meta-badge">{t.pageLabel(pageNumber)}</span>
                    )}
                    {actTitle && (
                      <span className="meta-badge">
                        <bdi>{actTitle}</bdi>
                      </span>
                    )}
                  </div>

                  <div className="index-card-controls">
                    <button
                      type="button"
                      className="icon-action-btn"
                      aria-label={t.moveCardPrev}
                      title={t.moveCardPrev}
                      disabled={orderIndex === 0}
                      onClick={() => handleMove(orderIndex, -1)}
                    >
                      <PrevIcon size={15} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      className="icon-action-btn"
                      aria-label={t.moveCardNext}
                      title={t.moveCardNext}
                      disabled={orderIndex === allScenes.length - 1}
                      onClick={() => handleMove(orderIndex, 1)}
                    >
                      <NextIcon size={15} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      className="icon-action-btn"
                      aria-label={t.openInScript}
                      title={t.openInScript}
                      onClick={() => onJumpToScene(block.id)}
                    >
                      <ExternalLink size={15} aria-hidden="true" />
                    </button>
                  </div>
                </div>

                <label className="card-field">
                  <span className="card-field-label">{t.sceneHeadingLabel}</span>
                  <input
                    type="text"
                    dir={resolveTextDirection(block.text, dir)}
                    className="form-input form-input--compact"
                    value={block.text}
                    placeholder={t.untitled}
                    onChange={(e) => onUpdateScene(block.id, { text: e.target.value })}
                  />
                </label>

                <label className="card-field">
                  <span className="card-field-label">{t.sceneSynopsisLabel}</span>
                  <textarea
                    dir={resolveTextDirection(block.synopsis ?? "", dir)}
                    rows={3}
                    className="form-textarea form-textarea--compact"
                    value={block.synopsis ?? ""}
                    placeholder={t.sceneSynopsisPlaceholder}
                    onChange={(e) =>
                      onUpdateScene(block.id, {
                        synopsis: e.target.value.length > 0 ? e.target.value : null,
                      })
                    }
                  />
                </label>

                <div className="index-card-footer">
                  <div
                    className="color-swatch-row"
                    role="radiogroup"
                    aria-label={t.colorTagLabel}
                  >
                    <button
                      type="button"
                      role="radio"
                      aria-checked={activeTag === "none"}
                      aria-label={t.colorNames.none}
                      title={t.colorNames.none}
                      className={
                        activeTag === "none"
                          ? "color-swatch color-swatch--none color-swatch--selected"
                          : "color-swatch color-swatch--none"
                      }
                      onClick={() => onUpdateScene(block.id, { color_tag: null })}
                    />
                    {CARD_COLOR_TAGS.map((tag) => (
                      <button
                        key={tag}
                        type="button"
                        role="radio"
                        aria-checked={activeTag === tag}
                        aria-label={t.colorNames[tag]}
                        title={t.colorNames[tag]}
                        data-swatch={tag}
                        className={
                          activeTag === tag
                            ? "color-swatch color-swatch--selected"
                            : "color-swatch"
                        }
                        onClick={() => onUpdateScene(block.id, { color_tag: tag })}
                      />
                    ))}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
