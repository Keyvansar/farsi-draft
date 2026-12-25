import type { Locale } from "../i18n/messages";
import type { SplitPaneMode } from "../ipc/types";
import type { ViewMode } from "../i18n/messages";

export type TutorialChapterId = "basics" | "craft" | "structure" | "production";

export type TutorialPlacement = "center" | "bottom" | "top" | "inline-start" | "inline-end";

export type TutorialInspectorTab = "notes" | "cast" | "tags" | "revisions" | "goals" | "preview";

export interface TutorialNarrationTrack {
  /** Stable identifier used when mapping generated audio files later. */
  audio_key: string;
  /** Spoken voiceover script prepared for Persian TTS generation. */
  script_fa: string;
  /** Spoken voiceover script prepared for English TTS generation. */
  script_en: string;
  /** Approximate spoken duration in seconds. */
  estimated_seconds: number;
  /** Optional audio asset URL for Persian narration (null until generated). */
  audio_src_fa?: string | null;
  /** Optional audio asset URL for English narration (null until generated). */
  audio_src_en?: string | null;
}

export interface TutorialWorkspaceSetup {
  viewMode?: ViewMode;
  navigatorOpen?: boolean;
  storyMapOpen?: boolean;
  splitPaneMode?: SplitPaneMode;
  inspectorOpen?: boolean;
  inspectorTab?: TutorialInspectorTab;
  tagModeActive?: boolean;
}

export type TutorialTryActionId =
  | "focus-editor"
  | "toggle-story-map"
  | "open-beat-board"
  | "open-inspector-revisions"
  | "open-format-assistant"
  | "open-command-palette"
  | "open-export";

export interface TutorialStep {
  id: string;
  chapter: TutorialChapterId;
  targetSelector: string | null;
  preferredPlacement: TutorialPlacement;
  title_fa: string;
  title_en: string;
  body_fa: string;
  body_en: string;
  tip_fa: string;
  tip_en: string;
  shortcuts?: string[];
  tryAction?: {
    id: TutorialTryActionId;
    label_fa: string;
    label_en: string;
  };
  workspaceSetup?: TutorialWorkspaceSetup;
  narration: TutorialNarrationTrack;
}

export interface TutorialChapterMeta {
  id: TutorialChapterId;
  title_fa: string;
  title_en: string;
}

export const TUTORIAL_CHAPTERS: readonly TutorialChapterMeta[] = [
  { id: "basics", title_fa: "شروع سریع", title_en: "Quick Start" },
  { id: "craft", title_fa: "نگارش و راهبری", title_en: "Writing & Navigation" },
  { id: "structure", title_fa: "ساختار و بازنویسی", title_en: "Structure & Rewrite" },
  { id: "production", title_fa: "تولید و خروجی", title_en: "Production & Export" },
];

