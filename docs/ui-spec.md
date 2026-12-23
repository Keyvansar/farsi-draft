# Farsi Draft (`فارسی‌درفت`) — UI & Bilingual Architecture Specification

> Persisted during Phase 1 before authoring UI components. Governed by `building-bilingual-ui` and the locked Phase 0 architectural decisions in `HANDOFF.md`.

## 1. Product Domain & Subject Grounding

- **Product / Screen Name:** Farsi Draft (`فارسی‌درفت`) — Desktop Screenwriting (`فیلمنامه`) & Stage-Playwriting (`نمایشنامه`) Workbench.
- **Primary User Goal & Characteristic Opening Artifact:** Opens directly into the live paginated A4/Letter script canvas with minimal studio chrome and zero marketing hero or onboarding clutter.
- **Domain Visual Vernacular:**
  - **Light Theme — "Archival Manuscript":** Warm glare-free manuscript paper neutral (`H=65`, canvas `L=0.975`, surface `L=0.952`, sheet `L=0.995`), deep carbon ink (`L=0.20`), theatrical crimson accent (`H=18`, `L=0.45`), and understated brass highlight (`H=82`, `L=0.45`).
  - **Dark Theme — "Stage Blackout":** 4-tier OKLCH dark elevation ladder (`L=0.12`, `0.16`, `0.20`, `0.24`) with progressive chroma tapering (`C=0.012 → 0.005`) for long late-night writing sessions without halation.
  - **Density:** Studio-calm. Reading canvas preserves generous A4 margins and `line-height: 1.8`; toolbar and scene navigator use compact, crisp 4px/8px rhythm.
- **Explicit Anti-Slop Exclusions:**
  - Zero purple/indigo washes, gradient headlines, decorative eyebrow kickers, pulsing `"LIVE"` dots, single-word italic accents, nested bordered card cages, or generic marketing copy.
  - Zero motion on keystrokes, caret transitions, SmartType arrow navigation, or repetitive keyboard switching.
- **Brief-Approved Exceptions:** None (`0` `ui-audit-ignore` overrides planned).

## 2. Information Architecture, Breakpoints, & Navigation

- **Navigation Topology:** Hybrid desktop workbench:
  - Compact `52px` top studio bar (`4` semantic groups: Project/File, Mode & Preset, View Switcher, Utilities & Theme/Language).
  - Collapsible `240px` inline-start **Scene Navigator** sidebar (`Acts → Scenes` with Persian numbering, duration/page badges, filter, and reorder controls).
  - `Ctrl+1..7` (element switching), `Ctrl+D` (Dual Dialogue), and `Ctrl+K` (quick jump) strictly act as keyboard accelerators alongside visible controls.
- **Workspace Switcher Placement:** Mode (`فیلمنامه` / `نمایشنامه`) and Layout Preset (`قالب مدرن` / `قالب کلاسیک ایرانی`) switchers sit in Group 2 of the top bar; View Switcher (`صفحه‌بندی` | `تمرکز` | `کارت‌های صحنه` | `تخته ضرباهنگ`) sits in Group 3.
- **Material Design 3 Adaptive Breakpoint Plan:**
  - `Compact (< 600dp)`: 1 pane (canvas or active view), `16dp` inline margins, Scene Navigator as modal drawer (`≤ 360px`), compact top bar overflow menu.
  - `Medium (600–839dp)`: 1 pane + toggleable overlay Scene Navigator, `24dp` margins, single-row wrapped toolbar actions.
  - `Expanded (840–1199dp)`: 1 main canvas pane + collapsible `240px` inline-start Scene Navigator.
  - `Large (1200–1599dp)`: 2 panes — persistent `240px` Scene Navigator + live centered A4 canvas (default desktop `1360×860`).
  - `Extra-Large (≥ 1600dp)`: Up to 3 panes — Scene Navigator + live canvas + optional inline-end `≤ 400px` Analytics / Inspector drawer.
