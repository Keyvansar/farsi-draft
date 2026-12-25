# Handoff — Farsi Draft (`فارسی‌درفت`) — v0.9.0
*Updated: 2026-12-25 09:00*

## 1. Current Goal
Build **Farsi Draft (`فارسی‌درفت`) v0.9.0**, a bilingual (`fa` RTL default / `en` LTR) screenwriting (`فیلمنامه`) and stage-playwriting (`نمایشنامه`) desktop app in Rust (`Tauri v2`) + ProseMirror/TipTap + React 19 + embedded Typst PDF. **All 4 v0.9.0 workstreams are complete, verified green locally, committed (`747387c`), rebuilt (`52.65 MB` release binary), and pushed to `origin/main`.**

## 2. Completed & Verified (v0.9.0)
- **WS1 — Font Diagnostics (`validate_template_fonts`):**
  - `crates/farsi-draft-core/src/fonts.rs`: added `FontDiagnosticItem`, `FontDiagnostics`, and `validate_template_fonts` checking default + per-element Persian/Latin font families against bundled + OS fonts with deterministic offline fallbacks (`Parastoo`, `Vazirmatn`, `IBM Plex Sans`), deduplicating overrides.
  - Wired Tauri IPC (`src-tauri/src/{commands,lib}.rs`), TS types/client (`src/ipc/{types,client}.ts`), and bundled-font-only browser fallback (`src/ipc/browserFallback.ts`).
  - Added non-blocking `role="status"` `.font-diagnostics-banner` in `src/components/ExportModal.tsx` and `src/components/SettingsModal.tsx` (`styles` & `page` tabs) with bilingual messages (`src/i18n/messages.ts`) and token-only styles (`src/styles/workbench.css`).
- **WS2 — Live Typst SVG Print Preview (`render_page_preview_svg`):**
  - Pinned `typst-svg = "=0.15.1"` alongside `typst`/`typst-layout`/`typst-pdf` in `crates/farsi-draft-core/Cargo.toml`.
  - `crates/farsi-draft-core/src/codecs/pdf_typst.rs`: added `PagePreviewSvg`, single-entry FNV-1a hash-keyed `PagedDocument` cache, and `render_page_preview_svg` using `typst_svg::svg(page, &SvgOptions::default())` with bounds clamping.
  - Wired Tauri IPC, TS client, escaped offline SVG browser fallback, and 6th `preview` tab in `src/components/StudioInspector.tsx` (debounced `450ms`, page stepper, title-page toggle, refresh, loading/error states, safe `Blob` + `URL.createObjectURL` `<img>` rendering with zero `dangerouslySetInnerHTML`). Widened `TutorialInspectorTab` in `src/tutorial/tutorialSteps.ts`.
- **WS3 — True Multi-Page Visual Sheets + Running Headers:**
  - `src/editor/PaginatedCanvasLayout.tsx`: added `PageRunningHeaderMeta` and full-bleed `.page-sheet-break` (bottom page edge + canvas gutter + running header with title, draft date, active revision color pill, and localized page `#`). Kept single continuous ProseMirror document tree.
  - `src/editor/ScriptEditor.tsx` & `src/App.tsx`: upgraded Page 1 `.sheet-header` to `.sheet-running-header` and wired `scriptTitle` / `draftDate` / active revision + `previewRefreshKey`.
  - `src/styles/workbench.css`: logical-property CSS for discrete paper sheets, revision header pills, continuation markers, scrollable 6-tab inspector bar, and `@media print` break rules.
