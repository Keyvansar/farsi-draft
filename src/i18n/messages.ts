import type { ElementKind } from "../ipc/types";
import { toPersianDigits } from "../ipc/persianLocal";

export type Locale = "fa" | "en";
export type ViewMode = "paginated" | "focus" | "index_cards" | "beat_board";
export type ThemeMode = "light" | "dark";

export const CARD_COLOR_TAGS = ["crimson", "brass", "slate", "sage"] as const;
export type CardColorTag = (typeof CARD_COLOR_TAGS)[number];

export { toPersianDigits };

export function formatNumber(n: number, locale: Locale): string {
  return locale === "fa" ? toPersianDigits(String(n)) : String(n);
}

export function formatJalaliDateTime(isoUtc: string, locale: Locale): string {
  const date = new Date(isoUtc);
  if (Number.isNaN(date.getTime())) return isoUtc;
  try {
    if (locale === "fa") {
      return new Intl.DateTimeFormat("fa-IR-u-ca-persian", {
        timeZone: "Asia/Tehran",
        year: "numeric",
        month: "short",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      }).format(date);
    }
    return new Intl.DateTimeFormat("en-US", {
      year: "numeric",
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    }).format(date);
  } catch {
    return isoUtc;
  }
}

export function mirrorHorizontalInRTL(key: string, dir: "rtl" | "ltr"): string {
  if (dir !== "rtl") return key;
  if (key === "ArrowLeft") return "ArrowRight";
  if (key === "ArrowRight") return "ArrowLeft";
  return key;
}

export const ELEMENT_LABELS: Record<Locale, Record<ElementKind, string>> = {
  fa: {
    act_heading: "پرده",
    scene_heading: "سکانس / صحنه",
    action: "کنش / توضیح",
    character: "شخصیت",
    parenthetical: "توضیح داخل پرانتز",
    dialogue: "دیالوگ",
    dual_dialogue: "دیالوگ همزمان",
    stage_direction: "میزانسن",
    transition: "گذار",
    shot: "نما",
  },
  en: {
    act_heading: "Act Heading",
    scene_heading: "Scene Heading",
    action: "Action",
    character: "Character",
    parenthetical: "Parenthetical",
    dialogue: "Dialogue",
    dual_dialogue: "Dual Dialogue",
    stage_direction: "Stage Direction",
    transition: "Transition",
    shot: "Shot",
  },
};

