import { useMemo } from "react";
import { Map as MapIcon, X } from "lucide-react";
import type { Locale } from "../i18n/messages";
import { formatNumber } from "../i18n/messages";
import { buildStoryMapSegments } from "../ipc/studioTools";
import type { PaginationMap, ScriptBlock } from "../ipc/types";

export interface StoryMapBarProps {
  open: boolean;
  blocks: ScriptBlock[];
  pagination: PaginationMap;
  activeBlockId: string | null;
  locale: Locale;
  dir: "rtl" | "ltr";
  onJumpToScene: (sceneBlockId: string) => void;
  onClose: () => void;
}

export function StoryMapBar({
  open,
  blocks,
  pagination,
  activeBlockId,
  locale,
  dir,
  onJumpToScene,
  onClose,
}: StoryMapBarProps) {
  const isFa = locale === "fa";

  const segments = useMemo(
    () => buildStoryMapSegments(blocks, pagination),
    [blocks, pagination]
  );

  const activeSceneId = useMemo(() => {
    if (!activeBlockId) return segments[0]?.scene_block_id ?? null;
    const idx = blocks.findIndex((b) => b.id === activeBlockId);
    if (idx < 0) return null;
    for (let i = idx; i >= 0; i -= 1) {
      if (blocks[i]?.kind === "scene_heading") {
        return blocks[i].id;
      }
    }
    return segments[0]?.scene_block_id ?? null;
  }, [activeBlockId, blocks, segments]);

  const totalEighths = useMemo(
    () => segments.reduce((sum, s) => sum + Math.max(1, s.eighths), 0),
    [segments]
  );

  if (!open) return null;

  return (
    <section
      className="story-map-bar"
      data-tour="story-map"
      dir={dir}
      lang={locale}
      aria-label={isFa ? "نوار نقشه داستان و ریتم صحنه‌ها" : "Story Map Pacing Strip"}
    >
      <div className="story-map-meta">
        <MapIcon size={14} aria-hidden="true" />
        <span className="story-map-title">
          {isFa ? "نقشه داستان" : "Story Map"}
        </span>
        <span className="story-map-stats">
          {isFa
            ? `${formatNumber(segments.length, locale)} صحنه · ${formatNumber(pagination.total_pages, locale)} ص`
            : `${segments.length} sc · ${pagination.total_pages}p`}
        </span>
      </div>

      {segments.length === 0 ? (
        <div className="story-map-empty">
          {isFa
            ? "برای نمایش ریتم صحنه‌ها، حداقل یک عنوان صحنه اضافه کنید."
            : "Add at least one scene heading to visualize pacing."}
        </div>
      ) : (
        <div
          className="story-map-track"
          role="list"
          aria-label={isFa ? "بخش‌های صحنه" : "Scene pacing segments"}
        >
          {segments.map((seg) => {
            const weight = Math.max(1, seg.eighths);
            const isActive = seg.scene_block_id === activeSceneId;
            const numLabel =
              seg.scene_number || formatNumber(seg.scene_index, locale);
            const pageSpan =
              seg.start_page === seg.end_page
                ? isFa
                  ? `ص ${formatNumber(seg.start_page, locale)}`
                  : `p.${seg.start_page}`
                : isFa
                ? `ص ${formatNumber(seg.start_page, locale)}–${formatNumber(seg.end_page, locale)}`
                : `p.${seg.start_page}-${seg.end_page}`;
            const titleText = `${seg.act_title ? `${seg.act_title} — ` : ""}${
              isFa ? `صحنه ${numLabel}` : `Scene ${numLabel}`
            }: ${seg.heading || "—"} (${pageSpan} · ${formatNumber(seg.eighths, locale)}/8)`;

            return (
              <button
                key={seg.scene_block_id}
                type="button"
                role="listitem"
                className={[
                  "story-map-segment",
                  isActive ? "story-map-segment--active" : "",
                  seg.omitted ? "story-map-segment--omitted" : "",
                  seg.starts_new_act ? "story-map-segment--act-break" : "",
                ]
                  .filter(Boolean)
                  .join(" ")}
                data-color-tag={seg.color_tag ?? undefined}
                style={{
                  flexGrow: weight,
                  flexBasis: `${Math.max(2.5, (weight / Math.max(1, totalEighths)) * 100)}%`,
                }}
                title={titleText}
                aria-label={titleText}
                aria-current={isActive ? "location" : undefined}
                onClick={() => onJumpToScene(seg.scene_block_id)}
              >
                <span className="story-map-seg-num">{numLabel}</span>
              </button>
            );
          })}
        </div>
      )}

      <button
        type="button"
        className="icon-btn icon-btn--xs"
        aria-label={isFa ? "بستن نقشه داستان" : "Hide Story Map"}
        title={isFa ? "بستن نقشه داستان" : "Hide Story Map"}
        onClick={onClose}
      >
        <X size={13} aria-hidden="true" />
      </button>
    </section>
  );
}
