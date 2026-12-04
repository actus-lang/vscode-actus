# Actus Language Support for VS Code

Official VS Code extension for the [Actus](https://actus-lang.org) programming language — a systems language built on the ergative ownership model (`erg`, `abs`, `ins`, `dat`).

## Features

- **Automatic Toolchain Installer & Manager:** Automatically downloads and verifies the official Actus release archive (`SHA256SUMS` + atomic `current` activation) on Linux x86-64, macOS arm64, and Windows x86-64, compatible with `https://actus-lang.org/install.sh` and `install.ps1`. Automatically injects the toolchain `bin` directory into VS Code integrated terminals.
- **Ergative Syntax Highlighting & Snippets:** Full TextMate grammar and LSP Semantic Tokens with distinct role colors matching [actus-lang.org](https://actus-lang.org):
  - `erg` (owner): `#4ADE80`
  - `abs` (read-only view): `#60A5FA`
  - `ins` (exclusive call-scope loan): `#FACC15`
  - `dat` (ownership transfer): `#F472B6`
  - Includes `#` line comments, `"""` docstrings, wrapping/saturating operators (`+%`, `+|`, etc.), numeric suffixes, and idiomatic Actus snippets (`verb`, `test`, `struct`, `enum`, `pack`, `case`, `caseres`, `caseopt`, `doc`).
- **Actus Ownership Chain Graph (Bottom Panel):** Dedicated **Actus Ownership** panel alongside Terminal and Problems powered exclusively by the compiler-backed language server (`actus/memoryGraph` & `actus/semanticModel`). Features collapsible `verb` sections, circular-arc badge connectors, panel hover highlighting for binding connectors, cursor focus sync, role filters, and click-to-navigate.
- **Compiler-Backed LSP, `actus explain` & `actus fix`:** Diagnostics, hover, go-to-definition, completion, rename, document formatting (works with VS Code's `editor.formatOnSave`), `Actus: Apply Safe Fixes` (`actus fix`), and **Explain Actus `E####`** Quick Fix CodeAction opening `actus explain` in a side-by-side Markdown Preview.
- **Native VS Code Test Explorer (`meta test`):** Automatically discovers `meta test` verbs across workspace `.act` files with gutter Play buttons, single-test (`--file ... --exact`) or suite execution, and ANSI-colored Test Results output.
- **Tasks, Problem Matcher & CLI Workspace:** Built-in `type: "actus"` Task Provider (`Ctrl+Shift+B` / `Terminal → Run Task...`), `$actus` Problem Matcher populating the Problems panel, and the Activity Bar **Actus Commands** panel (`init`, `check`, `build`, `run`, `test`, `fix`, `fmt`, `fmt-check`, `watch`, `lock`, `conformance`, `publish`, `version`).
- **Interactive Status Bar, Project Wizard, `Actus.toml` Schema & MCP Helper:**
  - Status Bar item with the Actus logo showing compiler version, build profile, and target triple — click for **Actus Quick Actions**.
  - `Actus: Create New Project...` guided wizard (`std` / `core` runtime).
  - `Actus.toml` schema validation via `tomlValidation` (requires the **Even Better TOML** extension).
  - `Actus: Copy MCP Server Config` for `actus mcp` integration in AI editors.

## Quick Start

1. Install **Actus Language Support** in VS Code.
2. Open any `.act` file or Actus project — if `actus` is not installed yet, the extension automatically downloads and activates the latest verified release.
3. Prefer installing from your shell? Run:
   - **Linux / macOS:** `curl -fsSL https://actus-lang.org/install.sh | sh`
   - **Windows (PowerShell):** `irm https://actus-lang.org/install.ps1 | iex`

## Configuration

| Setting | Default | Description |
| --- | --- | --- |
| `actus.lsp.path` | `"actus"` | Path to the Actus compiler binary. Falls back automatically if a configured path is missing. |
| `actus.target` | `"host"` | Target triple forwarded to `actus lsp` for target filtering and inactive-code dimming. |
| `actus.profile` | `"debug"` | Build profile (`"debug"` or `"release"`) passed via `--profile` to `build`, `run`, and `test` commands, tasks, and the Test Explorer. |
| `actus.toolchain.autoDownload` | `"auto"` | Auto-install behavior when `actus` is missing (`"auto"`, `"prompt"`, `"off"`). |
| `actus.toolchain.version` | `"latest"` | Toolchain version to install (`"latest"` or an explicit semver like `"0.2.1"`). |
| `actus.toolchain.addToTerminalPath` | `true` | Prepend the resolved Actus `bin` directory to VS Code integrated terminals. |

## Development

```sh
npm install
npm run verify   # hygiene check + TypeScript strict check + production build + all unit tests
npm run package  # runs verify and builds the release .vsix archive
```

Press `F5` in VS Code to launch an Extension Development Host.
