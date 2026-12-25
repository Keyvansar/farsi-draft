import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

const AXE_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    window.localStorage.clear();
  });
  await page.goto("/");
  await expect(page.locator(".script-prosemirror")).toBeVisible();
});

test("RTL/LTR, light/dark themes, reduced motion & axe WCAG 2.2 AA", async ({ page }) => {
  const html = page.locator("html");
  await expect(html).toHaveAttribute("dir", "rtl");
  await expect(html).toHaveAttribute("lang", "fa");

  const faLight = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze();
  expect(faLight.violations, JSON.stringify(faLight.violations, null, 2)).toEqual([]);

  // Toggle dark theme
  await page.getByRole("button", { name: "تاریک" }).click();
  await expect(html).toHaveAttribute("data-theme", "dark");
  const faDark = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze();
  expect(faDark.violations, JSON.stringify(faDark.violations, null, 2)).toEqual([]);

  // Switch to English (LTR)
  await page.getByRole("button", { name: /زبان رابط کاربری/ }).click();
  await page.getByRole("button", { name: "English" }).click();
  await expect(html).toHaveAttribute("dir", "ltr");
  await expect(html).toHaveAttribute("lang", "en");
  const enDark = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze();
  expect(enDark.violations, JSON.stringify(enDark.violations, null, 2)).toEqual([]);

  // Reduced motion check
  await page.emulateMedia({ reducedMotion: "reduce" });
  const durationNormal = await page.evaluate(() =>
    getComputedStyle(document.documentElement).getPropertyValue("--duration-normal").trim()
  );
  expect(durationNormal).toBe("0ms");
});

test("Responsive MD3 breakpoints & 200% zoom have no document horizontal overflow", async ({
  page,
}) => {
  const sizes = [
    { width: 1360, height: 860 },
    { width: 900, height: 700 },
    { width: 700, height: 700 },
    { width: 390, height: 844 },
    { width: 680, height: 430 },
  ];

  for (const size of sizes) {
    await page.setViewportSize(size);
    const overflow = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));
    expect(
      overflow.scrollWidth,
      `Overflow at ${size.width}x${size.height}: ${JSON.stringify(overflow)}`
    ).toBeLessThanOrEqual(overflow.innerWidth + 2);
  }

  // Drawer toggle at mobile breakpoint
  await page.setViewportSize({ width: 390, height: 844 });
  const navBtn = page.getByRole("button", { name: "فهرست صحنه‌ها" });
  const initialPressed = await navBtn.getAttribute("aria-pressed");
  await navBtn.click();
  await expect(navBtn).toHaveAttribute("aria-pressed", initialPressed === "true" ? "false" : "true");
});

test("Script editor typing, Tab/Enter state machine, Shift+Space ZWNJ & layout presets", async ({
  page,
}) => {
  // Start blank document
  await page.getByRole("button", { name: "جدید" }).click();
  await page.getByRole("menuitem", { name: "سند خالی" }).click();

  const editor = page.locator(".script-prosemirror");
  await editor.click();

  // Type scene heading -> Enter -> action
  await page.keyboard.type("داخلی. اتاق - روز");
  await page.keyboard.press("Enter");
  await expect(page.locator(".script-block--action").first()).toBeVisible();

  // Empty action -> Tab -> character
  await page.keyboard.press("Tab");
  await expect(page.locator(".script-block--character").first()).toBeVisible();
  await page.keyboard.type("سارا");
  await page.keyboard.press("Enter");
  await expect(page.locator(".script-block--dialogue").first()).toBeVisible();

  // Insert ZWNJ with Shift+Space
  await page.keyboard.type("می");
  await page.keyboard.press("Shift+Space");
  await page.keyboard.type("روم");

  const dialogueText = await page.locator(".script-block--dialogue").first().textContent();
  expect(dialogueText).toContain("می\u200cروم");

  // Toggle ZWNJ dots overlay
  await page.getByRole("button", { name: "نیم‌فاصله" }).click();
  await expect(page.locator(".zwnj-dot").first()).toBeAttached();

  // Switch to Stage Play & Iranian Classic preset
  await page.getByRole("button", { name: "نمایشنامه" }).click();
  await page.getByLabel("قالب‌ها", { exact: true }).selectOption("iranian_classic_inline");
  await expect(page.locator(".script-sheet")).toHaveAttribute(
    "data-layout-style",
    "iranian_classic_inline"
  );
});

