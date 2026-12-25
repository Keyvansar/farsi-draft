# Handoff — Farsi Draft (`فارسی‌درفت`) — v0.8.0
*Updated: 2026-12-25 08:35*

## 1. Current Goal
Build **Farsi Draft (`فارسی‌درفت`) v0.8.0**, a bilingual (`fa` RTL default / `en` LTR) screenwriting (`فیلمنامه`) and stage-playwriting (`نمایشنامه`) desktop app in Rust (`Tauri v2`) + ProseMirror/TipTap + React 19 + embedded Typst PDF. **v0.8.0 is complete, verified green, rebuilt (`51.54 MB` release binary), and pushed to `origin/main` (`b43efbc`).**

## 2. Completed & Verified
- **Pre-v0.8 Committed on `main`:**
  - `45a579d` — `fix: resolve pre-v0.8 toolbar overlap, export copy, and cleanup`
  - `5c03325` — `refactor(i18n): standardize 23 Persian UI terms across app and tests`
- **WS1 — Portable CI + `tsx` DevDep (`d8661ba`):**
  - Added `tsx` (`4.23.16`) to `devDependencies` and `"test:unit": "tsx --test tests/*.test.ts"` in `package.json`.
  - Added portable `scripts/run-audit-ui.mjs` wrapper (respects `AUDIT_UI_SCRIPT`, falls back to `~/.gemini/config/skills/building-bilingual-ui/scripts/audit-ui.mjs`, skips cleanly with notice in external CI).
  - Added `.github/workflows/ci.yml` (`frontend`, `rust-core` on Linux, `rust-workspace-windows` on Windows).
- **WS2 — Typst Pagination Parity + `ttf-parser` Font Metrics (`9c71581`):**
  - Consolidated `BUNDLED_FONT_BLOBS` in `crates/farsi-draft-core/src/fonts.rs` and added cached `ttf-parser` `measure_text_width_mm` (size, bold, glyph advance, zero-width marks, cursive joining, OS lookup + deterministic fallback).
  - Updated `crates/farsi-draft-core/src/pagination.rs` to use `wrap_lines_by_width`, `InlineHangingColumn` dialogue column width, and zero-line `omitted` blocks.
  - Refactored `crates/farsi-draft-core/src/codecs/pdf_typst.rs` (`compile_typst_document` flat `inputs.items` stream with `omitted`, `include_ghost_beats`, `auto_contd_after_action`) and `crates/farsi-draft-core/templates/script.typ` (`page(header: none)` title page + `counter(page).update(0)`, native `header: context`, `sticky: true`, `breakable: false` dual dialogue).
- **WS3 — Tiered FDX/DOCX Round-Trip + Zip-Bomb Guards (`d39ec02`):**
  - `crates/farsi-draft-core/src/codecs/docx.rs`: streaming decompression validation across all zip entries (`20 MB` cap, `100:1` ratio cap above `1 MB` floor), Tier 1 interop (`FDCast`/`FDNotes`, `TextSpan`, `dir`), and Tier 2 lossless `farsi-draft/metadata.json` sidecar with FNV-1a external-edit reconciliation.
  - `crates/farsi-draft-core/src/codecs/fdx.rs`: Tier 1 interop (`FarsiDraftDir`, `Omitted`, `Style` spans, `CastList`/`Notes`, `FarsiDraftDualCol` exact dual-column split) and Tier 2 `<FarsiDraftSnapshot>` lossless round-trip with external-edit detection.
- **WS4 — Rolling Crash Recovery + `0.8.0` Bump (`b43efbc`):**
  - `crates/farsi-draft-core/src/storage.rs`: added `RecoveryStore` (3-slot rolling ring + `recovery.json` manifest, WAL checkpoint + `DELETE` journal switch before Windows atomic rename, corrupt-slot fallback).
  - `src-tauri/src/{commands.rs,lib.rs}`: wired `<app_data_dir>/recovery`, wrote rolling checkpoints on untitled `save_project(None, ...)` (keeping `dirty = true`), cleared on explicit save, exposed `check_recovery`, `restore_recovery`, `discard_recovery`.
  - Frontend (`src/ipc/{types,client,browserFallback}.ts`, `src/hooks/useProjectSession.ts`, `src/components/StatusBar.tsx`, `src/i18n/messages.ts`, `src/App.tsx`, `src/styles/workbench.css`): `draft` save status (`ذخیره موقت`), accessible bilingual `.recovery-banner`, and Playwright E2E + Axe check.
  - Bumped version to `0.8.0` in `Cargo.toml`, `package.json`, `src-tauri/tauri.conf.json` (plus `Cargo.lock` sync).
