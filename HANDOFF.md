# Handoff — Farsi Draft (`فارسی‌درفت`)
*Updated: 2026-12-23 22:16*

## 1. Current Goal
Build **Farsi Draft (`فارسی‌درفت`)**, a bilingual (`fa` RTL default / `en` LTR) screenwriting (`فیلمنامه`) and stage-playwriting (`نمایشنامه`) desktop app in Rust (`Tauri v2`) + ProseMirror/TipTap + React 19 + embedded Typst PDF. **Phases 0–6 are complete and verified**, with a standalone Windows release binary built for manual testing and revision feedback.

## 2. Completed & Verified (Phases 0–6)
- **Toolchain:** `rustc 1.100.1`, `cargo 1.100.1` (`stable-x86_64-pc-windows-msvc`), VS 2022 Build Tools `17.14.47`, Windows 11 SDK `10.0.26100.0`, `node v24.16.0`, `pnpm 11.22.0`, Playwright `1.66.1` (`chromium-1260`).
- **Release Binary (standalone, `--no-bundle`):**
  - `target/release/farsi-draft.exe` — `53,027,840 bytes` (`50.57 MB`), includes direct `typst = "=0.15.1"` + `typst-pdf = "=0.15.1"` + `ttf-parser = "0.25"` OS font loading, bundled `rusqlite`, and offline OFL fonts (`Vazirmatn`, `Parastoo`, `IBM Plex Sans`).
  - Multi-resolution Archival Manuscript icons in `src-tauri/icons/` (`32x32.png`, `128x128.png`, `128x128@2x.png`, `icon.png`, 4-entry `icon.ico`).
