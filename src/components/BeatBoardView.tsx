import { useMemo, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ExternalLink,
  GripVertical,
  Pencil,
  Plus,
  Send,
  Trash2,
} from "lucide-react";
import { generateId, resolveTextDirection } from "../ipc/persianLocal";
import type { BeatCard, ScriptBlock } from "../ipc/types";
import {
  CARD_COLOR_TAGS,
  MESSAGES,
  type CardColorTag,
  type Locale,
} from "../i18n/messages";

export interface BeatBoardViewProps {
  beats: BeatCard[];
  blocks: ScriptBlock[];
  locale: Locale;
  dir: "rtl" | "ltr";
  onSaveBeats: (beats: BeatCard[]) => Promise<void>;
  onSendBeatToScene: (beatId: string) => Promise<void>;
  onJumpToScene: (sceneId: string) => void;
}

interface ActiveDragState {
  beatId: string;
  sourceLane: number;
  pointerId: number;
  startX: number;
  startY: number;
  cardEl: HTMLElement;
}

const ACT_LANES = [1, 2, 3] as const;

export function BeatBoardView({
  beats,
  blocks,
  locale,
  dir,
  onSaveBeats,
  onSendBeatToScene,
  onJumpToScene,
}: BeatBoardViewProps) {
  const t = MESSAGES[locale];

  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftTitle, setDraftTitle] = useState("");
  const [draftBody, setDraftBody] = useState("");
  const [draftLane, setDraftLane] = useState<number>(1);
  const [draftColor, setDraftColor] = useState<CardColorTag>("crimson");
  const [formError, setFormError] = useState<string | null>(null);
  const [dropTargetLane, setDropTargetLane] = useState<number | null>(null);
  const [sendingBeatId, setSendingBeatId] = useState<string | null>(null);

  const dragRef = useRef<ActiveDragState | null>(null);
  const hoveredLaneRef = useRef<number | null>(null);

  const sceneIdSet = useMemo(() => {
    const ids = new Set<string>();
    for (const b of blocks) {
      if (b.kind === "scene_heading") ids.add(b.id);
    }
    return ids;
  }, [blocks]);

  const openCreateForm = (lane: number) => {
    setEditingId(null);
    setDraftTitle("");
    setDraftBody("");
    setDraftLane(lane);
    setDraftColor("crimson");
    setFormError(null);
    setFormOpen(true);
  };

  const openEditForm = (beat: BeatCard) => {
    setEditingId(beat.id);
    setDraftTitle(beat.title);
    setDraftBody(beat.body);
    setDraftLane(beat.act_lane);
    setDraftColor(
      (CARD_COLOR_TAGS as readonly string[]).includes(beat.color)
        ? (beat.color as CardColorTag)
        : "crimson"
    );
    setFormError(null);
    setFormOpen(true);
  };

  const closeForm = () => {
    setFormOpen(false);
    setEditingId(null);
    setFormError(null);
  };

  const handleSubmitForm = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = draftTitle.trim();
    if (!cleanTitle) {
      setFormError(t.beatTitleRequired);
      return;
    }
    setFormError(null);
    const cleanBody = draftBody.trim();
    let nextBeats: BeatCard[];
    if (editingId) {
      nextBeats = beats.map((b) =>
        b.id === editingId
          ? { ...b, title: cleanTitle, body: cleanBody, act_lane: draftLane, color: draftColor }
          : b
      );
    } else {
      const laneCount = beats.filter((b) => b.act_lane === draftLane).length;
      nextBeats = [
        ...beats,
        {
          id: generateId("beat"),
          title: cleanTitle,
          body: cleanBody,
          act_lane: draftLane,
          x: 40,
          y: 48 + laneCount * 120,
          color: draftColor,
          linked_scene_id: null,
        },
      ];
    }
    try {
      await onSaveBeats(nextBeats);
      closeForm();
    } catch {
      /* error surfaced in App error banner */
    }
  };

  const handleDeleteBeat = async (beatId: string) => {
    const nextBeats = beats.filter((b) => b.id !== beatId);
    try {
      await onSaveBeats(nextBeats);
    } catch {
      /* error surfaced in App error banner */
    }
  };

  const handleMoveToLane = async (beatId: string, targetLane: number) => {
    if (targetLane < 1 || targetLane > 3) return;
    const target = beats.find((b) => b.id === beatId);
    if (!target || target.act_lane === targetLane) return;
    const without = beats.filter((b) => b.id !== beatId);
    const updated: BeatCard = { ...target, act_lane: targetLane };
    try {
      await onSaveBeats([...without, updated]);
    } catch {
      /* error surfaced in App error banner */
    }
  };

  const handleMoveWithinLane = async (beatId: string, delta: -1 | 1) => {
    const target = beats.find((b) => b.id === beatId);
    if (!target) return;
    const laneItems = beats.filter((b) => b.act_lane === target.act_lane);
    const idx = laneItems.findIndex((b) => b.id === beatId);
    const nextIdx = idx + delta;
    if (idx < 0 || nextIdx < 0 || nextIdx >= laneItems.length) return;
    const reorderedLane = [...laneItems];
    const [moved] = reorderedLane.splice(idx, 1);
    reorderedLane.splice(nextIdx, 0, moved);

    const others = beats.filter((b) => b.act_lane !== target.act_lane);
    try {
      await onSaveBeats([...others, ...reorderedLane]);
    } catch {
      /* error surfaced in App error banner */
    }
  };

  const findLaneAtPoint = (clientX: number, clientY: number): number | null => {
    const laneEls = document.querySelectorAll<HTMLElement>("[data-act-lane]");
    for (const el of laneEls) {
      const rect = el.getBoundingClientRect();
      if (
        clientX >= rect.left &&
        clientX <= rect.right &&
        clientY >= rect.top &&
        clientY <= rect.bottom
      ) {
        const parsed = Number(el.dataset.actLane);
        if (parsed >= 1 && parsed <= 3) return parsed;
      }
    }
    return null;
  };

  const handleDragPointerDown = (
    e: React.PointerEvent<HTMLButtonElement>,
    beat: BeatCard
  ) => {
    if (e.button !== 0 || dragRef.current) return;
    const cardEl = e.currentTarget.closest<HTMLElement>("[data-beat-card-id]");
    if (!cardEl) return;

    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      beatId: beat.id,
      sourceLane: beat.act_lane,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      cardEl,
    };
    cardEl.dataset.dragging = "true";
    hoveredLaneRef.current = beat.act_lane;
    setDropTargetLane(beat.act_lane);
  };

  const handleDragPointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    const drag = dragRef.current;
    if (!drag || e.pointerId !== drag.pointerId) return;
    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;
    // Direct DOM write keeps drag tracking 1:1 without React re-renders per move.
    drag.cardEl.style.transform = `translate3d(${dx}px, ${dy}px, 0) scale(1.02)`;

    const lane = findLaneAtPoint(e.clientX, e.clientY);
    if (lane !== hoveredLaneRef.current) {
      hoveredLaneRef.current = lane;
      setDropTargetLane(lane);
    }
  };

  const finishDrag = async (e: React.PointerEvent<HTMLButtonElement>, cancelled: boolean) => {
    const drag = dragRef.current;
    if (!drag || e.pointerId !== drag.pointerId) return;
    dragRef.current = null;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore if capture was already released by the browser.
    }
    drag.cardEl.style.transform = "";
    delete drag.cardEl.dataset.dragging;
    const targetLane = hoveredLaneRef.current;
    hoveredLaneRef.current = null;
    setDropTargetLane(null);

    if (!cancelled && targetLane !== null && targetLane !== drag.sourceLane) {
      await handleMoveToLane(drag.beatId, targetLane);
    }
  };

  const handleSendToScript = async (beatId: string) => {
    setSendingBeatId(beatId);
    try {
      await onSendBeatToScene(beatId);
    } finally {
      setSendingBeatId(null);
    }
  };

  const PrevActIcon = dir === "rtl" ? ArrowRight : ArrowLeft;
  const NextActIcon = dir === "rtl" ? ArrowLeft : ArrowRight;

  return (
    <section
      className="beat-board-view"
      dir={dir}
      lang={locale}
      aria-labelledby="beat-board-heading"
    >
      <header className="view-header">
        <div>
          <h2 id="beat-board-heading" className="view-title">
            {t.beatBoardTitle}
          </h2>
          <p className="view-subtitle">{t.beatBoardSubtitle}</p>
        </div>

        <button
          type="button"
          className="modal-btn modal-btn--primary"
          onClick={() => openCreateForm(1)}
        >
          <Plus size={16} aria-hidden="true" />
          <span>{t.addBeat}</span>
        </button>
      </header>

      {formOpen && (
        <form className="beat-editor-panel" onSubmit={(e) => void handleSubmitForm(e)} noValidate>
          <div className="beat-editor-grid">
            <label className="form-field">
              <span className="form-label">{t.beatTitleLabel}</span>
              <input
                type="text"
                dir={resolveTextDirection(draftTitle, dir)}
                className="form-input"
                value={draftTitle}
                placeholder={t.beatTitlePlaceholder}
                aria-invalid={formError !== null}
                onChange={(e) => {
                  setDraftTitle(e.target.value);
                  if (formError) setFormError(null);
                }}
              />
              {formError && (
                <span role="alert" className="field-error">
                  {formError}
                </span>
              )}
            </label>

            <label className="form-field">
              <span className="form-label">{t.beatActLabel}</span>
              <select
                className="form-input"
                value={draftLane}
                onChange={(e) => setDraftLane(Number(e.target.value))}
              >
                {ACT_LANES.map((lane) => (
                  <option key={lane} value={lane}>
                    {t.actLabel(lane)}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <label className="form-field">
            <span className="form-label">{t.beatBodyLabel}</span>
            <textarea
              dir={resolveTextDirection(draftBody, dir)}
              rows={2}
              className="form-textarea"
              value={draftBody}
              placeholder={t.beatBodyPlaceholder}
              onChange={(e) => setDraftBody(e.target.value)}
            />
          </label>

          <div className="beat-editor-footer">
            <div className="color-swatch-row" role="radiogroup" aria-label={t.colorTagLabel}>
              {CARD_COLOR_TAGS.map((tag) => (
                <button
                  key={tag}
                  type="button"
                  role="radio"
                  aria-checked={draftColor === tag}
                  aria-label={t.colorNames[tag]}
                  title={t.colorNames[tag]}
                  data-swatch={tag}
                  className={
                    draftColor === tag
                      ? "color-swatch color-swatch--selected"
                      : "color-swatch"
                  }
                  onClick={() => setDraftColor(tag)}
                />
              ))}
            </div>

            <div className="beat-editor-actions">
              <button type="button" className="modal-btn" onClick={closeForm}>
                {t.cancel}
              </button>
              <button type="submit" className="modal-btn modal-btn--primary">
                {t.saveChanges}
              </button>
            </div>
          </div>
        </form>
      )}

      <div className="beat-lanes">
        {ACT_LANES.map((act) => {
          const laneBeats = beats.filter((b) => b.act_lane === act);
          const isDropActive = dropTargetLane === act;
          return (
            <div
              key={act}
              data-act-lane={act}
              className={isDropActive ? "beat-lane beat-lane--drop-target" : "beat-lane"}
            >
              <div className="beat-lane-header">
                <div>
                  <h3 className="beat-lane-title">{t.actLabel(act)}</h3>
                  <span className="view-count">{t.beatCountLabel(laneBeats.length)}</span>
                </div>
                <button
                  type="button"
                  className="icon-action-btn"
                  aria-label={`${t.addBeat} (${t.actLabel(act)})`}
                  title={`${t.addBeat} (${t.actLabel(act)})`}
                  onClick={() => openCreateForm(act)}
                >
                  <Plus size={16} aria-hidden="true" />
                </button>
              </div>

              {laneBeats.length === 0 ? (
                <div className="beat-lane-empty">
                  <p>{t.noBeats}</p>
                  <button
                    type="button"
                    className="modal-btn"
                    onClick={() => openCreateForm(act)}
                  >
                    <Plus size={15} aria-hidden="true" />
                    <span>{t.beatEmptyLaneCta}</span>
                  </button>
                </div>
              ) : (
                <div className="beat-list">
                  {laneBeats.map((beat, idx) => {
                    const isLinked =
                      beat.linked_scene_id !== null && sceneIdSet.has(beat.linked_scene_id);
                    return (
                      <article
                        key={beat.id}
                        className="beat-card"
                        data-beat-card-id={beat.id}
                        data-color-tag={beat.color}
                      >
                        <div className="beat-card-top">
                          <button
                            type="button"
                            className="beat-drag-handle"
                            aria-label={t.dragBeatHandle}
                            title={t.dragBeatHandle}
                            onPointerDown={(e) => handleDragPointerDown(e, beat)}
                            onPointerMove={handleDragPointerMove}
                            onPointerUp={(e) => void finishDrag(e, false)}
                            onPointerCancel={(e) => void finishDrag(e, true)}
                          >
                            <GripVertical size={15} aria-hidden="true" />
                          </button>

                          <h4 className="beat-card-title">
                            <bdi>{beat.title}</bdi>
                          </h4>

                          <div className="beat-mini-tools">
                            <button
                              type="button"
                              className="icon-action-btn"
                              aria-label={t.edit}
                              title={t.edit}
                              onClick={() => openEditForm(beat)}
                            >
                              <Pencil size={14} aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              className="icon-action-btn"
                              aria-label={t.delete}
                              title={t.delete}
                              onClick={() => void handleDeleteBeat(beat.id)}
                            >
                              <Trash2 size={14} aria-hidden="true" />
                            </button>
                          </div>
                        </div>

                        {beat.body && (
                          <p className="beat-card-body">
                            <bdi>{beat.body}</bdi>
                          </p>
                        )}

                        <div className="beat-card-actions">
                          <div className="beat-move-controls" role="group" aria-label={t.beatActLabel}>
                            <button
                              type="button"
                              className="icon-action-btn"
                              aria-label={t.moveBeatPrevAct}
                              title={t.moveBeatPrevAct}
                              disabled={act === 1}
                              onClick={() => void handleMoveToLane(beat.id, act - 1)}
                            >
                              <PrevActIcon size={14} aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              className="icon-action-btn"
                              aria-label={t.moveBeatNextAct}
                              title={t.moveBeatNextAct}
                              disabled={act === 3}
                              onClick={() => void handleMoveToLane(beat.id, act + 1)}
                            >
                              <NextActIcon size={14} aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              className="icon-action-btn"
                              aria-label={t.moveBeatUp}
                              title={t.moveBeatUp}
                              disabled={idx === 0}
                              onClick={() => void handleMoveWithinLane(beat.id, -1)}
                            >
                              <ArrowUp size={14} aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              className="icon-action-btn"
                              aria-label={t.moveBeatDown}
                              title={t.moveBeatDown}
                              disabled={idx === laneBeats.length - 1}
                              onClick={() => void handleMoveWithinLane(beat.id, 1)}
                            >
                              <ArrowDown size={14} aria-hidden="true" />
                            </button>
                          </div>

                          {isLinked && beat.linked_scene_id ? (
                            <div className="beat-link-group">
                              <span className="beat-linked-badge">{t.linkedSceneBadge}</span>
                              <button
                                type="button"
                                className="modal-btn modal-btn--compact"
                                onClick={() => onJumpToScene(beat.linked_scene_id!)}
                              >
                                <ExternalLink size={13} aria-hidden="true" />
                                <span>{t.jumpToLinkedScene}</span>
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              className="modal-btn modal-btn--compact modal-btn--accent"
                              disabled={sendingBeatId === beat.id}
                              onClick={() => void handleSendToScript(beat.id)}
                            >
                              <Send size={13} aria-hidden="true" />
                              <span>{t.sendBeatToScript}</span>
                            </button>
                          )}
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
