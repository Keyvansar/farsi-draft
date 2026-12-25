import { useEffect, useMemo, useState } from "react";
import {
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  EyeOff,
  FileSpreadsheet,
  GitBranch,
  Lock,
  MessageSquarePlus,
  Mic2,
  Pause,
  Play,
  Printer,
  RefreshCw,
  RotateCcw,
  StickyNote,
  Tag,
  Target,
  Trash2,
  Unlock,
  Users,
  X,
} from "lucide-react";
import type { Locale } from "../i18n/messages";
import { formatNumber, MESSAGES } from "../i18n/messages";
import { ipc } from "../ipc/client";
import { generateId } from "../ipc/persianLocal";
import type {
  PagePreviewSvg,
  ProductionTag,
  RevisionColorId,
  RevisionSet,
  ScriptAnalytics,
  ScriptBlock,
  ScriptMode,
  ScriptNote,
  TagCategory,
} from "../ipc/types";

export type InspectorTab = "notes" | "cast" | "tags" | "revisions" | "goals" | "preview";

export interface StudioInspectorProps {
  open: boolean;
  activeTab: InspectorTab;
  onTabChange: (tab: InspectorTab) => void;
  onClose: () => void;
  locale: Locale;
  dir: "rtl" | "ltr";
  mode: ScriptMode;
  blocks: ScriptBlock[];
  activeBlockId: string | null;
  analytics: ScriptAnalytics | null;
  notes: ScriptNote[];
  onUpdateNotes: (notes: ScriptNote[]) => void;
  highlightedCharacter: string | null;
  onHighlightCharacter: (name: string | null) => void;
  onOpenDialogueTuner?: (characterName: string) => void;
  tags: ProductionTag[];
  tagCategories: TagCategory[];
  tagModeActive: boolean;
  onToggleTagMode: () => void;
  onRemoveTag: (tagId: string) => void;
  onOpenBreakdownReport: () => void;
  revisions: RevisionSet[];
  activeRevisionId: string | null;
  onUpdateRevisions: (revisions: RevisionSet[], activeRevisionId: string | null) => void;
  onClearRevisionMarks: () => void;
  scenesLocked: boolean;
  onToggleSceneLock: () => void;
  onToggleOmitActiveScene: () => void;
  activeSceneOmitted: boolean;
  dailyWordGoal: number;
  defaultSprintMinutes: number;
  onUpdateDailyWordGoal: (goal: number) => void;
  onJumpToBlock: (blockId: string) => void;
  onSprintComplete?: () => void;
  previewRefreshKey?: string | number;
}

const NOTE_COLORS: { id: ScriptNote["color"]; fa: string; en: string }[] = [
  { id: "brass", fa: "کهربایی", en: "Brass" },
  { id: "crimson", fa: "اناری", en: "Crimson" },
  { id: "slate", fa: "سربی", en: "Slate" },
  { id: "sage", fa: "مریم‌گلی", en: "Sage" },
];

const REVISION_COLORS: { id: RevisionColorId; fa: string; en: string }[] = [
  { id: "blue", fa: "آبی", en: "Blue" },
  { id: "pink", fa: "صورتی", en: "Pink" },
  { id: "yellow", fa: "زرد", en: "Yellow" },
  { id: "green", fa: "سبز", en: "Green" },
  { id: "goldenrod", fa: "طلایی", en: "Goldenrod" },
  { id: "buff", fa: "کرم", en: "Buff" },
];

