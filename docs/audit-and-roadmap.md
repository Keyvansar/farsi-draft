# Farsi Draft (`فارسی‌درفت`) — Complete Project Audit, Competitive Analysis & Expansion Plan

> **Audit Date:** 2026-12-23  
> **Scope:** Full-stack audit of React 19 + TipTap/ProseMirror frontend (`src/`), Rust core (`crates/farsi-draft-core/`), Tauri v2 desktop shell (`src-tauri/`), typography/CSS token system, codecs (Typst PDF, OOXML DOCX, FDX, Fountain, Markdown), and storage layer.

---

## Part 1: Complete Technical & UX Audit

### 1.1 Visual, Overflow & Template Bugs Resolved in This Pass

| Area | Root Cause Identified | Resolution Implemented |
| :--- | :--- | :--- |
| **Toolbar two-row wrapping & overflow** | `.top-toolbar` held ~20 controls including brand mark, settings, theme, language switcher, and text labels on every icon button (`min-width` exceeded 1440px, wrapping into 2 rows and clipping utility icons). | Redesigned into a crisp single-row 46px desktop studio ribbon (`flex-wrap: nowrap`). Moved Brand Mark, Settings, Theme, and Language switcher into `.top-menu-bar` utilities (keeping `<nav role="menubar">` strictly compliant with WCAG 2.2 AA). Collapsed secondary button labels below `1520px`, widened `.tool-select--paper` so `Letter` never clips, and added mobile-safe wrapping/scrolling below `600px`. |
| **Undefined CSS border token** | `workbench.css` referenced `--color-border-default` in 12+ rules (toolbar, dialogs, inputs, live preview), but `tokens.css` only defined `--color-border-subtle` and `--color-border-focus`. | Added `semantic.color.border.default` to `src/styles/tokens.dtcg.json` and defined `--color-border-default` in `src/styles/tokens.css`. |
| **Variable font fallback risk** | `tokens.css` declared `Vazirmatn-Variable.woff2 format("woff2-variations")`, which can silently fall back to system fonts in older WebView/Chromium builds. | Replaced with explicit static `@font-face` rules for `Vazirmatn-Regular.woff2` (400), `Vazirmatn-Medium.woff2` (500), and `Vazirmatn-Bold.woff2` (700). |
| **Status bar horizontal overflow** | Long verbose Persian shortcut hints (`Tab تغییر بند · Enter بند بعدی · ...`) overflowed at mid-desktop widths. | Replaced with an interactive active-template pill (opens Settings), compact `Tab · Enter · Shift+Space`, `F1` shortcuts trigger, zoom `%`, and responsive collapsing below `1200px` / `840px`. |
| **Mobile navigator & scene-number clipping** | Mobile `.scene-navigator` used `position: fixed; inset-block: 52px 0` (colliding with the 82px menubar+toolbar stack); `.script-block--scene_heading::before` sat `-var(--space-8)` outside reduced mobile sheet padding. | Anchored mobile drawer inside `.workspace-body` (`position: absolute; inset-block: 0`) and adjusted narrow-screen scene-number badge offset (`-var(--space-5)`). |
| **Parenthetical styles ignored in hanging layouts** | In `workbench.css`, `.script-block--parenthetical` was bundled directly with `.script-block--dialogue` under `[data-dialogue-layout="inline_hanging_column"]`, forcing `--el-dial-*` onto parentheticals and hardcoding `calc(--tpl-speaker-col + --tpl-speaker-gutter)`. | Split `.script-block--parenthetical` out to consume `--el-paren-*` and `--tpl-paren-hang-indent`, and updated `.script-block--dialogue` to consume `--tpl-dial-hang-indent` (honoring custom `indent_start_mm`). |
| **LTR font overrides & `muted` ink ignored** | `[data-block-dir="ltr"]` rules sat above per-element rules and lost the CSS cascade; `ElementStyleSpec.muted` was never emitted to CSS variables. | Emitted `--el-*-font-ltr` and `--el-*-color` in `buildTemplateCssVars()` (extracted to `src/ipc/templates.ts`), placed per-element `[data-block-dir="ltr"]` rules after element styles, and added a `muted` toggle in Settings. |
| **Paper size ignored on fixed templates** | `resolveEffectiveTemplate()` (both TS & Rust) only recalculated dimensions for `final_draft_rtl_block` and `iranian_classic_inline`, ignoring `doc.paper_size` on `moscow_stage_play`, `documentary_multilingual`, and `custom_template`. | Added unified `applyPaperSize` / `apply_paper_size` synchronization in `src/ipc/templates.ts`, `src/ipc/browserFallback.ts`, `crates/farsi-draft-core/src/model.rs`, and `src-tauri/src/commands.rs`. |
| **Autosave race overwriting template/style edits** | `useProjectSession.ts` triggered async side effects inside `setDoc` updater (React StrictMode anti-pattern) and queued `handleMetaChange` behind the 300ms block debounce timer. Additionally, `SettingsModal`'s `useEffect([open, initialTab, template])` wiped unsaved `draft` edits whenever autosave updated `template`. | Refactored `useProjectSession.ts` with `pendingMetaRef`, monotonic `syncSeqRef`, immediate `preset` updates, and immediate flushing for metadata/template changes. Guarded `SettingsModal` initialization with `wasOpenRef`. |
| **Settings modal gaps & zoom mismatch** | Zoom bounds disagreed across `App.tsx` (`85..125`), `TopMenuBar.tsx` (`75..150`), and `SettingsModal.tsx` (`85..125`). Highlight menu shortcut said `Ctrl+Shift+H` while keymap bound `Ctrl+Shift+M`. `ExportModal` displayed legacy `font_preset`/`layout_style`. | Unified zoom across all controls to `[75, 85, 100, 115, 125, 140, 150]`, persisted UI preferences in `localStorage`, fixed Highlight shortcut label, updated `ExportModal` to show active `TemplateDefinition`, added template default Persian/Latin font selectors, speaker-column indent auto-sync, and interactive click-to-select Live Preview with hanging-column rendering. |

