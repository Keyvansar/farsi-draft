# Farsi Draft (`فارسی‌درفت`) — Implementation Plan & Architectural Guide

## Goal Description

Build **Farsi Draft (`فارسی‌درفت`)**, a desktop screenwriting (`فیلمنامه`) and stage-playwriting (`نمایشنامه`) application inspired by **Final Draft**, engineered in **Rust (`Tauri v2`)** with a bilingual (`فارسی` default RTL / `English` LTR) schema-strict **ProseMirror/TipTap + React 19 + TypeScript** writing workbench.

Designed for high performance (~40 MB RAM footprint, sub-millisecond Rust AST/SmartType/pagination IPC) and native Persian typography (`نیم‌فاصله` Auto-ZWNJ, `ی`/`ک` hygiene, live WYSIWYG A4/Letter pagination, and in-process Rust **Typst** PDF typesetting), Farsi Draft addresses the four core gaps Western scriptwriting apps leave for Persian writers: broken cursive glyph shaping in PDF/Word exports, clumsy ZWNJ typing, Western `Courier 12pt` timing assumptions (`1 page = 1 minute`) that distort Persian dialogue duration, and missing Iranian manuscript layouts (`خانه سینما` / classic stage-play inline speaker format alongside modern centered RTL block style).

---

## User Review Required

> [!IMPORTANT]
> **Phase 0 Windows Toolchain Setup (~4–5 GB download):**
> `rustc`/`cargo` and the Windows C/C++ linker are not currently installed on this machine. Phase 0 will install `Rustlang.Rustup` (`stable-x86_64-pc-windows-msvc`) and `Microsoft.VisualStudio.2022.BuildTools` (`Microsoft.VisualStudio.Component.VC.Tools.x86.x64` + Windows 11 SDK) via `winget`. Windows WebView2 Runtime (`159.0`), Node (`v24.16`), and `pnpm` are already installed.

Below are four key architectural recommendations baked into this plan that differ from naive implementations:

- **Custom ECMA-376 OpenXML `.docx` Builder (`zip` + `quick-xml`):** Most generic Rust `.docx` crates omit complex-script RTL OpenXML flags (`<w:bidi/>`, `<w:rtl/>`, and `<w:rFonts w:cs="..."/>`), causing Microsoft Word to open Persian scripts left-to-right with inverted punctuation. Building `word/document.xml` and `word/styles.xml` directly (~220 lines of Rust) guarantees 100% native RTL Word compatibility—including 2-column RTL borderless tables for Dual Dialogue—for Iranian producers, theaters, and review councils.
- **Calibrated Dual-Metric Persian Timing Engine:** Rather than Hollywood's fixed-pitch `Courier 12pt` rule (`~55 lines = 1 minute`), Rust estimates runtime using a Persian hybrid model: spoken dialogue cadence (`~130 Persian words/min`) plus stage/action pacing (`~180 words/min` + `3s` scene establishment), reported alongside formatted A4 page eighths (`۱ صفحه، ۴۵ ثانیه`).
- **Non-Intrusive Space-Boundary Auto-ZWNJ (`نیم‌فاصله خودکار`):** Naive regex replacement corrupts standalone words like `می` (wine) or lexicalized forms like `بهترین`. The Rust Auto-ZWNJ engine runs strictly on **space boundaries**, checks prefix/suffix rules (`می‌`/`نمی‌`, `ـها`, `ـتر`/`ـترین`, silent `ه + ای`) against a lightweight exception dictionary, and returns a transient undo marker so **a single `Backspace` reverts the inserted ZWNJ** without deleting text.
- **Shared WYSIWYG ↔ Typst `LayoutPreset` Geometry:** Both the live ProseMirror/TipTap canvas and the embedded Rust **Typst** PDF compiler read from a single `LayoutPreset` geometry specification (paper size, margins, element indents, line heights, widow/orphan keep-with-next thresholds, and `(ادامه دارد)` / `(ادامه)` split heights) so live page breaks match exported PDFs.