export interface Messages {
  appName: string;
  untitled: string;
  toolbarLabel: string;
  toggleNavigator: string;
  newProject: string;
  templateScreenplay: string;
  templateStagePlay: string;
  templateBlank: string;
  openProject: string;
  saveProject: string;
  runHygiene: string;
  elementSelectLabel: string;
  modeScreenplay: string;
  modeStagePlay: string;
  layoutModern: string;
  layoutClassic: string;
  fontVazirmatn: string;
  fontParastoo: string;
  paperA4: string;
  paperLetter: string;
  viewPaginated: string;
  viewFocus: string;
  viewIndexCards: string;
  viewBeatBoard: string;
  zwnjDots: string;
  themeLight: string;
  themeDark: string;
  languageLabel: string;
  navigatorTitle: string;
  navigatorFilterPlaceholder: string;
  navigatorEmpty: string;
  navigatorAddFirstScene: string;
  moveSceneUp: string;
  moveSceneDown: string;
  sceneCountLabel: (n: number) => string;
  pageLabel: (n: number) => string;
  saved: string;
  saving: string;
  unsaved: string;
  loadingTitle: string;
  errorTitle: string;
  retry: string;
  dismiss: string;
  emptyCanvasHint: string;
  hygieneSummary: (yehKaf: number, zwnj: number, guillemets: number) => string;
  hygieneClean: string;
  smartTypeLabel: string;
  dualColStart: string;
  dualColEnd: string;
  phase4CardsHeading: string;
  phase4CardsNote: string;
  phase4BeatsHeading: string;
  phase4BeatsNote: string;
  actLabel: (act: number) => string;
  noSynopsis: string;
  noBeats: string;
  browserOpenHint: string;
  snapshotCreated: string;
  // Phase 4 — Toolbar & common actions
  titlePage: string;
  snapshots: string;
  exportImport: string;
  analytics: string;
  close: string;
  cancel: string;
  saveChanges: string;
  delete: string;
  edit: string;
  add: string;
  confirm: string;
  back: string;
  colorTagLabel: string;
  colorNames: Record<CardColorTag | "none", string>;
  // Phase 4 — Index Cards
  indexCardsTitle: string;
  indexCardsSubtitle: string;
  indexCardsFilterPlaceholder: string;
  indexCardsEmpty: string;
  indexCardsAddScene: string;
  sceneHeadingLabel: string;
  sceneSynopsisLabel: string;
  sceneSynopsisPlaceholder: string;
  openInScript: string;
  moveCardPrev: string;
  moveCardNext: string;
  allColors: string;
  // Phase 4 — Beat Board
  beatBoardTitle: string;
  beatBoardSubtitle: string;
  addBeat: string;
  beatTitleLabel: string;
  beatTitlePlaceholder: string;
  beatBodyLabel: string;
  beatBodyPlaceholder: string;
  beatActLabel: string;
  dragBeatHandle: string;
  moveBeatPrevAct: string;
  moveBeatNextAct: string;
  moveBeatUp: string;
  moveBeatDown: string;
  sendBeatToScript: string;
  jumpToLinkedScene: string;
  linkedSceneBadge: string;
  beatSentToast: string;
  beatEmptyLaneCta: string;
  beatTitleRequired: string;
  beatCountLabel: (n: number) => string;
  // Phase 4 — Analytics
  analyticsTitle: string;
  analyticsEmpty: string;
  estimatedRuntime: string;
  timingFormulaNote: string;
  formattedPages: string;
  totalScenes: string;
  dialogueWords: string;
  actionWords: string;
  sceneBreakdown: string;
  interior: string;
  exterior: string;
  intExt: string;
  day: string;
  night: string;
  otherTime: string;
  characterReport: string;
  colCharacter: string;
  colBlocks: string;
  colWords: string;
  colSpeakingTime: string;
  colShare: string;
  colLongest: string;
  colScenes: string;
  locationReport: string;
  colLocation: string;
  colSceneCount: string;
  noCharacters: string;
  noLocations: string;
  // Phase 4 — Title Page Modal
  titlePageHeading: string;
  titlePageIdentityGroup: string;
  titlePageDraftGroup: string;
  tpTitle: string;
  tpSubtitle: string;
  tpAuthor: string;
  tpAdaptor: string;
  tpContact: string;
  tpDraftDate: string;
  tpCopyright: string;
  tpTitleRequired: string;
  tpSavedToast: string;
  errorSummaryHeading: string;
  // Phase 4 — Export / Import Modal
  exportTab: string;
  importTab: string;
  exportFormatLabel: string;
  exportPdfOptions: string;
  includeTitlePage: string;
  includeSceneNumbers: string;
  watermarkLabel: string;
  watermarkPlaceholder: string;
  exportSummary: string;
  exportAction: string;
  exporting: string;
  exportSuccess: (bytes: number) => string;
  importFormatLabel: string;
  importWarning: string;
  importAction: string;
  importSuccess: string;
  importBrowserNote: string;
  formatDescriptions: Record<"pdf" | "docx" | "fdx" | "fountain" | "md", string>;
  // Phase 4 — Snapshots Modal
  snapshotsHeading: string;
  snapshotLabelInput: string;
  snapshotLabelPlaceholder: string;
  createSnapshotAction: string;
  snapshotsEmpty: string;
  restoreAction: string;
  confirmRestorePrompt: string;
  snapshotRestoredToast: string;
  snapshotManualCreatedToast: string;
}

