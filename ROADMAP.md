# Actus VS Code Extension (`vscode-actus`) — Roadmap

> Single source of truth for planned and completed work on the Actus VS Code extension.
> Each completed item is checked off (`[x]`) with a short note so we never lose track or redo finished work.

## Engineering & Quality Rules

- **Workspace boundary:** All changes live in `vscode-actus`. The `actus` compiler repository is strictly **read-only** and serves as the source of truth for syntax, CLI, LSP, and release contracts.
- **Modularity & cleanliness:** Keep modules small, single-responsibility, and strictly typed (`tsc --noEmit`). No dead code, no committed build artifacts (`out/`, `*.vsix`).
- **Verification before done:** Every phase must pass typecheck, lint/format, build, and automated unit tests (and CI workflows once enabled).
- **Conventional Commits:** `feat(...)`, `fix(...)`, `ci(...)`, `docs(...)`, `refactor(...)`, `test(...)`, `chore(...)`.

---

## Phase 0 — Baseline, Git Cleanup & Audit

- [x] Verify `feat/phase-17-workspace-integration` (9 commits ahead of `main`): clean working tree, `npm run check` passes, `npm test` passes (15/15).
- [x] Fast-forward merge `feat/phase-17-workspace-integration` into `main` (`c7f12aa..4a0dc54`).
- [x] Audit `actus` compiler capabilities (read-only): lexer tokens (`src/lexer/token.rs`), CLI commands (`src/cli/dispatch.rs`), LSP contract & custom endpoints (`actus/memoryGraph`, `actus/semanticModel`, `actus/run`), and release archives (`scripts/install.sh`, `scripts/install.ps1`).
- [x] Create `ROADMAP.md` to track all phases and completed milestones.

---

## Phase 1 — Project Hygiene & GitHub Workflows (CI/CD)

- [x] Clean up repository hygiene (`.vscodeignore` trimmed to ship only bundled `out/extension.js` + CSS + metadata, `.editorconfig` added, strict `tsconfig.json` unused/return checks enabled, `package.json` `hygiene`/`verify`/`package` scripts).
- [x] Add automated hygiene guard (`scripts/check-hygiene.cjs` enforcing 600 code-line module limit, JSON validity, and trailing-whitespace checks).
- [x] Add `.github/workflows/ci.yml`:
  - Runs on `push` to `main` and all `pull_request`s.
  - Matrix across `ubuntu-latest`, `macos-latest`, `windows-latest`.
  - Enforces: `npm ci`, `npm run verify` (`hygiene` + `check` + `build` + `test`), and VSIX packaging + content verification (`npx vsce ls`).
- [x] Add `.github/workflows/release.yml`:
  - Triggered on version tags (`v*`).
  - Validates tag matches `package.json` version, runs full checks, builds `.vsix`, attaches `.vsix` + `SHA256SUMS` to GitHub Release, and supports optional VS Code Marketplace publishing via `VSCE_PAT`.

---

## Phase 2 — Automatic Actus Toolchain Installer & Manager

- [x] Implement compiler discovery chain:
  1. Explicit `actus.lsp.path` setting (if user customized it)
  2. Workspace local debug build (developer workflow)
  3. System `PATH` (`actus` / `actus.exe`)
  4. Standard Actus home (`~/.actus/current/bin/actus` or `%LOCALAPPDATA%\Actus\current\bin\actus.exe`)
  5. Extension-managed toolchain in `context.globalStorageUri`
- [x] Implement automatic Actus toolchain installer (compatible with official `https://actus-lang.org/install.sh` & `https://actus-lang.org/install.ps1` layout and `https://github.com/actus-lang/actus` releases):
  - Resolve latest release tag from `/releases/latest` (or pinned version from settings).
  - Map platform/arch to official archives:
    - Linux x86-64: `actus-<ver>-x86_64-unknown-linux-gnu.tar.xz`
    - macOS arm64: `actus-<ver>-aarch64-apple-darwin.tar.xz`
    - Windows x86-64: `actus-<ver>-x86_64-pc-windows-msvc.zip`
  - Download `SHA256SUMS` and verify archive SHA-256 checksum before extraction.
  - Atomic staging (`toolchains/<name>` + `current` link) + smoke check (`actus --version`) before activating installed toolchain, matching the official `actus-lang.org` installer layout so CLI and VS Code share the same toolchain cleanly.
  - Show VS Code progress notification with cancellation support (plus fallback manual instructions for `actus-lang.org/install.sh` and `actus-lang.org/install.ps1`).
- [x] Inject managed toolchain `bin` directory into VS Code integrated terminals via `context.environmentVariableCollection`.
- [x] Add settings & commands:
  - `actus.toolchain.autoDownload` (`auto` | `prompt` | `off`)
  - `actus.toolchain.version` (`latest` or explicit semver)
  - `actus.toolchain.addToTerminalPath` (`boolean`)
  - `Actus: Install / Update Toolchain`
  - `Actus: Check Toolchain Version`
  - Non-intrusive update notification when a newer Actus release is available.
- [x] Unit tests for platform mapping, `SHA256SUMS` parsing/verification, discovery precedence, and atomic staging/rollback logic.

