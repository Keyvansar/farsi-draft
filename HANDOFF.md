# Handoff — Farsi Draft (`فارسی‌درفت`)
*Updated: 2026-12-23 20:26*

## 1. Current Goal
Build **Farsi Draft (`فارسی‌درفت`)**, a bilingual (`fa` RTL default / `en` LTR) screenwriting (`فیلمنامه`) and stage-playwriting (`نمایشنامه`) desktop app in Rust (`Tauri v2`) + ProseMirror/TipTap + React 19 + embedded Typst PDF. **Phases 0–5 are complete and verified**, with a standalone Windows release binary built for manual testing and revision feedback.

## 2. Completed & Verified (Phases 0–5)
- **Toolchain:** `rustc 1.100.1`, `cargo 1.100.1` (`stable-x86_64-pc-windows-msvc`), VS 2022 Build Tools `17.14.47`, Windows 11 SDK `10.0.26100.0`, `node v24.16.0`, `pnpm 11.22.0`, Playwright `1.66.1` (`chromium-1260`).
- **Release Binary (standalone, `--no-bundle`):**
  - `target/release/farsi-draft.exe` — `52,670,976 bytes` (`50.23 MB`), includes embedded Typst (`typst-bake = "=0.3.1"`), bundled `rusqlite`, and offline OFL fonts (`Vazirmatn`, `Parastoo`, `IBM Plex Sans`).
  - Multi-resolution Archival Manuscript icons generated in `src-tauri/icons/` (`32x32.png`, `128x128.png`, `128x128@2x.png`, `icon.png`, multi-entry `icon.ico`).