export function StudioInspector({
  open,
  activeTab,
  onTabChange,
  onClose,
  locale,
  dir,
  mode,
  blocks,
  activeBlockId,
  analytics,
  notes,
  onUpdateNotes,
  highlightedCharacter,
  onHighlightCharacter,
  onOpenDialogueTuner,
  tags,
  tagCategories,
  tagModeActive,
  onToggleTagMode,
  onRemoveTag,
  onOpenBreakdownReport,
  revisions,
  activeRevisionId,
  onUpdateRevisions,
  onClearRevisionMarks,
  scenesLocked,
  onToggleSceneLock,
  onToggleOmitActiveScene,
  activeSceneOmitted,
  dailyWordGoal,
  defaultSprintMinutes,
  onUpdateDailyWordGoal,
  onJumpToBlock,
  onSprintComplete,
  previewRefreshKey,
}: StudioInspectorProps) {
  const isFa = locale === "fa";
  const t = MESSAGES[locale];

  const [previewPageIndex, setPreviewPageIndex] = useState(0);
  const [previewIncludeTitlePage, setPreviewIncludeTitlePage] = useState(true);
  const [previewData, setPreviewData] = useState<PagePreviewSvg | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [previewNonce, setPreviewNonce] = useState(0);

  useEffect(() => {
    if (!open || activeTab !== "preview") return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      setPreviewLoading(true);
      setPreviewError(null);
      ipc
        .renderPagePreviewSvg(previewPageIndex, {
          include_title_page: previewIncludeTitlePage,
          include_scene_numbers: true,
        })
        .then((res) => {
          if (cancelled) return;
          setPreviewData(res);
          if (res.page_index !== previewPageIndex) {
            setPreviewPageIndex(res.page_index);
          }
        })
        .catch((err) => {
          if (cancelled) return;
          setPreviewError(err instanceof Error ? err.message : t.printPreviewError);
        })
        .finally(() => {
          if (!cancelled) setPreviewLoading(false);
        });
    }, 450);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [
    open,
    activeTab,
    previewPageIndex,
    previewIncludeTitlePage,
    previewRefreshKey,
    previewNonce,
    t.printPreviewError,
  ]);

  useEffect(() => {
    if (!previewData?.svg) {
      setPreviewUrl(null);
      return;
    }
    const blob = new Blob([previewData.svg], { type: "image/svg+xml;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    setPreviewUrl(url);
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [previewData?.svg]);
  const [selectedTagCat, setSelectedTagCat] = useState<string>("all");

  // Notes composer state
  const [noteDraft, setNoteDraft] = useState("");
  const [noteColor, setNoteColor] = useState<ScriptNote["color"]>("brass");
  const [showResolved, setShowResolved] = useState(false);

  // Revision composer state
  const [revNameDraft, setRevNameDraft] = useState("");
  const [revColorDraft, setRevColorDraft] = useState<RevisionColorId>("blue");

  // Sprint timer state
  const [sprintPresetMin, setSprintPresetMin] = useState(defaultSprintMinutes || 25);
  const [secondsLeft, setSecondsLeft] = useState((defaultSprintMinutes || 25) * 60);
  const [sprintRunning, setSprintRunning] = useState(false);
  const [sprintStartWords, setSprintStartWords] = useState<number | null>(null);

  const currentWords = analytics
    ? analytics.dialogue_words + analytics.action_words
    : 0;

  useEffect(() => {
    if (!sprintRunning) return;
    const timer = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          setSprintRunning(false);
          onSprintComplete?.();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [sprintRunning, onSprintComplete]);

  const blockPreviewMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const b of blocks) {
      map.set(b.id, b.text.trim().slice(0, 64));
    }
    return map;
  }, [blocks]);

  const visibleNotes = useMemo(
    () => notes.filter((n) => (showResolved ? true : !n.resolved)),
    [notes, showResolved]
  );

  const activeBlockPreview =
    (activeBlockId ? blockPreviewMap.get(activeBlockId) : null) ||
    blocks[0]?.text.trim().slice(0, 52) ||
    (isFa ? "پاراگراف فعال" : "Active block");

  const handleAddNote = () => {
    const text = noteDraft.trim();
    if (!text) return;
    const targetBlockId = activeBlockId || blocks[0]?.id;
    if (!targetBlockId) return;
    const next: ScriptNote = {
      id: generateId("note"),
      block_id: targetBlockId,
      body: text,
      color: noteColor,
      resolved: false,
      created_at_utc: new Date().toISOString(),
    };
    onUpdateNotes([next, ...notes]);
    setNoteDraft("");
  };

  const handleToggleResolveNote = (id: string) => {
    onUpdateNotes(notes.map((n) => (n.id === id ? { ...n, resolved: !n.resolved } : n)));
  };

  const handleDeleteNote = (id: string) => {
    onUpdateNotes(notes.filter((n) => n.id !== id));
  };

  const handleCreateRevision = () => {
    const today = new Date().toISOString().slice(0, 10);
    const colorMeta = REVISION_COLORS.find((c) => c.id === revColorDraft);
    const defaultLabel = isFa
      ? `بازبینی ${colorMeta?.fa ?? revColorDraft}`
      : `${colorMeta?.en ?? revColorDraft} Draft`;
    const newSet: RevisionSet = {
      id: generateId("rev"),
      name: revNameDraft.trim() || defaultLabel,
      color: revColorDraft,
      date_label: today,
    };
    onUpdateRevisions([...revisions, newSet], newSet.id);
    setRevNameDraft("");
  };

  const handleDeleteRevision = (revId: string) => {
    const next = revisions.filter((r) => r.id !== revId);
    onUpdateRevisions(next, activeRevisionId === revId ? null : activeRevisionId);
  };

  if (!open) return null;

  const goalPct = Math.min(100, Math.round((currentWords / Math.max(1, dailyWordGoal)) * 100));
  const mm = String(Math.floor(secondsLeft / 60)).padStart(2, "0");
  const ss = String(secondsLeft % 60).padStart(2, "0");
  const sprintWordsDelta =
    sprintStartWords !== null ? Math.max(0, currentWords - sprintStartWords) : 0;

  return (
    <aside
      className="studio-inspector"
      data-tour="studio-inspector"
      dir={dir}
      aria-label={isFa ? "پنل جزئیات" : "Studio Inspector"}
    >
      <div className="studio-inspector-header">
        <div className="studio-inspector-tabs" role="tablist">
          {(
            [
              ["notes", isFa ? "یادداشت" : "Notes", StickyNote],
              ["cast", isFa ? "شخصیت" : "Cast", Users],
              ["tags", isFa ? "تفکیک" : "Tags", Tag],
              ["revisions", isFa ? "بازبینی" : "Revisions", GitBranch],
              ["goals", isFa ? "هدف" : "Goals", Target],
              ["preview", t.printPreviewTab, Printer],
            ] as const
          ).map(([id, label, Icon]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={activeTab === id}
              className={
                activeTab === id
                  ? "inspector-tab inspector-tab--active"
                  : "inspector-tab"
              }
              onClick={() => onTabChange(id)}
            >
              <Icon size={13} aria-hidden="true" />
              <span>{label}</span>
            </button>
          ))}
        </div>
        <button
          type="button"
          className="icon-btn"
          aria-label={isFa ? "بستن پنل جزئیات" : "Close Inspector"}
          onClick={onClose}
        >
          <X size={15} aria-hidden="true" />
        </button>
      </div>

      <div className="studio-inspector-body">
        {activeTab === "notes" && (
          <div className="inspector-section">
            <div className="inspector-composer">
              <div className="inspector-anchor-hint">
                {isFa ? "متصل به:" : "Anchored to:"}{" "}
                <strong>{activeBlockPreview}</strong>
              </div>
              <textarea
                className="inspector-textarea"
                rows={3}
                value={noteDraft}
                onChange={(e) => setNoteDraft(e.target.value)}
                placeholder={
                  isFa
                    ? "یادداشت کارگردانی، ریتم یا بازنویسی بنویسید..."
                    : "Write a script note or rewrite reminder..."
                }
                onKeyDown={(e) => {
                  if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
                    e.preventDefault();
                    handleAddNote();
                  }
                }}
              />
              <div className="inspector-composer-footer">
                <div className="note-color-swatches" role="radiogroup" aria-label={isFa ? "رنگ یادداشت" : "Note color"}>
                  {NOTE_COLORS.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      className={`note-swatch note-swatch--${c.id} ${noteColor === c.id ? "note-swatch--selected" : ""}`}
                      title={isFa ? c.fa : c.en}
                      aria-label={isFa ? c.fa : c.en}
                      aria-checked={noteColor === c.id}
                      role="radio"
                      onClick={() => setNoteColor(c.id)}
                    />
                  ))}
                </div>
                <button
                  type="button"
                  className="btn btn--primary btn--sm"
                  onClick={handleAddNote}
                  disabled={!noteDraft.trim()}
                >
                  <MessageSquarePlus size={14} aria-hidden="true" />
                  <span>{isFa ? "ثبت" : "Add"}</span>
                </button>
              </div>
            </div>

            <div className="inspector-list-header">
              <span className="inspector-count">
                {isFa
                  ? `${formatNumber(visibleNotes.length, locale)} یادداشت`
                  : `${visibleNotes.length} notes`}
              </span>
              <label className="inspector-inline-check">
                <input
                  type="checkbox"
                  checked={showResolved}
                  onChange={(e) => setShowResolved(e.target.checked)}
                />
                <span>{isFa ? "نمایش حل‌شده‌ها" : "Show resolved"}</span>
              </label>
            </div>

            <div className="inspector-note-list">
              {visibleNotes.length === 0 ? (
                <p className="inspector-empty">
                  {isFa
                    ? "هنوز یادداشتی روی این متن ثبت نشده است."
                    : "No script notes yet. Select any block and add a note."}
                </p>
              ) : (
                visibleNotes.map((note) => (
                  <article
                    key={note.id}
                    className={`inspector-note-card inspector-note-card--${note.color} ${note.resolved ? "inspector-note-card--resolved" : ""}`}
                  >
                    <button
                      type="button"
                      className="inspector-note-anchor"
                      onClick={() => onJumpToBlock(note.block_id)}
                    >
                      {blockPreviewMap.get(note.block_id) ||
                        (isFa ? "پرش به پاراگراف" : "Jump to block")}
                    </button>
                    <p className="inspector-note-text">{note.body}</p>
                    <div className="inspector-note-actions">
                      <button
                        type="button"
                        className="btn btn--ghost btn--xs"
                        onClick={() => handleToggleResolveNote(note.id)}
                      >
                        <CheckCircle2 size={13} aria-hidden="true" />
                        <span>
                          {note.resolved
                            ? isFa
                              ? "بازگشایی"
                              : "Reopen"
                            : isFa
                            ? "حل شد"
                            : "Resolve"}
                        </span>
                      </button>
                      <button
                        type="button"
                        className="icon-btn icon-btn--xs"
                        aria-label={isFa ? "حذف یادداشت" : "Delete note"}
                        onClick={() => handleDeleteNote(note.id)}
                      >
                        <Trash2 size={13} aria-hidden="true" />
                      </button>
                    </div>
                  </article>
                ))
              )}
            </div>
          </div>
        )}

        {activeTab === "cast" && (
          <div className="inspector-section">
            <div className="inspector-list-header">
              <span className="inspector-count">
                {isFa ? "فیلتر خوانش نقش (میزخوانی)" : "Table-Read Character Filter"}
              </span>
              {highlightedCharacter && (
                <button
                  type="button"
                  className="btn btn--ghost btn--xs"
                  onClick={() => onHighlightCharacter(null)}
                >
                  {isFa ? "پاک کردن فیلتر" : "Clear"}
                </button>
              )}
            </div>
            <p className="inspector-hint">
              {isFa
                ? "روی نام یک شخصیت بزنید تا دیالوگ‌های او در متن برجسته و بقیه خطوط کمرنگ شوند."
                : "Click a character to highlight their lines across the script for table reads."}
            </p>
            <div className="inspector-cast-list">
              {(analytics?.characters ?? []).length === 0 ? (
                <p className="inspector-empty">
                  {isFa ? "هنوز شخصیتی در متن شناسایی نشده است." : "No characters detected yet."}
                </p>
              ) : (
                (analytics?.characters ?? []).map((ch) => {
                  const active = highlightedCharacter === ch.name;
                  return (
                    <div
                      key={ch.name}
                      className={
                        active
                          ? "inspector-cast-row inspector-cast-row--active"
                          : "inspector-cast-row"
                      }
                    >
                      <button
                        type="button"
                        className="inspector-cast-select"
                        aria-pressed={active}
                        onClick={() => onHighlightCharacter(active ? null : ch.name)}
                      >
                        <span className="inspector-cast-name">{ch.name}</span>
                        <span className="inspector-cast-stats">
                          {isFa
                            ? `${formatNumber(ch.dialogue_blocks, locale)} نوبت · ${formatNumber(ch.word_count, locale)} واژه`
                            : `${ch.dialogue_blocks} cues · ${ch.word_count}w`}
                        </span>
                      </button>
                      {onOpenDialogueTuner && (
                        <button
                          type="button"
                          className="btn btn--ghost btn--xs"
                          aria-label={
                            isFa
                              ? `بازبینی دیالوگ‌های ${ch.name}`
                              : `Tune dialogue for ${ch.name}`
                          }
                          onClick={() => onOpenDialogueTuner(ch.name)}
                        >
                          <Mic2 size={12} aria-hidden="true" />
                          <span>{isFa ? "لحن" : "Tune"}</span>
                        </button>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        )}

        {activeTab === "tags" && (
          <div className="inspector-section">
            <div className="inspector-card">
              <div className="inspector-card-title">
                {mode === "stage_play"
                  ? isFa
                    ? "برچسب‌گذاری تولید (تئاتر)"
                    : "Production Tagging (Theater)"
                  : isFa
                  ? "برچسب‌گذاری تولید (سینما)"
                  : "Production Tagging (Film)"}
              </div>
              <p className="inspector-hint">
                {isFa
                  ? "حالت برچسب‌گذاری را روشن کنید و هر واژه یا عبارت را در متن انتخاب کنید تا به دپارتمان مربوطه متصل شود."
                  : "Enable Tag Mode and highlight any phrase in the script to tag props, cues, cast, or costumes."}
              </p>
              <div className="inspector-action-stack">
                <button
                  type="button"
                  className={tagModeActive ? "btn btn--primary btn--sm" : "btn btn--secondary btn--sm"}
                  aria-pressed={tagModeActive}
                  onClick={onToggleTagMode}
                >
                  <Tag size={14} aria-hidden="true" />
                  <span>
                    {tagModeActive
                      ? isFa
                        ? "حالت برچسب‌گذاری روشن است"
                        : "Tag Mode Active"
                      : isFa
                      ? "روشن کردن حالت برچسب‌گذاری"
                      : "Enable Tag Mode"}
                  </span>
                </button>
                <button
                  type="button"
                  className="btn btn--ghost btn--sm"
                  onClick={onOpenBreakdownReport}
                >
                  <FileSpreadsheet size={14} aria-hidden="true" />
                  <span>{isFa ? "فهرست عوامل و لوازم صحنه" : "Open Breakdown Report"}</span>
                </button>
              </div>
            </div>

            <div className="inspector-tag-cats">
              <button
                type="button"
                className={
                  selectedTagCat === "all"
                    ? "btn btn--secondary btn--xs"
                    : "btn btn--ghost btn--xs"
                }
                aria-pressed={selectedTagCat === "all"}
                onClick={() => setSelectedTagCat("all")}
              >
                {isFa
                  ? `همه (${formatNumber(tags.length, locale)})`
                  : `All (${tags.length})`}
              </button>
              {tagCategories.map((cat) => {
                const count = tags.filter((tg) => tg.category_id === cat.id).length;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    className={
                      selectedTagCat === cat.id
                        ? "btn btn--secondary btn--xs"
                        : "btn btn--ghost btn--xs"
                    }
                    aria-pressed={selectedTagCat === cat.id}
                    onClick={() => setSelectedTagCat(cat.id)}
                  >
                    <span className="tag-color-dot" data-tag-color={cat.color} aria-hidden="true" />
                    <span>{isFa ? cat.name_fa : cat.name_en}</span>
                    <span>({formatNumber(count, locale)})</span>
                  </button>
                );
              })}
            </div>

            <div className="inspector-note-list">
              {tags.filter((tg) => selectedTagCat === "all" || tg.category_id === selectedTagCat)
                .length === 0 ? (
                <p className="inspector-empty">
                  {isFa
                    ? "هیچ برچسبی در این دسته ثبت نشده است."
                    : "No tags recorded in this category yet."}
                </p>
              ) : (
                tags
                  .filter((tg) => selectedTagCat === "all" || tg.category_id === selectedTagCat)
                  .map((tg) => {
                    const cat = tagCategories.find((c) => c.id === tg.category_id);
                    return (
                      <div key={tg.id} className="inspector-tag-item">
                        <button
                          type="button"
                          className="inspector-tag-jump"
                          onClick={() => onJumpToBlock(tg.block_id)}
                        >
                          <span
                            className="tag-color-dot"
                            data-tag-color={cat?.color ?? "slate"}
                            aria-hidden="true"
                          />
                          <span className="inspector-tag-label">{tg.label}</span>
                          <span className="inspector-tag-dept">
                            {cat ? (isFa ? cat.name_fa : cat.name_en) : tg.category_id}
                          </span>
                        </button>
                        <button
                          type="button"
                          className="icon-btn icon-btn--xs"
                          aria-label={isFa ? `حذف برچسب «${tg.label}»` : `Delete tag "${tg.label}"`}
                          onClick={() => onRemoveTag(tg.id)}
                        >
                          <Trash2 size={12} aria-hidden="true" />
                        </button>
                      </div>
                    );
                  })
              )}
            </div>
          </div>
        )}

        {activeTab === "revisions" && (
          <div className="inspector-section">
            <div className="inspector-card">
              <div className="inspector-card-title">
                {isFa ? "حالت بازبینی و خط تغییر (*)" : "Revision Mode & Change Bars (*)"}
              </div>
              <p className="inspector-hint">
                {isFa
                  ? "با فعال کردن یک مجموعه بازبینی، هر پاراگرافی که ویرایش کنید در حاشیه خط رنگی و ستاره می‌گیرد."
                  : "When a revision set is active, edited blocks automatically display a colored change bar and asterisk."}
              </p>

              <div className="revision-set-list">
                <button
                  type="button"
                  className={
                    activeRevisionId === null
                      ? "revision-set-row revision-set-row--active"
                      : "revision-set-row"
                  }
                  onClick={() => onUpdateRevisions(revisions, null)}
                >
                  <span className="revision-dot revision-dot--off" />
                  <span className="revision-set-name">
                    {isFa ? "نسخه سفید (خاموش)" : "White Draft (Off)"}
                  </span>
                  {activeRevisionId === null && <Check size={14} aria-hidden="true" />}
                </button>

                {revisions.map((rev) => {
                  const active = activeRevisionId === rev.id;
                  return (
                    <div
                      key={rev.id}
                      className={
                        active
                          ? "revision-set-row revision-set-row--active"
                          : "revision-set-row"
                      }
                    >
                      <button
                        type="button"
                        className="revision-set-select"
                        onClick={() => onUpdateRevisions(revisions, active ? null : rev.id)}
                      >
                        <span className={`revision-dot revision-dot--${rev.color}`} />
                        <span className="revision-set-name">{rev.name}</span>
                        <span className="revision-set-date">{rev.date_label}</span>
                      </button>
                      <button
                        type="button"
                        className="icon-btn icon-btn--xs"
                        aria-label={isFa ? "حذف مجموعه بازبینی" : "Delete revision set"}
                        onClick={() => handleDeleteRevision(rev.id)}
                      >
                        <Trash2 size={12} aria-hidden="true" />
                      </button>
                    </div>
                  );
                })}
              </div>

              <div className="revision-create-row">
                <input
                  type="text"
                  className="text-input text-input--sm"
                  value={revNameDraft}
                  onChange={(e) => setRevNameDraft(e.target.value)}
                  placeholder={isFa ? "نام بازبینی (مثلاً بازنویسی ۲)" : "Revision name..."}
                />
                <select
                  className="select-input select-input--sm"
                  aria-label={isFa ? "رنگ بازبینی" : "Revision color"}
                  value={revColorDraft}
                  onChange={(e) => setRevColorDraft(e.target.value as RevisionColorId)}
                >
                  {REVISION_COLORS.map((c) => (
                    <option key={c.id} value={c.id}>
                      {isFa ? c.fa : c.en}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  className="btn btn--primary btn--sm"
                  onClick={handleCreateRevision}
                >
                  {isFa ? "ایجاد" : "New"}
                </button>
              </div>

              <button
                type="button"
                className="btn btn--ghost btn--sm"
                onClick={onClearRevisionMarks}
              >
                {isFa ? "پاک‌کردن همه نشانه‌های بازبینی از متن" : "Clear all change bars"}
              </button>
            </div>

            <div className="inspector-card">
              <div className="inspector-card-title">
                {isFa ? "قفل تولید و حذف صحنه" : "Production Locking & Omissions"}
              </div>
              <p className="inspector-hint">
                {isFa
                  ? "با قفل شماره‌ها، صحنه‌های جدید شماره پسونددار (مثل ۲ الف) می‌گیرند و شماره صحنه‌های پیشین ثابت می‌ماند."
                  : "When locked, newly inserted scenes receive suffixed numbers (2A / ۲ الف) without shifting existing scene numbers."}
              </p>
              <div className="inspector-action-stack">
                <button
                  type="button"
                  className={scenesLocked ? "btn btn--primary btn--sm" : "btn btn--secondary btn--sm"}
                  onClick={onToggleSceneLock}
                >
                  {scenesLocked ? (
                    <Lock size={14} aria-hidden="true" />
                  ) : (
                    <Unlock size={14} aria-hidden="true" />
                  )}
                  <span>
                    {scenesLocked
                      ? isFa
                        ? "شماره صحنه‌ها قفل است"
                        : "Scene Numbers Locked"
                      : isFa
                      ? "قفل شماره صحنه‌ها"
                      : "Lock Scene Numbers"}
                  </span>
                </button>

                <button
                  type="button"
                  className="btn btn--secondary btn--sm"
                  onClick={onToggleOmitActiveScene}
                >
                  <EyeOff size={14} aria-hidden="true" />
                  <span>
                    {activeSceneOmitted
                      ? isFa
                        ? "بازگرداندن صحنه حذف‌شده"
                        : "Restore Omitted Scene"
                      : isFa
                      ? "نشانه‌گذاری صحنه فعال به عنوان حذف‌شده"
                      : "Omit Active Scene"}
                  </span>
                </button>
              </div>
            </div>
          </div>
        )}

        {activeTab === "goals" && (
          <div className="inspector-section">
            <div className="inspector-card">
              <div className="inspector-card-title">
                {isFa ? "هدف واژگان روزانه" : "Daily Writing Goal"}
              </div>
              <div className="goal-meter-numbers">
                <strong>{formatNumber(currentWords, locale)}</strong>
                <span>
                  {" / "}
                  {formatNumber(dailyWordGoal, locale)}{" "}
                  {isFa ? "واژه" : "words"}
                </span>
                <span className="goal-pct">{formatNumber(goalPct, locale)}٪</span>
              </div>
              <div className="goal-bar-track" role="progressbar" aria-valuenow={goalPct} aria-valuemin={0} aria-valuemax={100}>
                <div className="goal-bar-fill" style={{ inlineSize: `${goalPct}%` }} />
              </div>
              <label className="inspector-field">
                <span>{isFa ? "سقف هدف (واژه):" : "Target words:"}</span>
                <input
                  type="number"
                  min={100}
                  max={25000}
                  step={100}
                  className="text-input text-input--sm"
                  value={dailyWordGoal}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    if (Number.isFinite(v) && v >= 100) onUpdateDailyWordGoal(Math.round(v));
                  }}
                />
              </label>
            </div>

            <div className="inspector-card">
              <div className="inspector-card-title">
                {isFa ? "تایمر اسپرینت نوشتن" : "Writing Sprint Timer"}
              </div>
              <div className="sprint-clock" dir="ltr">
                {mm}:{ss}
              </div>
              {sprintStartWords !== null && (
                <div className="sprint-delta">
                  {isFa
                    ? `+${formatNumber(sprintWordsDelta, locale)} واژه در این نوبت`
                    : `+${sprintWordsDelta} words this sprint`}
                </div>
              )}
              <div className="sprint-presets">
                {[15, 25, 45].map((min) => (
                  <button
                    key={min}
                    type="button"
                    className={
                      sprintPresetMin === min
                        ? "btn btn--secondary btn--xs"
                        : "btn btn--ghost btn--xs"
                    }
                    onClick={() => {
                      setSprintRunning(false);
                      setSprintPresetMin(min);
                      setSecondsLeft(min * 60);
                    }}
                  >
                    {isFa ? `${formatNumber(min, locale)} دقیقه` : `${min}m`}
                  </button>
                ))}
              </div>
              <div className="sprint-controls">
                <button
                  type="button"
                  className="btn btn--primary btn--sm"
                  onClick={() => {
                    if (!sprintRunning && sprintStartWords === null) {
                      setSprintStartWords(currentWords);
                    }
                    setSprintRunning((r) => !r);
                  }}
                >
                  {sprintRunning ? (
                    <>
                      <Pause size={14} aria-hidden="true" />
                      <span>{isFa ? "توقف" : "Pause"}</span>
                    </>
                  ) : (
                    <>
                      <Play size={14} aria-hidden="true" />
                      <span>{isFa ? "شروع اسپرینت" : "Start Sprint"}</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  className="btn btn--ghost btn--sm"
                  onClick={() => {
                    setSprintRunning(false);
                    setSecondsLeft(sprintPresetMin * 60);
                    setSprintStartWords(null);
                  }}
                >
                  <RotateCcw size={14} aria-hidden="true" />
                  <span>{isFa ? "بازنشانی" : "Reset"}</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {activeTab === "preview" && (
          <div className="inspector-section inspector-preview-section">
            <div className="inspector-preview-toolbar">
              <div className="inspector-preview-stepper">
                <button
                  type="button"
                  className="icon-btn"
                  disabled={previewLoading || previewPageIndex <= 0}
                  aria-label={isFa ? "صفحه قبل" : "Previous page"}
                  onClick={() => setPreviewPageIndex((p) => Math.max(0, p - 1))}
                >
                  {isFa ? (
                    <ChevronRight size={15} aria-hidden="true" />
                  ) : (
                    <ChevronLeft size={15} aria-hidden="true" />
                  )}
                </button>
                <span className="inspector-preview-page-label">
                  {previewData
                    ? isFa
                      ? `صفحه ${formatNumber(previewData.page_index + 1, locale)} از ${formatNumber(previewData.total_pages, locale)}`
                      : `Page ${previewData.page_index + 1} of ${previewData.total_pages}`
                    : isFa
                    ? "صفحه ۱"
                    : "Page 1"}
                </span>
                <button
                  type="button"
                  className="icon-btn"
                  disabled={
                    previewLoading ||
                    !previewData ||
                    previewPageIndex >= previewData.total_pages - 1
                  }
                  aria-label={isFa ? "صفحه بعد" : "Next page"}
                  onClick={() =>
                    setPreviewPageIndex((p) =>
                      previewData ? Math.min(previewData.total_pages - 1, p + 1) : p
                    )
                  }
                >
                  {isFa ? (
                    <ChevronLeft size={15} aria-hidden="true" />
                  ) : (
                    <ChevronRight size={15} aria-hidden="true" />
                  )}
                </button>
              </div>
              <button
                type="button"
                className="icon-btn"
                disabled={previewLoading}
                aria-label={t.printPreviewRefresh}
                title={t.printPreviewRefresh}
                onClick={() => setPreviewNonce((n) => n + 1)}
              >
                <RefreshCw size={14} aria-hidden="true" />
              </button>
            </div>

            <label className="checkbox-row inspector-preview-toggle">
              <input
                type="checkbox"
                checked={previewIncludeTitlePage}
                onChange={(e) => {
                  setPreviewIncludeTitlePage(e.target.checked);
                  setPreviewPageIndex(0);
                }}
              />
              <span>{t.printPreviewTitlePage}</span>
            </label>

            {previewError && (
              <div className="error-summary" role="alert">
                <span>{previewError}</span>
                <button
                  type="button"
                  className="modal-btn modal-btn--compact"
                  onClick={() => setPreviewNonce((n) => n + 1)}
                >
                  {t.retry}
                </button>
              </div>
            )}

            <div className="inspector-preview-stage" aria-busy={previewLoading}>
              {previewLoading && !previewUrl ? (
                <div className="inspector-preview-skeleton" />
              ) : previewUrl && previewData ? (
                <img
                  className="inspector-preview-img"
                  src={previewUrl}
                  alt={
                    isFa
                      ? `پیش‌نمایش صفحه ${formatNumber(previewData.page_index + 1, locale)}`
                      : `Print preview page ${previewData.page_index + 1}`
                  }
                  style={{
                    aspectRatio: `${previewData.width_pt} / ${previewData.height_pt}`,
                  }}
                />
              ) : (
                <p className="view-subtitle">{t.printPreviewEmpty}</p>
              )}
            </div>
          </div>
        )}
      </div>
    </aside>
  );
}
