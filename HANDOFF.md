# Handoff — Farsi Draft (`فارسی‌درفت`) — v0.7.0
*Updated: 2026-12-25 01:04*

## 1. Current Goal
Build **Farsi Draft (`فارسی‌درفت`) v0.7.0**, a bilingual (`fa` RTL default / `en` LTR) screenwriting (`فیلمنامه`) and stage-playwriting (`نمایشنامه`) desktop app in Rust (`Tauri v2`) + ProseMirror/TipTap + React 19 + embedded Typst PDF. **All Pre-v0.8 blockers are cleared and verified green on Windows** (disk freed, `.top-toolbar` overlap fixed, `ExportModal` batch summary fixed, unused asset deleted, release binary rebuilt).

## 2. Completed & Verified
- **Pre-v0.8 Fixes Applied (uncommitted on top of `5eb7aa9`):**
  - Freed `target/debug` (~9.3 GB cache) — `C:` now has **`12.84 GB` free** after release rebuild.
  - Fixed `.top-toolbar` overlap at `1280×720` in `src/styles/workbench.css` (changed `.top-toolbar` to `flex-wrap: wrap`, removed `min-inline-size: 0` from desktop `.toolbar-group`, kept `@media (max-width: 1199px)` wrapping safe).
  - Updated Persian batch-export summary in `src/components/ExportModal.tsx:123` (`نسخه با واترمارک اختصاصی (${res.path})`) to match English copy and E2E assertion.
  - Deleted unreferenced `public/assets/aistudio/image_70ff6f28.png` (and empty parent folders).
  - `Cargo.lock` carries the 2-line workspace version sync (`0.1.0 → 0.7.0` for `farsi-draft` and `farsi-draft-core`) missed in `5eb7aa9`.
- **Verified Passing on Windows (2026-12-25):**
  - `cargo test --workspace --quiet` → **`70 passed; 0 failed`** (`60` `farsi-draft-core` + `10` `src-tauri` on `5eb7aa9`; zero Rust source changes since).
  - `audit-ui.mjs` → **`Audit PASSED | Files: 45 | P0: 0 | P1: 0 | P2: 0`**.
  - `npx --yes tsx --test tests/*.test.ts` → **`26 passed; 0 failed`** (`12` suites).
  - `pnpm build` (`tsc && vite build`) → **`0` errors, `0` chunk warnings** (`index-*.js` `262.30 kB`, `index-*.css` `102.88 kB`, `SettingsModal` `47.77 kB` lazy).
  - `pnpm test:e2e --reporter=line` → **`16 passed (26.4s)`** (`0` failed; all WCAG 2.2 AA Axe checks green).
  - `pnpm tauri build --no-bundle` → **PASS** (`1m 48s`); rebuilt `target/release/farsi-draft.exe` (`51.16 MB`, `2026-12-25 01:04:02 AM`).

## 3. Key Files & Symbols
- **Modified / Deleted (uncommitted):** `src/styles/workbench.css`, `src/components/ExportModal.tsx`, `Cargo.lock`, `D public/assets/aistudio/image_70ff6f28.png`, `HANDOFF.md`.
- **Rust Core (`crates/farsi-draft-core/`):** `src/{fonts,model,settings,diff,persian,smart_type,pagination,analytics,storage}.rs`, `src/codecs/{pdf_typst,fdx,fountain,docx,markdown}.rs`, `templates/script.typ`.
- **Tauri Shell (`src-tauri/`):** `src/{templates,commands,lib}.rs`, `tauri.conf.json`, `capabilities/default.json`.
- **Interactive Tutorial (`5eb7aa9`):** `src/tutorial/{tutorialSteps,tutorialGeometry}.ts`, `src/components/InteractiveTutorial.tsx`, `tests/tutorial.test.ts`.
- **Frontend & Tests:** `src/{App.tsx,hooks/useProjectSession.ts,i18n/messages.ts,ipc/,editor/,components/,styles/}`, `docs/audit-and-roadmap.md`, `tests/*.test.ts`, `e2e/farsi-draft.spec.ts`.

## 4. Open Issues / Blockers
None (all Pre-v0.8 blockers cleared; ready to commit and start v0.8).

## 5. Run / Test Commands
Prepend Cargo bin in fresh PowerShell sessions: `$env:Path = "$env:USERPROFILE\.cargo\bin;$env:Path"`
- Rust workspace tests: `cargo test --workspace --quiet` *(note: recreates `target/debug` ~9.3 GB)*
- Frontend unit tests: `npx --yes tsx --test tests/*.test.ts`
- Bilingual UI audit: `node "C:/Users/keyva/.gemini/config/skills/building-bilingual-ui/scripts/audit-ui.mjs" src --tokens src/styles/tokens.dtcg.json`
- Frontend build: `pnpm build`
- E2E + Axe suite: `pnpm test:e2e`
- Rebuild release binary: `pnpm tauri build --no-bundle`
- Launch release binary: `.\target\release\farsi-draft.exe`

## 6. Immediate Next Step
Commit the Pre-v0.8 fixes (`workbench.css`, `ExportModal.tsx`, `Cargo.lock`, deleted `image_70ff6f28.png`, `HANDOFF.md`) and start **v0.8**: core GitHub Actions CI, Typst pagination parity (let Typst own PDF breaks + `ttf-parser` metrics), tiered FDX/DOCX round-trip + zip-bomb guards, and rolling crash recovery for unsaved in-memory projects.