- **Spacing Scale:** `8px` progression with `4px` half-steps (`0, 4, 8, 12, 16, 20, 24, 32, 40, 48, 64px`), enforcing `outer spacing > inner spacing`.
- **Form Chunking Budget:** `≤ 6–9` fields per modal/step (Title Page, Export, Snapshot Manager), grouped into at most `4` logical chunks.

## 3. Bilingual (Farsi/English) & Regional Data Contract

- **Supported Locales:**
  - Default: `fa` (`<html dir="rtl" lang="fa">`)
  - Alternate: `en` (`<html dir="ltr" lang="en">`)
- **Language Switcher:** Native endonyms (`فارسی` / `English`), zero country flags, anchored at header inline-end (`≤ 2` taps inside compact drawer), preserves active document/view/scroll, ARIA listbox semantics, zero forced OS/IP redirects.
- **Offline Typography Stack (zero runtime CDN calls):**
  - Latin companion font: `IBM Plex Sans` (`400`, `500`, `700` WOFF2, strictly scoped via `unicode-range: U+0000-00FF, U+0100-024F, U+2000-206F` so Latin never intercepts Persian glyphs).
  - Modern Persian UI & screenplay font: `Vazirmatn` (`Vazirmatn-Variable.woff2`, weights `100–900`).
  - Classic Persian manuscript preset font: `Parastoo` (`400`, `700` WOFF2).
  - `:lang(fa)` guards: `letter-spacing: 0`, `line-height: 1.8`, solid OKLCH text colors (no `opacity` / translucent ink on text), `font-variant-numeric: tabular-nums`, `text-decoration-skip-ink: auto`, zero `uppercase`/`justify`/`word-break`/tatweel.