test("Index Cards editing, color tags, reorder & jump to script", async ({ page }) => {
  await page.getByRole("tab", { name: "کارت‌های صحنه" }).click();
  await expect(page.getByRole("heading", { name: /کارت‌های صحنه/ })).toBeVisible();

  const firstCard = page.locator(".index-card").first();
  const firstId = await firstCard.getAttribute("data-scene-card-id");
  const synopsisBox = firstCard.locator("textarea");
  await synopsisBox.fill("خلاصه ویرایش‌شده برای تست کارت صحنه");

  await firstCard.getByRole("radio", { name: "زیتونی" }).click();
  await expect(firstCard).toHaveAttribute("data-color-tag", "sage");

  // Reorder first scene later
  await firstCard.getByRole("button", { name: "انتقال صحنه به بعد" }).click();
  const secondCardAfter = page.locator(".index-card").nth(1);
  await expect(secondCardAfter).toHaveAttribute("data-scene-card-id", firstId!);
  await expect(secondCardAfter.locator("textarea")).toHaveValue(
    "خلاصه ویرایش‌شده برای تست کارت صحنه"
  );

  // Jump back to script
  await secondCardAfter.getByRole("button", { name: "پرش به صحنه" }).click();
  await expect(page.locator(".script-prosemirror")).toBeVisible();
});

test("Beat Board add, WCAG 2.5.7 move, pointer drag & convert to scene", async ({ page }) => {
  const initialNavText = await page.locator(".navigator-count").textContent();

  await page.getByRole("tab", { name: "تخته ساختار داستان" }).click();
  await expect(page.getByRole("heading", { name: "تخته ساختار داستان" })).toBeVisible();

  // Add new beat in Act 1
  await page.getByRole("button", { name: "افزودن ضرباهنگ", exact: true }).click();
  await page.getByLabel("عنوان ضرباهنگ").fill("ضرباهنگ آزمون");
  await page.getByLabel("شرح کوتاه").fill("شرح تست برای تبدیل به صحنه");
  await page.getByRole("button", { name: "ذخیره تغییرات" }).click();

  const lane1 = page.locator('[data-act-lane="1"]');
  const newCard = lane1.locator(".beat-card", { hasText: "ضرباهنگ آزمون" });
  await expect(newCard).toBeVisible();

  // WCAG 2.5.7 keyboard/button move Act 1 -> Act 2
  await newCard.getByRole("button", { name: "انتقال به پرده بعد" }).click();
  const lane2 = page.locator('[data-act-lane="2"]');
  const cardInLane2 = lane2.locator(".beat-card", { hasText: "ضرباهنگ آزمون" });
  await expect(cardInLane2).toBeVisible();

  // Pointer drag Act 2 -> Act 3
  const handle = cardInLane2.getByRole("button", { name: "کشیدن برای جابه‌جایی ضرباهنگ" });
  const lane3 = page.locator('[data-act-lane="3"]');
  const hBox = await handle.boundingBox();
  const l3Box = await lane3.boundingBox();
  expect(hBox && l3Box).toBeTruthy();

  await page.mouse.move(hBox!.x + hBox!.width / 2, hBox!.y + hBox!.height / 2);
  await page.mouse.down();
  await page.mouse.move(l3Box!.x + l3Box!.width / 2, l3Box!.y + 120, { steps: 8 });
  await page.mouse.up();

  const cardInLane3 = lane3.locator(".beat-card", { hasText: "ضرباهنگ آزمون" });
  await expect(cardInLane3).toBeVisible();

  // Convert beat to scene ("تبدیل به صحنه")
  await cardInLane3.getByRole("button", { name: "تبدیل به صحنه" }).click();
  await expect(cardInLane3.getByText("متصل به صحنه")).toBeVisible();

  const updatedNavText = await page.locator(".navigator-count").textContent();
  expect(updatedNavText).not.toBe(initialNavText);

  // Jump to linked scene
  await cardInLane3.getByRole("button", { name: "پرش به صحنه" }).click();
  await expect(page.locator(".script-prosemirror")).toBeVisible();
});