---

## Phase 3 — Language Syntax, Grammar, Semantic Styling & Snippets

- [x] Synchronize `syntaxes/actus.tmLanguage.json` with `actus/src/lexer/token.rs`:
  - Keywords: add `else`, `for`, `repeat`, `in`, `const`, `ref`, `serialize`, `true`, `false`.
  - Comments: add `#` line comments alongside existing comment/docstring rules.
  - Literals: float literals, hex/binary/octal, and numeric type suffixes (`u1`..`u128`, `i1`..`i128`, `f32`, `f64`).
  - Operators: `::`, `..`, `?`, wrapping/saturating arithmetic (`+%`, `-%`, `*%`, `+|`, `-|`, `*|` and compound assignment forms).
  - Intrinsics & types: `append`, `copy`, `print`, `println`, `Arena`, `Map`.
- [x] Update `language-configuration.json` (`#` line comment toggling, bracket/quote auto-closing, `"""` docstring handling, indentation & `# region` folding rules).
- [x] Add semantic token color defaults (`configurationDefaults`) for Actus LSP semantic token types:
  - `ownership-erg`, `ownership-abs`, `ownership-dat`, `ownership-ins`
  - `pack-keyword`, `pack-name`, `pack-field`, `intrinsic`, and modifier `inactive-target`.
- [x] Create `snippets/actus.json` with idiomatic ergative Actus snippets (`verb`, `test`, `struct`, `enum`, `pack`, `case`, `caseres`, `caseopt`, `doc`).
- [x] Add grammar, language-configuration, and snippet regression tests (`test/syntax/grammar.test.js`).

---

## Phase 4 — LSP Contract Sync, `actus explain` & `actus fix`

- [x] Sync `src/protocolContract.ts` and LSP client with `actus/src/lsp/protocol/session.rs`:
  - Advertise `'memoryGraph'` capability alongside existing capabilities.
  - Full support for LSP formatting, quick fixes, semantic tokens, semantic model, and `actus/run`.
- [x] Format-on-save support via LSP `documentFormattingProvider` / `documentRangeFormattingProvider` and `actus fmt`.
- [x] **`actus explain` integration:**
  - Command `Actus: Explain Diagnostic` (`actus.explainDiagnostic`) — resolves diagnostic code at cursor or prompts for `E####`.
  - Code Action (`Explain Actus E####`) on diagnostics with `E####` codes opening `actus explain E#### --format json` (with plain-text fallback) in a VS Code Markdown Preview panel.
- [x] **`actus fix` integration:**
  - Command `Actus: Apply Safe Fixes` (`actus.fix`) integrated into Command Palette and the Actus Command Workspace panel.

---

## Phase 5 — Ownership Chain Graph (Bottom Panel, GitLens Style)

- [x] Contribute a dedicated bottom panel container/view (`viewsContainers.panel` → **Actus Ownership**, alongside Terminal / Problems / Output) + command `Actus: Show Ownership Chain Graph`.
- [x] Query `actus/memoryGraph` (and `actus/semanticModel`) from the active `.act` document via the LSP client, handling `available` / `partial` / `invalid` / `unavailable` states cleanly.
- [x] Build a modern **GitLens-inspired Webview UI** (`src/ownership/ownershipGraphView.ts` + `src/ownership/ownershipPanel.ts`):
  - **Visual Ownership Graph + Transition Table:** SVG lane graph on the left showing each binding's lifecycle (`erg` created → `abs` view → `ins` loan → `dat` move → `drop` cleanup) paired with clean metadata rows (role badge, variable/verb summary, detail, state pill, line/column).
  - **Distinct color-coded role badges:** `erg` (`#4ADE80`), `abs` (`#60A5FA`), `ins` (`#FACC15`), `dat` (`#F472B6`), `drop` (`#94A3B8`) matching the Actus website palette and VS Code themes.
  - **Live editor cursor sync:** Placing the cursor on a binding highlights/focuses its full ownership chain in real time.
  - **Click-to-navigate:** Clicking any row jumps to and highlights the exact span in the editor.
  - **Toolbar controls:** Search by variable/verb/state, filter chips by role (`All`/`erg`/`abs`/`ins`/`dat`/`drop`), `Focus Cursor` toggle, `Refresh` button.
- [x] Unit tests for graph data transformation, chain ordering, cursor hit-testing, filtering, and unavailable-state handling (`test/ownership/ownershipGraphModel.test.js`).

---

## Phase 6 — CLI Surface, Task Provider & Problem Matcher

- [x] Expand CLI command registry to cover new Actus commands: `conformance`, `publish`, `version` (alongside `new`/`init`, `check`, `build`, `run`, `test`, `fix`, `fmt`, `fmt-check`, `watch`, `lock`), with matching Command Workspace icons.
- [x] Implement VS Code **Task Provider** (`src/tasks/actusTaskProvider.ts`, `type: "actus"`) for `tasks.json` (`check`, `build`, `run`, `test`, `fix`, `fmt`, `conformance`, `lock`, plus `--strict`, `--format`, and extra `args`).
- [x] Contribute `$actus` **Problem Matcher** in `package.json` so compiler diagnostics from terminal tasks appear in the VS Code Problems panel with clickable file/line/column links (`test/tasks/taskDefinitions.test.js`).

