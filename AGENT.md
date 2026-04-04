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
- `src/core/` = workspace logic, context window tracking, config loader, and CodingAgent LangGraph wrapper.
- `src/tools/` = LangChain tools, including pluggable local search and web adapters.
- `src/ui/` = React components for Ink status bar, console scrollpane history, input prompt, and shell confirmation overlay.
- `src/commands/` = slash command registry (/help, /context, /files, etc.).
- `src/utils/` = diff previews and token estimation.

## Build and Execution
- Install dependencies: `pnpm install`
- Build project: `pnpm build`
- Run console: `pnpm start` or `node dist/index.js`
