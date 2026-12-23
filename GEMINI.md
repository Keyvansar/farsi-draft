---
description: "Farsi Draft (فارسی‌درفت) architecture invariants, Flash subagent routing, token hygiene, and bilingual UI/security rules."
---

# GEMINI.md — Farsi Draft (`فارسی‌درفت`)

> **Goal:** Desktop bilingual (`fa` RTL default / `en` LTR) screenwriting (`فیلمنامه`) & stage-playwriting (`نمایشنامه`) app in Rust (`Tauri v2`) + ProseMirror/TipTap + React 19 + TypeScript + embedded Typst PDF.
> **Single rule file:** Do **not** duplicate these rules in an `AGENTS.md` in this repo (Antigravity loads both cumulatively and doubles token cost).
> **Live state:** Read `HANDOFF.md` at session start. Update it at every phase boundary; do not dump session logs here.

## 1. Subagent Routing & Model Policy (CRITICAL)
Rule text alone is advisory; **enforce `model: flash` via `.agents/agents/` custom subagents.**
1. **Default delegation target:** Whenever calling `invoke_subagent`, pick `flash-explorer` (read-only scouting) or `flash-worker` (bounded edits, tests, builds, audits). Both hard-pin `model: flash` and `commandExecutionPolicy: sandbox`.
2. **Never spawn `self` while the main agent runs on `Pro`:** `self` inherits `Pro` and burns quota on routine reads/tests.
3. **Keep `Pro` strictly for high-leverage reasoning:**
   - Architecture locks (`LayoutPreset` geometry, ProseMirror schema & `Tab`/`Enter` state machine, `.fdrst` schema, Tauri capabilities)
   - Subtle correctness bugs (keep-with-next pagination & `(ادامه دارد)` splits, Auto-ZWNJ single-`Backspace` revert, BiDi/RTL cursor & IME, OpenXML `<w:bidi/>`/`<w:rtl/>`)
   - Security review & final architecture review
   - **2-strike escalation:** If `flash-worker` fails the same compile/test fix twice, stop retrying on Flash and escalate the minimal failing snippet to `Pro`.
4. **Concurrency & workspace isolation:** Cap parallel subagents at **2-3** with strictly non-overlapping file ownership (`inherit` for read-only/disjoint sequential work; `branch` Git worktree for parallel code edits).

## 2. Token Hygiene & Anti-Compaction-Loop Protocol
1. **Protect the main context window:** Never read `Cargo.lock`, `pnpm-lock.yaml`, `target/`, `node_modules/`, raw font binaries, or exported `.pdf`/`.docx`/`.fdx` blobs in full. Delegate multi-file inspection to `flash-explorer` and require a structured summary (`<= 30 lines`, `path:line` refs only).
2. **Check disk before re-reading (prevent compaction amnesia):** After compaction or `/compact`, read `HANDOFF.md` and check existing files/test outputs before re-ingesting source files. Never re-read the same file twice in a row unless it changed.
3. **Checkpoint to disk:** Write intermediate plans, findings, and phase status to `HANDOFF.md` (or `docs/`) every ~10-15 tool calls or after each completed module.
4. **Compact / reset proactively:** Suggest `/compact Keep <active constraints & exact findings>` near ~60% context fill; start a fresh conversation between major phases (`0 -> 1 -> 2 -> 3 -> 4 -> 5`).
5. **Filter noisy command output:** Prefer targeted commands (`cargo test -p farsi-draft-core <name>`). Truncate passing logs; return only compiler errors, failing assertions, and summary counts.
6. **Communication style (Caveman Lite):** Direct, concise, high-signal prose. Zero filler intros or apologies. Keep paths, code, CLI commands, compiler errors, and Unicode codepoints (`U+200C`, `U+06CC`, `U+06A9`) 100% exact.

## 3. Environment & Verification Commands (Windows)
- **Shell:** PowerShell. Use `Select-String` (not `rg`, if absent). Node `v24.16`, `pnpm`, WebView2 `159.0` present; Phase 0 installs `rustc`/`cargo` (`stable-x86_64-pc-windows-msvc`) + VS 2022 Build Tools (`VC.Tools.x86.x64`, Windows 11 SDK).
- **Commands:**
  - Rust core tests: `cargo test -p farsi-draft-core` (workspace: `cargo test --workspace`)
  - Bilingual UI audit *(mandatory after any `src/` edit)*:
    `node "C:/Users/keyva/.gemini/config/skills/building-bilingual-ui/scripts/audit-ui.mjs" src --tokens src/styles/tokens.dtcg.json`
  - Frontend build: `pnpm build`
  - Native desktop build: `cargo build --manifest-path src-tauri/Cargo.toml`
  - E2E + a11y: `pnpm test:e2e`
