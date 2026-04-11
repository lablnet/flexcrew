# Project Instructions for AgentBuild

This is the canonical memory and instruction file (similar to CLAUDE.md).

## About this project
- TypeScript CLI coding agent using LangChain JS + LangGraph JS.
- Interactive Terminal User Interface (TUI) rendered using React Ink + Yoga layout engine.
- Goal: feel like Claude Desktop / Grok Build inside the terminal.
- Supports OpenAI, Anthropic, Google Gemini, and Ollama model integrations.

## Coding guidelines
- Keep code clean, OOP, TypeScript type-safe.
- Prefer composition, React functional components, and modular abstractions.
- Always respect `.gitignore` in workspace tools.
- When editing files, prefer precise search-and-replace (`editFile`) or unified patch previews (`proposeEdit`).
- End deep imports or relative local imports with `.js` suffix to satisfy ESM NodeNext requirements.

## Architecture notes

```
src/
├── cli/           # Entry routing: main.ts, headless.ts, tui.ts
├── agent/         # CodingAgent LangGraph wrapper + hook manager
├── workspace/     # Project root, gitignore, file I/O helpers
├── context/       # Context window tracking and message history
├── config/        # ConfigManager / env loading
├── services/      # Runtime bridges (approval flow, Q&A handler)
├── tools/         # LangChain tools + registry.ts; adapters nested per domain
│   ├── search/adapters/   # ripgrep, filename search backends
│   └── web/adapters/      # DuckDuckGo etc.
├── commands/      # Slash command registry, one file per command
├── prompts/       # System and planning prompt templates
├── types/         # Shared TypeScript type definitions
├── ui/            # Ink TUI: App.tsx, components/, hooks/, utils/
├── llm/           # Model factory
└── utils/         # Diff previews and token estimation
```

- Import types from `src/types/` (e.g. `../types/core.js`).
- Register tools in `src/tools/registry.ts`; domain tools live in subfolders.
- Filesystem tools are unified under `src/tools/filesystem/`.
- Use `text_search` (not the removed `grep` tool) for content search.
- Adapters live inside their tool folder (e.g. `tools/search/adapters/`), not at the src root.
- Sessions: `.agentbuild/sessions/`; LangGraph checkpoints: `.agentbuild/langgraph/`; edit snapshots: `.agentbuild/checkpoints/`; permissions: `.agentbuild/permissions.json`.
- Skills: markdown in `.agentbuild/skills/*/SKILL.md` (system prompt). Plugins: `.agentbuild/plugins/` or `--plugin-dir` (manifest + skills + optional JS tools). `/reload-plugins` hot-reloads without restart.
- Slash commands include `/compact`, `/resume`, `/init`, `/rewind`, `/permissions`.
- CLI: `-p/--print`, `-c/--continue`, `-r/--resume <name>`, `-n/--name`, `--output-format json`.

## Build and Execution
- Install dependencies: `pnpm install`
- Build project: `pnpm build`
- Run tests: `pnpm test`
- Run console: `pnpm start` or `node dist/index.js`