---

## System Architecture

```mermaid
flowchart TB
    subgraph Frontend["WebView2 Frontend (React 19 + TypeScript + DTCG OKLCH UI)"]
        UI["Bilingual App Shell (فارسی RTL / English LTR)"]
        PM["ProseMirror / TipTap Canvas (Live WYSIWYG Pages + Focus Mode)"]
        ST_UI["Floating SmartType Menu & ZWNJ Visual Overlay"]
        NAV["Scene Navigator + Index Cards + Beat Board (تخته ضرباهنگ)"]
        ANA_UI["Analytics Drawer (Timing, Character & Location Reports)"]
    end

    subgraph IPC["Tauri v2 Typed IPC Bridge"]
        CMD["Rust Command Layer & Mutex<ProjectSession>"]
    end

    subgraph RustCore["Pure Rust Core Crate (crates/farsi-draft-core)"]
        AST["Unified Script AST (Screenplay فیلمنامه & Stage Play نمایشنامه)"]
        HYG["Persian Hygiene & Auto-ZWNJ (ی/ک, «...», ۰-۹)"]
        SMT["SmartType Prefix & Proximity Index"]
        PAG["Deterministic Paginator (ادامه دارد / ادامه)"]
        ANA["Persian Timing & Breakdown Analytics"]
        SQL["SQLite .fdrst Store (rusqlite + Snapshots)"]
        EXP["5 Codecs: Embedded Typst PDF | .fdx | .docx | .fountain | .md"]
    end

    UI --> PM
    PM <--> ST_UI
    UI --> NAV
    UI --> ANA_UI
    PM <--> CMD
    NAV <--> CMD
    ANA_UI <--> CMD
    CMD <--> AST
    AST --> HYG
    AST --> SMT
    AST --> PAG
    AST --> ANA
    AST <--> SQL
    AST <--> EXP
```

### Final Draft `Tab` / `Enter` Element State Machine

```mermaid
stateDiagram-v2
    [*] --> SceneHeading
    SceneHeading --> Action: "Enter"
    SceneHeading --> Action: "Tab (when populated)"
    Action --> Action: "Enter"
    Action --> Character: "Tab (on empty line)"
    Character --> Dialogue: "Enter"
    Character --> Action: "Tab (on empty line)"
    Character --> Transition: "Tab (cycle)"
    Dialogue --> Character: "Enter (empty line → Action)"
    Dialogue --> Parenthetical: "Tab"
    Parenthetical --> Dialogue: "Enter / Tab"
    StageDirection --> Action: "Enter"
    Transition --> SceneHeading: "Enter"
    ActHeading --> SceneHeading: "Enter"
```

*In **Stage Play (`نمایشنامه`)** mode, `ActHeading` (`پرده`) and `StageDirection` (`میزانسن / توضیح صحنه`) are first-class elements, and `Character → Dialogue` renders as either centered RTL blocks or classic Iranian right-aligned inline `نام شخصیت:` cues depending on the active `LayoutStyle`.*

---

## Proposed Changes

### Component 0: Toolchain, Workspace & Bundled OFL Persian Fonts

Bootstrap the Rust workspace, Tauri v2 shell, React/Vite frontend, and offline SIL Open Font License (OFL) fonts embedded directly for both WebView2 rendering and in-process Typst PDF generation.

#### [NEW] Cargo.toml
- Root Cargo workspace containing two members: `crates/farsi-draft-core` (pure Rust library, zero GUI coupling, testable via `cargo test`) and `src-tauri` (Tauri v2 desktop binary).
- Core dependencies: `serde`, `serde_json`, `rusqlite` (`features = ["bundled"]`), `quick-xml`, `zip`, `typst`, `typst-pdf`, `typst-as-lib`, `uuid`, `chrono`, `thiserror`, `unicode-normalization`, `regex`.
- Desktop shell dependencies: `tauri = "2"`, `tauri-plugin-dialog`, `tauri-plugin-fs`, `tauri-plugin-shell`.