test("Analytics drawer, Title Page, Export & Snapshots modals", async ({ page }) => {
  // 1. Analytics Drawer + axe
  await page.locator(".top-toolbar").getByRole("button", { name: "آمار و تحلیل" }).click();
  const analyticsDialog = page.locator("dialog.studio-drawer");
  await expect(analyticsDialog).toBeVisible();
  await expect(analyticsDialog.getByText("سارا", { exact: true })).toBeVisible();
  await expect(analyticsDialog.getByText("آرش", { exact: true })).toBeVisible();
  await expect(analyticsDialog.getByText("کافه نادری", { exact: true })).toBeVisible();
  const analyticsAxe = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze();
  expect(analyticsAxe.violations, JSON.stringify(analyticsAxe.violations, null, 2)).toEqual([]);
  await analyticsDialog.getByRole("button", { name: "بستن" }).click();

  // 2. Title Page Modal validation + save
  await page.getByRole("button", { name: "صفحه عنوان" }).click();
  const tpDialog = page.locator("dialog", { hasText: "مشخصات اثر و نویسنده" });
  await expect(tpDialog).toBeVisible();
  await tpDialog.locator("#tp-title").fill("");
  await tpDialog.locator("#tp-author").fill("نویسنده تست");
  await tpDialog.getByRole("button", { name: "ذخیره تغییرات" }).click();
  await expect(tpDialog.locator(".error-summary")).toBeVisible();
  await expect(tpDialog.locator("#tp-author")).toHaveValue("نویسنده تست");
  await tpDialog.locator("#tp-title").fill("عنوان جدید آزمون");
  await tpDialog.getByRole("button", { name: "ذخیره تغییرات" }).click();
  await expect(tpDialog).not.toBeVisible();

  await page.getByRole("button", { name: "صفحه عنوان" }).click();
  await expect(tpDialog.locator("#tp-title")).toHaveValue("عنوان جدید آزمون");
  await tpDialog.getByRole("button", { name: "انصراف" }).click();

  // 3. Export Modal (PDF + watermark + format switching)
  await page.getByRole("button", { name: "خروجی / وارد کردن" }).click();
  const exportDialog = page.locator("dialog", { hasText: "قالب خروجی" });
  await expect(exportDialog).toBeVisible();
  await exportDialog.locator("#export-watermark").fill("نسخه بررسی");
  await exportDialog.getByRole("button", { name: "دریافت خروجی" }).click();
  await expect(exportDialog.locator(".success-summary")).toBeVisible();
  await exportDialog.getByRole("radio", { name: /Microsoft Word/ }).click();
  await exportDialog.getByRole("button", { name: "بستن" }).first().click();

  // 4. Snapshots Modal (create, blank doc, inline confirm restore)
  await page.getByRole("button", { name: "تاریخچه نسخه‌ها" }).click();
  const snapDialog = page.locator("dialog", { hasText: "ایجاد نسخه پشتیبان" });
  await expect(snapDialog).toBeVisible();
  await snapDialog.locator("#snapshot-label-input").fill("نسخه تست");
  await snapDialog.getByRole("button", { name: "ایجاد نسخه پشتیبان" }).click();
  await expect(snapDialog.locator(".snapshot-row", { hasText: "نسخه تست" })).toBeVisible();
  await snapDialog.getByRole("button", { name: "بستن" }).first().click();

  await page.getByRole("button", { name: "جدید" }).click();
  await page.getByRole("menuitem", { name: "سند خالی" }).click();

  await page.getByRole("button", { name: "تاریخچه نسخه‌ها" }).click();
  const row = snapDialog.locator(".snapshot-row", { hasText: "نسخه تست" });
  await row.getByRole("button", { name: "بازیابی" }).click();
  await expect(row.locator(".snapshot-confirm")).toBeVisible();
  await row.getByRole("button", { name: "تایید" }).click();
  await expect(snapDialog.locator(".snapshot-row", { hasText: "پیش از بازیابی نسخه" })).toBeVisible();
  await snapDialog.getByRole("button", { name: "بستن" }).first().click();

  await expect(page.locator(".script-prosemirror")).toContainText("کافه نادری");
});

test("Focus mode, Ctrl+1..7 element switching & Ctrl+D Dual Dialogue", async ({ page }) => {
  // Switch to Focus mode and verify no sheet header / page-break widgets
  await page.getByRole("tab", { name: "تمرکز" }).click();
  await expect(page.locator(".script-sheet")).toHaveAttribute("data-view", "focus");
  await expect(page.locator(".sheet-header")).toHaveCount(0);
  await expect(page.locator(".page-break-widget")).toHaveCount(0);

  const focusAxe = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze();
  expect(focusAxe.violations, JSON.stringify(focusAxe.violations, null, 2)).toEqual([]);

  // Start blank document inside Focus mode and verify editing + Ctrl+1..7 + Ctrl+D
  await page.getByRole("button", { name: "جدید" }).click();
  await page.getByRole("menuitem", { name: "سند خالی" }).click();
  await page.getByRole("tab", { name: "تمرکز" }).click();
  await expect(page.locator(".script-sheet")).toHaveAttribute("data-view", "focus");

  const editor = page.locator(".script-prosemirror");
  await editor.click();
  await page.keyboard.type("داخلی. استودیو - روز");
  await page.keyboard.press("Enter");

  // Ctrl+3 -> character, Ctrl+5 -> dialogue, Ctrl+6 -> transition, Ctrl+2 -> action
  await page.keyboard.press("Control+3");
  await page.keyboard.type("سارا");
  await page.keyboard.press("Enter");
  await page.keyboard.type("سلام.");
  await page.keyboard.press("Enter");

  await page.keyboard.press("Control+3");
  await page.keyboard.type("آرش");
  await page.keyboard.press("Enter");
  await page.keyboard.type("درود.");

  // Pair both character+dialogue groups with Ctrl+D
  await page.keyboard.press("Control+d");
  await expect(page.locator('[data-dual-dialogue="true"]').first()).toBeVisible();
  await expect(page.locator(".dual-dialogue-col")).toHaveCount(2);

  // Unwrap with Ctrl+D again
  await page.keyboard.press("Control+d");
  await expect(page.locator('[data-dual-dialogue="true"]')).toHaveCount(0);

  // Switch active block via Ctrl+6 (transition) then Ctrl+2 (action)
  await page.keyboard.press("Control+6");
  await expect(page.locator(".status-accent")).toHaveText("انتقال صحنه");
  await page.keyboard.press("Control+2");
  await expect(page.locator(".status-accent")).toHaveText("توضیح صحنه");
});