export const MESSAGES: Record<Locale, Messages> = {
  fa: {
    appName: "فارسی‌درفت",
    untitled: "سند بی‌نام",
    toolbarLabel: "نوار ابزار اصلی",
    toggleNavigator: "فهرست صحنه‌ها",
    newProject: "جدید",
    templateScreenplay: "فیلمنامه نمونه",
    templateStagePlay: "نمایشنامه نمونه",
    templateBlank: "سند خالی",
    openProject: "باز کردن",
    saveProject: "ذخیره",
    runHygiene: "بهداشت متن",
    elementSelectLabel: "نوع بند فعال",
    modeScreenplay: "فیلمنامه",
    modeStagePlay: "نمایشنامه",
    layoutModern: "قالب مدرن",
    layoutClassic: "قالب کلاسیک ایرانی",
    fontVazirmatn: "وزیرمتن",
    fontParastoo: "پرستو",
    paperA4: "A4",
    paperLetter: "Letter",
    viewPaginated: "صفحه‌بندی",
    viewFocus: "تمرکز",
    viewIndexCards: "کارت‌های صحنه",
    viewBeatBoard: "تخته ضرباهنگ",
    zwnjDots: "نیم‌فاصله",
    themeLight: "روشن",
    themeDark: "تاریک",
    languageLabel: "زبان رابط کاربری",
    navigatorTitle: "راهبر صحنه‌ها",
    navigatorFilterPlaceholder: "جست‌وجوی صحنه یا مکان...",
    navigatorEmpty: "هنوز صحنه‌ای ثبت نشده است.",
    navigatorAddFirstScene: "افزودن نخستین صحنه",
    moveSceneUp: "انتقال صحنه به بالا",
    moveSceneDown: "انتقال صحنه به پایین",
    sceneCountLabel: (n) => `${toPersianDigits(String(n))} صحنه`,
    pageLabel: (n) => `صفحه ${toPersianDigits(String(n))}`,
    saved: "ذخیره شد",
    saving: "در حال ذخیره...",
    unsaved: "ذخیره‌نشده",
    loadingTitle: "در حال آماده‌سازی میز کار...",
    errorTitle: "خطا در ارتباط با پروژه — متن ویرایشگر حفظ شده است.",
    retry: "تلاش دوباره",
    dismiss: "بستن",
    emptyCanvasHint: "برای آغاز نوشتن تایپ کنید؛ جابه‌جایی میان بندها با",
    hygieneSummary: (yk, zw, gl) =>
      `بهداشت متن: ${toPersianDigits(String(yk))} ی/ک، ${toPersianDigits(String(zw))} نیم‌فاصله و ${toPersianDigits(String(gl))} گیومه اصلاح شد.`,
    hygieneClean: "متن پاکیزه است؛ موردی برای اصلاح پیدا نشد.",
    smartTypeLabel: "پیشنهادهای تایپ هوشمند",
    dualColStart: "ستون اول",
    dualColEnd: "ستون دوم",
    phase4CardsHeading: "کارت‌های صحنه",
    phase4CardsNote: "پیش‌نمایش خلاصه صحنه‌ها — ویرایش کامل و چیدمان تعاملی کارت‌ها در مرحله بعد افزوده می‌شود.",
    phase4BeatsHeading: "تخته ضرباهنگ",
    phase4BeatsNote: "پیش‌نمایش کارت‌های سه پرده — جابه‌جایی و تبدیل مستقیم ضرباهنگ به صحنه در مرحله بعد افزوده می‌شود.",
    actLabel: (act) => `پرده ${toPersianDigits(String(act))}`,
    noSynopsis: "خلاصه‌ای برای این صحنه ثبت نشده است.",
    noBeats: "هنوز ضرباهنگی در این پرده ثبت نشده است.",
    browserOpenHint: "باز کردن فایل بومی در نسخه دسکتاپ فعال است.",
    snapshotCreated: "نسخه پشتیبان خودکار ذخیره شد.",
    titlePage: "صفحه عنوان",
    snapshots: "نسخه‌های پشتیبان",
    exportImport: "خروجی / درون‌ریزی",
    analytics: "آمار و تحلیل",
    close: "بستن",
    cancel: "انصراف",
    saveChanges: "ذخیره تغییرات",
    delete: "حذف",
    edit: "ویرایش",
    add: "افزودن",
    confirm: "تایید",
    back: "بازگشت",
    colorTagLabel: "برچسب رنگ",
    colorNames: {
      crimson: "زرشکی",
      brass: "برنجی",
      slate: "سربی",
      sage: "زیتونی",
      none: "بدون رنگ",
    },
    indexCardsTitle: "کارت‌های صحنه",
    indexCardsSubtitle: "عنوان، خلاصه و برچسب رنگی هر صحنه را ویرایش کنید و ترتیب صحنه‌ها را بچینید.",
    indexCardsFilterPlaceholder: "جست‌وجو در عنوان یا خلاصه صحنه...",
    indexCardsEmpty: "هنوز صحنه‌ای برای نمایش وجود ندارد.",
    indexCardsAddScene: "افزودن صحنه",
    sceneHeadingLabel: "سرصحنه",
    sceneSynopsisLabel: "خلاصه صحنه",
    sceneSynopsisPlaceholder: "خلاصه کوتاهی از رویداد این صحنه بنویسید...",
    openInScript: "پرش به صحنه",
    moveCardPrev: "انتقال صحنه به قبل",
    moveCardNext: "انتقال صحنه به بعد",
    allColors: "همه رنگ‌ها",
    beatBoardTitle: "تخته ضرباهنگ",
    beatBoardSubtitle: "ضرباهنگ‌ها را در سه پرده بچینید، بکشید یا با کلیدها جابه‌جا کنید و مستقیم به صحنه تبدیل نمایید.",
    addBeat: "افزودن ضرباهنگ",
    beatTitleLabel: "عنوان ضرباهنگ",
    beatTitlePlaceholder: "مثلا: روبه‌رویی در ایستگاه",
    beatBodyLabel: "شرح کوتاه",
    beatBodyPlaceholder: "توضیحی درباره کارکرد دراماتیک این ضرباهنگ...",
    beatActLabel: "پرده",
    dragBeatHandle: "کشیدن برای جابه‌جایی ضرباهنگ",
    moveBeatPrevAct: "انتقال به پرده قبل",
    moveBeatNextAct: "انتقال به پرده بعد",
    moveBeatUp: "انتقال به بالا",
    moveBeatDown: "انتقال به پایین",
    sendBeatToScript: "تبدیل به صحنه",
    jumpToLinkedScene: "پرش به صحنه",
    linkedSceneBadge: "متصل به صحنه",
    beatSentToast: "ضرباهنگ به عنوان صحنه جدید به متن افزوده شد.",
    beatEmptyLaneCta: "افزودن ضرباهنگ به این پرده",
    beatTitleRequired: "وارد کردن عنوان ضرباهنگ الزامی است.",
    beatCountLabel: (n) => `${toPersianDigits(String(n))} کارت`,
    analyticsTitle: "آمار و تحلیل متن",
    analyticsEmpty: "با افزودن صحنه و دیالوگ، گزارش زمان اجرا و شخصیت‌ها اینجا نمایش داده می‌شود.",
    estimatedRuntime: "زمان تخمینی اجرا",
    timingFormulaNote: "مدل زمان‌سنجی دوگانه فارسی: حدود ۱۳۰ واژه دیالوگ در دقیقه، حدود ۱۸۰ واژه کنش در دقیقه و ۳ ثانیه استقرار برای هر صحنه.",
    formattedPages: "حجم صفحه (A4)",
    totalScenes: "تعداد صحنه‌ها",
    dialogueWords: "واژگان دیالوگ",
    actionWords: "واژگان کنش",
    sceneBreakdown: "تفکیک صحنه‌ها",
    interior: "داخلی",
    exterior: "خارجی",
    intExt: "داخلی/خارجی",
    day: "روز",
    night: "شب",
    otherTime: "سایر زمان‌ها",
    characterReport: "گزارش شخصیت‌ها",
    colCharacter: "شخصیت",
    colBlocks: "بند دیالوگ",
    colWords: "واژه",
    colSpeakingTime: "زمان گفتار",
    colShare: "سهم",
    colLongest: "طولانی‌ترین تک‌گویی",
    colScenes: "صحنه‌ها",
    locationReport: "گزارش لوکیشن‌ها",
    colLocation: "مکان",
    colSceneCount: "تعداد صحنه",
    noCharacters: "هنوز دیالوگی برای تحلیل شخصیت‌ها ثبت نشده است.",
    noLocations: "هنوز مکانی در سرصحنه‌ها شناسایی نشده است.",
    titlePageHeading: "صفحه عنوان",
    titlePageIdentityGroup: "مشخصات اثر و نویسنده",
    titlePageDraftGroup: "تاریخ نگارش و اطلاعات تماس",
    tpTitle: "عنوان اثر",
    tpSubtitle: "زیرعنوان",
    tpAuthor: "نویسنده",
    tpAdaptor: "بازنویسی یا ترجمه",
    tpContact: "اطلاعات تماس",
    tpDraftDate: "تاریخ نسخه",
    tpCopyright: "یادداشت حقوقی",
    tpTitleRequired: "عنوان اثر نمی‌تواند خالی باشد.",
    tpSavedToast: "صفحه عنوان ذخیره شد.",
    errorSummaryHeading: "پیش از ذخیره، موارد زیر را اصلاح کنید:",
    exportTab: "خروجی گرفتن",
    importTab: "درون‌ریزی",
    exportFormatLabel: "قالب خروجی",
    exportPdfOptions: "تنظیمات PDF",
    includeTitlePage: "افزودن صفحه عنوان",
    includeSceneNumbers: "نمایش شماره صحنه‌ها",
    watermarkLabel: "واترمارک متنی (اختیاری)",
    watermarkPlaceholder: "مثلا: نسخه بررسی تهیه‌کننده",
    exportSummary: "خلاصه تنظیمات",
    exportAction: "دریافت خروجی",
    exporting: "در حال تولید خروجی...",
    exportSuccess: (bytes) => `خروجی با موفقیت تولید شد (${toPersianDigits(String(bytes))} بایت).`,
    importFormatLabel: "قالب فایل ورودی",
    importWarning: "درون‌ریزی، سند فعال در میز کار را جایگزین می‌کند.",
    importAction: "انتخاب و درون‌ریزی فایل",
    importSuccess: "فایل با موفقیت درون‌ریزی شد.",
    importBrowserNote: "درون‌ریزی مستقیم از دیسک در نسخه دسکتاپ فعال است.",
    formatDescriptions: {
      pdf: "حروف‌چینی بومی فارسی با فونت‌های درون‌ساخته و واترمارک.",
      docx: "سند سازگار با Microsoft Word همراه با تنظیمات بومی راست‌به‌چپ.",
      fdx: "قالب استاندارد Final Draft با حفظ دیالوگ همزمان و شماره صحنه‌ها.",
      fountain: "متن ساده فیلمنامه‌نویسی با پشتیبانی از نشانگرهای فارسی.",
      md: "خروجی خوانای Markdown برای آرشیو و بررسی تیمی.",
    },
    snapshotsHeading: "نسخه‌های پشتیبان",
    snapshotLabelInput: "عنوان نسخه پشتیبان",
    snapshotLabelPlaceholder: "مثلا: پیش از بازنویسی پرده دوم",
    createSnapshotAction: "ایجاد نسخه پشتیبان",
    snapshotsEmpty: "هنوز نسخه پشتیبانی ثبت نشده است.",
    restoreAction: "بازیابی",
    confirmRestorePrompt: "آیا این نسخه بازیابی شود؟ یک پشتیبان ایمنی از وضعیت فعلی ذخیره خواهد شد.",
    snapshotRestoredToast: "نسخه انتخاب‌شده بازیابی شد و پشتیبان ایمنی ذخیره گردید.",
    snapshotManualCreatedToast: "نسخه پشتیبان جدید ایجاد شد.",
  },
  en: {
    appName: "Farsi Draft",
    untitled: "Untitled Script",
    toolbarLabel: "Main studio toolbar",
    toggleNavigator: "Scenes",
    newProject: "New",
    templateScreenplay: "Sample Screenplay",
    templateStagePlay: "Sample Stage Play",
    templateBlank: "Blank Document",
    openProject: "Open",
    saveProject: "Save",
    runHygiene: "Hygiene",
    elementSelectLabel: "Active element type",
    modeScreenplay: "Screenplay",
    modeStagePlay: "Stage Play",
    layoutModern: "Modern RTL",
    layoutClassic: "Iranian Classic",
    fontVazirmatn: "Vazirmatn",
    fontParastoo: "Parastoo",
    paperA4: "A4",
    paperLetter: "Letter",
    viewPaginated: "Paginated",
    viewFocus: "Focus",
    viewIndexCards: "Index Cards",
    viewBeatBoard: "Beat Board",
    zwnjDots: "ZWNJ Dots",
    themeLight: "Light",
    themeDark: "Dark",
    languageLabel: "Interface language",
    navigatorTitle: "Scene Navigator",
    navigatorFilterPlaceholder: "Filter scene or location...",
    navigatorEmpty: "No scenes yet.",
    navigatorAddFirstScene: "Add First Scene",
    moveSceneUp: "Move scene up",
    moveSceneDown: "Move scene down",
    sceneCountLabel: (n) => `${n} scene${n === 1 ? "" : "s"}`,
    pageLabel: (n) => `Page ${n}`,
    saved: "Saved",
    saving: "Saving...",
    unsaved: "Unsaved",
    loadingTitle: "Preparing workbench...",
    errorTitle: "Project operation failed — editor content is preserved.",
    retry: "Retry",
    dismiss: "Dismiss",
    emptyCanvasHint: "Start typing; switch elements with",
    hygieneSummary: (yk, zw, gl) =>
      `Hygiene: fixed ${yk} Yeh/Kaf, ${zw} ZWNJ, ${gl} guillemets.`,
    hygieneClean: "Text is already clean.",
    smartTypeLabel: "SmartType suggestions",
    dualColStart: "Column 1",
    dualColEnd: "Column 2",
    phase4CardsHeading: "Index Cards",
    phase4CardsNote: "Scene synopsis preview — full interactive card editing arrives in Phase 4.",
    phase4BeatsHeading: "Beat Board",
    phase4BeatsNote: "Three-act beat preview — drag/move and Send to Script arrive in Phase 4.",
    actLabel: (act) => `Act ${act}`,
    noSynopsis: "No synopsis recorded for this scene.",
    noBeats: "No beats in this act yet.",
    browserOpenHint: "Native file open is available in the desktop app.",
    snapshotCreated: "Automatic snapshot saved.",
    titlePage: "Title Page",
    snapshots: "Snapshots",
    exportImport: "Export / Import",
    analytics: "Analytics",
    close: "Close",
    cancel: "Cancel",
    saveChanges: "Save Changes",
    delete: "Delete",
    edit: "Edit",
    add: "Add",
    confirm: "Confirm",
    back: "Back",
    colorTagLabel: "Color tag",
    colorNames: {
      crimson: "Crimson",
      brass: "Brass",
      slate: "Slate",
      sage: "Sage",
      none: "No color",
    },
    indexCardsTitle: "Index Cards",
    indexCardsSubtitle: "Edit scene headings, synopses, and color tags, and reorder your story cards.",
    indexCardsFilterPlaceholder: "Search scene heading or synopsis...",
    indexCardsEmpty: "No scenes to display yet.",
    indexCardsAddScene: "Add Scene",
    sceneHeadingLabel: "Scene Heading",
    sceneSynopsisLabel: "Synopsis",
    sceneSynopsisPlaceholder: "Write a brief synopsis for this scene...",
    openInScript: "Open in Script",
    moveCardPrev: "Move scene earlier",
    moveCardNext: "Move scene later",
    allColors: "All colors",
    beatBoardTitle: "Beat Board",
    beatBoardSubtitle: "Arrange beats across three acts by dragging or using move controls, and send them directly to the script.",
    addBeat: "Add Beat",
    beatTitleLabel: "Beat title",
    beatTitlePlaceholder: "e.g. Confrontation at the station",
    beatBodyLabel: "Summary",
    beatBodyPlaceholder: "Describe the dramatic purpose of this beat...",
    beatActLabel: "Act",
    dragBeatHandle: "Drag to move beat",
    moveBeatPrevAct: "Move to previous act",
    moveBeatNextAct: "Move to next act",
    moveBeatUp: "Move up",
    moveBeatDown: "Move down",
    sendBeatToScript: "Send to Script",
    jumpToLinkedScene: "Jump to Scene",
    linkedSceneBadge: "Linked",
    beatSentToast: "Beat converted into a new scene in the script.",
    beatEmptyLaneCta: "Add a beat to this act",
    beatTitleRequired: "Please enter a beat title.",
    beatCountLabel: (n) => `${n} beat${n === 1 ? "" : "s"}`,
    analyticsTitle: "Script Analytics",
    analyticsEmpty: "Add scenes and dialogue to inspect runtime estimates, characters, and locations.",
    estimatedRuntime: "Estimated Runtime",
    timingFormulaNote: "Persian dual-metric cadence: ~130 dialogue wpm, ~180 action wpm, plus 3s establishment per scene.",
    formattedPages: "Formatted Pages",
    totalScenes: "Total Scenes",
    dialogueWords: "Dialogue Words",
    actionWords: "Action Words",
    sceneBreakdown: "Scene Breakdown",
    interior: "INT",
    exterior: "EXT",
    intExt: "INT/EXT",
    day: "Day",
    night: "Night",
    otherTime: "Other",
    characterReport: "Character Report",
    colCharacter: "Character",
    colBlocks: "Blocks",
    colWords: "Words",
    colSpeakingTime: "Time",
    colShare: "Share",
    colLongest: "Longest",
    colScenes: "Scenes",
    locationReport: "Locations",
    colLocation: "Location",
    colSceneCount: "Scenes",
    noCharacters: "No dialogue recorded for character analytics yet.",
    noLocations: "No locations parsed from scene headings yet.",
    titlePageHeading: "Title Page",
    titlePageIdentityGroup: "Work & Author",
    titlePageDraftGroup: "Draft & Contact",
    tpTitle: "Title",
    tpSubtitle: "Subtitle",
    tpAuthor: "Author",
    tpAdaptor: "Adaptor or Translator",
    tpContact: "Contact",
    tpDraftDate: "Draft Date",
    tpCopyright: "Copyright Note",
    tpTitleRequired: "Title cannot be empty.",
    tpSavedToast: "Title page saved.",
    errorSummaryHeading: "Fix the following before saving:",
    exportTab: "Export",
    importTab: "Import",
    exportFormatLabel: "Export format",
    exportPdfOptions: "PDF Options",
    includeTitlePage: "Include Title Page",
    includeSceneNumbers: "Include Scene Numbers",
    watermarkLabel: "Watermark text (optional)",
    watermarkPlaceholder: "e.g. Producer Review Copy",
    exportSummary: "Export Summary",
    exportAction: "Export File",
    exporting: "Exporting...",
    exportSuccess: (bytes) => `Export succeeded (${bytes} bytes).`,
    importFormatLabel: "Import format",
    importWarning: "Importing replaces the active document in the workbench.",
    importAction: "Choose & Import File",
    importSuccess: "Document imported successfully.",
    importBrowserNote: "Direct disk import is available in the desktop app.",
    formatDescriptions: {
      pdf: "In-process Typst Persian PDF with bundled fonts and optional watermark.",
      docx: "Native RTL Microsoft Word document with complex-script shaping.",
      fdx: "Final Draft XML preserving dual dialogue and scene numbers.",
      fountain: "Plain-text Fountain script with bilingual Persian marker support.",
      md: "Clean Markdown export for archival review and notes.",
    },
    snapshotsHeading: "Snapshots",
    snapshotLabelInput: "Snapshot label",
    snapshotLabelPlaceholder: "e.g. Before Act 2 rewrite",
    createSnapshotAction: "Create Snapshot",
    snapshotsEmpty: "No snapshots saved yet.",
    restoreAction: "Restore",
    confirmRestorePrompt: "Restore this snapshot? A safety snapshot of the current draft will be created first.",
    snapshotRestoredToast: "Snapshot restored (safety snapshot saved).",
    snapshotManualCreatedToast: "Manual snapshot created.",
  },
};