- **Phase 6 Features & Fixes:**
  - **Independent Script Direction + Per-Block Multilingual Direction:** `script_direction` (`rtl`/`ltr`) stored on `ScriptDocument` (SQLite schema `v2`) decouples play text direction from UI language switches (`فارسی` ↔ `English`). Per-block `dir` (`auto`/`rtl`/`ltr`, `Ctrl+Shift+A/R/L`) flips multilingual turns (`گیتا` RTL / `Lars` LTR) dynamically in live WYSIWYG, Typst PDF, and `.docx`.
  - **Farsi Input Field RTL Fix:** Added `resolveTextDirection(text, fallbackDir)` in `src/ipc/persianLocal.ts` and replaced every raw `dir="auto"` across `SceneNavigator`, `TitlePageModal`, `SnapshotsModal`, `ExportModal`, `IndexCardsView`, `BeatBoardView`, `FindReplaceBar`, `SettingsModal`, and `SmartTypeModal` (`0` remaining `dir="auto"` or Arabic `ي`/`ك`/`ى`).
  - **Full Application Menu Bar & Editor Context Menu:** Added ARIA `TopMenuBar` (`8` RTL-mirrored menus: File, Edit, View, Insert, Format, Document, Tools, Help), `FindReplaceBar` (`Ctrl+F`/`Ctrl+H`, Persian `ی`/`ک`-tolerant), `SmartTypeModal`, `ShortcutsModal` (`F1`), Title Page Cast List & Notes, and right-click editor context menu. Moved Scene Navigator toggle to `Ctrl+\` so `Ctrl+B` toggles Bold.
  - **Inline Formatting & Auto Inline Parentheticals:** Added ProseMirror marks (`bold` `Ctrl+B`, `italic` `Ctrl+I`, `underline` `Ctrl+U`, `highlight` `Ctrl+Shift+M`, `inlineParenthetical` `Ctrl+Shift+P`). Typing `(...)` inside Dialogue automatically marks it as a smaller italic inline parenthetical in a discrete `closeHistory` step so a single `Ctrl+Z` reverts styling only.
  - **4 Built-In Templates (`قالب`) + Custom Template System:**
    1. `final_draft_rtl_block` — Modern Screenplay RTL (`Vazirmatn` + `IBM Plex Sans`, stacked block).
    2. `iranian_classic_inline` — Iranian Classic / `خانه سینما` (`Parastoo` + `IBM Plex Sans`, `34 mm` speaker + `:`).
    3. `moscow_stage_play` — **مسکو** (`B Lotus`, regular speaker, no colon, italic `9.5 pt` / `2 cm` indent Stage Direction, italic `9.5 pt` inline parenthetical).
    4. `documentary_multilingual` — **The Documentary** (`B Lotus` Farsi + `Calibri` Latin, bold speaker, no colon, `per_block_auto_dir: true`, italic `9.5 pt` / `2 cm` Stage Direction, italic `9 pt` inline parenthetical).
  - **4-Tab Settings Modal (`Ctrl+,`):** Element Styles (10 elements, bundled + OS fonts like `B Lotus`/`B Nazanin`/`Calibri`, size, B/I/U, align, `cm`/`mm` indents, spacing, line height, live bilingual preview), Page & Layout, Templates (CRUD, duplicate, rename, delete, `.fdtpl.json` import/export), and Persian & Writing. Custom templates persist in `%APPDATA%/ir.farsidraft.desktop/templates.json` and embed inside `.fdrst`.
- **Observed Passing Phase 6 Gates:**
  - `cargo test --workspace --quiet` → exited `0`, `0` warnings (**`56` `farsi-draft-core` + `9` `src-tauri` = `65 passed; 0 failed`**).
  - `audit-ui.mjs src --tokens src/styles/tokens.dtcg.json` → **`Audit PASSED | Files: 34 | P0: 0 | P1: 0 | P2: 0`**.
  - `pnpm build` → exited `0`, `0` chunk warnings (`index-DFuVhT2r.js`: `129.30 kB` / `36.40 kB` gzip; `SettingsModal`: `23.23 kB` lazy; `react-vendor`: `223.05 kB`; `tiptap-vendor`: `275.01 kB`; `index.css`: `53.06 kB`).
  - `pnpm test:e2e` (Playwright + `@axe-core/playwright` WCAG 2.2 AA) → **`14 passed (25.4s)`**.
  - `pnpm tauri build --no-bundle` → exited `0` (`Finished release profile [optimized] in 5m 38s`).

## 3. Key Files & Symbols
- `crates/farsi-draft-core/src/{fonts,model,persian,smart_type,pagination,analytics,storage}.rs`
- `crates/farsi-draft-core/src/codecs/{pdf_typst,fdx,fountain,docx,markdown}.rs`, `crates/farsi-draft-core/templates/script.typ`
- `src-tauri/src/{templates,commands,lib}.rs`, `src-tauri/tauri.conf.json`, `src-tauri/icons/`
- `src/ipc/{types,persianLocal,templates,starters,browserFallback,client}.ts`
- `src/hooks/useProjectSession.ts`, `src/i18n/messages.ts`
- `src/editor/{schema,KeymapStateMachineExtension,PersianInputExtension,SmartTypePopover,PaginatedCanvasLayout,ScriptEditor}.{ts,tsx}`
- `src/components/{StudioDialog,TopMenuBar,TopToolbar,FindReplaceBar,SceneNavigator,StatusBar,IndexCardsView,BeatBoardView,AnalyticsModal,TitlePageModal,ExportModal,SnapshotsModal,SettingsModal,SmartTypeModal,ShortcutsModal}.tsx`
- `src/styles/{tokens.dtcg.json,tokens.css,workbench.css}`, `e2e/farsi-draft.spec.ts`

## 4. Open Issues / Blockers
- None. Windows installer bundling (NSIS/WiX) deferred until after user testing of the standalone `.exe`.

## 5. Run / Test Commands
Prepend Cargo bin in fresh PowerShell sessions: `$env:Path = "$env:USERPROFILE\.cargo\bin;$env:Path"`
- Launch release binary: `.\target\release\farsi-draft.exe`
- Rust workspace tests: `cargo test --workspace --quiet`
- Bilingual UI audit: `node "C:/Users/keyva/.gemini/config/skills/building-bilingual-ui/scripts/audit-ui.mjs" src --tokens src/styles/tokens.dtcg.json`
- Frontend build: `pnpm build`
- E2E + Axe suite: `pnpm test:e2e`
- Rebuild release binary: `pnpm tauri build --no-bundle`

## 6. Immediate Next Step
Test `.\target\release\farsi-draft.exe` manually (UI language vs play direction, Farsi input fields, `TopMenuBar`, **مسکو** & **The Documentary** templates, auto inline parenthetical `(...)` + `Ctrl+Z`, custom `قالب` & `B Nazanin` Stage Direction style, Typst PDF & `.docx` exports with system fonts) and share any bugs or revisions.