export const TUTORIAL_STEPS: readonly TutorialStep[] = [
  {
    id: "welcome",
    chapter: "basics",
    targetSelector: null,
    preferredPlacement: "center",
    title_fa: "خوش آمدید به راهنمای تعاملی فارسی‌درفت",
    title_en: "Welcome to the Farsi Draft Interactive Tour",
    body_fa:
      "فارسی‌درفت محیط تخصصی فیلمنامه‌نویسی و نمایشنامه‌نویسی دوزبانه است که از پایه برای نگارش راست‌به‌چپ فارسی، صفحه‌بندی زنده استاندارد و کار کاملاً آفلاین طراحی شده است. در این راهنمای کوتاه با بخش‌های اصلی میز کار آشنا می‌شوید.",
    body_en:
      "Farsi Draft is a bilingual screenwriting and stage-play studio built from the ground up for Persian RTL typography, live WYSIWYG pagination, and offline-first writing. This guided tour walks through every major part of the workspace.",
    tip_fa: "با کلیدهای جهت‌نما میان گام‌ها حرکت کنید یا هر زمان با کلید Esc راهنما را ببندید.",
    tip_en: "Use arrow keys to step through chapters, or press Esc at any time to close the tour.",
    shortcuts: ["Esc"],
    workspaceSetup: {
      viewMode: "paginated",
      navigatorOpen: true,
      storyMapOpen: false,
      splitPaneMode: "none",
      inspectorOpen: false,
    },
    narration: {
      audio_key: "tour_01_welcome",
      estimated_seconds: 16,
      script_fa:
        "به فارسی‌درفت خوش آمدید. این محیط برای فیلمنامه‌نویسان و نمایشنامه‌نویسان طراحی شده تا بدون دغدغه صفحه‌بندی، نیم‌فاصله یا خروجی استاندارد، تمام تمرکز خود را روی داستان و دیالوگ بگذارند.",
      script_en:
        "Welcome to Farsi Draft. This workspace is designed for screenwriters and playwrights so you can stay focused on story and dialogue while pagination, typography, and export stay effortless.",
      audio_src_fa: null,
      audio_src_en: null,
    },
  },
  {
    id: "menu-bar",
    chapter: "basics",
    targetSelector: '[data-tour="menu-bar"]',
    preferredPlacement: "bottom",
    title_fa: "نوار منو، زبان و تنظیمات",
    title_en: "Menu Bar, Language & Preferences",
    body_fa:
      "از این نوار به تمام دستورهای فایل، ویرایش، درج عنصر، قالب‌بندی، ابزارهای تولید و مرکز تنظیمات دسترسی دارید. در انتهای نوار می‌توانید میان ظاهر روشن و تاریک و رابط فارسی یا انگلیسی جابه‌جا شوید.",
    body_en:
      "Access File, Edit, View, Insert, Format, Document, Tools, and Help menus from the top bar. On the end edge, switch between Light/Dark themes, toggle Persian or English UI, or open Preferences.",
    tip_fa: "مرکز تنظیمات شامل واژه‌نامه اختصاصی نیم‌فاصله، سفارشی‌سازی میان‌برها و سیاست ذخیره خودکار است.",
    tip_en: "Preferences houses your custom ZWNJ lexicon, shortcut remapper, and autosave backup policies.",
    shortcuts: ["Ctrl+,"],
    workspaceSetup: {
      viewMode: "paginated",
      navigatorOpen: true,
      storyMapOpen: false,
      splitPaneMode: "none",
      inspectorOpen: false,
    },
    narration: {
      audio_key: "tour_02_menu_bar",
      estimated_seconds: 15,
      script_fa:
        "در نوار منوی بالا تمام ابزارهای پروژه منظم دسته‌بندی شده‌اند. هر زمان نیاز به تغییر ظاهر برنامه، زبان رابط کاربری یا تنظیمات پیشرفته نگارش داشتید، دکمه‌های انتهای همین نوار در دسترس شما هستند.",
      script_en:
        "Across the top menu bar, every project, formatting, and production command is organized cleanly. Use the controls at the far edge to switch theme, change interface language, or open Preferences.",
      audio_src_fa: null,
      audio_src_en: null,
    },
  },
  {
    id: "toolbar-format",
    chapter: "basics",
    targetSelector: '[data-tour="toolbar-format"]',
    preferredPlacement: "bottom",
    title_fa: "نوار قالب‌بندی، حالت نگارش و الگوها",
    title_en: "Formatting Bar, Script Mode & Templates",
    body_fa:
      "در این بخش نوع پاراگراف فعال را تغییر دهید، میان حالت «فیلمنامه» و «نمایشنامه» جابه‌جا شوید و الگوی صفحه‌آرایی دلخواه خود (مدرن فارسی، کلاسیک ایرانی، هالیوود چپ‌به‌راست یا مستند) و اندازه کاغذ A4 یا Letter را انتخاب کنید.",
    body_en:
      "Switch the active script element, toggle between Screenplay and Stage Play modes, pick a layout template (Modern Persian RTL, Iranian Classic Inline, Hollywood LTR, or Documentary), and apply inline emphasis marks.",
    tip_fa: "تغییر حالت بین فیلمنامه و نمایشنامه، پیش‌فرض‌های فهرست عوامل و لوازم صحنه و عنصر توضیح اجرایی/نما را نیز هماهنگ می‌کند.",
    tip_en: "Switching between Screenplay and Stage Play automatically adapts production tag presets and Shot vs. Stage Direction.",
    shortcuts: ["Ctrl+B", "Ctrl+I", "Ctrl+U"],
    workspaceSetup: {
      viewMode: "paginated",
      navigatorOpen: true,
      storyMapOpen: false,
      splitPaneMode: "none",
      inspectorOpen: false,
    },
    narration: {
      audio_key: "tour_03_toolbar_format",
      estimated_seconds: 17,
      script_fa:
        "نوار ابزار میانی کنترل سریع حالت فیلمنامه یا نمایشنامه، قالب صفحه‌بندی و نشانه‌گذاری متن را در اختیار شما می‌گذارد. با تغییر قالب، حاشیه‌ها و چیدمان دیالوگ بلافاصله روی صفحه و خروجی پی‌دی‌اف هماهنگ می‌شود.",
      script_en:
        "The formatting bar lets you switch between Screenplay and Stage Play, pick a typography template, and apply inline styles. Every template change updates both the live page and PDF output identically.",
      audio_src_fa: null,
      audio_src_en: null,
    },
  },
  {
    id: "script-canvas",
    chapter: "craft",
    targetSelector: '[data-tour="script-canvas"]',
    preferredPlacement: "inline-end",
    title_fa: "صفحه نگارش هوشمند فارسی و برداشت‌های جایگزین",
    title_en: "Smart Persian Canvas & Inline Alternates",
    body_fa:
      "قلب فارسی‌درفت همین صفحه زنده است: با Enter و Tab خودکار بین صحنه، توضیح صحنه، شخصیت و دیالوگ جابه‌جا شوید. نیم‌فاصله خودکار روی مرز فاصله اعمال می‌شود و با یک Backspace برمی‌گردد. برای هر خط می‌توانید متن‌های جایگزین ذخیره کنید و با یادداشت خطی (در چاپ نمی‌آید) ساختار را یادداشت کنید.",
    body_en:
      "The live WYSIWYG canvas runs a screenplay Enter/Tab state machine with space-boundary Auto-ZWNJ (revertible with one Backspace), SmartType autocomplete, non-printing Beat Lines (Ctrl+8), and inline Alternate Takes (Ctrl+Alt+A) for any block.",
    tip_fa: "کلیدهای Ctrl+1 تا Ctrl+8 نوع پاراگراف را تغییر می‌دهند؛ Ctrl+D دیالوگ همزمان دو ستونه می‌سازد.",
    tip_en: "Press Ctrl+1 through Ctrl+8 to switch block elements, or Ctrl+D to create two-column Dual Dialogue.",
    shortcuts: ["Enter", "Tab", "Ctrl+1..8", "Ctrl+Alt+A", "Ctrl+D"],
    tryAction: {
      id: "focus-editor",
      label_fa: "انتقال مکان‌نما به متن",
      label_en: "Focus the script canvas",
    },
    workspaceSetup: {
      viewMode: "paginated",
      navigatorOpen: true,
      storyMapOpen: false,
      splitPaneMode: "none",
      inspectorOpen: false,
    },
    narration: {
      audio_key: "tour_04_script_canvas",
      estimated_seconds: 22,
      script_fa:
        "در صفحه اصلی، نگارش بدون وقفه اتفاق می‌افتد. کلیدهای اینتر و تب شما را میان سکانس، توضیح صحنه، شخصیت و دیالوگ هدایت می‌کنند. نیم‌فاصله خودکار، تکمیل هوشمند نام شخصیت‌ها و افزودن متن جایگزین روی هر پاراگراف، سرعت بازنویسی را چند برابر می‌کند.",
      script_en:
        "The script sheet is built for uninterrupted writing. Enter and Tab flow naturally from scene headings to action, characters, and dialogue, while Auto-ZWNJ, SmartType, and inline Alternate Takes accelerate rewrites.",
      audio_src_fa: null,
      audio_src_en: null,
    },
  },
  {
    id: "scene-navigator",
    chapter: "craft",
    targetSelector: '[data-tour="scene-navigator"]',
    preferredPlacement: "inline-end",
    title_fa: "فهرست صحنه‌ها و نشانک‌ها",
    title_en: "Scene Navigator & Bookmarks",
    body_fa:
      "ساختار کامل فیلمنامه یا نمایشنامه در این پنل نمایش داده می‌شود. می‌توانید میان صحنه‌ها جست‌وجو کنید، ترتیب صحنه‌ها را با دکمه‌های بالا و پایین جابه‌جا کنید و از تب «نشانک‌ها» سریع به لحظه‌های کلیدی متن برگردید.",
    body_en:
      "Browse your entire outline in one place. Filter scenes by heading or location, reorder scenes with one click, spot omitted scenes at a glance, and jump to pinned lines in the Bookmarks tab.",
    tip_fa: "برای باز یا بسته کردن سریع فهرست صحنه‌ها از میان‌بر Ctrl+\\ استفاده کنید.",
    tip_en: "Toggle the Scene Navigator anytime with Ctrl+\\.",
    shortcuts: ["Ctrl+\\"],
    workspaceSetup: {
      viewMode: "paginated",
      navigatorOpen: true,
      storyMapOpen: false,
      splitPaneMode: "none",
      inspectorOpen: false,
    },
    narration: {
      audio_key: "tour_05_scene_navigator",
      estimated_seconds: 16,
      script_fa:
        "فهرست صحنه‌ها نقشه سریع پروژه شماست. با کلیک روی هر صحنه مستقیماً به همان صفحه می‌روید، ترتیب صحنه‌ها را جابه‌جا می‌کنید و در تب نشانک‌ها بخش‌هایی را که باید دوباره بررسی شوند نگه می‌دارید.",
      script_en:
        "The Scene Navigator keeps your script structure within reach. Click any heading to jump straight to its page, reorder scenes cleanly, and use the Bookmarks tab to revisit key moments.",
      audio_src_fa: null,
      audio_src_en: null,
    },
  },
  {
    id: "view-switcher",
    chapter: "structure",
    targetSelector: '[data-tour="view-switcher"]',
    preferredPlacement: "bottom",
    title_fa: "چهار نمای کاری برای هر مرحله از نگارش",
    title_en: "Four Views for Every Stage of Writing",
    body_fa:
      "بسته به مرحله کار، میان «صفحه‌بندی» استاندارد، حالت «تمرکز» بدون حاشیه، «کارت‌های صحنه» برای مرور خلاصه صحنه‌ها و «تخته ساختار داستان» برای چیدمان پرده‌ها و ارسال مستقیم کارت به متن جابه‌جا شوید.",
    body_en:
      "Switch smoothly between Paginated print layout, distraction-free Focus mode, Index Cards for scene synopses and color tags, and the Beat Board with act lanes that can send beats straight into your script.",
    tip_fa: "کلیدهای Alt+1 تا Alt+4 سریع میان چهار نمای کاری جابه‌جا می‌شوند.",
    tip_en: "Press Alt+1 through Alt+4 to jump instantly between the four workspace views.",
    shortcuts: ["Alt+1", "Alt+2", "Alt+3", "Alt+4"],
    tryAction: {
      id: "open-beat-board",
      label_fa: "نمایش تخته ساختار داستان",
      label_en: "Preview Beat Board",
    },
    workspaceSetup: {
      viewMode: "paginated",
      navigatorOpen: true,
      storyMapOpen: false,
      splitPaneMode: "none",
      inspectorOpen: false,
    },
    narration: {
      audio_key: "tour_06_view_switcher",
      estimated_seconds: 17,
      script_fa:
        "چهار نمای کاری به شما اجازه می‌دهد در هر مرحله دید مناسبی داشته باشید: صفحه‌بندی برای چاپ، تمرکز برای نوشتن آرام، کارت‌های صحنه برای خلاصه‌نویسی و تخته ساختار داستان برای معماری پرده‌ها.",
      script_en:
        "Four workspace views adapt to each stage of your draft: Paginated for exact page breaks, Focus for quiet drafting, Index Cards for scene synopses, and the Beat Board for act-level plotting.",
      audio_src_fa: null,
      audio_src_en: null,
    },
  },
  {
    id: "story-map",
    chapter: "structure",
    targetSelector: '[data-tour="story-map"]',
    preferredPlacement: "bottom",
    title_fa: "نقشه داستان و ریتم صحنه‌ها",
    title_en: "Story Map Pacing Strip",
    body_fa:
      "این نوار افقی طول نسبی هر صحنه، رنگ صحنه‌ها و مرز پرده‌ها را یکجا نشان می‌دهد. اگر صحنه‌ای بیش از حد طولانی یا کوتاه باشد بلافاصله دیده می‌شود و با یک کلیک روی هر قطعه به همان صحنه می‌روید.",
    body_en:
      "This proportional ribbon visualizes every scene's relative length, color tag, omitted state, and act boundaries. Spot pacing imbalances at a glance and click any segment to jump directly to that scene.",
    tip_fa: "نقشه داستان را هر زمان با Ctrl+Shift+Y باز یا پنهان کنید.",
    tip_en: "Toggle the Story Map anytime with Ctrl+Shift+Y.",
    shortcuts: ["Ctrl+Shift+Y"],
    workspaceSetup: {
      viewMode: "paginated",
      navigatorOpen: false,
      storyMapOpen: true,
      splitPaneMode: "none",
      inspectorOpen: false,
    },
    narration: {
      audio_key: "tour_07_story_map",
      estimated_seconds: 16,
      script_fa:
        "نقشه داستان در بالای صفحه، ریتم کل اثر را در یک نگاه نمایش می‌دهد. عرض هر قطعه متناسب با طول صحنه است تا تعادل پرده‌ها و گره‌های دراماتیک را دقیق بسنجید.",
      script_en:
        "The Story Map sits above the canvas to show your script's rhythm at a glance. Each segment scales to scene length so you can inspect act balance and click straight to any beat.",
      audio_src_fa: null,
      audio_src_en: null,
    },
  },
  {
    id: "split-pane",
    chapter: "structure",
    targetSelector: '[data-tour="split-pane"]',
    preferredPlacement: "inline-start",
    title_fa: "نمای دوپنجره‌ای برای بازنویسی هم‌زمان",
    title_en: "Side-by-Side Split-Screen Workspace",
    body_fa:
      "هنگام بازنویسی، پنجره دوم را کنار متن اصلی باز کنید تا «تخته ساختار داستان»، «کارت‌های صحنه» یا نسخه مرجع فیلمنامه را هم‌زمان ببینید. جداکننده میانی با ماوس یا کیبورد قابل تغییر عرض است.",
    body_en:
      "Keep your Beat Board, Index Cards, or a read-only Reference Script open beside your active draft while rewriting. Drag the center divider or use arrow keys on it to adjust the split ratio.",
    tip_fa: "با Ctrl+Alt+S می‌توانید میان حالت‌های دوپنجره‌ای بچرخید یا آن را ببندید.",
    tip_en: "Cycle or close Split-Screen modes quickly with Ctrl+Alt+S.",
    shortcuts: ["Ctrl+Alt+S"],
    workspaceSetup: {
      viewMode: "paginated",
      navigatorOpen: false,
      storyMapOpen: false,
      splitPaneMode: "beat_board",
      inspectorOpen: false,
    },
    narration: {
      audio_key: "tour_08_split_pane",
      estimated_seconds: 16,
      script_fa:
        "نمای دوپنجره‌ای برای زمانی است که می‌خواهید ساختار ضرباهنگ‌ها یا یک صحنه دیگر را جلوی چشم داشته باشید و هم‌زمان دیالوگ‌ها را بازنویسی کنید، بدون آنکه مدام صفحه را بالا و پایین ببرید.",
      script_en:
        "Split-Screen lets you keep your outline, index cards, or another part of the script visible right beside your active editor—ideal for focused rewrites without losing your place.",
      audio_src_fa: null,
      audio_src_en: null,
    },
  },
  {
    id: "studio-inspector",
    chapter: "structure",
    targetSelector: '[data-tour="studio-inspector"]',
    preferredPlacement: "inline-start",
    title_fa: "پنل جزئیات: یادداشت‌ها، شخصیت‌ها، بازبینی و اهداف",
    title_en: "Studio Inspector: Notes, Cast, Revisions & Goals",
    body_fa:
      "پنل جزئیات پنج ابزار حرفه‌ای را کنار متن جمع کرده است: یادداشت‌های حاشیه‌ای، فیلتر دیالوگ شخصیت و بازبینی دیالوگ‌های شخصیت، برچسب‌های تفکیک تولید، حالت بازبینی با خط تغییر رنگی (*) و قفل شماره صحنه، و هدف واژگان روزانه همراه با تایمر اسپرینت.",
    body_en:
      "The Studio Inspector unifies five craft panels beside your script: inline margin Notes, Cast dialogue filter & Dialogue Tuner, Production Tags, colored Revision change bars (*) with scene locking/omissions, and your Daily Word Goal with a Sprint Timer.",
    tip_fa: "در تب شخصیت‌ها، دکمه «تیونر دیالوگ» تمام گفتارهای یک شخصیت را پشت سر هم برای ویرایش لحن باز می‌کند.",
    tip_en: "In the Cast tab, open the Dialogue Tuner to read and edit one character's lines back-to-back.",
    shortcuts: ["Ctrl+Shift+I"],
    tryAction: {
      id: "open-inspector-revisions",
      label_fa: "مشاهده تب بازبینی",
      label_en: "Switch to Revisions tab",
    },
    workspaceSetup: {
      viewMode: "paginated",
      navigatorOpen: false,
      storyMapOpen: false,
      splitPaneMode: "none",
      inspectorOpen: true,
      inspectorTab: "cast",
    },
    narration: {
      audio_key: "tour_09_studio_inspector",
      estimated_seconds: 21,
      script_fa:
        "پنل جزئیات دستیار بازنویسی شماست. اینجا یادداشت‌های هر پاراگراف را ثبت می‌کنید، دیالوگ‌های یک شخصیت را جداگانه می‌سنجید، خطوط تغییر بازبینی را با رنگ‌های استاندارد فعال می‌کنید و با تایمر اسپرینت به هدف روزانه می‌رسید.",
      script_en:
        "The Studio Inspector is your rewrite companion. Attach block notes, isolate a character's voice with the Dialogue Tuner, track colored revision drafts, lock scene numbers, and pace your sessions with a daily sprint timer.",
      audio_src_fa: null,
      audio_src_en: null,
    },
  },
  {
    id: "production-tools",
    chapter: "production",
    targetSelector: '[data-tour="production-tools"]',
    preferredPlacement: "bottom",
    title_fa: "اصلاح نگارش فارسی، آمار، تفکیک تولید و بازبینی خودکار ساختار",
    title_en: "Persian Hygiene, Analytics, Tagging & Format Assistant",
    body_fa:
      "ابزارهای پایانی نوار ابزار کار شما را آماده تولید می‌کنند: نمایش نقاط نیم‌فاصله، اصلاح نگارش فارسی، آمار دوگانه زمان اجرا (بر پایه سرعت گفتار و توضیح صحنه فارسی)، حالت برچسب‌گذاری تولید (نور، صدا، آکسسوار) و بازبینی خودکار ساختار.",
    body_en:
      "Prepare scripts for production with ZWNJ dot visualization, one-click Persian Typography Hygiene, dual-metric Persian runtime Analytics, Production Tagging (Props, Lighting, Sound, Wardrobe -> CSV/Markdown breakdown), and the Format Assistant linter.",
    tip_fa: "بازبینی خودکار ساختار (Ctrl+Alt+F) خطاهایی مانند نام شخصیت بدون دیالوگ یا پرانتز باز را خودکار اصلاح می‌کند.",
    tip_en: "Format Assistant (Ctrl+Alt+F) catches orphan character cues, unclosed parentheticals, and typography drift with one-click fixes.",
    shortcuts: ["Ctrl+Shift+K", "Ctrl+Alt+F"],
    tryAction: {
      id: "open-format-assistant",
      label_fa: "اجرای بازبینی خودکار ساختار",
      label_en: "Open Format Assistant",
    },
    workspaceSetup: {
      viewMode: "paginated",
      navigatorOpen: true,
      storyMapOpen: false,
      splitPaneMode: "none",
      inspectorOpen: false,
    },
    narration: {
      audio_key: "tour_10_production_tools",
      estimated_seconds: 19,
      script_fa:
        "پیش از ارسال نسخه نهایی، با اصلاح نگارش فارسی همه نیم‌فاصله‌ها و گیومه‌ها را یکدست کنید، زمان تقریبی اجرا را در بخش آمار بسنجید و با برچسب‌های تفکیک تولید فهرست عوامل و لوازم صحنه را آماده کنید.",
      script_en:
        "Before sending your draft out, normalize Persian typography in one click, check dual-metric runtime analytics, tag production elements for breakdown reports, and run the Format Assistant to fix formatting slips.",
      audio_src_fa: null,
      audio_src_en: null,
    },
  },
  {
    id: "command-and-export",
    chapter: "production",
    targetSelector: '[data-tour="status-bar"]',
    preferredPlacement: "top",
    title_fa: "نوار وضعیت، جست‌وجوی سریع و خروجی حرفه‌ای",
    title_en: "Status Bar, Command Palette & Pro Export",
    body_fa:
      "در نوار پایین همیشه نوع پاراگراف فعال، هدف روزانه، تعداد صفحه‌ها (به هشتم صفحه) و زمان تخمینی اجرا را می‌بینید. با جست‌وجوی سریع (Ctrl+K) به هر ابزار، صحنه یا شخصیتی فوراً دسترسی دارید و از پنجره خروجی (Ctrl+Shift+E) فایل PDF با واترمارک گروهی، DOCX راست‌به‌چپ، FDX یا Fountain دریافت می‌کنید.",
    body_en:
      "The bottom status bar tracks your active element, daily word goal, page eighths, and Persian runtime estimate. Press Ctrl+K for the Command Palette to jump anywhere, and Ctrl+Shift+E to export Typst PDF (with batch recipient watermarks), native RTL DOCX, FDX, or Fountain.",
    tip_fa: "این راهنما هر زمان از منوی «راهنما» یا دکمه راهنما در نوار بالا دوباره در دسترس است.",
    tip_en: "You can replay this interactive tutorial anytime from the Help menu or the Guide button in the top bar.",
    shortcuts: ["Ctrl+K", "Ctrl+Shift+E", "F1"],
    tryAction: {
      id: "open-export",
      label_fa: "باز کردن پنجره خروجی",
      label_en: "Open Export Modal",
    },
    workspaceSetup: {
      viewMode: "paginated",
      navigatorOpen: true,
      storyMapOpen: false,
      splitPaneMode: "none",
      inspectorOpen: false,
    },
    narration: {
      audio_key: "tour_11_command_export",
      estimated_seconds: 20,
      script_fa:
        "در نوار وضعیت پایین صفحه همیشه نبض متن، زمان اجرا و وضعیت ذخیره در برابر شماست. با جست‌وجوی سریع میان بخش‌ها جابه‌جا شوید و هر زمان آماده بودید، خروجی استاندارد پی‌دی‌اف یا ورد راست‌به‌چپ بگیرید. نوشتن خوبی داشته باشید.",
      script_en:
        "The bottom status bar keeps your runtime, page eighths, and save status in view at all times. Use the Command Palette to move at keyboard speed, and export clean PDF, RTL DOCX, FDX, or Fountain whenever you are ready. Happy writing.",
      audio_src_fa: null,
      audio_src_en: null,
    },
  },
];