test("Space-boundary Auto-ZWNJ with single-Backspace revert", async ({ page }) => {
  await page.getByRole("button", { name: "جدید" }).click();
  await page.getByRole("menuitem", { name: "سند خالی" }).click();

  const editor = page.locator(".script-prosemirror");
  await editor.click();
  await page.keyboard.type("داخلی. اتاق - روز");
  await page.keyboard.press("Enter");

  const action = page.locator(".script-block--action").first();
  await page.keyboard.type("می روم ");
  await expect(action).toHaveText("می\u200cروم ");

  // Single Backspace reverts only the auto-inserted ZWNJ, preserving the space and letters
  await page.keyboard.press("Backspace");
  await expect(action).toHaveText("می روم ");
});

test("SmartType popover selection & Hygiene toast feedback", async ({ page }) => {
  const editor = page.locator(".script-prosemirror");
  await editor.click();

  // Move to end, add a new Character block and type prefix 'س'
  await page.keyboard.press("Control+End");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Control+3");
  await page.keyboard.type("س");

  const listbox = page.getByRole("listbox", { name: "پیشنهادهای تایپ هوشمند" });
  await expect(listbox).toBeVisible();
  const sairaOption = listbox.getByRole("option", { name: /سارا/ }).first();
  await expect(sairaOption).toBeVisible();
  await sairaOption.dispatchEvent("mousedown");
  await expect(listbox).not.toBeVisible();
  await expect(page.locator(".script-block--character").last()).toContainText("سارا");

  // Live Persian normalization converts Arabic ك/ي on input, then Hygiene confirms clean text
  await page.keyboard.press("Enter");
  await page.keyboard.press("Control+2");
  await page.keyboard.type("كافه يار");
  const actionText = await page.locator(".script-block--action").last().textContent();
  expect(actionText).toContain("کافه یار");
  expect(actionText).not.toContain("\u0643");
  expect(actionText).not.toContain("\u064A");
  await page.getByRole("button", { name: "اصلاح نگارش فارسی" }).click();
  await expect(page.locator('.status-bar [role="status"]')).toContainText("متن پاکیزه است");
});

test("Global Ctrl+S / Ctrl+\\ shortcuts & Beat Board inline edit/delete + axe", async ({ page }) => {
  // Ctrl+\ toggles Scene Navigator (Ctrl+B is reserved for Bold)
  const navBtn = page.getByRole("button", { name: "فهرست صحنه‌ها" });
  await expect(navBtn).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("Control+\\");
  await expect(navBtn).toHaveAttribute("aria-pressed", "false");
  await page.keyboard.press("Control+\\");
  await expect(navBtn).toHaveAttribute("aria-pressed", "true");

  // Ctrl+S triggers save and keeps saved status
  await page.keyboard.press("Control+s");
  await expect(page.locator(".status-bar")).toContainText("ذخیره شد");

  // Beat Board edit & delete + axe scan
  await page.getByRole("tab", { name: "تخته ساختار داستان" }).click();
  await expect(page.getByRole("heading", { name: "تخته ساختار داستان" })).toBeVisible();

  const boardAxe = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze();
  expect(boardAxe.violations, JSON.stringify(boardAxe.violations, null, 2)).toEqual([]);

  const firstBeat = page.locator(".beat-card").first();
  await firstBeat.getByRole("button", { name: "ویرایش" }).click();
  await page.getByLabel("عنوان ضرباهنگ").fill("ضرباهنگ ویرایش‌شده");
  await page.getByRole("button", { name: "ذخیره تغییرات" }).click();

  const editedBeat = page.locator(".beat-card", { hasText: "ضرباهنگ ویرایش‌شده" });
  await expect(editedBeat).toBeVisible();

  await editedBeat.getByRole("button", { name: "حذف" }).click();
  await expect(page.locator(".beat-card", { hasText: "ضرباهنگ ویرایش‌شده" })).toHaveCount(0);
});

