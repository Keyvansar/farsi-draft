import type { TutorialPlacement } from "./tutorialSteps";

export interface RectBox {
  top: number;
  left: number;
  width: number;
  height: number;
}

export interface ViewportSize {
  width: number;
  height: number;
}

export interface CardSize {
  width: number;
  height: number;
}

export interface SpotlightCutout {
  x: number;
  y: number;
  width: number;
  height: number;
  radius: number;
}

export interface PopoverLayout {
  mode: "centered" | "anchored" | "bottom-sheet";
  top: number;
  left: number;
  placement: TutorialPlacement;
}

const EDGE_MARGIN = 16;
const GAP = 14;
const CUTOUT_PADDING = 6;

export function computeSpotlightCutout(
  targetRect: RectBox | null,
  viewport: ViewportSize
): SpotlightCutout | null {
  if (!targetRect || targetRect.width <= 0 || targetRect.height <= 0) return null;
  const x = Math.max(4, targetRect.left - CUTOUT_PADDING);
  const y = Math.max(4, targetRect.top - CUTOUT_PADDING);
  const right = Math.min(viewport.width - 4, targetRect.left + targetRect.width + CUTOUT_PADDING);
  const bottom = Math.min(viewport.height - 4, targetRect.top + targetRect.height + CUTOUT_PADDING);
  const width = Math.max(24, right - x);
  const height = Math.max(24, bottom - y);
  return { x, y, width, height, radius: 10 };
}

function clamp(val: number, min: number, max: number): number {
  if (max < min) return min;
  return Math.max(min, Math.min(max, val));
}

function resolvePhysicalSide(
  placement: TutorialPlacement,
  dir: "rtl" | "ltr"
): "center" | "top" | "bottom" | "left" | "right" {
  if (placement === "inline-start") return dir === "rtl" ? "right" : "left";
  if (placement === "inline-end") return dir === "rtl" ? "left" : "right";
  return placement;
}

/**
 * Computes a collision-free, viewport-clamped position for the tutorial coachmark card.
 * On narrow screens (< 640px) returns bottom-sheet mode so the card never clips or overflows.
 */
export function computePopoverLayout(
  cutout: SpotlightCutout | null,
  preferredPlacement: TutorialPlacement,
  viewport: ViewportSize,
  card: CardSize,
  dir: "rtl" | "ltr"
): PopoverLayout {
  if (viewport.width < 640) {
    return {
      mode: "bottom-sheet",
      top: Math.max(EDGE_MARGIN, viewport.height - card.height - EDGE_MARGIN),
      left: EDGE_MARGIN,
      placement: "bottom",
    };
  }

  if (!cutout || preferredPlacement === "center") {
    return {
      mode: "centered",
      top: clamp(Math.round((viewport.height - card.height) / 2), EDGE_MARGIN, viewport.height - card.height - EDGE_MARGIN),
      left: clamp(Math.round((viewport.width - card.width) / 2), EDGE_MARGIN, viewport.width - card.width - EDGE_MARGIN),
      placement: "center",
    };
  }

  const primary = resolvePhysicalSide(preferredPlacement, dir);
  const fallbackOrder: Array<"bottom" | "top" | "left" | "right"> =
    primary === "bottom"
      ? ["bottom", "top", "left", "right"]
      : primary === "top"
      ? ["top", "bottom", "left", "right"]
      : primary === "left"
      ? ["left", "right", "bottom", "top"]
      : primary === "right"
      ? ["right", "left", "bottom", "top"]
      : ["bottom", "top", "left", "right"];

  const space = {
    top: cutout.y - EDGE_MARGIN,
    bottom: viewport.height - (cutout.y + cutout.height) - EDGE_MARGIN,
    left: cutout.x - EDGE_MARGIN,
    right: viewport.width - (cutout.x + cutout.width) - EDGE_MARGIN,
  };

  let chosen: "bottom" | "top" | "left" | "right" = fallbackOrder[0];
  let fits = false;
  for (const side of fallbackOrder) {
    const needed = side === "top" || side === "bottom" ? card.height + GAP : card.width + GAP;
    if (space[side] >= needed) {
      chosen = side;
      fits = true;
      break;
    }
  }

  if (!fits) {
    // Pick the side with the largest relative headroom
    const scored = fallbackOrder.map((side) => {
      const needed = side === "top" || side === "bottom" ? card.height + GAP : card.width + GAP;
      return { side, ratio: space[side] / Math.max(1, needed) };
    });
    scored.sort((a, b) => b.ratio - a.ratio);
    chosen = scored[0].side;
  }

  let top = EDGE_MARGIN;
  let left = EDGE_MARGIN;

  if (chosen === "bottom") {
    top = cutout.y + cutout.height + GAP;
    left = cutout.x + (cutout.width - card.width) / 2;
  } else if (chosen === "top") {
    top = cutout.y - card.height - GAP;
    left = cutout.x + (cutout.width - card.width) / 2;
  } else if (chosen === "left") {
    top = cutout.y + Math.min(24, Math.max(0, (cutout.height - card.height) / 2));
    left = cutout.x - card.width - GAP;
  } else {
    top = cutout.y + Math.min(24, Math.max(0, (cutout.height - card.height) / 2));
    left = cutout.x + cutout.width + GAP;
  }

  const clampedTop = clamp(Math.round(top), EDGE_MARGIN, viewport.height - card.height - EDGE_MARGIN);
  const clampedLeft = clamp(Math.round(left), EDGE_MARGIN, viewport.width - card.width - EDGE_MARGIN);

  const logicalPlacement: TutorialPlacement =
    chosen === "left"
      ? dir === "rtl"
        ? "inline-end"
        : "inline-start"
      : chosen === "right"
      ? dir === "rtl"
        ? "inline-start"
        : "inline-end"
      : chosen;

  return {
    mode: "anchored",
    top: clampedTop,
    left: clampedLeft,
    placement: logicalPlacement,
  };
}
