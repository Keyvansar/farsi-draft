import type { ElementKind, LayoutStyle, ScriptBlock, ScriptDocument, ScriptMode } from "./types";
import { generateId } from "./persianLocal";

function makeBlock(id: string, kind: ElementKind, text: string): ScriptBlock {
  return {
    id,
    kind,
    text,
    scene_number: null,
    synopsis: null,
    color_tag: null,
    dual_columns: null,
  };
}

export function createBlankDocument(
  mode: ScriptMode,
  layoutStyle: LayoutStyle,
  templateId?: string
): ScriptDocument {
  const defaultTplId =
    layoutStyle === "iranian_classic_inline"
      ? "iranian_classic_inline"
      : "final_draft_rtl_block";
  return {
    id: generateId("doc"),
    mode,
    layout_style: layoutStyle,
    font_preset: layoutStyle === "iranian_classic_inline" ? "parastoo" : "vazirmatn",
    paper_size: "a4",
    watermark_text: null,
    script_direction: "rtl",
    template_id: templateId ?? defaultTplId,
    custom_template: null,
    title_page: {
      title: "",
      subtitle: null,
      author: "",
      adaptor_or_translator: null,
      contact: null,
      draft_date: null,
      copyright_note: null,
      cast_list: null,
      notes: null,
    },
    blocks: [
      {
        id: generateId("sc"),
        kind: "scene_heading",
        text: "",
        scene_number: "۱",
        synopsis: null,
        color_tag: null,
        dual_columns: null,
      },
    ],
    beats: [],
    custom_smart_type: [],
  };
}

export function createStarterScreenplay(): ScriptDocument {
  const s1: ScriptBlock = {
    ...makeBlock("sp-sc-1", "scene_heading", "داخلی. کافه نادری - شب"),
    scene_number: "۱",
    synopsis: "آرش و سارا پس از سه سال روبه‌روی هم می‌نشینند و درباره نامه گم‌شده حرف می‌زنند.",
    color_tag: "crimson",
  };
  const s2: ScriptBlock = {
    ...makeBlock("sp-sc-2", "scene_heading", "خارجی. خیابان جمهوری - شب"),
    scene_number: "۲",
    synopsis: "سارا زیر باران به سوی ایستگاه مترو می‌دود و پاکت مهروموم‌شده را پنهان می‌کند.",
    color_tag: "brass",
  };
  const s3: ScriptBlock = {
    ...makeBlock("sp-sc-3", "scene_heading", "داخلی. آپارتمان سارا - سحر"),
    scene_number: "۳",
    synopsis: "سارا پاکت را می‌گشاید؛ تنها یک کلید برنجی قدیمی داخل آن است.",
    color_tag: "slate",
  };

  const dual: ScriptBlock = {
    id: "sp-dual-1",
    kind: "dual_dialogue",
    text: "",
    scene_number: null,
    synopsis: null,
    color_tag: null,
    dual_columns: [
      [
        makeBlock("sp-dual-1-a1", "character", "سارا"),
        makeBlock("sp-dual-1-a2", "dialogue", "قرار نبود امروز بیایی!"),
      ],
      [
        makeBlock("sp-dual-1-b1", "character", "آرش"),
        makeBlock("sp-dual-1-b2", "dialogue", "چاره دیگری نداشتم؛ فقط گوش کن."),
      ],
    ],
  };

  return {
    id: "starter-screenplay",
    mode: "screenplay",
    layout_style: "final_draft_rtl_block",
    font_preset: "vazirmatn",
    paper_size: "a4",
    watermark_text: null,
    script_direction: "rtl",
    template_id: "final_draft_rtl_block",
    custom_template: null,
    title_page: {
      title: "چای سرد در کافه نادری",
      subtitle: "فیلمنامه کوتاه",
      author: "کیوان فرهادی",
      adaptor_or_translator: null,
      contact: "دفتر تولید فیلمنامه، تهران",
      draft_date: "زمستان ۱۴۰۵",
      copyright_note: "نسخه نخست — تمام حقوق محفوظ است.",
      cast_list: null,
      notes: null,
    },
    blocks: [
      s1,
      makeBlock(
        "sp-b-1",
        "action",
        "بخار آرام از دو فنجان چای تازه بالا می‌رود. ساعت دیواری کافه آرام تیک‌تاک می‌کند. سارا، آرام و محتاط، به پاکت کرم‌رنگ روی میز خیره شده است."
      ),
      makeBlock("sp-b-2", "character", "آرش"),
      makeBlock("sp-b-3", "parenthetical", "(آهسته، بی‌آنکه سر بلند کند)"),
      makeBlock(
        "sp-b-4",
        "dialogue",
        "فکر می‌کردم دیگر این طرف‌ها نمی‌آیی. سه سال زمان کمی نیست، سارا."
      ),
      makeBlock("sp-b-5", "character", "سارا"),
      makeBlock(
        "sp-b-6",
        "dialogue",
        "من فقط برای پس دادن «آن نامه» آمده‌ام. اگر بازش کرده بودی، همه چیز تمام می‌شد."
      ),
      dual,
      makeBlock("sp-b-7", "transition", "برش به:"),
      s2,
      makeBlock(
        "sp-b-8",
        "action",
        "باران ریز روی سنگ‌فرش خیس خیابان می‌بارد. چراغ‌های نئون در چاله‌های آب می‌لرزند. سارا پاکت را زیر بارانی خاکستری‌اش می‌گذارد و تند قدم برمی‌دارد."
      ),
      makeBlock("sp-b-9", "character", "سارا (صدای خارج از صحنه)"),
      makeBlock(
        "sp-b-10",
        "dialogue",
        "بعضی رازها نباید در نور روز خوانده شوند؛ اما تا سپیده‌دم هنوز چند ساعت فرصت هست."
      ),
      makeBlock("sp-b-11", "transition", "حل شدن در:"),
      s3,
      makeBlock(
        "sp-b-12",
        "action",
        "نور کم‌رنگ آبی از لابه‌لای پرده تور به داخل می‌تابد. سارا پاکت را می‌گشاید. یک کلید برنجی قدیمی و یادداشتی کوتاه روی میز می‌افتد."
      ),
      makeBlock("sp-b-13", "character", "سارا"),
      makeBlock("sp-b-14", "dialogue", "پس درِ انبار قدیم هنوز بسته نشده است؟"),
    ],
    beats: [
      {
        id: "sp-beat-1",
        title: "دیدار در کافه نادری",
        body: "سارا با پاکت مهروموم‌شده می‌آید و آرش تلاش می‌کند گفت‌وگو را نگه دارد.",
        act_lane: 1,
        x: 40,
        y: 48,
        color: "crimson",
        linked_scene_id: "sp-sc-1",
      },
      {
        id: "sp-beat-2",
        title: "گریز در باران",
        body: "تردید سارا درباره افشای محتوای نامه در مسیر بازگشت به خانه.",
        act_lane: 2,
        x: 40,
        y: 168,
        color: "brass",
        linked_scene_id: "sp-sc-2",
      },
      {
        id: "sp-beat-3",
        title: "کلید برنجی",
        body: "کشف کلید انبار قدیم مسیر تازه داستان را برای پرده سوم می‌گشاید.",
        act_lane: 3,
        x: 40,
        y: 288,
        color: "slate",
        linked_scene_id: "sp-sc-3",
      },
    ],
    custom_smart_type: [
      ["character", "سارا"],
      ["character", "آرش"],
      ["location", "کافه نادری"],
    ],
  };
}

