import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronDown,
  ChevronUp,
  Headphones,
  List,
  Pause,
  Play,
  RotateCcw,
  Volume2,
  X,
} from "lucide-react";
import {
  formatNumber,
  mirrorHorizontalInRTL,
  type Locale,
} from "../i18n/messages";
import { toPersianDigits } from "../ipc/persianLocal";
import {
  clampStepIndex,
  getChapterMeta,
  getStepAudioSrc,
  TUTORIAL_CHAPTERS,
  TUTORIAL_STEPS,
  type TutorialStep,
  type TutorialTryActionId,
  type TutorialWorkspaceSetup,
} from "../tutorial/tutorialSteps";
import {
  computePopoverLayout,
  computeSpotlightCutout,
  type PopoverLayout,
  type SpotlightCutout,
} from "../tutorial/tutorialGeometry";

export interface InteractiveTutorialProps {
  open: boolean;
  stepIndex: number;
  completedStepIds: string[];
  locale: Locale;
  dir: "rtl" | "ltr";
  onStepChange: (nextIndex: number) => void;
  onApplyWorkspaceSetup: (setup: TutorialWorkspaceSetup) => void;
  onTryAction: (actionId: TutorialTryActionId) => void;
  onComplete: () => void;
  onClose: () => void;
}

function formatDuration(seconds: number, locale: Locale): string {
  const mins = Math.floor(seconds / 60);
  const secs = Math.max(0, Math.round(seconds % 60));
  const raw = `${mins}:${String(secs).padStart(2, "0")}`;
  return locale === "fa" ? toPersianDigits(raw) : raw;
}

const DEFAULT_CARD_WIDTH = 420;
const DEFAULT_CARD_HEIGHT = 360;

