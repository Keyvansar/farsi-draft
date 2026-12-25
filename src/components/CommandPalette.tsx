import { useEffect, useMemo, useRef, useState } from "react";
import {
  Bookmark,
  Command,
  FileText,
  Film,
  Search,
  Sparkles,
  Users,
  X,
} from "lucide-react";
import type { Locale } from "../i18n/messages";
import type { ScriptBlock, TemplateDefinition } from "../ipc/types";

export interface PaletteCommandItem {
  id: string;
  group: "command" | "template" | "scene" | "bookmark" | "character";
  label: string;
  subtitle?: string;
  shortcut?: string;
  keywords?: string;
  action: () => void;
}

export interface CommandPaletteProps {
  open: boolean;
  locale: Locale;
  dir: "rtl" | "ltr";
  commands: PaletteCommandItem[];
  templates: TemplateDefinition[];
  blocks: ScriptBlock[];
  characters: string[];
  onApplyTemplate: (templateId: string) => void;
  onJumpToBlock: (blockId: string) => void;
  onHighlightCharacter: (name: string) => void;
  onClose: () => void;
}

function normalizeQuery(text: string): string {
  return text
    .replace(/[\u064A\u0649]/g, "ی")
    .replace(/\u0643/g, "ک")
    .toLowerCase()
    .trim();
}

