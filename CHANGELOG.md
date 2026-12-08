# Changelog

All notable changes to the **Actus Language Support** VS Code extension are documented in this file.

## [Unreleased]

### Added
- **Packages view:** a new view under **Actus Commands** searches the package catalog (`search.json` of https://packages.actus-lang.org, read once per session, with a refresh button). A package matches when every word occurs in its name or description; name matches rank first, as in `actus search`. The sidebar list shows name, newest version and description; selecting a package opens its details in an editor tab (one tab per package) with the description (plain text), versions, runtime, effects, a Repository button and the README of the newest version, read from its archive (capped at 256 KiB) and rendered as a page: headings, paragraphs, code blocks, lists, quotes, rules, bold, italic, inline code and links. Raw HTML stays literal text, images show their alt text, and a link opens only when it is https. Add to project is disabled, with a reason, when the open project is that package. **Add to project** asks for confirmation naming the package, version and effects, then runs `actus add <owner>/<name>` with the compiler the extension uses; packages the open project's `Actus.toml` already depends on are marked "added".
- **Actus MCP server in VS Code:** the extension registers `actus mcp` with VS Code's MCP server list (VS Code 1.101 or later), one server per workspace folder, started in that folder with the compiler the extension uses. An agent in VS Code can use the compiler without a hand-written `mcp.json`.

### Changed
- **Publish tile:** now reads "Publish to the registry". It asks for `<owner>/<name>` (prefilled from `Actus.toml`: the owner is the account of `repository = "https://github.com/<account>/..."`, the name is `[package] name`) and runs `actus publish --package <owner>/<name>`. Needs Actus 0.6.0 or later.
- **Actus: Copy MCP Server Config** now copies `"args": ["mcp", "--root", "${workspaceFolder}"]`, so the server reads the open project in VS Code and Cursor, which expand the variable. Needs Actus 0.6.1 or later.

## [0.2.0] — 2026-12-03

### Added
- **Automatic Actus Toolchain Installer & Manager:** Auto-downloads official GitHub Release archives (`Linux x86-64`, `macOS arm64`, `Windows x86-64`) with `SHA256SUMS` verification, atomic `current` activation compatible with `actus-lang.org/install.sh` & `install.ps1`, VS Code integrated terminal `PATH` injection, and `Actus: Install / Update Toolchain` / `Actus: Check Toolchain Version` commands.
- **Actus Ownership Chain Graph (Bottom Panel):** Dedicated **Actus Ownership** panel powered by `actus/memoryGraph` & `actus/semanticModel` with multi-file source fallback, collapsible `verb` sections, circular-arc connectors directly into role badges, live source-role hover highlighting, cursor focus sync, role filters, and click-to-navigate.
- **Native VS Code Test Explorer (`meta test`):** Workspace-wide `meta test` discovery, gutter Play buttons, targeted `--file`/`--exact` runs, and ANSI-colored Test Results output.
- **`actus explain` & `actus fix` Integration:** `Explain Actus E####` Quick Fix CodeAction & `Actus: Explain Diagnostic` command opening side-by-side Markdown Preview, plus `Actus: Apply Safe Fixes` (`actus fix`).
- **Task Provider & `$actus` Problem Matcher:** Built-in `type: "actus"` tasks (`check`, `build`, `run`, `test`, `fix`, `fmt`, `conformance`, `lock`) with clickable terminal error parsing.
- **Interactive Status Bar & Developer Extras:** Status Bar item with custom Actus logo icon font (`$(actus-logo)`), `Actus Quick Actions` menu, `Actus: Create New Project...` wizard, `Actus: Copy MCP Server Config` helper, and `Actus.toml` JSON Schema.
- **Expanded CLI Surface & Snippets:** Added `conformance`, `publish`, `version` commands, idiomatic Actus snippets (`snippets/actus.json`), and GitHub Actions CI & Release workflows.

### Changed
- Synchronized `syntaxes/actus.tmLanguage.json` and `language-configuration.json` with the Actus lexer (`#` comments, `else`/`for`/`repeat`/`in`/`const`/`ref`/`serialize`/`true`/`false`, intrinsics, numeric suffixes, wrapping/saturating operators).
- Contributed distinct role colors (`erg` `#4ADE80`, `abs` `#60A5FA`, `ins` `#FACC15`, `dat` `#F472B6`) and custom `semanticTokenTypes` / `semanticTokenScopes`.
- Added automatic stale-path fallback when `actus.lsp.path` points to a missing binary.

## [0.1.0]

- Initial release with `.act` language registration, TextMate grammar, Activity Bar command panel, LSP client, and language server status view.
