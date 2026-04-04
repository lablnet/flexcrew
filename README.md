# AgentBuild

A powerful, **model-agnostic** terminal coding agent built with **LangChain + LangGraph**.

Inspired by Claude Code (CLI + Desktop) and Grok Build. Designed to feel like a "desktop experience" inside your terminal while supporting **every chat model** in the LangChain ecosystem.

## Features

- **Universal Model Support**: Use `openai:gpt-4o`, `anthropic:claude-3-5-sonnet`, `groq:...`, `google_genai:...`, `ollama:...`, or any LangChain provider via `init_chat_model`.
- **Two Search Systems**:
  - **Local code search** (multiple adapters: ripgrep, filename, symbol, glob)
  - **Web search** (pluggable adapters — cheap DuckDuckGo by default, easy to add Google/Bing/Tavily/etc.)
- **Rich Tooling** (OOP + pluggable):
  - Precise `edit_file`, `propose_edit` + diff preview, `write_file`
  - Full filesystem: mkdir, delete, move, info
  - Git: status, diff, log, add, commit
  - Shell execution (with future approval UX)
  - Project memory (AGENT.md, CLAUDE.md, etc.)
- **Context Awareness**: Live token usage display, attached files, auto-compaction hooks.
- **Great CLI UX**:
  - Prompt with multiline input, history, shortcuts
  - @file.py mentions to load context
  - Slash commands (`/context`, `/files`, `/load`, `/summary`, `/clear` ...)
  - Extensible command system (Command pattern)
- **Reusable Architecture**: Clean separation of `Workspace`, `ContextManager`, `CodingAgent`, `Command`, tools, and UI.

## Quick Start

### 1. Install

```bash
# Using uv (recommended)
uv pip install -e .

# For local Ollama models (recommended for first try)
uv pip install langchain-ollama

# Or with remote providers
uv pip install -e ".[anthropic,openai]"

# Or everything
uv pip install -e ".[all]"
```

### 2. Configure a model

Create `.env` (see `.env.example`):

```bash
AGENTBUILD_MODEL=anthropic:claude-3-5-sonnet-20241022
ANTHROPIC_API_KEY=sk-ant-...
```

Or pass on the command line:

```bash
agentbuild --model openai:gpt-4o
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
AGENTBUILD_MODEL=ollama:gemma4:12b-mlx
# or AGENTBUILD_MODEL=ollama:llama3
```

Requirements:
- `ollama serve` running
- `ollama pull your-model`
- `uv pip install langchain-ollama`

Web search is enabled by default using DuckDuckGo (free, no key required).

### 4. Run

```bash
agentbuild
# or: uv run agentbuild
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

- `Ctrl+L` — quick load file prompt
- `Ctrl+K` — show help
- `Alt+Enter` (or Esc+Enter) — newline in multiline input
- Up/Down — history

## Architecture (OOP + Reusability)

```
agentbuild/
├── cli.py                 # Entry point
├── core/
│   ├── config.py          # Pydantic config + env loading
│   ├── workspace.py       # Safe FS access + gitignore
│   ├── context.py         # Token estimates, attached files, compaction
│   └── agent.py           # CodingAgent (LangGraph wrapper)
├── llm/
│   └── factory.py         # init_chat_model factory (the magic)
├── tools/
│   ├── __init__.py
│   ├── file_tools.py
│   ├── search_tools.py          # local code search (uses adapters/)
│   ├── web_tools.py             # web search (uses adapters/web/)
│   └── adapters/
│       ├── grep.py
│       ├── filename.py
│       └── web/                 # pluggable web providers (duckduckgo + room for google/bing/...)
│   ├── adapters/
│   │   ├── base.py
│   │   ├── grep.py        # Ripgrep + Basic
│   │   └── filename.py
│   ├── git_tools.py
│   ├── fs_tools.py
│   ├── patch_tools.py
│   ├── memory_tools.py
│   └── shell_tools.py
├── commands/
│   ├── base.py            # Command + Registry (extensible)
│   └── builtin.py
├── ui/
│   └── console.py         # prompt_toolkit + rich
└── utils/
    ├── tokens.py
    └── diff.py
```

Everything is designed so you can:

- Swap the UI (add a Textual TUI later)
- Use `CodingAgent` headlessly in scripts/tests
- Add new local search adapters or web search providers easily (adapters/web/)
- Register new slash commands

## Adding a New Model Provider

Just install the integration and use the right string:

```bash
uv pip install langchain-together
agentbuild --model together:meta-llama/Llama-3.1-70B
```

See LangChain docs for the full list.

## Safety

- Edit and shell operations can be gated behind approval (future expansion of current scaffolding).
- Workspace respects `.gitignore` + built-in ignores.
- Prefer `edit_file` and `propose_edit` for safety.

## Roadmap / Ideas

- Full Textual TUI with sidebar (files + context)
- Streaming responses
- Real tool approval middleware before execution
- Better context compaction using LLM summarization
- Multi-file edit planning
- Embeddings / semantic search adapter
- Session persistence

## License

MIT
