[![Tests](https://github.com/lablnet/agentbuild/actions/workflows/test.yml/badge.svg)](https://github.com/lablnet/agentbuild/actions/workflows/test.yml)

# AgentBuild

A **model-agnostic** coding agent built with **LangChain JS + LangGraph JS**. Available as a **terminal CLI** (Ink + React TUI) and a **desktop app** (Electron + React + Tailwind).

Inspired by Claude Code and Grok Build — an agent that can read, edit, search, run commands, and plan before it codes. Works with OpenAI, Anthropic, Google Gemini, Ollama, and other LangChain providers. CLI and desktop share the same core engine and session storage.

> **Hands-on guide:** see [example/try.md](example/try.md) for a step-by-step checklist of every feature.

## Features

### Terminal UI (CLI)
- Full-screen Ink TUI with alternate screen buffer
- Status bar: model, git branch, project path, live token usage
- Scrollable history, multiline input, input history
- Interactive approval prompts (once / always / deny) for shell and file operations
- Plan review mode (approve, comment, or quit before execution)
- Q&A mode for clarifying questions from the agent

### Desktop UI
- Electron app built with React + Tailwind CSS
- **Modes & Workspaces:** Switch seamlessly between **Build** (host shell coding), **Cowork** (VM-isolated deliverables), **Code** (workspace file explorer & todos), and **Design** (interactive vector canvas)
- **Sessions Sidebar:** Collapsible sidebar with real-time SQLite history (`agentbuild.db`), session switching, and active project indicator
- **Interactive Modals:** Dedicated modals for shell/file permission approvals (`ApprovalModal`) and agent clarifying questions (`QAModal`)
- **Visual Design Canvas:** Integrated canvas supporting agent patches, layer trees, artboards, and exports (`.fig`, `.xd`, `.svg`)
- **Cowork Projects & Background Scheduler:** Manage isolated project workspaces and configure recurring cron tasks with run output logs
- **Real-Time Streaming & Activity:** Streaming markdown tokens, live tool badges, diff blocks, and specialist subagent panels
- Same agent core, tools, and session files as the CLI

### Models
- Universal provider prefix: `openai:gpt-4o`, `anthropic:claude-3-5-sonnet`, `google_genai:gemini-1.5-pro`, `ollama:llama3`, etc.
- OpenAI-compatible endpoints: `openai:your-model` + `OPENAI_BASE_URL=http://host:port/v1` (e.g. vLLM, LM Studio)
- Config via `.env` or `--model` CLI flag
- Local Ollama support (no API key required)

### Agent tools
The agent can call tools on your behalf:

| Category | Tools |
|----------|-------|
| **Filesystem** | `list_files`, `read_file`, `write_file`, `edit_file`, `project_tree`, `create_directory`, `delete_path`, `move_path`, `file_info` |
| **Search** | `text_search` (ripgrep + fallback), `filename_search`, `symbol_search`, `glob_find` |
| **Patch / diff** | `propose_edit`, `apply_proposed_edit`, `apply_search_replace` |
| **Git** | `git_status`, `git_diff`, `git_diff_staged`, `git_log`, `git_add`, `git_commit`, `git_push`, `git_branch`, `git_checkout` |
| **Shell** | `run_shell` (with approval) |
| **Web** | `web_search` (DuckDuckGo), `read_url` |
| **Memory** | `read_project_memory`, `write_project_memory` |
| **Tasks** | `start_background_task`, `list_background_tasks`, `get_background_task_output`, `stop_background_task` |
| **Advanced** | `spawn_subagent`, `sandboxed_run`, `mcp_call`, `detect_project_type`, `system_info`, `ask_multiple_choice` |

### Context & memory
- Live token usage and attached-file tracking
- `@file.ts` mentions auto-attach files to context
- `/load` and `/detach` for persistent file context
- `/compact` to summarize old messages and free context space
- Auto-loads `AGENT.md`, `CLAUDE.md`, or `AGENTS.md` on startup
- `/init` generates a starter `AGENT.md` from your codebase

### Sessions & checkpoints
- **Named sessions** stored in SQLite at `~/.agentbuild/projects/<slug>/agentbuild.db` (real-time saves)
- Continue last session: `-c` / `--continue`
- Resume by name: `-r <name>` or `/resume <name>`
- Name a session: `-n <name>`
- **Checkpoints** before file edits in `~/.agentbuild/projects/<slug>/checkpoints/`
- `/rewind` restores conversation and file snapshots
- **Scheduled tasks** (desktop) stored in the same SQLite database

### Permission rules
- Configure allow/deny patterns in `~/.agentbuild/projects/<slug>/permissions.json`
- Auto-approve safe commands, block dangerous ones, or prompt as usual
- View rules with `/permissions`

### Skills & hooks
- `/skillify <name>` captures a workflow as a reusable slash command
- Skills in `.agentbuild/skills/` auto-register on startup
- Hooks in `.agentbuild/hooks/` (`pre-tool`, `post-tool`, `post-edit`)

### Scripting & headless
- `-p` / `--print` — one-shot query, print response, exit
- `--output-format json` — structured output for scripts
- Pipe stdin: `cat file | agentbuild -p "summarize this"`
- `--headless` — interactive REPL without TUI
- `--yes` — auto-approve all actions

### MCP
- **Global** (user-specific): `~/.agentbuild/projects/<slug>/mcp.json`
- **Local** (project, commit-friendly): `<project>/.agentbuild/mcp.json` — merged at runtime; local overrides global on name conflicts
- CLI: `agentbuild mcp add <name> ...` (global) or `--local` for project config
- Agent calls external tools via `mcp_call`

## Quick start

### CLI

```bash
pnpm install
pnpm build
cp .env.example .env   # set AGENTBUILD_MODEL and API key
pnpm start
```

### Desktop

```bash
pnpm install
pnpm build
cp .env.example .env   # same env vars as CLI
pnpm dev:desktop
```

If you see `Error: Electron uninstall`, run `pnpm install` again (the desktop package downloads Electron in `postinstall`), or manually: `pnpm --filter @agentbuild/desktop rebuild:electron`.

**Remote model:**

```env
AGENTBUILD_MODEL=anthropic:claude-3-5-sonnet-20241022
ANTHROPIC_API_KEY=sk-ant-...
```

**Local Ollama:**

```env
AGENTBUILD_MODEL=ollama:llama3
```

Requires `ollama serve` and `ollama pull <model>`.

**OpenAI-compatible server (custom base URL):**

```env
AGENTBUILD_MODEL=gemma26b
AGENTBUILD_OPENAI_API_KEY=dummy
AGENTBUILD_OPENAI_BASE_URL=http://192.168.31.6/v1
```

Or using standard names:

```env
AGENTBUILD_MODEL=openai:gemma26b
OPENAI_API_KEY=dummy
OPENAI_BASE_URL=http://192.168.31.6/v1
```

You can also pass `--model gemma26b` (or `openai:gemma26b`) on the CLI when the env vars are set.

The API key can be any dummy value for most local OpenAI-compatible servers.

## CLI flags

| Flag | Description |
|------|-------------|
| `--model -m <model>` | Model string (`provider:model`) |
| `--project <path>` | Project root directory |
| `-p, --print` | Print response and exit |
| `-c, --continue` | Continue the most recent session |
| `-r, --resume <name>` | Resume a named session |
| `-n, --name <session>` | Name for this session |
| `--output-format <fmt>` | `text` or `json` (with `--print`) |
| `--headless` | Non-interactive mode (no TUI) |
| `--yes -y` | Auto-approve all actions |
| `--auto-approve-edits` | Auto-approve file edits |
| `--no-stream` | Disable streaming |
| `--version` | Print version |

**Examples:**

```bash
pnpm start -- -p "list files in src/"
pnpm start -- -c
pnpm start -- -r my-feature -n my-feature
cat package.json | pnpm start -- -p "summarize dependencies" --output-format json
```

## Slash commands

| Command | Description |
|---------|-------------|
| `/help` | List commands and keyboard shortcuts |
| `/context` | Token usage, attached files, message count |
| `/files [tree] [depth]` | List files or show tree |
| `/load <file>` | Attach file to context |
| `/detach <file>` | Remove file from context |
| `/compact` | Summarize older messages to free context |
| `/summary` | Ask agent for a project summary |
| `/clear` | Reset conversation and attachments |
| `/model` | Show current model |
| `/plan <task>` | Draft a plan with review before coding |
| `/init` | Generate starter `AGENT.md` |
| `/resume [name]` | List or resume saved sessions |
| `/rewind [id\|list]` | Restore checkpoint (undo edits + conversation) |
| `/permissions` | Show permission allow/deny rules |
| `/skillify <name>` | Save workflow as a custom skill |

## Keyboard shortcuts

| Shortcut | Action |
|----------|--------|
| `Enter` | Send message |
| `Option+Enter` / `Escape+Enter` | Insert newline |
| `Ctrl+K` | Show help |
| `Ctrl+L` | Load file hint |
| `Up` / `Down` | Input history |
| `Ctrl+C` | Exit |

## Storage layout

**Global runtime store** (`~/.agentbuild/`, override with `AGENTBUILD_HOME`):

```
~/.agentbuild/projects/<project-slug>/
├── agentbuild.db        # SQLite — sessions, messages, schedules, schedule runs, cowork projects
├── meta.json            # project root + slug mapping
├── sessions/            # Legacy session JSON (backup; migrated into agentbuild.db)
├── designs/             # Design canvas documents (JSON files, one per session)
├── langgraph/           # LangGraph checkpoints
├── checkpoints/         # Auto-snapshots before file edits
├── permissions.json     # Allow/deny rules for approvals
├── mcp.json             # User/global MCP overrides
├── tasks/               # Background task logs
├── exports/             # Session exports
├── input_history.json   # Prompt input history
└── llm_debug.json       # LLM debug log
```

### Migrating legacy JSON to SQLite

If you have existing data from before SQLite storage, run the one-time migration:

```bash
pnpm install   # builds better-sqlite3 native module for your Node version
pnpm --filter @agentbuild/core migrate:sqlite
```

Force re-import (overwrites existing SQLite rows from legacy JSON):

```bash
pnpm --filter @agentbuild/core migrate:sqlite -- --force
```

Migration runs automatically on first app launch when legacy JSON is found. Legacy files are kept as backup.

**Desktop dev:** Electron uses a different Node ABI than the CLI. After `pnpm install` or core changes, rebuild the SQLite native module:

```bash
pnpm --filter @agentbuild/desktop rebuild:electron
```

If you see `__filename is not defined` in the desktop app, run the rebuild above — that means `better-sqlite3` was compiled for the wrong Node version.

**Project-local config** (`<project>/.agentbuild/` — stays in the repo):

```
.agentbuild/
├── skills/              # Custom skills (/skillify) — injected into system prompt
├── plugins/             # Plugin packages
├── hooks/               # pre-tool, post-tool, post-edit scripts
└── mcp.json             # Project MCP servers (merged with global store)
```

## Architecture

pnpm workspace monorepo — shared core, separate presentation layers:

```
packages/
├── core/              # @agentbuild/core — agent, tools, services, types
├── client/            # @agentbuild/client — shared React hooks
└── tui/               # @agentbuild/tui — Ink terminal UI

apps/
├── cli/               # agentbuild — commander entry, headless, print, bin
└── desktop/           # @agentbuild/desktop — Electron main + React renderer
```

**`@agentbuild/core`** holds the engine (no React, Ink, or Electron):

```
packages/core/src/
├── agent/             # CodingAgent + hooks
├── workspace/         # Filesystem + gitignore
├── context/           # Context window + message history
├── config/            # Env / config loader
├── services/          # sessions, checkpoints, permissions, approval, QA
├── tools/             # LangChain tools + registry
├── commands/          # One file per slash command
├── prompts/           # System + planning prompts
├── types/             # Shared TypeScript types
├── llm/               # Model factory
└── utils/             # Diff + token estimation
```

Desktop runs the agent in the Electron **main process**; the renderer talks over IPC. CLI and desktop both read/write `~/.agentbuild/projects/<slug>/agentbuild.db`.

## Development

```bash
pnpm install          # install all workspace packages
pnpm build            # build core, client, tui, cli, desktop
pnpm test             # run vitest in core, client, tui

pnpm start            # CLI TUI (built)
pnpm dev              # CLI with tsx (no build step)
pnpm dev:desktop      # Electron dev server
pnpm start:desktop    # preview built desktop app
```

Run tests or build a single package:

```bash
pnpm --filter @agentbuild/core test
pnpm --filter agentbuild build
```

## License

MIT