---

## Phase 7 — Native Test Explorer (`meta test`)

- [x] Implement VS Code **Testing API** (`src/testing/actusTestController.ts` + `src/testing/testDiscovery.ts`) for Actus `meta test` verbs:
  - Automatically discover `meta test` verbs across workspace `.act` files (ignoring docstrings/comments, supporting stacked `meta effect`/`meta capability` attributes) with live file-watcher and editor sync.
  - Run individual tests (`actus test --file <file> <name> --exact`), file suites, or full workspace suite directly from Test Explorer or editor gutter play buttons.
  - Parse `actus test` output (stripping ANSI codes, extracting duration & failure details) to display pass/fail/duration status and rich failure diagnostics.

---

## Phase 8 — Modern UI/UX Polish & Developer Extras

- [x] Interactive **Status Bar** (`src/ui/statusBar.ts` + `src/ui/statusBarModel.ts`) showing Actus toolchain version, LSP health, active `target` / `profile`, with one-click Quick Pick menu (`Actus: Quick Actions`) to switch profile/target, open Ownership Graph, check toolchain, copy MCP config, or restart LSP.
- [x] Upgrade Activity Bar **Actus Commands** workspace panel with all newly added commands (`fix`, `conformance`, `publish`, `version`).
- [x] Interactive **New Project Wizard** (`src/commands/projectWizard.ts`, `Actus: Create New Project...` — project name validation, `--runtime std|core`, parent folder picker, open in current/new window).
- [x] `Actus.toml` JSON Schema (`schemas/actus-manifest.schema.json`) contributed in `package.json` and validated by `scripts/check-hygiene.cjs`.
- [x] `actus mcp` helper command (`Actus: Copy MCP Server Config`) generating a ready-to-paste MCP server JSON snippet pointing to the resolved `actus` binary.

---

## Phase 9 — Final Verification, Documentation & Release Polish

- [ ] Comprehensive unit & integration test suite covering all new modules.
- [ ] Update `README.md` (feature showcase, screenshots/GIFs of Ownership Graph & auto-installer, configuration reference) and create `CHANGELOG.md`.
- [ ] Verify clean `.vsix` packaging (`npm run package`) and fresh-install smoke test on a clean VS Code profile.
- [ ] Bump version and cut release via GitHub Actions.

---

## Completed Work Log

| Date | Phase | Summary | Commit / Ref |
| --- | --- | --- | --- |
| 2026-12-03 | Phase 0 | Verified & fast-forward merged `feat/phase-17-workspace-integration` into `main` (15/15 tests passing); audited `actus` compiler; created `ROADMAP.md`. | `4a0dc54` + `ROADMAP.md` |
| 2026-12-03 | Phase 1 | Hardened `.vscodeignore` (VSIX down to 9 exact files), added `.editorconfig`, strict `tsconfig.json` flags, `scripts/check-hygiene.cjs`, and `.github/workflows/ci.yml` + `release.yml`. | `f198783` |
| 2026-12-03 | Phase 2 | Implemented automatic Actus toolchain installer (`src/toolchain/`), SHA-256 verification, atomic `current` activation, terminal PATH injection, settings/commands, and 11 new unit tests (26/26 passing). | `2ad88f8` |
| 2026-12-03 | Phase 3 | Synchronized TextMate grammar & `language-configuration.json` with Actus lexer, added distinct website role colors & semantic token types, created `snippets/actus.json`, and added syntax regression tests (31/31 passing). | `6b665d8` |
| 2026-12-03 | Phase 4 | Advertised `memoryGraph` in LSP contract, added `actus explain` Markdown Preview viewer + QuickFix CodeAction, added `actus fix` command, and added 3 new diagnostic tests (34/34 passing). | `0b63539` |
| 2026-12-03 | Phase 5 | Built Actus Ownership Chain Graph bottom panel (`src/ownership/`) powered by `actus/memoryGraph` & `actus/semanticModel` with source fallback, collapsible verbs, compact circular-arc badge connectors, and live hover/cursor highlighting (38/38 passing). | `aba4ffb` |
| 2026-12-03 | Phase 6 | Expanded CLI commands (`conformance`, `publish`, `version`), added VS Code `actus` Task Provider (`src/tasks/`), contributed `$actus` Problem Matcher, and added task/matcher unit tests (40/40 passing). | `feed9b4` |
| 2026-12-03 | Phase 7 | Implemented Native VS Code Test Explorer (`src/testing/`) for Actus `meta test` verbs with gutter play buttons, ANSI-colored Test Results, stale compiler path fallback, and 4 new tests (44/44 passing). | `05ec6c2` |
| 2026-12-03 | Phase 8 | Added interactive Status Bar & Quick Actions menu (`src/ui/statusBar.ts`), New Project Wizard + `actus mcp` config helper (`src/commands/projectWizard.ts`), `Actus.toml` JSON Schema (`schemas/`), and 4 new tests (48/48 passing). | `feat/phase-8-status-wizard-schema` |