- **Dev ports:** Vite fixed port `1420` (`VITE_` / `TAURI_` env prefix only).

## 4. Architecture & Repo Map
- `crates/farsi-draft-core/` — Pure Rust core (ZERO GUI/Tauri deps; all logic tested via `cargo test`).
  - `src/{model,persian,smart_type,pagination,analytics,storage}.rs`
  - `src/codecs/{pdf_typst,fdx,fountain,docx,markdown}.rs`
- `src-tauri/` — Thin Tauri v2 shell (`commands.rs`, `lib.rs`, `Mutex<ProjectSession>`).
- `src/` — React 19 + TS + TipTap/ProseMirror + DTCG OKLCH UI (`styles/tokens.{dtcg.json,css}`, `editor/ScriptEditor.tsx`, `components/`).
- `assets/fonts/` — Offline OFL fonts (`Vazirmatn`, `Parastoo`/`Sahel`, `IBM Plex Sans`).
- `docs/` — `implementation_plan.md`, `ui-spec.md`.

## 5. Domain Invariants (Non-Negotiable)
1. **Shared `LayoutPreset` geometry:** Live WYSIWYG pagination and embedded Typst PDF templates consume one canonical geometry spec (paper size, margins, indents, line heights, keep-with-next thresholds, `(ادامه دارد)` / `(ادامه)` splits).
2. **Space-boundary Auto-ZWNJ (`U+200C`):** Trigger strictly on space boundaries with an exception lexicon (`می`, `بهترین`, `کهتر`, etc.) and return a transient revert marker so a single `Backspace` reverts only the inserted ZWNJ. Never corrupt Arabic/Persian normalization (`ي/ى` -> `ی`, `ك` -> `ک`, `"..."` -> `«...»`).
3. **Dual-metric Persian timing:** Never use Hollywood `1 page = 1 minute`. Use `~130` dialogue wpm + `~180` action wpm + `3s` scene establishment, alongside formatted A4 page eighths.
4. **Native RTL `.docx` (ECMA-376):** Build directly with `zip` + `quick-xml`, emitting `<w:bidi/>`, `<w:rtl/>`, `<w:rFonts w:cs="..."/>`, and 2-column RTL borderless tables for Dual Dialogue.
5. **Typst version pinning:** Keep `typst`, `typst-pdf`, and `typst-as-lib` (or `typst-bake`) locked to matching compatible releases. Escape untrusted user text & watermarks before generating `.typ` markup (prevent `#`/`[`/`\`/`@` markup injection).
6. **Offline-first & minimal-code (Ponytail):** Zero runtime network/font CDN calls. Reuse stdlib, existing Rust/TS modules, and installed deps before adding crates or packages.

## 6. UI, RTL & Security Guardrails
- Write `docs/ui-spec.md` and `src/styles/tokens.dtcg.json` before UI components.
- Use CSS logical properties exclusively (`ms-*`, `ps-*`, `inset-inline-*`, `border-inline-*`).
- `:lang(fa)` guards: `letter-spacing: 0`, `line-height: 1.8`, solid OKLCH text colors, `tabular-nums`, zero Arabic `ي`/`ك` leaks.
- **Zero-lag typing:** Never animate keystrokes, caret transitions, SmartType key selection, or repetitive navigation. Respect `prefers-reduced-motion: reduce`.
- Handle all 5 UI states (`Ideal`, `Empty`, `Loading`, `Partial`, `Error`).
- **Security:** Parameterize all `rusqlite` queries; guard `.fdx` XML parsing against XXE/entity expansion and `.docx` imports against zip-slip/path traversal; keep Tauri v2 capabilities least-privilege with strict CSP; expose no arbitrary shell execution.

## 7. Workflow & Skill Triggers
- **Explore -> Plan -> Execute:** For any change touching 2+ modules, schema, or deps, present a short plan and wait for approval.
- **Skill discipline (load on demand only):**
  - `building-bilingual-ui` -> Phase 1 spec/tokens & every UI audit
  - `grilling` / `tdd` -> spec ambiguity interviews & `farsi-draft-core` TDD loops
  - `emilkowalski/skills` -> Phase 4 popover/Beat Board motion tuning
  - `unslop` / `improve-codebase-architecture` / `security-audit` -> Phase 5 polish, deepening, and sandboxed audit