test("UI language switch never flips play script direction & Farsi fields default RTL", async ({
  page,
}) => {
  // Empty search input in SceneNavigator must compute RTL in Farsi mode
  const navSearch = page.locator(".navigator-filter");
  await expect(navSearch).toBeVisible();
  expect(await navSearch.evaluate((el) => getComputedStyle(el).direction)).toBe("rtl");

  // Empty inputs in Title Page modal must compute RTL in Farsi mode
  await page.getByRole("button", { name: "صفحه عنوان" }).click();
  const tpDialog = page.locator("dialog.studio-dialog");
  await expect(tpDialog).toBeVisible();
  expect(
    await tpDialog.locator("#tp-subtitle").evaluate((el) => getComputedStyle(el).direction)
  ).toBe("rtl");
  await tpDialog.getByRole("button", { name: "انصراف" }).click();

  // Switch UI language to English -> UI flips LTR, play sheet stays RTL
  await page.getByRole("button", { name: /زبان رابط کاربری/ }).click();
  await page.getByRole("button", { name: "English" }).click();
  await expect(page.locator("html")).toHaveAttribute("dir", "ltr");
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(page.locator(".script-sheet")).toHaveAttribute("dir", "rtl");
  await expect(page.locator(".canvas-scroller")).toHaveAttribute("dir", "rtl");
});

test("TopMenuBar navigation, Find & Replace & axe check", async ({ page }) => {
  const menuBar = page.getByRole("menubar");
  await expect(menuBar).toBeVisible();

  const barAxe = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze();
  expect(barAxe.violations, JSON.stringify(barAxe.violations, null, 2)).toEqual([]);

  // Open File menu and close with Escape
  await menuBar.getByRole("menuitem", { name: "فایل" }).click();
  await expect(page.locator(".menu-dropdown")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator(".menu-dropdown")).toHaveCount(0);

  // Open Find & Replace with Ctrl+F and find 'سارا'
  await page.keyboard.press("Control+f");
  const findBar = page.locator(".find-replace-bar");
  await expect(findBar).toBeVisible();
  const findInput = findBar.locator(".find-input");
  expect(await findInput.evaluate((el) => getComputedStyle(el).direction)).toBe("rtl");
  await findInput.fill("سارا");
  await findInput.press("Enter");
  await expect(findBar.locator(".find-match-counter")).toContainText("از");
  await findBar.press("Escape");
  await expect(findBar).toHaveCount(0);
});

test("Built-in Documentary (multilingual) & Moscow templates + auto-dir + auto inline parenthetical", async ({
  page,
}) => {
  await page.getByRole("button", { name: "جدید" }).click();
  await page.getByRole("menuitem", { name: "سند خالی" }).click();

  // Apply The Documentary (Multilingual) template
  await page.getByLabel("قالب‌ها", { exact: true }).selectOption("documentary_multilingual");
  const sheet = page.locator(".script-sheet");
  await expect(sheet).toHaveAttribute("data-dialogue-layout", "inline_hanging_column");
  await expect(sheet).toHaveAttribute("data-per-block-auto-dir", "true");
  const vars = await sheet.evaluate((el) => ({
    rtlStack: el.getAttribute("style") || "",
  }));
  expect(vars.rtlStack).toContain("B Lotus");
  expect(vars.rtlStack).toContain("Calibri");

  const editor = page.locator(".script-prosemirror");
  await editor.click();

  // Scene heading + English character/dialogue -> auto LTR
  await page.keyboard.type("صحنه‌ی یک");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Control+3");
  await page.keyboard.type("Lars");
  await expect(page.locator(".script-block--character").last()).toHaveAttribute(
    "data-block-dir",
    "ltr"
  );
  await page.keyboard.press("Enter");
  await page.keyboard.type("(English) What has she done?");
  await expect(page.locator(".script-block--dialogue").last()).toHaveAttribute(
    "data-block-dir",
    "ltr"
  );
  // Auto inline parenthetical applied to "(English)"
  const inlineParen = page.locator(".script-block--dialogue .inline-parenthetical").last();
  await expect(inlineParen).toHaveText("(English)");

  // Now type Persian inline parenthetical in a Persian dialogue and revert with single Ctrl+Z
  await page.keyboard.press("Enter");
  await page.keyboard.type("گیتا");
  await expect(page.locator(".script-block--character").last()).toHaveAttribute(
    "data-block-dir",
    "rtl"
  );
  await page.keyboard.press("Enter");
  await page.keyboard.type("(به فارسی.) سلام.");
  const faParen = page.locator(".script-block--dialogue").last().locator(".inline-parenthetical");
  await expect(faParen).toHaveText("(به فارسی.)");

  // Wait: verify auto-parenthetical standalone revert when ')' is the latest action
  await page.keyboard.press("Enter");
  await page.keyboard.press("Control+5");
  await page.keyboard.type("(مکث.)");
  await expect(
    page.locator(".script-block--dialogue").last().locator(".inline-parenthetical")
  ).toHaveText("(مکث.)");
  await page.keyboard.press("Control+z");
  await expect(
    page.locator(".script-block--dialogue").last().locator(".inline-parenthetical")
  ).toHaveCount(0);
  await expect(page.locator(".script-block--dialogue").last()).toContainText("(مکث.)");
});