export interface TutorialProgressState {
  completed: boolean;
  lastStepIndex: number;
  completedStepIds: string[];
}

export const TUTORIAL_STORAGE_KEY = "farsi-draft:tutorial:v1";

export function clampStepIndex(index: number, total = TUTORIAL_STEPS.length): number {
  if (total <= 0) return 0;
  if (!Number.isFinite(index)) return 0;
  return Math.max(0, Math.min(total - 1, Math.trunc(index)));
}

export function getStepAudioSrc(
  step: TutorialStep,
  locale: Locale
): string | null {
  const raw = locale === "fa" ? step.narration.audio_src_fa : step.narration.audio_src_en;
  return raw && raw.trim().length > 0 ? raw.trim() : null;
}

export function getChapterMeta(chapterId: TutorialChapterId): TutorialChapterMeta {
  return (
    TUTORIAL_CHAPTERS.find((c) => c.id === chapterId) ?? TUTORIAL_CHAPTERS[0]
  );
}

export function loadTutorialProgress(
  storage?: Pick<Storage, "getItem"> | null
): TutorialProgressState {
  const store =
    storage ?? (typeof localStorage !== "undefined" ? localStorage : null);
  if (!store) {
    return { completed: false, lastStepIndex: 0, completedStepIds: [] };
  }
  try {
    const raw = store.getItem(TUTORIAL_STORAGE_KEY);
    if (!raw) return { completed: false, lastStepIndex: 0, completedStepIds: [] };
    const parsed = JSON.parse(raw) as Partial<TutorialProgressState>;
    const validIds = new Set(TUTORIAL_STEPS.map((s) => s.id));
    const completedStepIds = Array.isArray(parsed.completedStepIds)
      ? parsed.completedStepIds.filter(
          (id): id is string => typeof id === "string" && validIds.has(id)
        )
      : [];
    return {
      completed: Boolean(parsed.completed),
      lastStepIndex: clampStepIndex(parsed.lastStepIndex ?? 0),
      completedStepIds,
    };
  } catch {
    return { completed: false, lastStepIndex: 0, completedStepIds: [] };
  }
}

export function saveTutorialProgress(
  state: TutorialProgressState,
  storage?: Pick<Storage, "setItem"> | null
): void {
  const store =
    storage ?? (typeof localStorage !== "undefined" ? localStorage : null);
  if (!store) return;
  try {
    const clean: TutorialProgressState = {
      completed: Boolean(state.completed),
      lastStepIndex: clampStepIndex(state.lastStepIndex),
      completedStepIds: Array.from(new Set(state.completedStepIds)),
    };
    store.setItem(TUTORIAL_STORAGE_KEY, JSON.stringify(clean));
  } catch {
    // Ignore storage quota errors
  }
}