---

### 1.2 Remaining Architectural & Codebase Findings

#### A. Rust Core & Codec Defects (High Priority)
1. **Pagination Font-Metric Drift (`crates/farsi-draft-core/src/pagination.rs:145`)**
   - `paginate_document` currently calls `avg_char_width_mm(&doc.font_preset)` instead of reading the active `TemplateDefinition`'s `default_font_family` and per-element `font_size_pt` (`action`, `dialogue`, `scene_heading`).
   - **Impact:** Switching from 11pt `Vazirmatn` to 13pt `B Lotus` or customizing per-element font sizes causes live pagination breaks and `(ادامه دارد)` markers to drift from Typst PDF output.
2. **DOCX Round-Trip Corruption on Hanging-Column Templates (`crates/farsi-draft-core/src/codecs/docx.rs:1053-1070`)**
   - `export_docx` correctly renders `InlineHangingColumn` speaker+dialogue rows as 2-column borderless OOXML tables. However, `import_docx` interprets *every* 2-column table in a `.docx` file as a `DualDialogue` block.
   - **Impact:** Exporting a Moscow Stage Play, Documentary, or Iranian Classic script to `.docx` and re-importing it converts every normal spoken turn into a Dual Dialogue block.
   - **Fix:** Emit explicit OOXML table metadata (`<w:tblCaption w:val="farsi-draft:inline-hanging"/>` vs `<w:tblCaption w:val="farsi-draft:dual-dialogue"/>`) and fall back to column-width ratio heuristics (`col0 / total < 0.35` → hanging speaker column) for third-party Word files.
3. **Full-Table Rewrite Autosave (`crates/farsi-draft-core/src/storage.rs`)**
   - Every `save_document` runs `DELETE FROM script_blocks` and re-inserts all blocks inside a transaction under `PRAGMA journal_mode = DELETE`.
   - **Impact:** Works cleanly for short scripts (< 20 pages), but creates O(N) disk write amplification and micro-stutters on 120-page feature screenplays (~2,500+ blocks).
   - **Fix:** Enable `PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL;`, perform block-level diff upserts (keyed by `block.id` + content hash), and keep a dedicated crash-recovery shadow file.
4. **System Font Fallback Silence in Typst PDF (`crates/farsi-draft-core/src/codecs/pdf_typst.rs`)**
   - Templates like `moscow_stage_play` and `documentary_multilingual` default to `B Lotus` / `Calibri` (Windows/macOS system fonts). If a user opens the project on Linux or a machine missing `B Lotus`, Typst silently falls back without alerting the user.
   - **Fix:** Expose a `validate_template_fonts(template)` IPC check returning missing font families and their active fallback (`Parastoo` / `Vazirmatn`), surfaced as a non-blocking banner inside `ExportModal` and `SettingsModal`.