#### [NEW] package.json
- React 19, TypeScript 5, Vite 6, `@tauri-apps/api`, `@tauri-apps/plugin-dialog`, `@tiptap/core`, `@tiptap/pm` (ProseMirror state/view/model/keymap), `lucide-react`, plus `@playwright/test` and `@axe-core/playwright` for automated bilingual E2E and accessibility verification.

#### [NEW] vite.config.ts
- Standard React + Vite configuration with Tauri dev server compatibility (`clearScreen: false`, fixed port `1420`, strict env prefix `VITE_` / `TAURI_`).

#### [NEW] assets/fonts/
- **`Vazirmatn`**: Variable WOFF2 for UI & modern screenplay canvas + static Regular/Bold TTF for embedded Typst PDF compilation.
- **`Parastoo` / `Sahel`**: Regular/Bold WOFF2 + TTF for the classic Iranian theater/cinema manuscript preset.
- **`IBM Plex Sans`**: `unicode-range` scoped (`U+0000-00FF` + Latin Extended) companion font so Latin words in bilingual scripts harmonize optically without intercepting Persian glyphs.

---

### Component 1: Bilingual UI Specification & W3C DTCG 2025.10 OKLCH Tokens

Persist design architecture and token files to disk before building UI components, following the `building-bilingual-ui` workflow.

#### [NEW] docs/ui-spec.md
- Domain-grounded desktop workbench opening directly into the live script canvas (zero marketing hero clutter).
- Two purpose-built OKLCH themes:
  - **Light — "Archival Manuscript":** Warm glare-free paper (`L >= 0.95`), deep carbon ink (`L <= 0.22`), subtle theatrical crimson and brass semantic accents.
  - **Dark — "Stage Blackout":** 4-tier OKLCH dark elevation ladder (`L = 0.11 .. 0.20`) with progressive chroma tapering for late-night writing without halation.
- Declares Material Design 3 breakpoints, RTL/LTR keyboard mirroring (`mirrorHorizontalInRTL`), endonym language switcher (`فارسی` / `English`), and Five-State UI handling (`Ideal`, `Empty`, `Loading`, `Partial`, `Error`).

#### [NEW] src/styles/tokens.dtcg.json
- Valid W3C DTCG 2025.10 three-tier token file (`primitive`, `semantic`, `component`) encoding OKLCH light + 4-tier dark palettes, 8px spacing scale, concentric radii, and reduced-motion-safe durations.

#### [NEW] src/styles/tokens.css
- CSS custom property bridge using `color-scheme: light dark` and `light-dark()`, `--dir` multiplier (`1` LTR / `-1` RTL), CSS logical properties exclusively (`ms-*`, `ps-*`, `inset-inline-*`, `border-inline-*`), and strict `:lang(fa)` typography guards (`letter-spacing: 0`, `line-height: 1.8`, solid OKLCH text colors, `font-variant-numeric: tabular-nums`).

---

### Component 2: Pure Rust Core Engine (`crates/farsi-draft-core`)

#### [NEW] crates/farsi-draft-core/src/model.rs
Unified AST supporting both Screenplays (`فیلمنامه`) and Stage Plays (`نمایشنامه`), dual layout presets, Dual Dialogue (`دیالوگ همزمان`), Beat Board cards, and Title Page metadata:

```rust
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ScriptMode {
    Screenplay, // فیلمنامه
    StagePlay,  // نمایشنامه
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum LayoutStyle {
    FinalDraftRtlBlock,   // Centered character & dialogue column (RTL mirror)
    IranianClassicInline, // خانه سینما / Traditional Persian play (inline/right-aligned speaker)
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ElementKind {
    ActHeading,     // پرده اول
    SceneHeading,   // داخلی. آپارتمان سارا - شب | صحنه اول
    Action,         // کنش / توضیح صحنه
    Character,      // نام شخصیت
    Parenthetical,  // (با تردید)
    Dialogue,       // دیالوگ
    DualDialogue,   // دیالوگ همزمان (two paired Character+Dialogue stacks)
    StageDirection, // میزانسن / دستور صحنه (Stage Play)
    Transition,     // برش به: / تاریکی صحنه.
    Shot,           // نمای نزدیک
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ScriptBlock {
    pub id: String,
    pub kind: ElementKind,
    pub text: String,
    pub scene_number: Option<String>,
    pub synopsis: Option<String>,
    pub color_tag: Option<String>,
    pub dual_columns: Option<Box<(Vec<ScriptBlock>, Vec<ScriptBlock>)>>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BeatCard {
    pub id: String,
    pub title: String,
    pub body: String,
    pub act_lane: u8, // 1, 2, 3
    pub x: f32,
    pub y: f32,
    pub color: String,
    pub linked_scene_id: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TitlePage {
    pub title: String,
    pub subtitle: Option<String>,
    pub author: String,
    pub adaptor_or_translator: Option<String>,
    pub contact: Option<String>,
    pub draft_date: Option<String>,
    pub copyright_note: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ScriptDocument {
    pub id: String,
    pub mode: ScriptMode,
    pub layout_style: LayoutStyle,
    pub font_preset: String, // "vazirmatn" | "parastoo"
    pub paper_size: String,  // "a4" | "letter"
    pub watermark_text: Option<String>,
    pub title_page: TitlePage,
    pub blocks: Vec<ScriptBlock>,
    pub beats: Vec<BeatCard>,
    pub custom_smart_type: Vec<(String, String)>, // (category, value)
}
```

#### [NEW] crates/farsi-draft-core/src/persian.rs
Sub-50µs Persian Unicode hygiene, digit localization, and morphological Auto-ZWNJ engine:

```rust
pub struct ZwnjSuggestion {
    pub start_char: usize,
    pub end_char: usize,
    pub replacement: String,
    pub rule: &'static str, // "mi_prefix" | "ha_plural" | "tar_comparative" | "heh_ey"
}

pub struct HygieneReport {
    pub yeh_kaf_normalized: usize,
    pub guillemets_converted: usize,
    pub zwnj_inserted: usize,
    pub duplicate_zwnj_collapsed: usize,
}

pub fn normalize_persian_text(input: &str) -> String;
pub fn apply_space_boundary_zwnj(text_before_cursor: &str) -> Option<ZwnjSuggestion>;
pub fn to_persian_digits(input: &str) -> String;
pub fn parse_localized_number(input: &str) -> Option<usize>;
pub fn clean_document_hygiene(doc: &mut ScriptDocument) -> HygieneReport;
```

- Converts Arabic `ي` (`U+064A`), `ى` (`U+0649`), `ك` (`U+0643`) to canonical Persian `ی` (`U+06CC`) and `ک` (`U+06A9`), collapses duplicate `U+200C`, and pairs `"..."` around Persian spans into `«...»`.
- Auto-ZWNJ covers `می`/`نمی` verb prefixes, `ها`/`های`/`هایی`/`هایم` plurals, `تر`/`ترین` comparatives, and silent-heh `ه + ای` enclitics, guarded by an exception lexicon (`می`, `بهترین`, `کهتر`, etc.).

#### [NEW] crates/farsi-draft-core/src/smart_type.rs
`SmartTypeIndex` incrementally indexes the live AST plus custom project entries:
- **Scene Intros:** `داخلی.`، `خارجی.`، `داخلی/خارجی.` (plus `پرده` / `صحنه` in Stage Play mode).
- **Locations:** Parsed between intro and `-` (e.g., `کافه نادری`, `اتاق بازجویی`), ranked by recency and frequency.
- **Times of Day:** `روز`، `شب`، `گرگ‌ومیش`، `سحر`، `غروب`، `ادامه`، `لحظاتی بعد`.
- **Characters:** Extracted from `Character` blocks (stripping extensions like `(صدای خارج از صحنه)` or `(V.O.)`), ranked by **current-scene proximity** first so active speakers appear at the top.
- **Transitions:** `برش به:`، `برش ناگهانی به:`، `محو در سیاهی.`، `حل شدن در:`، `تاریکی صحنه.`.

