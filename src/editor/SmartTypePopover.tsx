import { useEffect } from "react";
import type { Locale } from "../i18n/messages";
import { MESSAGES } from "../i18n/messages";

export interface SmartTypePopoverProps {
  open: boolean;
  items: string[];
  activeIndex: number;
  position: { top: number; inlineStart: number };
  dir: "rtl" | "ltr";
  locale: Locale;
  onSelect: (value: string) => void;
  onHover: (index: number) => void;
  onClose: () => void;
}

export function SmartTypePopover({
  open,
  items,
  activeIndex,
  position,
  dir,
  locale,
  onSelect,
  onHover,
  onClose,
}: SmartTypePopoverProps) {
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target?.closest("[data-smart-type-popover='true']")) {
        onClose();
      }
    };
    window.addEventListener("pointerdown", onPointerDown);
    return () => window.removeEventListener("pointerdown", onPointerDown);
  }, [open, onClose]);

  if (!open || items.length === 0) return null;

  const t = MESSAGES[locale];

  return (
    <ul
      role="listbox"
      aria-label={t.smartTypeLabel}
      data-smart-type-popover="true"
      className="smart-type-popover"
      dir={dir}
      style={{
        insetBlockStart: `${Math.max(56, position.top)}px`,
        insetInlineStart: `${Math.max(12, position.inlineStart)}px`,
      }}
    >
      {items.map((item, idx) => {
        const selected = idx === activeIndex;
        return (
          <li
            key={item}
            role="option"
            aria-selected={selected}
            className={
              selected ? "smart-type-option smart-type-option--active" : "smart-type-option"
            }
            onMouseEnter={() => onHover(idx)}
            onMouseDown={(e) => {
              e.preventDefault();
              onSelect(item);
            }}
          >
            <bdi>{item}</bdi>
          </li>
        );
      })}
    </ul>
  );
}