export function InteractiveTutorial({
  open,
  stepIndex,
  completedStepIds,
  locale,
  dir,
  onStepChange,
  onApplyWorkspaceSetup,
  onTryAction,
  onComplete,
  onClose,
}: InteractiveTutorialProps) {
  const isFa = locale === "fa";
  const maskId = useId();
  const titleId = useId();
  const bodyId = useId();

  const safeIndex = clampStepIndex(stepIndex, TUTORIAL_STEPS.length);
  const step: TutorialStep = TUTORIAL_STEPS[safeIndex];
  const chapterMeta = getChapterMeta(step.chapter);
  const totalSteps = TUTORIAL_STEPS.length;
  const isFirst = safeIndex === 0;
  const isLast = safeIndex === totalSteps - 1;

  const cardRef = useRef<HTMLDivElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const appliedStepIdRef = useRef<string | null>(null);

  const [tocOpen, setTocOpen] = useState(false);
  const [scriptOpen, setScriptOpen] = useState(false);
  const [audioPlaying, setAudioPlaying] = useState(false);
  const [audioProgress, setAudioProgress] = useState(0);
  const [cutout, setCutout] = useState<SpotlightCutout | null>(null);
  const [viewport, setViewport] = useState(() => ({
    width: typeof window !== "undefined" ? window.innerWidth : 1440,
    height: typeof window !== "undefined" ? window.innerHeight : 900,
  }));
  const [cardDims, setCardDims] = useState({
    width: DEFAULT_CARD_WIDTH,
    height: DEFAULT_CARD_HEIGHT,
  });

  const audioSrc = getStepAudioSrc(step, locale);
  const visitedSet = useMemo(() => new Set(completedStepIds), [completedStepIds]);

  // Apply declarative workspace setup when entering a step
  useEffect(() => {
    if (!open) {
      appliedStepIdRef.current = null;
      return;
    }
    if (appliedStepIdRef.current === step.id) return;
    appliedStepIdRef.current = step.id;
    if (step.workspaceSetup) {
      onApplyWorkspaceSetup(step.workspaceSetup);
    }
  }, [open, step, onApplyWorkspaceSetup]);

  // Reset audio playback state on step or locale change
  useEffect(() => {
    const audio = audioRef.current;
    if (audio) {
      audio.pause();
      audio.currentTime = 0;
    }
    setAudioPlaying(false);
    setAudioProgress(0);
  }, [step.id, locale, open]);

  const measureGeometry = useCallback(() => {
    if (!open || typeof window === "undefined") return;
    const vp = { width: window.innerWidth, height: window.innerHeight };
    setViewport(vp);

    if (cardRef.current) {
      const cr = cardRef.current.getBoundingClientRect();
      if (cr.width > 0 && cr.height > 0) {
        setCardDims((prev) =>
          Math.abs(prev.width - cr.width) > 2 || Math.abs(prev.height - cr.height) > 2
            ? { width: Math.round(cr.width), height: Math.round(cr.height) }
            : prev
        );
      }
    }

    if (!step.targetSelector) {
      setCutout(null);
      return;
    }
    const targetEl = document.querySelector<HTMLElement>(step.targetSelector);
    if (!targetEl) {
      setCutout(null);
      return;
    }
    const rect = targetEl.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) {
      setCutout(null);
      return;
    }
    setCutout(
      computeSpotlightCutout(
        {
          top: rect.top,
          left: rect.left,
          width: rect.width,
          height: rect.height,
        },
        vp
      )
    );
  }, [open, step.targetSelector]);

  useLayoutEffect(() => {
    if (!open) return;
    measureGeometry();

    // Re-measure after workspace panels (Story Map, Split Pane, Inspector) finish mounting
    const t1 = window.setTimeout(measureGeometry, 80);
    const t2 = window.setTimeout(measureGeometry, 240);

    const onResizeOrScroll = () => measureGeometry();
    window.addEventListener("resize", onResizeOrScroll);
    window.addEventListener("scroll", onResizeOrScroll, true);

    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined") {
      observer = new ResizeObserver(() => measureGeometry());
      if (cardRef.current) observer.observe(cardRef.current);
      if (step.targetSelector) {
        const targetEl = document.querySelector<HTMLElement>(step.targetSelector);
        if (targetEl) observer.observe(targetEl);
      }
    }

    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.removeEventListener("resize", onResizeOrScroll);
      window.removeEventListener("scroll", onResizeOrScroll, true);
      observer?.disconnect();
    };
  }, [open, step.id, step.targetSelector, tocOpen, scriptOpen, measureGeometry]);

  // Keyboard navigation (RTL-aware ArrowRight/ArrowLeft + Escape)
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        onClose();
        return;
      }
      const target = e.target as HTMLElement | null;
      const inEditable =
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable);
      if (inEditable) return;

      const logical = mirrorHorizontalInRTL(e.key, dir);
      if (logical === "ArrowRight") {
        e.preventDefault();
        if (isLast) onComplete();
        else onStepChange(safeIndex + 1);
      } else if (logical === "ArrowLeft" && !isFirst) {
        e.preventDefault();
        onStepChange(safeIndex - 1);
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [open, dir, isFirst, isLast, safeIndex, onClose, onComplete, onStepChange]);

  const handleToggleAudio = () => {
    const audio = audioRef.current;
    if (!audio || !audioSrc) return;
    if (audioPlaying) {
      audio.pause();
      setAudioPlaying(false);
    } else {
      void audio.play().then(
        () => setAudioPlaying(true),
        () => setAudioPlaying(false)
      );
    }
  };

  if (!open) return null;

  const layout: PopoverLayout = computePopoverLayout(
    cutout,
    step.preferredPlacement,
    viewport,
    cardDims,
    dir
  );

  const inlineStartPx =
    dir === "rtl"
      ? Math.max(12, viewport.width - (layout.left + cardDims.width))
      : Math.max(12, layout.left);

  const cardStyle: CSSProperties | undefined =
    layout.mode === "bottom-sheet"
      ? undefined
      : ({
          "--tutorial-card-y": `${layout.top}px`,
          "--tutorial-card-inline-start": `${inlineStartPx}px`,
        } as CSSProperties);

  const progressPercent = Math.round(((safeIndex + 1) / totalSteps) * 100);
  const PrevIcon = dir === "rtl" ? ArrowRight : ArrowLeft;
  const NextIcon = dir === "rtl" ? ArrowLeft : ArrowRight;

  return (
    <div className="tutorial-root" dir={dir} lang={locale}>
      {/* Spotlight Scrim with Cutout */}
      <svg
        className="tutorial-scrim"
        width={viewport.width}
        height={viewport.height}
        viewBox={`0 0 ${viewport.width} ${viewport.height}`}
        aria-hidden="true"
      >
        <defs>
          <mask id={maskId}>
            <rect x="0" y="0" width={viewport.width} height={viewport.height} fill="white" />
            {cutout && (
              <rect
                x={cutout.x}
                y={cutout.y}
                width={cutout.width}
                height={cutout.height}
                rx={cutout.radius}
                ry={cutout.radius}
                fill="black"
              />
            )}
          </mask>
        </defs>
        <rect
          x="0"
          y="0"
          width={viewport.width}
          height={viewport.height}
          className="tutorial-scrim-fill"
          mask={`url(#${maskId})`}
        />
        {cutout && (
          <rect
            x={cutout.x}
            y={cutout.y}
            width={cutout.width}
            height={cutout.height}
            rx={cutout.radius}
            ry={cutout.radius}
            className="tutorial-spotlight-ring"
          />
        )}
      </svg>

      {/* Interactive Coachmark Card */}
      <section
        ref={cardRef}
        role="dialog"
        aria-modal="false"
        aria-labelledby={titleId}
        aria-describedby={bodyId}
        className={
          layout.mode === "bottom-sheet"
            ? "tutorial-card tutorial-card--sheet"
            : layout.mode === "centered"
            ? "tutorial-card tutorial-card--centered"
            : "tutorial-card"
        }
        style={cardStyle}
      >
        {/* Top Progress Hairline */}
        <div
          className="tutorial-progress-track"
          role="progressbar"
          aria-valuenow={safeIndex + 1}
          aria-valuemin={1}
          aria-valuemax={totalSteps}
          aria-label={isFa ? "پیشرفت راهنمای تعاملی" : "Tutorial progress"}
        >
          <div
            className="tutorial-progress-fill"
            style={{ inlineSize: `${progressPercent}%` }}
          />
        </div>

        {/* Header Meta & Controls */}
        <header className="tutorial-header">
          <div className="tutorial-meta">
            <span>{isFa ? chapterMeta.title_fa : chapterMeta.title_en}</span>
            <span className="tutorial-meta-sep" aria-hidden="true">
              ·
            </span>
            <span className="tutorial-step-counter">
              {isFa
                ? `گام ${formatNumber(safeIndex + 1, "fa")} از ${formatNumber(totalSteps, "fa")}`
                : `Step ${safeIndex + 1} of ${totalSteps}`}
            </span>
          </div>

          <div className="tutorial-header-actions">
            <button
              type="button"
              className="icon-action-btn"
              aria-expanded={tocOpen}
              aria-label={isFa ? "فهرست بخش‌های راهنما" : "Tour chapters"}
              title={isFa ? "فهرست بخش‌های راهنما" : "Tour chapters"}
              onClick={() => setTocOpen((v) => !v)}
            >
              <List size={15} aria-hidden="true" />
            </button>
            <button
              type="button"
              className="icon-action-btn"
              aria-label={isFa ? "بستن راهنما" : "Close tour"}
              title={isFa ? "بستن راهنما (Esc)" : "Close tour (Esc)"}
              onClick={onClose}
            >
              <X size={15} aria-hidden="true" />
            </button>
          </div>
        </header>

        {/* Optional Collapsible Chapter Directory */}
        {tocOpen && (
          <nav
            className="tutorial-toc"
            aria-label={isFa ? "فهرست گام‌های راهنما" : "Tutorial steps"}
          >
            {TUTORIAL_CHAPTERS.map((chapter) => {
              const items = TUTORIAL_STEPS.map((s, idx) => ({ s, idx })).filter(
                ({ s }) => s.chapter === chapter.id
              );
              return (
                <div key={chapter.id} className="tutorial-toc-group">
                  <div className="tutorial-toc-chapter">
                    {isFa ? chapter.title_fa : chapter.title_en}
                  </div>
                  <ul className="tutorial-toc-list">
                    {items.map(({ s, idx }) => {
                      const active = idx === safeIndex;
                      const done = visitedSet.has(s.id);
                      return (
                        <li key={s.id}>
                          <button
                            type="button"
                            className={
                              active
                                ? "tutorial-toc-item tutorial-toc-item--active"
                                : "tutorial-toc-item"
                            }
                            aria-current={active ? "step" : undefined}
                            onClick={() => {
                              onStepChange(idx);
                              setTocOpen(false);
                            }}
                          >
                            <span className="tutorial-toc-num">
                              {formatNumber(idx + 1, locale)}
                            </span>
                            <span className="tutorial-toc-title">
                              {isFa ? s.title_fa : s.title_en}
                            </span>
                            {done && (
                              <Check
                                size={13}
                                className="tutorial-toc-check"
                                aria-hidden="true"
                              />
                            )}
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              );
            })}
          </nav>
        )}

        {/* Primary Text Content */}
        <div className="tutorial-body">
          <h2 id={titleId} className="tutorial-title">
            {isFa ? step.title_fa : step.title_en}
          </h2>
          <p id={bodyId} className="tutorial-desc">
            {isFa ? step.body_fa : step.body_en}
          </p>

          <p className="tutorial-tip">
            {isFa ? step.tip_fa : step.tip_en}
          </p>

          {(step.shortcuts && step.shortcuts.length > 0) || step.tryAction ? (
            <div className="tutorial-interactive-row">
              {step.tryAction && (
                <button
                  type="button"
                  className="modal-btn modal-btn--secondary tutorial-try-btn"
                  onClick={() => onTryAction(step.tryAction!.id)}
                >
                  {isFa ? step.tryAction.label_fa : step.tryAction.label_en}
                </button>
              )}
              {step.shortcuts && step.shortcuts.length > 0 && (
                <div
                  className="tutorial-shortcuts"
                  aria-label={isFa ? "میان‌برهای صفحه کلید" : "Keyboard shortcuts"}
                >
                  {step.shortcuts.map((sc) => (
                    <kbd key={sc} dir="ltr" className="tutorial-kbd">
                      {sc}
                    </kbd>
                  ))}
                </div>
              )}
            </div>
          ) : null}

          {/* Audio-Ready Narration Dock */}
          <div className="tutorial-audio-box">
            <div className="tutorial-audio-row">
              {audioSrc ? (
                <>
                  <button
                    type="button"
                    className="tutorial-audio-play"
                    onClick={handleToggleAudio}
                    aria-label={
                      audioPlaying
                        ? isFa
                          ? "توقف روایت صوتی"
                          : "Pause narration"
                        : isFa
                        ? "پخش روایت صوتی"
                        : "Play narration"
                    }
                  >
                    {audioPlaying ? (
                      <Pause size={14} aria-hidden="true" />
                    ) : (
                      <Play size={14} aria-hidden="true" />
                    )}
                    <span>
                      {audioPlaying
                        ? isFa
                          ? "توقف صدا"
                          : "Pause"
                        : isFa
                        ? "پخش صدا"
                        : "Listen"}
                    </span>
                  </button>
                  <div className="tutorial-audio-track" aria-hidden="true">
                    <div
                      className="tutorial-audio-track-fill"
                      style={{ inlineSize: `${Math.round(audioProgress * 100)}%` }}
                    />
                  </div>
                  <span className="tutorial-audio-time">
                    {formatDuration(step.narration.estimated_seconds, locale)}
                  </span>
                  <audio
                    ref={audioRef}
                    src={audioSrc}
                    preload="none"
                    onTimeUpdate={(e) => {
                      const el = e.currentTarget;
                      if (el.duration > 0) {
                        setAudioProgress(el.currentTime / el.duration);
                      }
                    }}
                    onEnded={() => {
                      setAudioPlaying(false);
                      setAudioProgress(0);
                    }}
                  />
                </>
              ) : (
                <div className="tutorial-audio-meta">
                  <Headphones size={14} aria-hidden="true" />
                  <span>
                    {isFa
                      ? "راهنمای متنی · روایت صوتی به‌زودی"
                      : "Text guide · Audio narration coming soon"}
                  </span>
                  <span className="tutorial-meta-sep" aria-hidden="true">
                    ·
                  </span>
                  <span className="tutorial-audio-time">
                    {formatDuration(step.narration.estimated_seconds, locale)}
                  </span>
                </div>
              )}

              <button
                type="button"
                className="tutorial-script-toggle"
                aria-expanded={scriptOpen}
                onClick={() => setScriptOpen((v) => !v)}
              >
                <Volume2 size={13} aria-hidden="true" />
                <span>{isFa ? "متن گفتار" : "Voice script"}</span>
                {scriptOpen ? (
                  <ChevronUp size={13} aria-hidden="true" />
                ) : (
                  <ChevronDown size={13} aria-hidden="true" />
                )}
              </button>
            </div>

            {scriptOpen && (
              <div className="tutorial-script-preview">
                <p className="tutorial-script-text">
                  {isFa ? step.narration.script_fa : step.narration.script_en}
                </p>
              </div>
            )}
          </div>
        </div>

        {/* Footer Navigation Controls */}
        <footer className="tutorial-footer">
          <div className="tutorial-footer-start">
            {!isFirst ? (
              <button
                type="button"
                className="modal-btn modal-btn--secondary"
                onClick={() => onStepChange(safeIndex - 1)}
              >
                <PrevIcon size={14} aria-hidden="true" />
                <span>{isFa ? "قبلی" : "Previous"}</span>
              </button>
            ) : (
              <button
                type="button"
                className="modal-btn modal-btn--ghost"
                onClick={onClose}
              >
                {isFa ? "بعداً می‌بینم" : "Skip tour"}
              </button>
            )}
          </div>

          <div className="tutorial-footer-end">
            {isLast && (
              <button
                type="button"
                className="modal-btn modal-btn--ghost"
                onClick={() => onStepChange(0)}
              >
                <RotateCcw size={14} aria-hidden="true" />
                <span>{isFa ? "از ابتدا" : "Restart"}</span>
              </button>
            )}
            <button
              type="button"
              className="modal-btn modal-btn--primary"
              onClick={() => {
                if (isLast) onComplete();
                else onStepChange(safeIndex + 1);
              }}
            >
              <span>
                {isLast
                  ? isFa
                    ? "پایان راهنما"
                    : "Finish Tour"
                  : isFa
                  ? "گام بعدی"
                  : "Next"}
              </span>
              {!isLast && <NextIcon size={14} aria-hidden="true" />}
            </button>
          </div>
        </footer>
      </section>
    </div>
  );
}