#### [NEW] crates/farsi-draft-core/src/pagination.rs
`paginate_document(doc: &ScriptDocument) -> PaginationMap`:
- Models `A4` (Iranian default, `210 × 297 mm`) and `US Letter` column widths, top/bottom margins, line heights, and calibrated glyph advance metrics for `Vazirmatn` and `Parastoo`.
- Enforces keep-with-next rules so `SceneHeading`/`ActHeading` and `Character`/`Parenthetical` are never orphaned at the bottom of a page without at least two following lines.
- Splits multi-page dialogue cleanly, emitting bottom marker `(ادامه دارد)` (`MORE`) and next-page top header `نام شخصیت (ادامه)` (`CONT'D`).

#### [NEW] crates/farsi-draft-core/src/analytics.rs
`compute_analytics(doc: &ScriptDocument) -> ScriptAnalytics`:
- Dual-metric Persian runtime (`MM:SS` formatted with Persian digits) combining spoken dialogue cadence (`~130 wpm`), action/stage direction pacing (`~180 wpm` + `3s` scene establishment), and formatted A4 page eighths.
- **Character Report:** dialogue block count, word count, speaking time, scene appearance indices, `%` share of script dialogue, and longest monologue.
- **Scene & Location Breakdown:** `داخلی` vs `خارجی` counts, `روز` vs `شب` distribution, and unique locations sorted by scene count.

---

### Component 3: `.fdrst` SQLite Persistence & 5-Format Codecs

#### [NEW] crates/farsi-draft-core/src/storage.rs
Single-file portable SQLite database (`.fdrst`) via bundled `rusqlite`:
- **`project_meta`:** title, subtitle, author, adaptor/translator, contact, draft date, `script_mode`, `layout_style`, `font_preset`, `paper_size`, `watermark_text`, `schema_version`.
- **`script_blocks`:** ordered blocks (`position`, `id`, `kind`, `text`, `scene_number`, `synopsis`, `color_tag`, `dual_json`).
- **`beat_cards`:** structural Beat Board cards (`id`, `title`, `body`, `act_lane`, `x`, `y`, `color`, `linked_scene_id`).
- **`smart_type_entries`:** custom pinned characters, locations, times, and transitions.
- **`snapshots`:** timestamped JSON snapshots (`id`, `label`, `created_at_utc`, `payload_json`) for instant version history and crash-safe autosave.

#### [NEW] crates/farsi-draft-core/src/codecs/pdf_typst.rs
In-process **Typst** compiler (`typst` + `typst-pdf` + embedded `Vazirmatn`/`Parastoo` TTF bytes via `include_bytes!`):
- Generates `.typ` source with `#set text(lang: "fa", region: "IR", dir: rtl, font: ...)`, dedicated layout templates for both `FinalDraftRtlBlock` and `IranianClassicInline`, Title Page (`صفحه عنوان`), 2-column RTL Dual Dialogue grids, Persian page/scene numbers, and diagonal/header **Watermarks (`واترمارک`)**.
- Compiles in memory directly to `Vec<u8>` PDF bytes in milliseconds with zero external CLI or internet dependency.

#### [NEW] crates/farsi-draft-core/src/codecs/fdx.rs
Bidirectional **Final Draft `.fdx`** XML parser & writer (`quick-xml`), preserving `<Content><Paragraph Type="...">`, `<DualDialogue>`, `<TitlePage>`, `<SmartType>`, scene numbers, and RTL Persian text.

