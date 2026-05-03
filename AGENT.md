# Project Instructions for FlexCrew

This is the canonical memory and instruction file (similar to CLAUDE.md).

## About this project
- TypeScript coding agent using LangChain JS + LangGraph JS.
- **Monorepo**: shared core, CLI (Ink TUI), and Electron desktop (React + Tailwind).
- Terminal UI: React Ink + Yoga. Desktop UI: Electron with session sidebar.
- Goal: feel like Claude Desktop / Grok Build in terminal and desktop.
- Supports OpenAI, Anthropic, Google Gemini, and Ollama model integrations.

## Coding guidelines
- Keep code clean, OOP, TypeScript type-safe.
- Prefer composition, React functional components, and modular abstractions.
- Always respect `.gitignore` in workspace tools.
- When editing files, prefer precise search-and-replace (`editFile`) or unified patch previews (`proposeEdit`).
- End deep imports or relative local imports with `.js` suffix to satisfy ESM NodeNext requirements.

## Architecture notes

```
packages/
├── core/          # @flexcrew/core — agent, tools, services, types (no React/Ink/Electron)
├── client/        # @flexcrew/client — shared React hooks (useAgentTurn, approval, etc.)
└── tui/           # @flexcrew/tui — Ink terminal UI components

apps/
├── cli/           # flexcrew — commander entry, headless, print, bin
└── desktop/       # @flexcrew/desktop — Electron main + React/Tailwind renderer
```

- Core internal imports stay relative (e.g. `../types/core.js`).
- Cross-package imports use `@flexcrew/core/...`, `@flexcrew/client/...`, `@flexcrew/tui/...`.
- Register tools in `packages/core/src/tools/registry.ts`; domain tools live in subfolders.
- Filesystem tools are unified under `src/tools/filesystem/`.
- Use `text_search` (not the removed `grep` tool) for content search.
- Adapters live inside their tool folder (e.g. `tools/search/adapters/`), not at the src root.
- Global store: `~/.flexcrew/` (override with `FLEXCREW_HOME`). Per-project runtime data: `~/.flexcrew/projects/<project-slug>/` (sessions, langgraph, checkpoints, permissions, global mcp.json, tasks, exports).
- Project-local: `<project>/.flexcrew/skills/`, `plugins/`, `hooks/`, `mcp.json` (skills in system prompt; local MCP merged with global, local wins on conflicts). `/reload-plugins` hot-reloads without restart.
- Slash commands include `/compact`, `/resume`, `/init`, `/rewind`, `/permissions`.
- CLI: `-p/--print`, `-c/--continue`, `-r/--resume <name>`, `-n/--name`, `--output-format json`.

## Build and Execution
- Install dependencies: `pnpm install` (from repo root)
- Build all packages: `pnpm build`
- Run tests: `pnpm test`
- CLI TUI: `pnpm start` or `pnpm --filter flexcrew start`
- Desktop dev: `pnpm dev:desktop`