- **Phase 5 Security Hardening & Deepening:**
  - `markdown.rs`: fixed slice out-of-bounds panics in `yaml_unquote` and `split_md_row`; added 20 MiB import cap + regression tests.
  - `fountain.rs`: added 20 MiB import cap; reused `crate::persian::contains_persian`.
  - `fdx.rs`: zero-copy ASCII byte-window scan for `<!DOCTYPE`/`<!ENTITY` + mixed-case rejection test.
  - `pdf_typst.rs` & `docx.rs`: reused `model::font_family_name`; added Typst metacharacter PDF test (`#panic("x")`, `[text]`, `\`, `@ref`, `$math$`, `<label>`).
  - `model.rs` & `pagination.rs`: added `as_str`/`parse_str` on `ScriptMode`, `LayoutStyle`, `PaperSize`; removed all 5 non-test `.unwrap()` calls in `pagination.rs`.
  - `storage.rs`: added `ProjectStore::open_existing` (`SQLITE_OPEN_READ_WRITE` + `project_meta` check, never creates stray files on missing path); made `restore_snapshot` single-transaction atomic with shared helpers.
  - `src-tauri/src/commands.rs`: tightened `validate_path(raw, allowed_exts)` (rejects `..` traversal and mismatched extensions), replaced `create_dir_all` with `ensure_existing_parent_dir`, switched `open_project` to `open_existing`, added `path_validation_and_missing_project_safety`.
  - Frontend deepening & code-splitting: extracted `src/ipc/persianLocal.ts`, `<StudioDialog>`, and `src/hooks/useProjectSession.ts`; lazy-loaded `browserFallback.ts` + views/modals + Vite `manualChunks`; fixed stale active-element indicator on `setNodeMarkup` (`Ctrl+1..7`, `Tab`, `Shift+Tab`) in `ScriptEditor.tsx`; added error banner Dismiss button, `SceneNavigator` close focus return, RTL/LTR `PanelRight`/`PanelLeft` icon mirror, full `StatusBar` `.kbd-hint`, `BeatBoardView` save rejection handling, and pruned dead `.tool-btn--active`.
- **Observed Passing Phase 5 Gates:**
  - `cargo test --workspace --quiet` → exited `0`, `0` warnings (`49` `farsi-draft-core` + `6` `src-tauri` = **`55 passed; 0 failed`**).
  - `audit-ui.mjs src --tokens src/styles/tokens.dtcg.json` → **`Audit PASSED | Files: 28 | P0: 0 | P1: 0 | P2: 0`**.
  - `pnpm build` → exited `0`, `0` chunk warnings:
    - `index-CB1uPsGy.js`: `69.47 kB` (gzip `21.66 kB`, down from `632.11 kB`)
    - `react-vendor`: `223.05 kB` (gzip `69.17 kB`)
    - `tiptap-vendor`: `274.06 kB` (gzip `85.20 kB`)
    - `browserFallback`: `23.24 kB` (gzip `8.15 kB`, lazy)
    - `icons-vendor`: `11.51 kB` | lazy views/modals: `0.70–8.85 kB`
    - `index.css`: `39.27 kB` (gzip `6.38 kB`)
  - `pnpm test:e2e` (Playwright + `@axe-core/playwright` WCAG 2.2 A/AA) → **`10 passed (19.4s)`** (original 6 + Focus/`Ctrl+1..7`/`Ctrl+D`, Auto-ZWNJ single-`Backspace` revert, SmartType + live `ك/ي` normalization/Hygiene, `Ctrl+S`/`Ctrl+B` + Beat Board edit/delete + axe).
  - `pnpm tauri build --no-bundle` → exited `0` (`Finished release profile [optimized] in 12m 48s`).
- **5 Locked Decisions:**
  1. `typst-bake = "=0.3.1"` (`features = ["pdf"]`), single `document!("script.typ")` site in `codecs/pdf_typst.rs`, typed `IntoDict` `sys.inputs` only.
  2. Canonical A4 `LayoutPreset` (`210×297 mm`, margins `25/25/32/22 mm`, `156 mm` printable, `12 pt`, `line-height: 1.8`, `32` lines/page, keep-with-next `2`); `FinalDraftRtlBlock` (`66/100/80 mm`); `IranianClassicInline` (`34 mm` speaker + `4 mm` gutter + `118 mm` dialogue); Letter `30` lines/page.
  3. Split undo/persistence: ProseMirror `history` owns `Ctrl+Z`/`Ctrl+Y`; SQLite `.fdrst` (`PRAGMA journal_mode = DELETE`) owns `1500 ms` debounced/blur/close autosave + `10 min`/manual `snapshots` (FIFO cap `50` + pre-restore safety snapshot).
  4. Auto-ZWNJ triggers strictly when `!view.composing` on space boundaries, discrete `closeHistory` step + one-shot `PendingZwnjRevert`.
  5. Lazy pure-TS `src/ipc/browserFallback.ts` outside Tauri; least-privilege Tauri capabilities (`core:default`, `dialog:allow-open`, `dialog:allow-save` — zero frontend `fs`/`shell`).

## 3. Key Files & Symbols
- `crates/farsi-draft-core/src/{model,persian,smart_type,pagination,analytics,storage}.rs`
- `crates/farsi-draft-core/src/codecs/{pdf_typst,fdx,fountain,docx,markdown}.rs`
- `src-tauri/src/{commands,lib}.rs`, `src-tauri/tauri.conf.json`, `src-tauri/icons/{32x32,128x128,128x128@2x,icon}.png`, `src-tauri/icons/icon.ico`
- `src/ipc/{types,persianLocal,starters,browserFallback,client}.ts`
- `src/hooks/useProjectSession.ts`, `src/i18n/messages.ts`
- `src/editor/{schema,KeymapStateMachineExtension,PersianInputExtension,SmartTypePopover,PaginatedCanvasLayout,ScriptEditor}.{ts,tsx}`
- `src/components/{StudioDialog,TopToolbar,SceneNavigator,StatusBar,IndexCardsView,BeatBoardView,AnalyticsModal,TitlePageModal,ExportModal,SnapshotsModal}.tsx`
- `src/styles/{tokens.dtcg.json,tokens.css,workbench.css}`, `e2e/farsi-draft.spec.ts`, `vite.config.ts`, `playwright.config.ts`

## 4. Open Issues / Blockers
- None. Installer bundling (NSIS/WiX) intentionally deferred until after user testing of the standalone `.exe`.

## 5. Run / Test Commands
Prepend Cargo bin in fresh PowerShell sessions: `$env:Path = "$env:USERPROFILE\.cargo\bin;$env:Path"`
- Launch release binary: `.\target\release\farsi-draft.exe`
- Rust workspace tests: `cargo test --workspace --quiet`
- Bilingual UI audit: `node "C:/Users/keyva/.gemini/config/skills/building-bilingual-ui/scripts/audit-ui.mjs" src --tokens src/styles/tokens.dtcg.json`
- Frontend build: `pnpm build`
- E2E + Axe suite: `pnpm test:e2e`
- Rebuild release binary: `pnpm tauri build --no-bundle`

## 6. Immediate Next Step
Run `.\target\release\farsi-draft.exe` for manual QA (Persian typing, Auto-ZWNJ single-`Backspace` revert, `Tab`/`Enter`/`Ctrl+1..7`/`Ctrl+D`, Screenplay/Stage Play & Classic/Modern presets, Beat Board, `.fdrst` save/open, PDF/DOCX/FDX/Fountain/MD exports) and collect bug reports/revisions before building the Windows installer.
