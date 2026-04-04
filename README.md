# AgentBuild (TS Port)

A powerful, **model-agnostic** terminal coding agent built with **LangChain JS + LangGraph JS** and rendered using **Ink + Yoga** (React for TUI).

Inspired by Claude Code (CLI + Desktop) and Grok Build. Designed to feel like a "desktop experience" inside your terminal while supporting **every chat model** in the LangChain ecosystem.

## Features

- **Ink TUI Dashboard**: Modern full-screen interactive Terminal User Interface (TUI) powered by React Ink and Yoga, supporting alternate screen buffers, key shortcuts, and responsive layouts.
- **Universal Model Support**: Use `openai:gpt-4o`, `anthropic:claude-3-5-sonnet`, `google_genai:gemini-1.5-pro`, `ollama:...`, or any LangChain provider.
- **Two Search Systems**:
  - **Local code search** (multiple adapters: ripgrep, filename, symbol, glob)
  - **Web search** (DuckDuckGo free HTML scraper)
- **Rich Tooling** (OOP + pluggable):
  - Precise `edit_file`, `propose_edit` + diff preview, `write_file`
  - Full filesystem: mkdir, delete, move, info
  - Git: status, diff, log, add, commit
  - Shell execution (with approval UX prompt)
  - Project memory (AGENT.md, CLAUDE.md, etc.)
- **Context Awareness**: Live token usage display, attached files, auto-compaction hooks.
- **Great CLI UX**:
  - Prompt with multiline input, history, shortcuts
  - @file.ts mentions to load context
  - Slash commands (`/context`, `/files`, `/load`, `/summary`, `/clear` ...)
  - Extensible command system (Command pattern)
- **Reusable Architecture**: Clean separation of `Workspace`, `ContextManager`, `CodingAgent`, `Command`, tools, and UI.

## Quick Start

### 1. Install

```bash
# Clone the repository and install dependencies
pnpm install

# Build the TypeScript project
pnpm build
```

### 2. Configure a model

Create `.env` (see `.env.example`):

```bash
AGENTBUILD_MODEL=anthropic:claude-3-5-sonnet-20241022
ANTHROPIC_API_KEY=sk-ant-...
```

Or pass on the command line:

```bash
node dist/index.js --model openai:gpt-4o
```

### 3. Configure environment

```bash
cp .env.example .env
# Edit .env — at minimum set your model
```

**Remote** (needs key):

```env
AGENTBUILD_MODEL=anthropic:claude-3-5-sonnet-20241022
ANTHROPIC_API_KEY=sk-ant-...
```

**Local Ollama** (no key, great for Apple Silicon / MLX models):

```env
AGENTBUILD_MODEL=ollama:llama3
```

Requirements:
- `ollama serve` running
- `ollama pull your-model`
- `@langchain/ollama` package installed (included in dependencies)

Web search is enabled by default using DuckDuckGo (free, no key required).

### 4. Run

```bash
pnpm start
# or directly with Node
node dist/index.js
```

Inside you can use both local tools and web search:

```
› list the files in this project
› @README.md what does this project do?
› web_search current version of langgraph
› latest news about xAI grok
```

Type `/exit`, `exit`, or Ctrl+D to quit.

## Slash Commands

| Command       | Description                              |
|---------------|------------------------------------------|
| /help         | List commands + shortcuts                |
| /context      | Show token usage + attached files        |
| /files        | List files (or `tree`)                   |
| /load <file>  | Attach file into persistent context      |
| /detach <file>| Remove from context                      |
| /summary      | Ask agent for a project summary          |
| /clear        | Reset conversation + attachments         |
| /model        | Show current model                       |

## Keyboard Shortcuts (in input)

- `Ctrl+L` — quick load file prompt instruction
- `Ctrl+K` — show help
- `Alt+Enter` (or Esc+Enter) — newline in multiline input
- Up/Down — history

## Architecture

```
src/
├── index.ts                     # CLI Entrypoint
├── core/
│   ├── config.ts                # Configuration loading & validation
│   ├── workspace.ts             # Filesystem & Gitignore manager
│   ├── context.ts               # Token estimation & context tracking
│   └── agent.ts                 # CodingAgent (LangGraph JS wrapper)
├── llm/
│   └── factory.ts               # LangChain LLM Factory
├── tools/
│   ├── index.ts                 # Tool configurations
│   ├── fileTools.ts             # Read, write, edit, grep, project_tree
│   ├── fsTools.ts               # create_directory, delete_path, move_path, file_info
│   ├── gitTools.ts              # git_status, git_diff, git_log, git_add, git_commit
│   ├── memoryTools.ts           # read_project_memory, write_project_memory
│   ├── patchTools.ts            # propose_edit, apply_proposed_edit, apply_search_replace
│   ├── searchTools.ts           # text_search, filename_search, symbol_search, glob_find
│   ├── shellTools.ts            # run_shell
│   ├── webTools.ts              # web_search
│   └── adapters/
│       ├── base.ts              # Search adapter definitions
│       ├── grep.ts              # Ripgrep / Node fallback search
│       ├── filename.ts          # Filename / Symbol regex search
│       └── web/
│           ├── base.ts          # Web search adapter base
│           └── duckduckgo.ts    # DuckDuckGo search (using custom fetch/ddg scraper library)
├── commands/
│   ├── base.ts                  # Slash command structures
│   └── builtin.ts               # Builtin commands (/help, /context, /files, etc.)
├── ui/
│   ├── App.tsx                  # Root Ink component
│   └── components/
│       ├── StatusBar.tsx        # Top status bar
│       ├── HistoryPane.tsx      # Main scrollable message history
│       ├── InputBuffer.tsx      # Interactive multiline input area
│       └── ApprovalPrompt.tsx   # Interactive shell approval UI
└── utils/
    ├── diff.ts                  # Unified diff generator & previewer
    └── tokens.ts                # Tiktoken-based token estimator
```

## License

MIT
