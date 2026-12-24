# Handoff — Farsi Draft (`فارسی‌درفت`) — v0.7.0
*Updated: 2026-12-24 04:25*

## 1. Current Goal
Build **Farsi Draft (`فارسی‌درفت`) v0.7.0**, a bilingual (`fa` RTL default / `en` LTR) screenwriting (`فیلمنامه`) and stage-playwriting (`نمایشنامه`) desktop app in Rust (`Tauri v2`) + ProseMirror/TipTap + React 19 + embedded Typst PDF. **Phases 0–7, the deep audit bug-fix pass, and the audio-ready 11-step Interactive Tutorial are complete** across React/TypeScript and Rust (`farsi-draft-core` + `src-tauri`).

## 2. Completed & Verified (Phases 0–7)
- **Toolchain (Windows desktop workstation):** `rustc 1.100.1`, `cargo 1.100.1` (`stable-x86_64-pc-windows-msvc`), VS 2022 Build Tools `17.14.47`, Windows 11 SDK `10.0.26100.0`, `node v24.16.0`, `pnpm 11.22.0`, Playwright `1.66.1` (`chromium-1260`).
- **Phase 6 Baseline (previously built & verified on Windows):**
  - `target/release/farsi-draft.exe` (`50.57 MB`) with direct `typst = "=0.15.1"` + `typst-pdf = "=0.15.1"`, `ttf-parser`, bundled `rusqlite`, offline OFL fonts (`Vazirmatn`, `Parastoo`, `IBM Plex Sans`), `65` passing Rust tests, `14` passing Playwright/Axe tests, and `0` bilingual audit issues.
  - Independent `script_direction`, per-block `dir`, Farsi RTL inputs, `TopMenuBar`, `FindReplaceBar`, inline formatting + auto inline parentheticals, 4 built-in templates (`final_draft_rtl_block`, `iranian_classic_inline`, `moscow_stage_play`, `documentary_multilingual`), and custom templates.
- **Phase 7 — Studio Expansion v3 (Frontend + Rust Desktop Core Parity):**
  - **8 Studio Capabilities (React 19 + TipTap + TypeScript):**
    1. **Inline Alternates (`نسخه‌های جایگزین`)**: Any block type supports storing/cycling alternate takes (`Ctrl+Alt+A`) via compact margin cycler widget without breaking ProseMirror history.
    2. **Dialogue Tuner (`تنظیم‌کننده لحن دیالوگ`)**: Dedicated drawer isolating one character's cues across the script with inline editing synced straight back to the script.
    3. **Split-Screen Workspace (`Ctrl+Alt+S`) & Collapsible Story Map (`Ctrl+Shift+Y`)**: Dual resizable editor/reference panes plus top proportional act/scene pacing bar with color tags, omission hatch, and instant jump.
    4. **Non-Printing Ghost Beats (`ضرب‌آهنگ شبح`, `Ctrl+8`) & Script Bookmarks (`Ctrl+Alt+B`)**: Zero-pagination-height story beats excluded from timing & formal exports (with optional rehearsal PDF toggle) plus bookmark rail in `SceneNavigator`.
    5. **Mode-Aware Production Tagging & Breakdown Reports**: Dual Theater (`نور`, `صدا`, `آکسسوار`, `لباس`, `دکور`, `حرکت/میزانسن`, `موسیقی`) and Film (`بازیگر`, `آکسسوار`, `لباس`, `گریم`, `دکور/لوکیشن`, `جلوه‌های ویژه`, `صدا`, `وسیله نقلیه`) department presets switched by `script_mode`, inline tagging in Studio Inspector, and `BreakdownReportModal` with CSV/Markdown/Print export.
    6. **Per-Block Cheat Tightening & Custom Continuations**: Compact spacing cheat levels (`0..2`) and customizable bilingual `(ادامه دارد)` / `(ادامه)` continuation labels in Settings -> Page & Layout.
    7. **Batch Recipient Watermarks**: Multi-recipient PDF export mode generating one uniquely watermarked copy per recipient with sanitized filename slugs.
    8. **Format Assistant (`Ctrl+Alt+F`)**: Automated script linting & one-click safe fixes for spacing, orphans, empty headings, and Persian typography consistency.
  - **Full Rust Desktop Core v3 Parity (`crates/farsi-draft-core` + `src-tauri`):**
    - `model.rs`: Added `ScriptNote`, `RevisionSet`, `ScriptTag`, `TagCategory`, `ContinuationConfig`, `ElementKind::GhostBeat`, `alternates`/`active_alternate_index`/`cheat_level`/`bookmark_label`/`omitted`/`revision_id`, `Default` impls, and `ScriptDocument::continuation_labels()`.
    - `storage.rs`: Bumped `SCHEMA_VERSION` to `3` with idempotent `v2 -> v3` `ALTER TABLE` migration for `project_meta` & `script_blocks`, parameterized SQL, structured row loaders (`LoadedMetaRow` / `LoadedBlockRow`), and `v3` round-trip unit test.
    - `settings.rs`, `analytics.rs`, `pagination.rs`: Added `story_map_open`, `split_pane_mode`, `split_ratio`, 5 new default shortcuts; excluded `GhostBeat` & omitted scenes from timing metrics; zero-height `GhostBeat` spans & custom continuation labels in pagination.
    - `codecs/{pdf_typst,docx,fdx,fountain,markdown}.rs` & `templates/script.typ`: Exhaustive `ElementKind::GhostBeat` arms, rehearsal-copy `include_ghost_beats` PDF styling, `export_batch_watermarked_pdfs` helper, and lossless Fountain/Markdown ghost-beat round-trips.
    - `src-tauri/src/commands.rs`: Extended `DocumentMetaPatch` with `deserialize_double_option` for explicit JSON `null` clears on optional fields, plus safe `export_batch_watermarked_pdfs` IPC command with `sanitize_filename_slug` + `validate_path`.
    - `e2e/farsi-draft.spec.ts`: Expanded to `16` Playwright + `@axe-core/playwright` WCAG 2.2 AA E2E tests covering Rewrite Craft & Production Suite workflows.