- **Verified Passing on Windows (2026-12-25):**
  - `cargo test --workspace --quiet` → **`80 passed; 0 failed`** (`69` `farsi-draft-core` + `11` `src-tauri`).
  - `pnpm test:unit` → **`26 passed; 0 failed`** (`12` suites).
  - `pnpm audit:ui` → **`Audit PASSED | Files: 45 | P0: 0 | P1: 0 | P2: 0`**.
  - `pnpm build` (`tsc && vite build`) → **`0` errors, `0` chunk warnings**.
  - `pnpm test:e2e --reporter=line` → **`16 passed` + `1 passed (5.2s)`** after `addInitScript` fix on new crash-recovery test (`17/17` green; WCAG 2.2 AA Axe checks green).

- **Release Binary & Remote Sync (2026-12-25 08:29):**
  - `target/release/farsi-draft.exe` rebuilt via `pnpm tauri build --no-bundle` (`v0.8.0`, **`51.54 MB`**, `2026-12-25 08:29:45`).
  - Pushed `5eb7aa9..b43efbc` to `origin/main` (`0` unpushed commits; clean working tree prior to this `HANDOFF.md` update).
  - Disk status: `C:` has **`12.73 GB` free** (`target/debug` currently **`5.96 GB`**; optional cleanup: `Remove-Item -Recurse -Force target/debug`).

## 3. Key Files & Symbols
- **CI:** `.github/workflows/ci.yml`, `scripts/run-audit-ui.mjs`, `package.json`.
- **Rust Core (`crates/farsi-draft-core/`):** `src/{fonts,pagination,storage}.rs`, `src/codecs/{pdf_typst,docx,fdx}.rs`, `templates/script.typ`.
- **Tauri Shell (`src-tauri/`):** `src/{commands,lib}.rs`, `tauri.conf.json`.
- **Frontend (`src/`):** `ipc/{types,client,browserFallback}.ts`, `hooks/useProjectSession.ts`, `components/StatusBar.tsx`, `i18n/messages.ts`, `App.tsx`, `styles/workbench.css`.

## 4. Open Issues / Blockers
- **Remote CI Verification:** Confirm the first GitHub Actions run of `.github/workflows/ci.yml` on `b43efbc` passes cleanly on Linux and Windows runners.
- **No Local Blockers:** All local test, audit, build, and release-binary checks are green (`80` Rust, `26` TS unit, `audit-ui` P0/P1/P2 = 0, `pnpm build` clean, `17/17` Playwright E2E + Axe).

## 5. Run / Test Commands
Prepend Cargo bin in fresh PowerShell sessions: `$env:Path = "$env:USERPROFILE\.cargo\bin;$env:Path"`
- Rust workspace tests: `cargo test --workspace --quiet`
- Frontend unit tests: `pnpm test:unit`
- Bilingual UI audit: `pnpm audit:ui`
- Frontend build: `pnpm build`
- E2E + Axe suite: `pnpm test:e2e --reporter=line`
- Rebuild release binary: `pnpm tauri build --no-bundle`

## 6. Immediate Next Step
Verify the GitHub Actions CI run on `b43efbc`, then start **v0.9.0** in a fresh chat with `@HANDOFF.md`:
1. **Font Diagnostics (`validate_template_fonts`)** — detect missing OS fonts (`B Lotus`, `Calibri`, etc.) and show a non-blocking fallback banner in `ExportModal` and `SettingsModal`.
2. **Live Typst SVG Print Preview (`render_page_preview_svg`)** — fast offline Typst page preview in Studio Inspector.
3. **True Multi-Page Visual Sheets + Running Headers (`PaginatedCanvasLayout.tsx`)** — discrete elevated paper sheets with per-page margins, running headers (title, draft date, revision color, page #), and `(ادامه دارد)` / `(ادامه)` indicators.
4. **Incremental SQLite Upserts, Dynamic Paper-Size Analytics Label & Template Schema Validation** — block-level diff upserts in `storage.rs`, dynamic `A4`/`Letter` label in analytics, and numeric-bounds validation for imported `.fdtpl.json` in `SettingsModal.tsx`.