test("Settings modal: edit Stage Direction (B Nazanin, Italic, 9pt, 2cm) & save custom template + axe", async ({
  page,
}) => {
  await page.keyboard.press("Control+,");
  const dialog = page.locator("dialog.studio-dialog--settings");
  await expect(dialog).toBeVisible();

  const settingsAxe = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze();
  expect(settingsAxe.violations, JSON.stringify(settingsAxe.violations, null, 2)).toEqual([]);

  // Select Stage Direction element
  await dialog.locator("#style-element-select").selectOption("stage_direction");
  await dialog.locator("#style-font-fa").selectOption("B Nazanin");
  await dialog.locator("#style-font-size").fill("9");
  await dialog.locator("#style-indent-start").fill("2");
  const italicBtn = dialog.locator(".style-toggle-row").getByRole("button", { name: "کج" });
  if ((await italicBtn.getAttribute("aria-pressed")) !== "true") {
    await italicBtn.click();
  }

  // Save as new custom template
  await dialog.locator(".save-new-template-form input").fill("قالب اختصاصی من");
  await dialog.locator(".save-new-template-form button[type='submit']").click();
  await expect(dialog.getByRole("button", { name: "ذخیره تغییرات قالب" })).toBeVisible();

  await dialog.getByRole("button", { name: "اعمال روی سند" }).click();
  await expect(dialog).not.toBeVisible();

  // Verify live CSS vars applied on script sheet & template appears in toolbar select
  const styleAttr = await page.locator(".script-sheet").getAttribute("style");
  expect(styleAttr).toContain("B Nazanin");
  expect(styleAttr).toContain("--el-stage-size: 9pt");
  expect(styleAttr).toContain("--el-stage-style: italic");
  expect(styleAttr).toContain("--el-stage-indent-start: 20mm");
  await expect(page.getByLabel("قالب‌ها", { exact: true })).toContainText("قالب اختصاصی من");
});

test("Studio Rewrite Craft: Story Map, Split-Screen, Inline Alternates, Bookmarks & Dialogue Tuner", async ({
  page,
}) => {
  // 1. Toggle Story Map pacing strip (Ctrl+Shift+Y) and jump to a scene segment
  await page.keyboard.press("Control+Shift+Y");
  const storyMap = page.locator(".story-map-bar");
  await expect(storyMap).toBeVisible();
  const segments = storyMap.locator(".story-map-segment");
  expect(await segments.count()).toBeGreaterThanOrEqual(2);
  await segments.nth(1).click();

  // 2. Toggle Split-Screen workspace (Ctrl+Alt+S) and close secondary pane
  await page.keyboard.press("Control+Alt+S");
  await expect(page.locator(".split-pane-primary")).toBeVisible();
  await expect(page.locator(".split-pane-secondary")).toBeVisible();
  await page.getByRole("button", { name: "بستن پنجره دوم" }).click();
  await expect(page.locator(".split-pane-secondary")).toHaveCount(0);

  // 3. Inline Alternates: focus first dialogue block, store alternate (Ctrl+Alt+A), edit, and cycle
  const firstDialogue = page.locator(".script-block--dialogue").first();
  await firstDialogue.click();
  const originalText = (await firstDialogue.textContent()) ?? "";
  await page.keyboard.press("Control+Alt+A");
  const altCycler = page.locator(".alt-cycler-widget").first();
  await expect(altCycler).toBeVisible();
  await page.keyboard.press("End");
  await page.keyboard.type(" نسخه دوم");
  await expect(firstDialogue).toContainText("نسخه دوم");
  await altCycler.locator(".alt-cycler-btn").first().click();
  await expect(firstDialogue).toContainText(originalText.trim());

  // 4. Bookmark active block (Ctrl+Alt+B) and confirm it appears in Scene Navigator bookmarks tab
  await page.keyboard.press("Control+Alt+B");
  const nav = page.locator("aside.scene-navigator");
  await nav.getByRole("tab", { name: /نشانک‌ها/ }).click();
  await expect(nav.locator(".navigator-bookmark").first()).toBeVisible();

  // 5. Open Dialogue Tuner via Inspector Cast tab and verify character cues load
  await page.keyboard.press("Control+Shift+I");
  const inspector = page.locator('aside[aria-label="پنل جزئیات"]');
  await expect(inspector).toBeVisible();
  await inspector.getByRole("tab", { name: "شخصیت" }).click();
  await inspector.getByRole("button", { name: /بازبینی دیالوگ‌های/ }).first().click();
  const tuner = page.locator('aside[aria-label="بازبینی دیالوگ‌های شخصیت"]');
  await expect(tuner).toBeVisible();
  expect(await tuner.locator(".dialogue-tuner-cue").count()).toBeGreaterThan(0);
  await tuner.getByRole("button", { name: "بستن بازبینی دیالوگ‌های شخصیت" }).click();
  await expect(tuner).toHaveCount(0);
});