- **v0.7.0 Polish — Deep Audit + Interactive Tutorial:**
  - Fixed 10 audited bugs (batch PDF save-dialog/N×N loop, `Ctrl+Alt+A` caret preservation, `Ctrl+8` ghost-beat shortcut, `Ctrl+Alt+S` save-collision guard, immediate web persistence on Beat Board/Hygiene/Scene Reorder, omitted-scene exclusion in web analytics, `tag_categories` `null` reset in Rust IPC, Arabic `ي/ك` UI leak removal, sheet header total-page label, mobile Scene Navigator close button).
  - Added bilingual 11-step interactive spotlight tutorial (`src/tutorial/tutorialSteps.ts`, `src/tutorial/tutorialGeometry.ts`, `src/components/InteractiveTutorial.tsx`) with chapter jump list, live workspace orchestration, Try-It actions, and audio-ready narration dock (`audio_key` + `script_fa`/`script_en` + `audio_src_fa`/`audio_src_en`).
  - Version bumped to `0.7.0` in `package.json`, `Cargo.toml`, `src-tauri/tauri.conf.json`, and bilingual About copy.
- **Verified in Web/Node Container (Rust `cargo` runs on Windows workstation):**
  - `26/26` frontend unit tests (`npx --yes tsx --test tests/*.test.ts`) → passing.
  - TypeScript strict check (`npx tsc --noEmit`) & Vite production build (`npm run build`) → passing cleanly.
  - Live browser verification in headless Chromium (desktop `1440x900` + mobile `390x844`, Persian RTL Light + English LTR Dark) → 0 console errors, 0 overflow.

## 3. Key Files & Symbols
- `crates/farsi-draft-core/src/{fonts,model,settings,persian,smart_type,pagination,analytics,storage}.rs`
- `crates/farsi-draft-core/src/codecs/{pdf_typst,fdx,fountain,docx,markdown}.rs`, `crates/farsi-draft-core/templates/script.typ`
- `src-tauri/src/{templates,commands,lib}.rs`, `src-tauri/tauri.conf.json`, `src-tauri/icons/`
- `src/ipc/{types,persianLocal,templates,starters,browserFallback,client,studioFeatures,formatAssistant}.ts`
- `src/hooks/useProjectSession.ts`, `src/i18n/messages.ts`
- `src/editor/{schema,KeymapStateMachineExtension,PersianInputExtension,SmartTypePopover,PaginatedCanvasLayout,ScriptEditor}.{ts,tsx}`
- `src/components/{StudioDialog,TopMenuBar,TopToolbar,StoryMapBar,FindReplaceBar,SceneNavigator,StudioInspector,DialogueTunerDrawer,StatusBar,IndexCardsView,BeatBoardView,AnalyticsModal,BreakdownReportModal,FormatAssistantModal,CommandPaletteModal,TitlePageModal,ExportModal,SnapshotsModal,SettingsModal,SmartTypeModal,ShortcutsModal}.tsx`
- `src/styles/{tokens.dtcg.json,tokens.css,workbench.css}`, `tests/*.test.ts`, `e2e/farsi-draft.spec.ts`

## 4. Open Issues / Blockers
- **Pending Windows Rust compile/test pass:** Container environment has no `rustc`/`cargo`; run `cargo test --workspace --quiet` and `pnpm tauri build --no-bundle` on Windows to compile and verify the new v3 Rust core & Tauri IPC changes.

## 5. Run / Test Commands (Windows)
Prepend Cargo bin in fresh PowerShell sessions: `$env:Path = "$env:USERPROFILE\.cargo\bin;$env:Path"`
- Rust workspace tests: `cargo test --workspace --quiet`
- Frontend unit tests: `npx --yes tsx --test tests/*.test.ts`
- Bilingual UI audit: `node "C:/Users/keyva/.gemini/config/skills/building-bilingual-ui/scripts/audit-ui.mjs" src --tokens src/styles/tokens.dtcg.json`
- Frontend build: `pnpm build`
- E2E + Axe suite: `pnpm test:e2e`
- Rebuild release binary: `pnpm tauri build --no-bundle`
- Launch release binary: `.\target\release\farsi-draft.exe`

## 6. Immediate Next Step
Run `cargo test --workspace --quiet`, `pnpm test:e2e`, and `pnpm tauri build --no-bundle` on Windows to verify the `v3` Rust core, SQLite `v2 -> v3` migration, batch watermarked Typst PDF export, and all 16 Playwright/Axe E2E specs end-to-end.