#### [NEW] crates/farsi-draft-core/src/codecs/fountain.rs
Bidirectional **Bilingual / Persian Fountain (`.fountain`)** codec supporting standard English syntax alongside Persian markers: `داخلی.`/`خارجی.`/`داخلی/خارجی.`/`سکانس`/`صحنه` sluglines, `# پرده اول` acts, `= خلاصه` synopses, `@شخصیت` forced characters, `^` dual dialogue, `> برش به:` transitions, and Persian Title Page keys (`عنوان:`, `نویسنده:`).

#### [NEW] crates/farsi-draft-core/src/codecs/docx.rs
Dedicated ECMA-376 OpenXML `.docx` ZIP builder (`zip` + `quick-xml`) emitting `[Content_Types].xml`, `_rels/.rels`, `word/styles.xml`, and `word/document.xml` with explicit `<w:bidi/>`, `<w:rtl/>`, `<w:rFonts w:ascii="..." w:hAnsi="..." w:cs="..."/>`, right/center justification, A4 RTL section margins, and 2-column RTL borderless tables for Dual Dialogue.

#### [NEW] crates/farsi-draft-core/src/codecs/markdown.rs
Clean Markdown (`.md`) importer & exporter with YAML frontmatter, `#` / `##` Act & Scene headers, bold character cues, blockquoted parentheticals/stage directions, and Dual Dialogue tables.

---

### Component 4: Tauri v2 Desktop Shell & Interactive ProseMirror Workbench

#### [NEW] src-tauri/src/commands.rs & [NEW] src-tauri/src/lib.rs
Exposes typed Tauri IPC commands over `Mutex<ProjectSession>`—plus a pure TypeScript browser-mode fallback adapter so Playwright E2E tests exercise the full UI cleanly in Chromium without needing a live WebView2 host:
- `new_project`, `open_project`, `save_project`, `create_snapshot`, `restore_snapshot`
- `sync_blocks_and_paginate`, `query_smart_type`, `apply_auto_zwnj`, `run_document_hygiene`
- `save_beat_board`, `link_beat_to_scene`, `reorder_scenes`, `get_script_analytics`
- `export_document` (`pdf` | `fdx` | `docx` | `fountain` | `md`), `import_document` (`fdx` | `fountain` | `md`)

#### [NEW] src/editor/ScriptEditor.tsx
Schema-strict ProseMirror/TipTap script editor with modular extensions:
- **`ScriptDocumentSchema`**: Enforces valid `ScriptBlockNode` and `DualDialogueNode` trees.
- **`KeymapStateMachineExtension`**: Exact Final Draft `Tab`, `Shift+Tab`, `Enter`, `Ctrl+1..7` transitions, and `Ctrl+D` Dual Dialogue pairing.
- **`PersianInputExtension`**: `Shift+Space` and `Ctrl+Shift+2` ZWNJ insertion, live `ي/ك → ی/ک` and `«...»` normalization, space-boundary Auto-ZWNJ with single-`Backspace` revert state, and toggleable **Visual ZWNJ Dot Overlay** decoration plugin.
- **`SmartTypePopover`**: Anchored floating RTL/LTR autocomplete menu triggered inside `SceneHeading`, `Character`, and `Transition` blocks.
- **`PaginatedCanvasLayout`**: Renders WYSIWYG A4/Letter pages with live headers, Persian page numbers, margin scene numbers, visual page-break dividers, and `(ادامه دارد)` / `(ادامه)` widgets driven by Rust's `PaginationMap`, with one-click toggle to continuous **Focus/Draft Mode**.

