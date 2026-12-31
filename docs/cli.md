# Terminal CLI

The CLI is a full-screen terminal app with the same agent, tools and sessions as the desktop app. It also has a one-shot mode for scripts.

Run it from the repository root after `pnpm install` and `pnpm build`. Options go straight after `pnpm start`:

```bash
pnpm start                                      # full-screen app
pnpm start --project ~/code/my-app              # work in another folder
pnpm start -p "list files in src/"              # one answer, then exit
pnpm start -c                                   # continue the last session
```

The rest of this page uses the command name `flexcrew`. Set your model and key first: see [Setup](setup.md#3-environment-configuration-env).

## Scripts and CI

`-p` answers one prompt and exits. Only the answer goes to stdout; notices go to stderr. A failed run exits with code 1.

```bash
flexcrew -p "Explain LangGraph checkpoints" --output-format json | jq .content
git diff | flexcrew -p "Explain this diff"
echo "What does src/index.ts do?" | flexcrew -p
```

- Piped text is added below the prompt. Without a prompt, the piped text is the question. The limit is 5 MB.
- `--output-format json` prints `content`, `model` and `session`, or `error`.
- `--attach <paths...>` attaches files or folders.
- `--headless` is a plain conversation without the full-screen view.

## Options

| Option | Description |
| --- | --- |
| `-m, --model <model>` | Model as `provider:model` |
| `--project <path>` | Project folder |
| `-p, --print` | Print the answer and exit |
| `--output-format <format>` | `text` or `json`, with `--print` |
| `--attach <paths...>` | Attach files or folders |
| `-c, --continue` | Continue the last session |
| `-r, --resume <name>` | Resume a named session |
| `-n, --name <session>` | Name this session |
| `-w, --worktree <name>` | Work in a Git worktree of its own |
| `--mode <mode>` | `build` (coding) or `cowork` |
| `--effort <level>` | How much the model thinks: `low`, `medium`, `high`, `xhigh`, `max` |
| `--max-turns <n>` | Most tool steps the agent may take |
| `--max-budget-usd <amount>` | Take no new prompts once the estimated cost reaches this amount |
| `--allowed-tools <list>` / `--disallowed-tools <list>` | Comma-separated tool names |
| `--add-dir <paths>` | More folders the agent may read, comma-separated |
| `--plugin-dir <path>` | Load a plugin folder (repeatable) |
| `--append-system-prompt <text>` | Extra rules for the agent |
| `--auto-approve-edits` | Do not ask before file edits |
| `-y, --yes` | Approve everything. Use it only where a mistake costs nothing |
| `--headless` | Run without the full-screen view |
| `--verbose`, `--supervisor` | Detailed output, automatic delegation. To turn streaming off, set `FLEXCREW_STREAM=false` |

Commands: `flexcrew doctor`, `flexcrew auth status`, `flexcrew connector` (also `mcp`), `flexcrew vm`, `flexcrew datahub`. Add `--help` to any of them.

## Slash commands

| Command | Description |
| --- | --- |
| `/auto-log` | Show which commands Auto mode ran without asking, which it asked about, and why. |
| `/batch <task-description>` | Break a large task into parallel subtasks using specialist agents. |
| `/btw <question>` | Ask a quick side question without affecting conversation history. |
| `/clear` | Clear conversation history and attached context (start fresh). |
| `/code-review [PR-number] [--fix]` | Review this chat's changes (or a pull request) for bugs, verify each finding, and list them. |
| `/compact [focus]` | Summarize older messages to free context window space. |
| `/config [key=value]` | Show current configuration or set a key (theme only for now). |
| `/context` | Show context window usage by category (system prompt, tools, skills, files, messages). |
| `/cowork <task-description>` | Run a knowledge-work task via a Cowork specialist (documents, files, research). |
| `/detach <file-path>` | Remove a file from persistent context. |
| `/diff [staged]` | Show git diff of uncommitted changes. |
| `/effort [level]` | Show or set how much the model thinks before answering (low, medium, high, xhigh, max). |
| `/export [filename]` | Export conversation to a text file. |
| `/files [tree\|list] [depth]` | List project files or show tree. |
| `/help` | Show available commands and shortcuts. |
| `/hooks` | List configured hooks in `~/.flexcrew/hooks/` and `.flexcrew/hooks/`. |
| `/init` | Generate a starter project memory file (AGENT.md) by analyzing the codebase. |
| `/load <file-path>` | Load a file into persistent context. |
| `/mode <build\|cowork>` | Switch agent mode: build (coding) or cowork (knowledge work). |
| `/model [new-model-string]` | Show current model or switch. |
| `/permissions` | Show permission allow/deny rules from `~/.flexcrew/projects/<slug>/permissions.json`. |
| `/plan <task>` | Propose a structured plan before writing any code. |
| `/plugins` | List loaded plugins (from `.flexcrew/plugins/` and `--plugin-dir`). Use `/reload-plugins` to refresh. |
| `/reload-mcp` | Reconnect MCP servers and refresh native MCP tools. |
| `/reload-plugins` | Reload plugins and MCP servers from disk without restarting. |
| `/resume [session-name]` | List saved sessions or resume one by name. |
| `/review [PR-number]` | Review a GitHub pull request (requires gh CLI). |
| `/rewind [checkpoint-id\|list]` | Restore conversation (LangGraph checkpoint) and files to a prior state. |
| `/schedule [list\|add <name> <cron> <prompt>]` | List or create scheduled Cowork/Build tasks (stored locally; manual run for now). |
| `/skillify <skill-name>` | Capture the current session goals as a reusable markdown skill (SKILL.md). |
| `/skills [skill-name]` | List available skills or inspect a skill with `/skills <name>`. |
| `/status` | Show version, model, session, budget, and auth status. |
| `/subagent <task description>` | Spawn a child agent for a subtask (same as the spawn_subagent tool). |
| `/summary` | Ask the agent to produce a summary of the project or current context. |

## Context and sessions

- Live token usage and attached-file tracking
- `@file.ts` mentions auto-attach files to context
- `/load` and `/detach` for persistent file context
- `/compact` to summarize old messages and free context space
- Auto-loads `AGENT.md`, `CLAUDE.md`, or `AGENTS.md` on startup
- `/init` generates a starter `AGENT.md` from your codebase
- **Named sessions** stored in SQLite at `~/.flexcrew/projects/<slug>/flexcrew.db` (real-time saves)
- Continue last session: `-c` / `--continue`
- Resume by name: `-r <name>` or `/resume <name>`
- Name a session: `-n <name>`
- **Checkpoints** before file edits in `~/.flexcrew/projects/<slug>/checkpoints/`
- `/rewind` restores conversation and file snapshots
- **Scheduled tasks** (desktop) stored in the same SQLite database

## Keyboard shortcuts

| Shortcut | Action |
|----------|--------|
| `Enter` | Send message |
| `Option+Enter` / `Escape+Enter` | Insert newline |
| `Ctrl+K` | Show help |
| `Ctrl+L` | Load file hint |
| `Up` / `Down` | Input history |
| `Ctrl+C` | Exit |

## Agent tools

The most used tools; the desktop app has more.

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
| **Diagram** | `read_diagram`, `update_diagram`, `validate_mermaid`, `export_diagram` |
| **Advanced** | `spawn_subagent`, `sandboxed_run`, `mcp_call`, `detect_project_type`, `system_info`, `ask_multiple_choice` |

## MCP servers

- **Global** (user-specific): `~/.flexcrew/projects/<slug>/mcp.json`
- **Local** (project, commit-friendly): `<project>/.flexcrew/mcp.json` — merged at runtime; local overrides global on name conflicts
- CLI: `flexcrew mcp add <name> ...` (global) or `--local` for project config
- Agent calls external tools via `mcp_call`