5. **Dual-Metric Timing Hardcodes `A4` Label (`src/i18n/messages.ts` & `analytics.rs`)**
   - `formattedPages` label says `حجم صفحه (A4)` even when the document is switched to `Letter`. Analytics should format the active paper standard dynamically.

#### B. Frontend & UX Gaps
1. **Single-Sheet Paginated Canvas vs. True Multi-Page Paper Sheets (`src/editor/PaginatedCanvasLayout.tsx`)**
   - Currently renders one continuous sheet with dashed CSS page-break separators (`Page 2`, `Page 3`) rather than discrete elevated paper sheets with per-page margins, running headers (`Title / Draft Date / Page #`), and automatic visual `(ادامه دارد)` / `(ادامه)` indicators.
2. **Browser Preview Mode Parity (`src/ipc/browserFallback.ts`)**
   - In web preview (without Tauri runtime), native Open/Import is disabled and PDF/DOCX exports rely on simplified stubs instead of client-side Blob/Print or WASM codecs. Adding client-side `.fdrst` JSON export/import + Fountain/Markdown import/export + `@media print` clean print CSS dramatically improves web usability.
3. **Settings Persistence Scope (`src/App.tsx` vs. Tauri Backend)**
   - UI preferences now persist in `localStorage` (`farsi-draft:ui-prefs:v1`), which works across reloads in both browser and Tauri WebView2, but there is no centralized, versioned backend `AppSettings` store (`settings.json` in Tauri's `app_config_dir`) for desktop-grade settings like autosave interval, snapshot retention policy, default new-document template, external backup directory, custom Auto-ZWNJ lexicon, or shortcut remapping.
4. **Security & Hardening Review (Current Posture: Strong)**
   - `rusqlite` queries are parameterized (`params![]`), `.fdx` XML parsing avoids external entity expansion, `.docx` imports validate zip entry paths, and Typst strings escape `#`, `[`, `]`, `\`, `@`.
   - **Recommended hardening:** Add a max import file size guard (e.g., 25 MB) and decompression ratio cap (zip-bomb guard) in `docx.rs`, plus JSON schema validation on imported `.fdtpl.json` templates in `SettingsModal.tsx` (currently only checks top-level key existence, not numeric bounds on `font_size_pt` or `margin_*_mm`).

---

## Part 2: Competitive Benchmarking

Comparison of **Farsi Draft (`فارسی‌درفت`)** against the 7 leading screenwriting & stage-playwriting applications:

| Capability | **Farsi Draft** | Final Draft 13 | Fade In | Highland Pro | WriterDuet | Arc Studio | Beat (macOS) | DramaQueen |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **Native Persian RTL + Mixed BiDi** | **Best-in-class** | Poor (plugin/workaround) | Partial | Limited | Partial | Limited | Partial | Limited |
| **Auto-ZWNJ (`U+200C`) & Text Hygiene** | **Unique** | None | None | None | None | None | None | None |
| **Iranian Stage-Play Hanging Column** | **Unique** | Manual tables | None | None | None | None | None | None |
| **Dual-Metric Persian Timing (WPM + 1/8s)** | **Unique** | 1 pg = 1 min | 1 pg = 1 min | 1 pg = 1 min | 1 pg = 1 min | 1 pg = 1 min | 1 pg = 1 min | Yes (German/EN) |
| **Offline Native PDF Typesetting** | **Yes (Typst)** | Yes | Yes | Yes | Cloud/Pro | Yes | Yes | Yes |
| **Native RTL Word (`.docx`) Export** | **Yes (ECMA-376)** | No | No | No | Basic | No | No | Basic |
| **Custom Element Styles & Templates** | **Yes (Fixed)** | Yes (Deep) | Yes (Deep) | Themes | Yes | Limited | CSS/Themes | Yes |
| **True Multi-Page Visual Sheets + Headers** | Partial (1 sheet) | **Yes** | **Yes** | **Yes** | **Yes** | **Yes** | **Yes** | **Yes** |
| **Revision Mode & Colored Pages** | Missing | **Gold Standard** | **Yes** | **Yes** | **Yes** | **Yes** | **Yes** | **Yes** |
| **Inline Script Notes & Comments** | Missing | **Yes** | **Yes** | **Yes** | **Yes** | **Yes** | **Yes** | **Yes** |
| **Scene Locking & Omitted Scenes** | Missing | **Yes** | **Yes** | Yes | **Yes** | Yes | Yes | Yes |
| **Index Cards & Beat Board** | **Yes** | **Yes** | Basic | Basic | **Yes** | **Yes** | **Yes** | **Yes** |
| **Split-Screen / Inspector Side-by-Side** | Missing | **Yes** | Yes | **Yes** | **Yes** | **Yes** | **Yes** | **Yes** |
| **Draft Compare / Snapshot Diff** | Snapshots only | **Yes** | **Yes** | **Yes** | **Yes** | **Yes** | Yes | Yes |
| **Production Breakdown & Tagging** | Missing | **Yes** | **Yes** | No | **Yes** | Basic | Basic | **Yes** |
| **Command Palette & Keybinding Remap** | Missing | Menus only | Partial | Basic | **Yes** | **Yes** | Partial | Partial |
| **Collaboration / Cloud Sync** | Offline-only | Collab mode | Real-time | iCloud | **Best-in-class** | **Yes** | iCloud | Sync |
| **Pricing & Open Offline Format** | **Local SQLite** | $250 | $80 | Sub | Sub | Sub | Free/Paid | Sub |

### Key Strategic Takeaways
1. **Defensible Moat (Double Down):** No global screenwriting suite properly solves Persian typography (Auto-ZWNJ with single-Backspace revert, `ی/ک`/guillemet hygiene, mixed Persian/English per-block BiDi, Iranian hanging-column stage plays, native RTL OOXML `.docx`, and Persian speech-rate timing).
2. **Table-Stakes Gaps Closing the Pro Studio Loop:** The highest-value gaps separating Farsi Draft from Final Draft 13 / Fade In / Arc Studio are:
   - **Revision Mode + Colored Pages + Scene Locking** (required for actual film/theater production drafts).
   - **Inline Script Notes + Split-Screen Inspector** (essential during rewrites and director/dramaturg feedback).
   - **True Multi-Page Visual Preview + Live Typst Print Preview** (gives writers 100% WYSIWYG confidence).
   - **Robust Unified Backend Settings & Writing Ergonomics** (Typewriter Scroll, Sprint/Goal Tracker, Custom Auto-ZWNJ Lexicon, Autosave/Backup Policy, Shortcut Remapping, and Font Diagnostics).

---

## Part 3: Phased Functionality Expansion Plan

### Phase A — Authoring Ergonomics & UI/UX Studio Depth (Weeks 1–3)

1. **Command Palette (`Ctrl+K` / `Cmd+K`)**
   - Bilingual fuzzy search over all commands, scenes, characters, templates, and settings tabs.
   - Instant navigation without leaving the keyboard.
2. **Typewriter Scroll & Focus Ergonomics**
   - Optional **Typewriter Mode** (locks active caret vertically at 42% viewport height) and **Sentence/Paragraph Spotlight** in Focus mode.
   - Daily Writing Goals & Session Sprint Timer (word/page targets stored in project metadata + subtle progress ring in StatusBar).
3. **True Multi-Page Visual Sheets & Running Headers/Footers**
   - Upgrade `PaginatedCanvasLayout.tsx` to render discrete paper sheets separated by canvas gutters, displaying running headers (Script Title, Draft Date, Revision Color, Page # in Persian/Latin numerals) and live `(ادامه دارد)` / `(ادامه)` split indicators synced with `pagination.rs`.
4. **Split-Screen Studio Inspector (Collapsible End-Side Drawer)**
   - Dockable secondary pane allowing side-by-side workflows without losing the script:
     - **Scene Inspector:** Synopsis, color tag, estimated duration, characters present, and scene-level notes.
     - **Character Bible:** Character bio, arc notes, dialogue filter toggle ("Highlight only Sara's lines" for actor table reads).
     - **Mini Beat Board / Outline:** Drag beats directly into the active cursor position.
     - **Live Typst Print Preview:** Toggleable rendered PDF page preview via background Tauri worker.
5. **Enhanced Scene Navigator**
   - Collapsible Act groups (`پرده اول`, `پرده دوم`), scene duration badges, color-tag filtering, and quick duplicate/delete/omit scene actions.

---

### Phase B — Production & Rewrite Workflows (Weeks 4–7)

1. **Inline Script Notes & Marginalia**
   - Add a `scriptNote` ProseMirror mark/anchor + `notes` table in `.fdrst` SQLite schema (`id`, `block_id`, `offset_start`, `offset_end`, `author`, `color`, `body`, `resolved`, `created_at`).
   - Margin pin badges with keyboard shortcut (`Ctrl+Alt+N`), filter by color/status, and optional inclusion in PDF/DOCX exports.
2. **Revision Mode, Change Bars & Colored Pages**
   - Add `revision_sets` table (`id`, `name`, `color_hex`, `date_label`, `is_active`) and `revision_id` per block/run.
   - Automatic `*` change markers in the inline-end margin for edited lines, revision-color page tinting in both Paginated View and Typst PDF / DOCX export, and "Clear/Lock Revision Set" workflow.
3. **Scene Locking & Omitted Scenes**
   - Lock production scene numbers (`۱`, `۲`, `۳`); inserting a new scene between `۲` and `۳` automatically numbers it `۲ الف` (`2A`), and omitting scene `۲` retains the number with an `حذف‌شده / OMITTED` tombstone block.
4. **Draft Compare (Snapshot Redline Diff)**
   - Compare current draft against any saved `.fdrst` snapshot using block-level LCS diff in `crates/farsi-draft-core/src/diff.rs`.
   - Visual side-by-side or inline redline modal with one-click "Restore this scene from snapshot" and Redline PDF export.
5. **Production Tagging & Breakdown Reports**
   - Inline tag categories (Cast, Props, Wardrobe, SFX, VFX, Sound/Music, Lighting/Stage Cue — especially valuable for Iranian theater!).
   - Auto-generated Breakdown Sheet, Cast Day-Out-of-Days matrix, and Stage Cue Sheet exportable to CSV and Typst PDF.

---

### Phase C — Robust Backend Settings, Persistence & Codec Engine (Weeks 8–10)

#### 1. Canonical Persistent `AppSettings` Architecture
Create `crates/farsi-draft-core/src/settings.rs` persisted to `<app_config_dir>/settings.json` (with `schema_version`, atomic temp-file-then-rename writes, and `localStorage` mirror for web preview):

```rust
pub struct AppSettings {
    pub schema_version: u32,
    pub ui: UiSettings,             // locale, theme, zoom, toolbar_density, typewriter_scroll
    pub writing: WritingSettings,   // auto_zwnj, live_normalize, default_mode, default_template_id, default_paper_size
    pub persian_lexicon: PersianLexiconSettings, // user-editable ZWNJ allow/deny exception words
    pub autosave: AutosaveSettings, // enabled, debounce_ms, auto_snapshot_interval_min, max_snapshots, backup_dir
    pub export_defaults: ExportDefaults, // default_watermark, include_scene_numbers, include_title_page, docx_compat
    pub keybindings: BTreeMap<String, String>, // user-remapped shortcuts with conflict detection
    pub recent_projects: Vec<RecentProjectEntry>, // pinned + MRU paths with last opened timestamp
}
```

New Tauri IPC commands (`src-tauri/src/commands.rs`):
- `get_app_settings` / `update_app_settings` / `reset_app_settings`
- `validate_template_fonts(template)` → `{ missing_fonts: Vec<String>, fallbacks: HashMap<String, String> }`
- `list_recent_projects` / `pin_recent_project` / `remove_recent_project`
- `export_settings_bundle` / `import_settings_bundle` (portable backup of all custom templates, SmartType lists, custom ZWNJ lexicon, and keybindings)

#### 2. Settings Modal Expansion (7 Structured Sections)
Evolve `SettingsModal.tsx` into a left-rail (start-rail in RTL) multi-section Preferences Center with live search:
1. **Element Styles (`سبک بندها`)** — Enhanced with style inheritance badges, "Reset Element to Default", and interactive live preview.
2. **Page & Typography (`صفحه و چیدمان`)** — Margins, running header/footer templates, scene-number placement (start/end/both/off), page-number style (Persian vs. Latin numerals), and Font Diagnostics health check.
3. **Templates Library (`قالب‌ها`)** — Built-in + Custom templates, schema-validated `.fdtpl.json` import/export, "Set as Default for New Scripts", and template tags (Screenplay / Stage Play / Documentary / Multilingual).
4. **Persian & Writing Engine (`نگارش و فارسی`)** — Auto-ZWNJ toggle, custom ZWNJ exception dictionary editor (add/remove words like compound names), SmartType behavior, and Typewriter Scroll toggle.
5. **Shortcuts (`کلیدهای میانبر`)** — Interactive keybinding remapper with conflict warnings and Final Draft / Fade In preset profiles.
6. **Autosave & Backups (`ذخیره و پشتیبان`)** — Debounce timing, automatic timed snapshot cadence, snapshot retention cap, and external backup folder picker (e.g., Dropbox/Google Drive/local NAS sync folder).
7. **Export Defaults (`تنظیمات خروجی`)** — Default PDF/DOCX metadata, scene-number rendering, `(ادامه دارد)` labels, and watermark styling.

#### 3. Backend Core & Codec Upgrades
| Component | Upgrade | Acceptance Criterion |
| :--- | :--- | :--- |
| **`pagination.rs`** | Replace `avg_char_width_mm(&doc.font_preset)` with template-driven font family + per-element `font_size_pt` metrics. | 0-page drift between live pagination and Typst PDF across `Vazirmatn`, `Parastoo`, and `B Lotus` at 10–14pt. |
| **`codecs/docx.rs`** | Tag exported 2-column tables (`farsi-draft:inline-hanging` vs `farsi-draft:dual-dialogue`) and add zip-bomb decompression limits. | Lossless round-trip unit test for Moscow Stage Play, Iranian Classic, and Dual Dialogue `.docx` files. |
| **`storage.rs`** | Switch SQLite to `WAL` mode, incremental dirty-block upserts, and schema migration runner (`user_version` pragma). | Saving 1-line edit in a 2,500-block script completes in `< 5ms` without rewriting untouched rows. |
| **`codecs/pdf_typst.rs`** | Add `render_page_preview_svg(page_index)` IPC command and missing-font diagnostics. | Live Typst print preview renders page 1 in `< 150ms` offline. |
| **`browserFallback.ts`** | Add client-side `.fdrst.json` save/load, Fountain/Markdown import/export, and `@media print` sheet rules. | Web users can import, edit, print-to-PDF, and export scripts seamlessly without Tauri. |

---

### Prioritized Execution Roadmap Summary

| Priority | Initiative | Impact | Effort | Key Files |
| :---: | :--- | :---: | :---: | :--- |
| **P0** | Fix `docx.rs` hanging-column round-trip & `pagination.rs` template font metrics | Critical | Small (2–3d) | `crates/farsi-draft-core/src/{pagination.rs,codecs/docx.rs}` |
| **P0** | Persistent backend `AppSettings` (`settings.json`) + Settings Modal left-rail + Font Diagnostics | High | Medium (4–5d) | `crates/farsi-draft-core/src/settings.rs`, `src-tauri/src/commands.rs`, `SettingsModal.tsx` |
| **P1** | True Multi-Page Visual Sheets + Running Headers + Typewriter Scroll + Command Palette (`Ctrl+K`) | Very High | Medium (5–6d) | `PaginatedCanvasLayout.tsx`, `CommandPalette.tsx`, `workbench.css` |
| **P1** | Inline Script Notes + Split-Screen Inspector + Character Dialogue Filter | Very High | Medium (5–7d) | `schema.ts`, `ScriptEditor.tsx`, `InspectorDrawer.tsx`, `storage.rs` |
| **P1** | SQLite WAL Mode & Incremental Block Upserts + Template Schema Validation | High | Small (2–3d) | `crates/farsi-draft-core/src/storage.rs`, `SettingsModal.tsx` |
| **P2** | Revision Mode, Colored Pages, Scene Locking & Snapshot Redline Diff | High (Pro) | Large (8–10d) | `model.rs`, `diff.rs`, `pdf_typst.rs`, `docx.rs`, `RevisionManagerModal.tsx` |
| **P2** | Production Breakdown Tagging, Stage Cue Sheets & Custom Auto-ZWNJ Lexicon Editor | Medium-High | Medium (5–7d) | `persian.rs`, `analytics.rs`, `BreakdownModal.tsx` |