test("Production Suite: Mode-Aware Tags, Breakdown Report, Format Assistant, Continuations & Batch Watermarks", async ({
  page,
}) => {
  // 1. Open Studio Inspector -> Tags tab -> verify mode-aware presets & open Breakdown Report modal
  await page.keyboard.press("Control+Shift+I");
  const inspector = page.locator('aside[aria-label="پنل جزئیات"]');
  await expect(inspector).toBeVisible();
  await inspector.getByRole("tab", { name: "تفکیک" }).click();
  await expect(inspector).toContainText("برچسب‌گذاری تولید");
  await inspector.getByRole("button", { name: "فهرست عوامل و لوازم صحنه" }).click();

  const breakdownDialog = page.locator("dialog", { hasText: "فهرست عوامل و لوازم صحنه" });
  await expect(breakdownDialog).toBeVisible();
  const breakdownAxe = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze();
  expect(breakdownAxe.violations, JSON.stringify(breakdownAxe.violations, null, 2)).toEqual([]);
  await breakdownDialog.getByRole("button", { name: "بستن" }).first().click();
  await expect(breakdownDialog).not.toBeVisible();

  // 2. Open Format Assistant (Ctrl+Alt+F) + axe WCAG 2.2 AA check
  await page.keyboard.press("Control+Alt+F");
  const formatDialog = page.locator("dialog", { hasText: "بازبینی خودکار ساختار" });
  await expect(formatDialog).toBeVisible();
  const formatAxe = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze();
  expect(formatAxe.violations, JSON.stringify(formatAxe.violations, null, 2)).toEqual([]);
  await formatDialog.getByRole("button", { name: "بستن" }).first().click();
  await expect(formatDialog).not.toBeVisible();

  // 3. Settings -> Page & Layout -> verify custom Persian/Latin continuation label inputs
  await page.keyboard.press("Control+,");
  const settingsDialog = page.locator("dialog.studio-dialog--settings");
  await expect(settingsDialog).toBeVisible();
  await settingsDialog.getByRole("tab", { name: /صفحه/ }).click();
  await expect(settingsDialog.locator("#cont-more-fa")).toBeVisible();
  await expect(settingsDialog.locator("#cont-contd-fa")).toBeVisible();
  await settingsDialog.locator("#cont-more-fa").fill("(ادامه در صفحه بعد)");
  await settingsDialog.getByRole("button", { name: "بستن" }).first().click();

  // 4. Export Modal -> verify Ghost Beat checkbox & Batch Recipient Watermarks mode
  await page.getByRole("button", { name: "خروجی / وارد کردن" }).click();
  const exportDialog = page.locator("dialog", { hasText: "قالب خروجی" });
  await expect(exportDialog).toBeVisible();
  await expect(
    exportDialog.getByRole("checkbox", { name: /شامل یادداشت‌های خطی/ })
  ).toBeVisible();
  await exportDialog.getByRole("radio", { name: "گروهی (چند گیرنده)" }).click();
  await exportDialog.locator("#export-batch-recipients").fill("نسخه کارگردان\nنسخه تهیه‌کننده");
  await exportDialog.getByRole("button", { name: "دریافت خروجی" }).click();
  await expect(exportDialog.locator(".success-summary")).toContainText("واترمارک اختصاصی");
  await exportDialog.getByRole("button", { name: "بستن" }).first().click();
});

