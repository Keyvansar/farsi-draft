import { useMemo } from "react";
import { ArrowUpRight, Mic2, X } from "lucide-react";
import type { Locale } from "../i18n/messages";
import { formatNumber } from "../i18n/messages";
import { buildDialogueTunerStream } from "../ipc/studioTools";
import type { PaginationMap, ScriptBlock } from "../ipc/types";

export interface DialogueTunerDrawerProps {
  open: boolean;
  characterName: string | null;
  availableCharacters: string[];
  blocks: ScriptBlock[];
  pagination: PaginationMap;
  locale: Locale;
  dir: "rtl" | "ltr";
  scriptDir: "rtl" | "ltr";
  onSelectCharacter: (name: string) => void;
  onUpdateDialogueText: (blockId: string, nextText: string) => void;
  onJumpToBlock: (blockId: string) => void;
  onClose: () => void;
}

export function DialogueTunerDrawer({
  open,
  characterName,
  availableCharacters,
  blocks,
  pagination,
  locale,
  dir,
  scriptDir,
  onSelectCharacter,
  onUpdateDialogueText,
  onJumpToBlock,
  onClose,
}: DialogueTunerDrawerProps) {
  const isFa = locale === "fa";

  const activeName = characterName || availableCharacters[0] || "";

  const cues = useMemo(
    () => (activeName ? buildDialogueTunerStream(blocks, pagination, activeName) : []),
    [blocks, pagination, activeName]
  );

  const totalWords = useMemo(
    () => cues.reduce((sum, cue) => sum + cue.word_count, 0),
    [cues]
  );

  const avgWords = cues.length > 0 ? Math.round(totalWords / cues.length) : 0;

  if (!open) return null;

  return (
    <aside
      className="dialogue-tuner-drawer"
      dir={dir}
      lang={locale}
      aria-label={isFa ? "بازبینی دیالوگ‌های شخصیت" : "Dialogue Tuner"}
      onKeyDown={(e) => {
        if (e.key === "Escape") onClose();
      }}
    >
      <div className="dialogue-tuner-header">
        <div className="dialogue-tuner-title-row">
          <Mic2 size={16} aria-hidden="true" />
          <h2 className="dialogue-tuner-title">
            {isFa ? "بازبینی دیالوگ‌های شخصیت" : "Dialogue Tuner"}
          </h2>
        </div>
        <button
          type="button"
          className="icon-btn"
          aria-label={isFa ? "بستن بازبینی دیالوگ‌های شخصیت" : "Close Dialogue Tuner"}
          onClick={onClose}
        >
          <X size={16} aria-hidden="true" />
        </button>
      </div>

      <div className="dialogue-tuner-controls">
        <label className="dialogue-tuner-select-label">
          <span>{isFa ? "شخصیت:" : "Character:"}</span>
          <select
            className="select-input select-input--sm"
            aria-label={isFa ? "انتخاب شخصیت برای بررسی لحن" : "Select character to tune"}
            value={activeName}
            onChange={(e) => onSelectCharacter(e.target.value)}
            disabled={availableCharacters.length === 0}
          >
            {availableCharacters.length === 0 ? (
              <option value="">{isFa ? "شخصیتی یافت نشد" : "No characters found"}</option>
            ) : (
              availableCharacters.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))
            )}
          </select>
        </label>

        {activeName && cues.length > 0 && (
          <div className="dialogue-tuner-summary">
            <span>
              {isFa
                ? `${formatNumber(cues.length, locale)} نوبت`
                : `${cues.length} cues`}
            </span>
            <span aria-hidden="true">·</span>
            <span>
              {isFa
                ? `${formatNumber(totalWords, locale)} واژه`
                : `${totalWords} words`}
            </span>
            <span aria-hidden="true">·</span>
            <span>
              {isFa
                ? `میانگین ${formatNumber(avgWords, locale)} واژه`
                : `avg ${avgWords}w`}
            </span>
          </div>
        )}
      </div>

      <div className="dialogue-tuner-body">
        {!activeName || cues.length === 0 ? (
          <div className="dialogue-tuner-empty">
            <p>
              {isFa
                ? "برای این شخصیت هنوز دیالوگی ثبت نشده است. با نوشتن نام شخصیت و دیالوگ در متن، جریان گفتار او اینجا نمایش داده می‌شود."
                : "No dialogue lines found for this character yet. Add character cues and dialogue to tune their voice here."}
            </p>
          </div>
        ) : (
          <ol className="dialogue-tuner-list">
            {cues.map((cue, idx) => (
              <li key={cue.block_id} className="dialogue-tuner-cue">
                <div className="dialogue-tuner-cue-meta">
                  <span className="dialogue-tuner-cue-index">
                    {formatNumber(idx + 1, locale)}
                  </span>
                  <span className="dialogue-tuner-cue-scene">
                    {cue.scene_number
                      ? isFa
                        ? `صحنه ${cue.scene_number}`
                        : `Sc ${cue.scene_number}`
                      : cue.scene_heading || (isFa ? "بدون صحنه" : "No scene")}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    {isFa
                      ? `ص ${formatNumber(cue.page_number, locale)}`
                      : `p.${cue.page_number}`}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    {isFa
                      ? `${formatNumber(cue.word_count, locale)} واژه`
                      : `${cue.word_count}w`}
                  </span>
                  <button
                    type="button"
                    className="btn btn--ghost btn--xs dialogue-tuner-jump"
                    aria-label={
                      isFa
                        ? `پرش به دیالوگ ${formatNumber(idx + 1, locale)}`
                        : `Jump to cue ${idx + 1}`
                    }
                    onClick={() => onJumpToBlock(cue.block_id)}
                  >
                    <ArrowUpRight size={13} aria-hidden="true" />
                    <span>{isFa ? "در متن" : "Script"}</span>
                  </button>
                </div>

                {cue.parenthetical && (
                  <div className="dialogue-tuner-paren" dir={scriptDir}>
                    {cue.parenthetical}
                  </div>
                )}

                <textarea
                  className="dialogue-tuner-textarea"
                  dir={scriptDir}
                  lang={scriptDir === "rtl" ? "fa" : "en"}
                  rows={Math.max(2, Math.min(6, Math.ceil(cue.text.length / 46)))}
                  value={cue.text}
                  aria-label={
                    isFa
                      ? `ویرایش دیالوگ ${formatNumber(idx + 1, locale)} از ${activeName}`
                      : `Edit dialogue ${idx + 1} for ${activeName}`
                  }
                  onChange={(e) => onUpdateDialogueText(cue.block_id, e.target.value)}
                />
              </li>
            ))}
          </ol>
        )}
      </div>
    </aside>
  );
}