#### [NEW] src/components/
- **`TopToolbar.tsx`**: Compact studio bar with Project actions (New/Open/Save/Snapshots/Import/Export), active element selector, `فیلمنامه` / `نمایشنامه` and `قالب مدرن` / `قالب کلاسیک ایرانی` switchers, view switcher (`صفحه‌بندی` | `تمرکز` | `کارت‌های صحنه` | `تخته ضرباهنگ`), ZWNJ indicator & Hygiene button, Light/Dark snap toggle, and Endonym language switcher (`فارسی` / `English`).
- **`SceneNavigator.tsx`**: Collapsible inline-start sidebar showing Acts & Scenes with Persian numbers, location labels, page/duration estimates, search filter, and reorder controls.
- **`IndexCardsView.tsx`**: Grid of editable scene synopsis cards with color tags, Act grouping, and click-to-jump navigation.
- **`BeatBoardView.tsx`**: Structural `تخته ضرباهنگ` organized by Act lanes (`پرده اول`، `پرده دوم`، `پرده سوم`) with pointer drag plus WCAG 2.2 `2.5.7` keyboard/menu move controls and one-click **"تبدیل به صحنه" (Send Beat to Script)**.
- **`AnalyticsModal.tsx`**, **`TitlePageModal.tsx`**, **`ExportModal.tsx`**, and bundled Persian starter scripts (**Screenplay sample** + **Stage Play sample**).

---

## Verification Plan

### Automated Tests
1. **Rust Core Unit & Round-Trip Suite:**
   ```powershell
   cargo test --workspace
   ```
   Verifies Persian hygiene & Auto-ZWNJ (including `می` / `بهترین` exception guards), SmartType extraction & scene proximity ranking, keep-with-next pagination & `(ادامه دارد)` / `(ادامه)` splits, `.fdrst` SQLite save/load/snapshot rollback, in-memory Typst PDF (`%PDF-1.` output > 5 KB with embedded Persian fonts and watermark), `.fdx` round-trip, Persian `.fountain` & `.md` round-trips, and `.docx` archive validation inspecting `word/document.xml` for `<w:bidi/>` and `<w:rtl/>`.
2. **Bilingual Static Audit & Full Native Build:**
   ```powershell
   node "C:/Users/keyva/.gemini/config/skills/building-bilingual-ui/scripts/audit-ui.mjs" src --tokens src/styles/tokens.dtcg.json
   pnpm build
   cargo build --manifest-path src-tauri/Cargo.toml
   ```
   `audit-ui.mjs` must exit `0` (zero physical CSS properties, zero Arabic `ي/ك` leaks, verified WCAG 2.2 AA OKLCH contrast), and both the Vite frontend bundle and native Windows Tauri v2 binary must build cleanly.
3. **Playwright Bilingual & Accessibility E2E Suite:**
   ```powershell
   pnpm test:e2e
   ```
   Exercises `dir="rtl" lang="fa"` and `dir="ltr" lang="en"`, Light ("Archival Manuscript") and Dark ("Stage Blackout") themes, `prefers-reduced-motion: reduce`, responsive breakpoints, `200%` zoom, `@axe-core/playwright` WCAG 2.2 A/AA, full `Tab`/`Enter` script typing flow, `Shift+Space` ZWNJ insertion + visual indicator toggle, Beat Board actions, and visual screenshot critique.

### Manual Verification
1. Launch `Farsi Draft` (`pnpm tauri dev` or `src-tauri/target/debug/farsi-draft.exe`).
2. Type a Farsi scene using `Enter` and `Tab` transitions; test `Shift+Space` (`نیم‌فاصله`) and space-boundary auto-fixing (`می روم → می‌روم`), then press `Backspace` once to confirm instant revert.
3. Toggle between **Screenplay (`فیلمنامه`)** and **Stage Play (`نمایشنامه`)**, and switch layout preset between **Final Draft RTL Block** and **Iranian Classic (`خانه سینما`)**.
4. Open **Beat Board (`تخته ضرباهنگ`)**, create a beat card, move it across Act lanes, and click **Send Beat to Script (`تبدیل به صحنه`)**.
5. Export a **Watermarked PDF** and a **Microsoft Word (`.docx`)** file; open both to verify crisp Persian cursive shaping, right-to-left page geometry, and matching page breaks.