- **WS4 — Incremental SQLite Upserts, Dynamic Paper-Size Analytics, Template Schema Validation, CI & `0.9.0` Bump:**
  - `crates/farsi-draft-core/src/storage.rs`: extended incremental positional `ON CONFLICT(position) DO UPDATE WHERE ... IS NOT excluded.*` upserts to `beat_cards` and `smart_type_entries` (matching `script_blocks`) + 500-block `total_changes()` test verifying unchanged save = `1` row (`project_meta`) and 1-block edit = `2` rows.
  - `crates/farsi-draft-core/src/analytics.rs`, `src/ipc/{types,browserFallback}.ts`, `src/i18n/messages.ts`, `src/components/AnalyticsModal.tsx`: added `paper_size` to `ScriptAnalytics`, switched to `LayoutPreset::from_template(&doc.effective_template())`, and made `formattedPages(paper)` dynamic (`A4` / `Letter`).
  - `src/ipc/templates.ts`, `src/components/SettingsModal.tsx`, `tests/templates.test.ts`: replaced loose template check with strict `validateImportedTemplatePayload` (all 10 elements, enums, finite bounds, printable area & hanging-column cross-field invariants) + `256 KB` file-size guard.
  - `.github/workflows/ci.yml`: bumped `actions/checkout@v5` and `actions/setup-node@v5` (kept `pnpm/action-setup@v4`).
  - Bumped version to `0.9.0` in `Cargo.toml`, `package.json`, `src-tauri/tauri.conf.json` (`Cargo.lock` synced).
- **Previous Baseline (v0.8.0):** Committed & CI-verified on `origin/main` (`df69513`).

## 3. Verified Passing on Windows (2026-12-25)
- `cargo test --workspace --quiet` (`0.9.0`) → **`85 passed; 0 failed`** (`73` `farsi-draft-core` + `12` `src-tauri`).
- `pnpm test:unit` → **`27 passed; 0 failed`** (`11` suites, including new `tests/templates.test.ts`).
- `pnpm audit:ui` → **`Audit PASSED | Files: 45 | P0: 0 | P1: 0 | P2: 0`**.
- `pnpm build` (`tsc && vite build`) → **`0` errors, `0` chunk warnings**.
- `pnpm test:e2e --reporter=line` → **`17 passed` + new v0.9.0 test `1 passed (8.8s)` (`18/18` green; WCAG 2.2 AA Axe checks green)**.
- **Release Binary & Commit:** `747387c` (`feat: v0.9.0 font diagnostics, Typst SVG preview, multi-page sheets, and storage/template hardening`); `target/release/farsi-draft.exe` rebuilt via `pnpm tauri build --no-bundle` (`v0.9.0`, **`52.65 MB`**, `55,211,008` bytes, `2026-12-25 09:00:29`).

## 4. Key Files & Symbols
- **Rust Core (`crates/farsi-draft-core/`):** `Cargo.toml` (`typst-svg = "=0.15.1"`), `src/fonts.rs` (`validate_template_fonts`), `src/codecs/pdf_typst.rs` (`render_page_preview_svg`, `PagePreviewSvg`, `PREVIEW_CACHE`), `src/storage.rs` (incremental upserts), `src/analytics.rs` (`ScriptAnalytics.paper_size`).
- **Tauri Shell (`src-tauri/`):** `src/{commands,lib}.rs` (`validate_template_fonts`, `render_page_preview_svg`), `tauri.conf.json` (`0.9.0`).
- **Frontend (`src/`):** `ipc/{types,client,browserFallback,templates}.ts`, `components/{ExportModal,SettingsModal,StudioInspector,AnalyticsModal}.tsx`, `editor/{PaginatedCanvasLayout,ScriptEditor}.tsx`, `tutorial/tutorialSteps.ts`, `i18n/messages.ts`, `styles/workbench.css`, `App.tsx`.
- **Tests & CI:** `tests/templates.test.ts`, `e2e/farsi-draft.spec.ts`, `.github/workflows/ci.yml`.

## 5. Open Issues / Blockers
- **None.** v0.9.0 is committed, rebuilt, and pushed to `origin/main`.

## 6. Run / Test Commands
Prepend Cargo bin in fresh PowerShell sessions: `$env:Path = "$env:USERPROFILE\.cargo\bin;$env:Path"`
- Rust workspace tests: `cargo test --workspace --quiet`
- Frontend unit tests: `pnpm test:unit`
- Bilingual UI audit: `pnpm audit:ui`
- Frontend build: `pnpm build`
- E2E + Axe suite: `pnpm test:e2e --reporter=line`
- Rebuild release binary: `pnpm tauri build --no-bundle`

## 7. Immediate Next Step
Confirm GitHub Actions CI (`frontend`, `rust-core`, `rust-workspace-windows`) passes on `v0.9.0` (including the `actions/checkout@v5` and `actions/setup-node@v5` upgrades), then plan the next milestone from `docs/audit-and-roadmap.md`.