export function createStarterStagePlay(): ScriptDocument {
  const sc1: ScriptBlock = {
    ...makeBlock("st-sc-1", "scene_heading", "صحنه اول: اتاق تمرین تئاتر"),
    scene_number: "۱",
    synopsis: "مهدی و مینا پیش از اجرای نهایی درباره پایان‌بندی نمایش اختلاف نظر دارند.",
    color_tag: "crimson",
  };
  const sc2: ScriptBlock = {
    ...makeBlock("st-sc-2", "scene_heading", "صحنه دوم: لبه سن زیر نور موضعی"),
    scene_number: "۲",
    synopsis: "چراغ‌ها فرو می‌نشینند و مینا تک‌گویی نهایی را روی صحنه خالی اجرا می‌کند.",
    color_tag: "brass",
  };

  return {
    id: "starter-stage-play",
    mode: "stage_play",
    layout_style: "iranian_classic_inline",
    font_preset: "parastoo",
    paper_size: "a4",
    watermark_text: null,
    script_direction: "rtl",
    template_id: "iranian_classic_inline",
    custom_template: null,
    title_page: {
      title: "پرده آخر در سکوت",
      subtitle: "نمایشنامه در یک پرده",
      author: "نگار رضوی",
      adaptor_or_translator: null,
      contact: "کارگاه نمایش شهر، تهران",
      draft_date: "پاییز ۱۴۰۵",
      copyright_note: "ویرایش اجرایی برای صحنه.",
      cast_list: null,
      notes: null,
    },
    blocks: [
      makeBlock("st-act-1", "act_heading", "پرده اول"),
      sc1,
      makeBlock(
        "st-b-1",
        "stage_direction",
        "(دو صندلی چوبی در مرکز صحنه قرار دارد. چراغ کاری بالای سر بازیگران روشن است. مهدی دفترچه یادداشت را ورق می‌زند.)"
      ),
      makeBlock("st-b-2", "character", "مهدی"),
      makeBlock(
        "st-b-3",
        "dialogue",
        "اگر در خط آخر سکوت کنی، تماشاگر خودش جمله ناتمام را در ذهنش می‌سازد."
      ),
      makeBlock("st-b-4", "character", "مینا"),
      makeBlock("st-b-5", "parenthetical", "(با لبخند خسته)"),
      makeBlock(
        "st-b-6",
        "dialogue",
        "همیشه سکوت را به حرف زدن ترجیح می‌دهی. اما صحنه جای پنهان شدن نیست، مهدی."
      ),
      sc2,
      makeBlock(
        "st-b-7",
        "stage_direction",
        "(نور عمومی خاموش می‌شود و تنها یک دایره گرم روی مینا می‌ماند. صدای دور شهر آرام محو می‌شود.)"
      ),
      makeBlock("st-b-8", "character", "مینا"),
      makeBlock(
        "st-b-9",
        "dialogue",
        "وقتی پرده بیفتد، هیچ‌کس یادش نمی‌ماند کدام دیالوگ را از حفظ گفتیم؛ تنها لحظه‌ای می‌ماند که راست گفتیم."
      ),
      makeBlock("st-b-10", "transition", "تاریکی صحنه."),
    ],
    beats: [
      {
        id: "st-beat-1",
        title: "تنش در تمرین آخر",
        body: "برخورد نگاه مینا و مهدی درباره پایان نمایش.",
        act_lane: 1,
        x: 40,
        y: 48,
        color: "crimson",
        linked_scene_id: "st-sc-1",
      },
      {
        id: "st-beat-2",
        title: "تک‌گویی زیر نور موضعی",
        body: "مینا به حقیقت عاطفی شخصیت می‌رسد و صحنه در سکوت تمام می‌شود.",
        act_lane: 3,
        x: 40,
        y: 168,
        color: "brass",
        linked_scene_id: "st-sc-2",
      },
    ],
    custom_smart_type: [
      ["character", "مینا"],
      ["character", "مهدی"],
    ],
  };
}
