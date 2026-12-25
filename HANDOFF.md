# Handoff — Farsi Draft (`فارسی‌درفت`) — v0.7.0
*Updated: 2026-12-25 03:37*

## 1. Current Goal
Build **Farsi Draft (`فارسی‌درفت`) v0.7.0**, a bilingual (`fa` RTL default / `en` LTR) screenwriting (`فیلمنامه`) and stage-playwriting (`نمایشنامه`) desktop app in Rust (`Tauri v2`) + ProseMirror/TipTap + React 19 + embedded Typst PDF. **Pre-v0.8 baseline is committed (`45a579d` on `main`)** and the **23-term Persian UI terminology overhaul** is applied and verified green in the working tree.

## 2. Completed & Verified
- **Pre-v0.8 Committed (`45a579d` on `main`, ahead of `origin/main` by 1):**
  - `.top-toolbar` overlap fix (`src/styles/workbench.css`), Persian batch watermark summary fix (`src/components/ExportModal.tsx`), `Cargo.lock` `0.7.0` sync, deleted unused `public/assets/aistudio/image_70ff6f28.png`, updated `HANDOFF.md`.
  - Rebuilt `target/release/farsi-draft.exe` (`51.16 MB`, `2026-12-25 01:04:02 AM`); `target/debug` cleared (`C:` `12.84 GB` free).
- **23-Term Persian UI Terminology Overhaul (uncommitted on top of `45a579d`, 16 files):**
  - Replaced formal/unclear strings across `src/i18n/messages.ts`, `TopMenuBar.tsx`, `TopToolbar.tsx`, `StudioInspector.tsx`, `DialogueTunerDrawer.tsx`, `BreakdownReportModal.tsx`, `FormatAssistantModal.tsx`, `CommandPalette.tsx`, `StoryMapBar.tsx`, `SceneNavigator.tsx`, `ExportModal.tsx`, `SettingsModal.tsx`, `ScriptEditor.tsx`, `App.tsx`, `ipc/studioTools.ts`, `tutorial/tutorialSteps.ts`, `tests/studio-expansion.test.ts`, and `e2e/farsi-draft.spec.ts`.
  - Key standardized terms: `بازگشت / انجام مجدد`, `کپی / جای‌گذاری`, `وارد کردن`, `اصلاح نگارش فارسی`, `تاریخچه نسخه‌ها`, `ظاهر برنامه`, `پاراگراف`, `توضیح صحنه`, `انتقال صحنه`, `توضیح اجرایی`, `یادداشت خطی (در چاپ نمی‌آید)`, `تخته ساختار داستان`, `فهرست صحنه‌ها`, `پنل جزئیات`, `نقشه داستان`, `جست‌وجوی سریع`, `حالت ماشین‌تحریر`, `بازبینی دیالوگ‌های شخصیت`, `فهرست عوامل و لوازم صحنه`, `افزودن متن جایگزین`, `فشرده‌کردن / بازکردن فاصله خط`, `بازبینی خودکار ساختار`, `نام گوینده در حاشیه (سبک نمایشنامه)`. (`توضیح داخل پرانتز` kept unchanged.)
- **Verified Passing on Windows (2026-12-25):**
  - `cargo test --workspace --quiet` → **`70 passed; 0 failed`** (`60` `farsi-draft-core` + `10` `src-tauri` on `5eb7aa9`; zero Rust source changes since).
  - `audit-ui.mjs` → **`Audit PASSED | Files: 45 | P0: 0 | P1: 0 | P2: 0`**.
  - `npx --yes tsx --test tests/*.test.ts` → **`26 passed; 0 failed`** (`12` suites).
  - `pnpm build` (`tsc && vite build`) → **`0` errors, `0` chunk warnings** (`index-*.js` `262.86 kB`, `index-*.css` `103.09 kB`).
  - `pnpm test:e2e --reporter=line` → **`16 passed (30.9s)`** (`0` failed; WCAG 2.2 AA Axe checks green).

## 3. Key Files & Symbols
- **Modified (uncommitted):** `src/{App.tsx,i18n/messages.ts,ipc/studioTools.ts,editor/ScriptEditor.tsx,tutorial/tutorialSteps.ts}`, `src/components/{TopMenuBar,TopToolbar,StudioInspector,DialogueTunerDrawer,BreakdownReportModal,FormatAssistantModal,CommandPalette,StoryMapBar,SceneNavigator,ExportModal,SettingsModal}.tsx`, `tests/studio-expansion.test.ts`, `e2e/farsi-draft.spec.ts`, `HANDOFF.md`.
- **Rust Core (`crates/farsi-draft-core/`):** `src/{fonts,model,settings,diff,persian,smart_type,pagination,analytics,storage}.rs`, `src/codecs/{pdf_typst,fdx,fountain,docx,markdown}.rs`, `templates/script.typ`.
- **Tauri Shell (`src-tauri/`):** `src/{templates,commands,lib}.rs`, `tauri.conf.json`, `capabilities/default.json`.

## 4. Open Issues / Blockers
- **Stale Release Binary vs. Terminology Edits:** `target/release/farsi-draft.exe` (`51.16 MB`) reflects `45a579d` (does not yet include the uncommitted 23-term Persian copy updates). Rebuild with `pnpm tauri build --no-bundle` after committing.
- **Unpushed Commit:** `45a579d` is local on `main` (1 commit ahead of `origin/main`).

## 5. Run / Test Commands
Prepend Cargo bin in fresh PowerShell sessions: `$env:Path = "$env:USERPROFILE\.cargo\bin;$env:Path"`
- Rust workspace tests: `cargo test --workspace --quiet` *(note: recreates `target/debug` ~9.3 GB)*
- Frontend unit tests: `npx --yes tsx --test tests/*.test.ts`
- Bilingual UI audit: `node "C:/Users/keyva/.gemini/config/skills/building-bilingual-ui/scripts/audit-ui.mjs" src --tokens src/styles/tokens.dtcg.json`
- Frontend build: `pnpm build`
- E2E + Axe suite: `pnpm test:e2e`
- Rebuild release binary: `pnpm tauri build --no-bundle`

## 6. Immediate Next Step
Commit the 23-term Persian terminology pass (and optionally rebuild `target/release/farsi-draft.exe`), then start **v0.8** in a fresh chat with `@HANDOFF.md`: portable GitHub Actions CI + `tsx` devDependency, Typst pagination parity (let Typst own PDF breaks + `ttf-parser` metrics), tiered FDX/DOCX round-trip + zip-bomb guards, and rolling crash recovery for unsaved in-memory projects.