test("Crash recovery banner restores unsaved draft and passes WCAG 2.2 AA", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const payload = {
      slot: {
        slot_id: "slot-test-1",
        file_name: "slot-test-1.fdrst",
        doc_id: "doc-recovered",
        title: "پیش‌نویس نجات‌یافته",
        source_path: null,
        saved_at_utc: "2026-12-25T00:00:00Z",
        block_count: 2,
      },
      document: {
        id: "doc-recovered",
        mode: "screenplay",
        layout_style: "final_draft_rtl_block",
        font_preset: "vazirmatn",
        paper_size: "a4",
        watermark_text: null,
        title_page: {
          title: "پیش‌نویس نجات‌یافته",
          subtitle: null,
          author: "سارا",
          adaptor_or_translator: null,
          contact: null,
          draft_date: null,
          copyright_note: null,
          cast_list: null,
          notes: null,
        },
        blocks: [
          {
            id: "rec-s1",
            kind: "scene_heading",
            text: "داخلی. استودیو - شب",
          },
          {
            id: "rec-d1",
            kind: "dialogue",
            text: "این دیالوگ از نسخه بازیابی شده بازگشت.",
          },
        ],
        beats: [],
        custom_smart_type: [],
        script_direction: "rtl",
        template_id: "final_draft_rtl_block",
        custom_template: null,
        notes: [],
        revisions: [],
        active_revision_id: null,
        scenes_locked: false,
        tags: [],
        tag_categories: null,
        continuation_config: null,
      },
    };
    localStorage.setItem("farsi-draft:recovery:v1", JSON.stringify(payload));
  });

  await page.reload();
  const banner = page.locator(".recovery-banner");
  await expect(banner).toBeVisible();
  await expect(banner).toContainText("پیش‌نویس نجات‌یافته");

  const axe = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze();
  expect(axe.violations, JSON.stringify(axe.violations, null, 2)).toEqual([]);

  await banner.getByRole("button", { name: "بازیابی پیش‌نویس" }).click();
  await expect(banner).toHaveCount(0);
  await expect(page.locator(".script-prosemirror")).toContainText(
    "این دیالوگ از نسخه بازیابی شده بازگشت."
  );
});

test("v0.9.0 font diagnostics, print preview tab, multi-page headers, and Letter analytics pass WCAG 2.2 AA", async ({
  page,
}) => {
  await page.addInitScript(() => {
    localStorage.setItem("farsi-draft:tutorial-seen:v1", "1");
  });
  await page.goto("/");
  await expect(page.locator(".script-prosemirror")).toBeVisible();

  // Switch paper size to Letter and verify dynamic analytics label.
  const paperSelect = page.locator("select.tool-select--paper");
  await expect(paperSelect).toBeVisible();
  await paperSelect.selectOption("letter");
  await page.getByRole("button", { name: "آمار و تحلیل" }).click();
  const analyticsDialog = page.locator("dialog", { hasText: "آمار و تحلیل متن" });
  await expect(analyticsDialog).toBeVisible();
  await expect(analyticsDialog).toContainText("حجم صفحه (Letter)");
  await analyticsDialog.getByRole("button", { name: "بستن" }).first().click();

  // Select Moscow Stage Play (uses B Lotus), then verify font diagnostics banner in SettingsModal Page tab.
  await page.getByLabel("قالب‌ها", { exact: true }).selectOption("moscow_stage_play");
  await page.getByRole("button", { name: "تنظیمات و قالب‌ها" }).click();
  const settingsDialog = page.locator("dialog");
  await expect(settingsDialog).toBeVisible();
  await settingsDialog.getByRole("tab", { name: /صفحه/ }).click();
  await expect(settingsDialog.locator(".font-diagnostics-banner")).toBeVisible();
  await expect(settingsDialog.locator(".font-diagnostics-banner")).toContainText("B Lotus");
  await settingsDialog.getByRole("button", { name: "بستن" }).first().click();

  // Verify font diagnostics banner in ExportModal too.
  await page.getByRole("button", { name: "خروجی / وارد کردن" }).click();
  const exportDialog = page.locator("dialog", { hasText: "قالب خروجی" });
  await expect(exportDialog.locator(".font-diagnostics-banner")).toBeVisible();
  await expect(exportDialog.locator(".font-diagnostics-banner")).toContainText("B Lotus");
  await exportDialog.getByRole("button", { name: "بستن" }).first().click();

  // Verify Page 1 running header in paginated view.
  await expect(page.locator(".sheet-running-header").first()).toBeVisible();

  // Open Studio Inspector -> Print Preview tab and confirm safe blob SVG <img> renders.
  await page.getByRole("button", { name: "پنل جزئیات" }).click();
  const inspector = page.locator(".studio-inspector");
  await expect(inspector).toBeVisible();
  await inspector.getByRole("tab", { name: "پیش‌نمایش" }).click();
  const previewImg = inspector.locator("img.inspector-preview-img");
  await expect(previewImg).toBeVisible();
  const src = await previewImg.getAttribute("src");
  expect(src).toMatch(/^blob:/);

  const axe = await new AxeBuilder({ page }).withTags(AXE_TAGS).analyze();
  expect(axe.violations, JSON.stringify(axe.violations, null, 2)).toEqual([]);
});