export function CommandPalette({
  open,
  locale,
  dir,
  commands,
  templates,
  blocks,
  characters,
  onApplyTemplate,
  onJumpToBlock,
  onHighlightCharacter,
  onClose,
}: CommandPaletteProps) {
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setQuery("");
    setActiveIndex(0);
    const timer = window.setTimeout(() => inputRef.current?.focus(), 10);
    return () => window.clearTimeout(timer);
  }, [open]);

  const allItems = useMemo<PaletteCommandItem[]>(() => {
    const isFa = locale === "fa";
    const sceneItems: PaletteCommandItem[] = blocks
      .filter((b) => b.kind === "scene_heading" || b.kind === "act_heading")
      .map((b) => ({
        id: `scene:${b.id}`,
        group: "scene" as const,
        label: b.text.trim() || (isFa ? "(صحنه بدون عنوان)" : "(Untitled scene)"),
        subtitle: b.scene_number ? (isFa ? `صحنه ${b.scene_number}` : `Scene ${b.scene_number}`) : undefined,
        keywords: `${b.scene_number ?? ""} ${b.synopsis ?? ""}`,
        action: () => onJumpToBlock(b.id),
      }));

    const templateItems: PaletteCommandItem[] = templates.map((tpl) => ({
      id: `tpl:${tpl.id}`,
      group: "template" as const,
      label: isFa ? tpl.name_fa : tpl.name_en,
      subtitle: isFa ? "اعمال قالب" : "Apply template",
      keywords: `${tpl.name_fa} ${tpl.name_en} ${tpl.id}`,
      action: () => onApplyTemplate(tpl.id),
    }));

    const charItems: PaletteCommandItem[] = characters.map((name) => ({
      id: `char:${name}`,
      group: "character" as const,
      label: name,
      subtitle: isFa ? "برجسته‌سازی دیالوگ‌های این شخصیت" : "Highlight character lines",
      keywords: name,
      action: () => onHighlightCharacter(name),
    }));

    const bookmarkItems: PaletteCommandItem[] = blocks
      .filter((b) => Boolean(b.bookmark_label && b.bookmark_label.trim()))
      .map((b) => ({
        id: `bm:${b.id}`,
        group: "bookmark" as const,
        label: b.bookmark_label!.trim(),
        subtitle: b.text.trim().slice(0, 48) || (isFa ? "نشانک" : "Bookmark"),
        keywords: `bookmark نشانک ${b.bookmark_label ?? ""} ${b.text}`,
        action: () => onJumpToBlock(b.id),
      }));

    return [...commands, ...bookmarkItems, ...sceneItems, ...templateItems, ...charItems];
  }, [
    blocks,
    characters,
    commands,
    locale,
    onApplyTemplate,
    onHighlightCharacter,
    onJumpToBlock,
    templates,
  ]);

  const filtered = useMemo(() => {
    const q = normalizeQuery(query);
    if (!q) return allItems.slice(0, 28);
    const terms = q.split(/\s+/).filter(Boolean);
    return allItems
      .filter((item) => {
        const hay = normalizeQuery(
          `${item.label} ${item.subtitle ?? ""} ${item.keywords ?? ""} ${item.shortcut ?? ""}`
        );
        return terms.every((term) => hay.includes(term));
      })
      .slice(0, 32);
  }, [allItems, query]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  if (!open) return null;

  const isFa = locale === "fa";

  const groupLabel = (group: PaletteCommandItem["group"]) => {
    if (group === "command") return isFa ? "دستور" : "Command";
    if (group === "bookmark") return isFa ? "نشانک" : "Bookmark";
    if (group === "scene") return isFa ? "صحنه" : "Scene";
    if (group === "template") return isFa ? "قالب" : "Template";
    return isFa ? "شخصیت" : "Cast";
  };

  const renderIcon = (group: PaletteCommandItem["group"]) => {
    if (group === "bookmark") return <Bookmark size={14} aria-hidden="true" />;
    if (group === "scene") return <Film size={14} aria-hidden="true" />;
    if (group === "template") return <FileText size={14} aria-hidden="true" />;
    if (group === "character") return <Users size={14} aria-hidden="true" />;
    return <Sparkles size={14} aria-hidden="true" />;
  };

  const runSelected = (item: PaletteCommandItem | undefined) => {
    if (!item) return;
    onClose();
    item.action();
  };

  return (
    <div
      className="command-palette-backdrop"
      dir={dir}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="command-palette"
        role="dialog"
        aria-modal="true"
        aria-label={isFa ? "جست‌وجوی سریع" : "Command Palette"}
      >
        <div className="command-palette-header">
          <Search size={16} aria-hidden="true" className="command-palette-search-icon" />
          <input
            ref={inputRef}
            type="text"
            className="command-palette-input"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={
              isFa
                ? "جستجوی دستور، صحنه، قالب یا شخصیت..."
                : "Search commands, scenes, templates, or cast..."
            }
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                e.preventDefault();
                onClose();
              } else if (e.key === "ArrowDown") {
                e.preventDefault();
                setActiveIndex((i) =>
                  filtered.length === 0 ? 0 : (i + 1) % filtered.length
                );
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setActiveIndex((i) =>
                  filtered.length === 0
                    ? 0
                    : (i - 1 + filtered.length) % filtered.length
                );
              } else if (e.key === "Enter") {
                e.preventDefault();
                runSelected(filtered[activeIndex]);
              }
            }}
          />
          <button
            type="button"
            className="icon-btn"
            aria-label={isFa ? "بستن" : "Close"}
            onClick={onClose}
          >
            <X size={15} aria-hidden="true" />
          </button>
        </div>

        <ul className="command-palette-list" role="listbox">
          {filtered.length === 0 ? (
            <li className="command-palette-empty">
              <Command size={16} aria-hidden="true" />
              <span>{isFa ? "موردی یافت نشد." : "No matching commands."}</span>
            </li>
          ) : (
            filtered.map((item, idx) => (
              <li key={item.id} role="option" aria-selected={idx === activeIndex}>
                <button
                  type="button"
                  className={
                    idx === activeIndex
                      ? "command-palette-item command-palette-item--active"
                      : "command-palette-item"
                  }
                  onMouseEnter={() => setActiveIndex(idx)}
                  onClick={() => runSelected(item)}
                >
                  <span className="command-palette-item-main">
                    <span className="command-palette-icon">{renderIcon(item.group)}</span>
                    <span className="command-palette-texts">
                      <span className="command-palette-title">{item.label}</span>
                      {item.subtitle && (
                        <span className="command-palette-sub">{item.subtitle}</span>
                      )}
                    </span>
                  </span>
                  <span className="command-palette-meta">
                    <span className="command-palette-badge">{groupLabel(item.group)}</span>
                    {item.shortcut && (
                      <kbd className="command-palette-kbd" dir="ltr">
                        {item.shortcut}
                      </kbd>
                    )}
                  </span>
                </button>
              </li>
            ))
          )}
        </ul>
      </div>
    </div>
  );
}