- **Bidi Isolation Surfaces (UAX #9):**
  - Known LTR tokens wrapped in `<span dir="ltr">`: shortcuts (`Ctrl+1`), file paths, `.fdrst`/`.pdf`/`.fdx`/`.docx` extensions, English scene tags (`V.O.`, `O.S.`).
  - Dynamic / user-authored titles & character names in chrome wrapped in `<bdi>`.
  - Mixed free-text fields (synopsis, beat cards, search) use `dir="auto"`. `<bdo>` is banned.
- **Canonical Persian Script & Regional Data Rules:**
  - Normalize Arabic `ي` (`U+064A`), `ى` (`U+0649`), `ك` (`U+0643`) to `ی` (`U+06CC`) and `ک` (`U+06A9`); enforce ZWNJ (`U+200C`), Persian punctuation (`، ؛ ؟ « »`), and Persian digits (`۰–۹`, `U+06F0–U+06F9`).
  - Postel's Law numeric input parsing (`۰–۹`, `٠–٩`, `0–9`, ignoring `,`, `٬`, spaces, `_`).
  - Snapshot timestamps stored as ISO 8601 UTC; displayed in Persian mode via `Intl.DateTimeFormat('fa-IR-u-ca-persian', { timeZone: 'Asia/Tehran' })` (week starts `شنبه`).
  - Dual-metric Persian script timing: `~130` dialogue wpm + `~180` action wpm + `3s` scene establishment, alongside formatted A4 page eighths.

### Canonical `LayoutPreset` Millimeter Geometry (Shared WYSIWYG ↔ Typst PDF)

| Element / Property | `FinalDraftRtlBlock` (A4) | `IranianClassicInline` (`خانه سینما`, A4) |
| :--- | :--- | :--- |
| Paper & Margins | `210 × 297 mm`; block `25 mm`, start `32 mm`, end `22 mm` (`156 mm` printable) | Same (`210 × 297 mm`, `156 mm` printable) |
| Body Font / Leading | `12 pt`, `line-height: 1.8` (~`7.6 mm`/line, `~32` lines/page) | Same (`Parastoo` default classic / selectable) |
| Keep-With-Next | Min `2` trailing lines | Min `2` trailing lines |
| `SceneHeading` / `Action` | Full `156 mm` | Full `156 mm` |
| `Character` | Centered (`start 52 mm`, `end 38 mm`, width `66 mm`, bold) | Right speaker column `34 mm` (`نام شخصیت:`, bold) + `4 mm` gutter |
| `Dialogue` | Centered (`start 28 mm`, `end 28 mm`, width `100 mm`) | `118 mm` dialogue column (`start 38 mm`) |
| `Parenthetical` | `start 40 mm`, `end 36 mm`, width `80 mm` | `start 38 mm`, width `118 mm` |
| `StageDirection` | Full `156 mm` | Inset `8 mm` each side (`140 mm`) in parentheses |
| `Transition` | Inline-end aligned | Inline-end aligned |

*US Letter (`215.9 × 279.4 mm`) preserves margins (`25/25/32/22 mm`, `161.9 mm` printable, `30` lines/page); `FinalDraftRtlBlock` scales columns proportionally, while `IranianClassicInline` keeps `34 mm` speaker + `4 mm` gutter and expands dialogue to `123.9 mm`.*

## 4. Five-State UI Stack Contract

| Screen / Widget | Ideal | Empty (Blank) | Loading (`1–10s` / `>10s`) | Partial (`1–2` items) | Error (Input Preserved) |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Script Canvas** | Live paginated A4/Letter pages with SmartType & ZWNJ dots | Blank first `SceneHeading` ready to type + subtle shortcut hint (`Enter` / `Tab`) | Layout-matched page skeleton on project open; non-blocking status bar for autosave | Single-page sheet properly centered with natural height | Inline recoverable banner preserving unsaved ProseMirror doc + retry save |
| **Scene Navigator** | Grouped Act/Scene tree with Persian numbers & timing | Concise empty prompt + button to insert first scene | Compact row shimmer matching navigator item height | 1–2 scenes pinned cleanly at top (no stretched gaps) | Preserve previous tree snapshot + retry sync |
| **Index Cards & Beat Board** | Editable synopsis cards / 3-Act lanes with drag + keyboard move | Actionable empty lane drop zone with **"افزودن ضرباهنگ"** CTA | Skeleton cards matching lane width | Cards aligned to lane start without forced centering | Revert failed move optimistically + inline retry toast |
| **Analytics Drawer** | Dual-metric timing, page eighths, character & location tables | Message explaining analytics appear after adding dialogue/scenes | Table/metric row skeleton (`≤ 10s`); determinate progress if huge script | Compact table with clear empty-state secondary note | Show last valid calculation + error message + retry |
| **Export / Title Page Modals** | Native `<dialog>` form with live watermark/format summary | Optional fields blank with clear labeled defaults | Determinate export progress + cancel option for long PDFs (`> 10s`) | N/A | GOV.UK-style Error Summary at top + inline field errors; input preserved |

## 5. Verification & Human Review Gate

- [ ] `src/styles/tokens.dtcg.json` committed and validated (`audit-ui.mjs src --tokens src/styles/tokens.dtcg.json` exits `0`).
- [ ] `pnpm test:e2e` passing in `fa/RTL` & `en/LTR`, light & dark, `prefers-reduced-motion: reduce`, all MD3 breakpoints, and `200%` zoom.
- [ ] Decoupled visual critique passed (Grayscale Test, Squint Test, Stack-Count Audit, RTL/LTR screenshots; `≤ 3` loops).
- [ ] **Human WCAG 2.2 Gate** (criteria beyond `axe-core`):
  - [ ] `2.4.11` Focus Not Obscured across sticky toolbar, Scene Navigator drawer, and SmartType popover.
  - [ ] `2.4.13` Focus Appearance (`≥ 2px` perimeter, `≥ 3:1` contrast delta).
  - [ ] `2.5.7` Dragging Movements: Beat Board card move controls have keyboard/menu alternatives.
  - [ ] `2.5.8` Target Size: `44×44px` mobile / `≥ 32–40px` desktop hit zones without overlap.
  - [ ] `3.2.6` Consistent Help placement across views.
  - [ ] `3.3.7` Redundant Entry avoided across export/title-page flows.
  - [ ] `3.3.8` Accessible Authentication (N/A offline desktop app; ensure zero blocking prompts).
  - [ ] Native Persian linguistic & typographic review (ZWNJ shaping, `(ادامه دارد)` / `(ادامه)` splits, natural phrasing).
