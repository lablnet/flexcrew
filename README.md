[![Tests](https://github.com/lablnet/flexcrew/actions/workflows/test.yml/badge.svg)](https://github.com/lablnet/flexcrew/actions/workflows/test.yml)

# FlexCrew

**Your models. Your tools. Your crew.**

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
- **Modes & Workspaces:** Switch seamlessly between **Chat** (lightweight conversation), **Cowork** (VM-isolated deliverables), **Code** (host shell coding, workspace file explorer & todos), **Design** (interactive vector canvas), **Diagram** (Mermaid diagram studio), **DataHub** (structured web extraction), and **Finance** (deterministic cash analysis, plus investment holdings with optional live prices and exchange rates)
- **Sessions Sidebar:** Collapsible sidebar with real-time SQLite history (`flexcrew.db`), session switching, and active project indicator
- **Interactive Modals:** Dedicated modals for shell/file permission approvals (`ApprovalModal`) and agent clarifying questions (`QAModal`)
- **Visual Design Canvas:** Integrated canvas supporting agent patches, layer trees, artboards, and exports (`.fig`, `.xd`, `.svg`)
- **Mermaid Diagram Studio:** Multi-page diagram workbooks (flowchart, sequence, ER, state, class, architecture, C4, gantt, mindmap, timeline, gitgraph, pie) with a codebase-aware Diagram Agent, split/canvas/code views with draggable resizers, Monaco syntax validation, Rough.js hand-drawn sketch mode, 5 themes, 50-snapshot history undo/restore, inline chat Mermaid blocks, and full-bounds exports (`.svg`, `.png` at 1x/2x/3x, `.pdf`, `.mmd`)
- **Voice, Calls & Read Aloud:** Dictation in every composer (hold-to-talk, cursor-aware), voice calls with your own chat model or live OpenAI Realtime / Gemini Live, screen & camera sharing, an Interrupt button that keeps calls from hearing themselves on speakers, call summaries added to the chat, Read aloud with sentence highlighting, speaking speed, and optional offline Whisper/Kokoro speech ([guide](docs/voice.md))
- **Desktop Crew:** A floating, always-on-top companion that shows progress, takes quick prompts and dictation, controls calls, and answers simple approvals (sensitive ones stay in the main window)
- **Cowork Projects & Background Scheduler:** Manage isolated project workspaces and configure recurring cron tasks with run output logs
- **Real-Time Streaming & Activity:** Streaming markdown tokens, live tool badges, diff blocks, and specialist subagent panels
- Same agent core, tools, and session files as the CLI

### Code workspace (desktop)
Everything below is described for users in **[docs/code-workspace.md](docs/code-workspace.md)**.

- **Several chats at once:** a chat keeps working when you open another; dots in the chat list show working, waiting for you and finished; an inbox collects the chats that need you. The chat list groups chats under their project folder.
- **A worktree per chat:** each Code chat can work on its own Git branch and copy of the project, so chats never overwrite each other.
- **Race models:** give one task to two to four models at once, each in its own worktree; compare changes, time, usage and test results, then keep one.
- **Nested chats and suggested tasks:** the agent can start a task in a chat of its own under the current one, after you approve it.
- **Specialists:** parts of a task done in parallel (up to 4), in the background, each coding specialist in its own worktree if needed, with an optional second specialist that checks a report. Define your own in `.flexcrew/agents/<name>.md`.
- **Permission modes:** Ask, Accept edits, Plan, Auto (every command is checked before it runs) and Act. Approvals and questions appear inside the chat.
- **Terminal and panes:** a real terminal per chat, Run on command blocks, and Changes, Timeline, Files, Browser, Plan, Tasks, Tests, Specialists and a second chat docked beside the chat or popped out into windows.
- **Review and ship:** Changes with line comments and per-file undo, `/code-review`, pull requests with Auto-fix and merge when ready (GitHub, GitLab, Gitea, Azure DevOps, Bitbucket), start from an issue, the Tests pane, timeline with fork and restore.
- **Keeps going without you:** long commands move to the background, the agent can set a wake-up or watch a command's output, and a finish check asks it to verify its changes before it stops.
- **Add to this turn:** hand a message to the agent while it works, without stopping it (⌥Enter).
- **Agent memory:** notes the agent keeps between chats of a project, which you can read, correct and delete.
- **Spending limits:** per-chat and daily limits pause a chat instead of ending it.
- **Remote machines:** Code chats that work in a folder over SSH or in WSL ([docs/remote-sessions.md](docs/remote-sessions.md)).
- **Also:** dev-server preview, screenshots into chat, `flexcrew://` links, schedules that run on their own branch and open a draft pull request, schedules started by a failed check or an issue label.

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
| **Diagram** | `read_diagram`, `update_diagram`, `validate_mermaid`, `export_diagram` |
| **Advanced** | `spawn_subagent`, `sandboxed_run`, `mcp_call`, `detect_project_type`, `system_info`, `ask_multiple_choice` |

### Context & memory
- Live token usage and attached-file tracking
- `@file.ts` mentions auto-attach files to context
- `/load` and `/detach` for persistent file context
- `/compact` to summarize old messages and free context space
- Auto-loads `AGENT.md`, `CLAUDE.md`, or `AGENTS.md` on startup
- `/init` generates a starter `AGENT.md` from your codebase

### Sessions & checkpoints
- **Named sessions** stored in SQLite at `~/.flexcrew/projects/<slug>/flexcrew.db` (real-time saves)
- Continue last session: `-c` / `--continue`
- Resume by name: `-r <name>` or `/resume <name>`
- Name a session: `-n <name>`
- **Checkpoints** before file edits in `~/.flexcrew/projects/<slug>/checkpoints/`
- `/rewind` restores conversation and file snapshots
- **Scheduled tasks** (desktop) stored in the same SQLite database

### Permission rules
- Configure allow/deny patterns in `~/.flexcrew/projects/<slug>/permissions.json`
- Auto-approve safe commands, block dangerous ones, or prompt as usual
- View rules with `/permissions`

### Connected apps in Cowork
- Use existing SaaS connectors directly in **Cowork**, alongside documents, files, and research; CLI: `--mode cowork`
- Workspace files plus explicitly approved additional paths; connector actions require approval and Cowork keeps its existing VM and coding-handoff policies
- Email, calendar, meetings, and CRM helpers inherit the parent access limits
- HTTP/SSE public native OAuth clients support PKCE sign-in, token refresh, and account disconnect

See [Cowork connector setup and permissions](docs/integration.md) for configuration and verification steps.

### Agent skills & reusable workflows
- **100+ built-in skills** for research, software engineering, documents, data analysis/data science, and reusable templates
- Type **@** in supported desktop chat to select a skill, or let the agent discover one for your task
- **Settings → Skills** shows the current agent, declared supported agents, operation-level dependencies, and readiness/blockers
- Add personal or project `SKILL.md` workflows; instructions load on demand rather than filling every prompt
- Inspect available deliverables and labeled QA previews in the desktop artifact pane
- VM-backed skill scripts require a verified native runtime. Build and install one locally for your OS (see [Native VM runtime](#native-vm-runtime)); signed release downloads are not published yet, so stock installations may remain blocked
- Hooks in `.flexcrew/hooks/` remain available for supported `pre-tool`, `post-tool`, and `post-edit` events

See the **[Skills getting-started guide](docs/skills.md)** for examples, custom packages, status meanings, and runtime limitations.

### Scripting & headless
- `-p` / `--print` — one-shot query, print response, exit
- `--output-format json` — structured output for scripts
- Pipe stdin: `cat file | flexcrew -p "summarize this"` sends the prompt with the piped text below it; without a prompt the piped text is the question (up to 5 MB)
- `--headless` — interactive REPL without TUI
- `--yes` — auto-approve all actions

### MCP
- **Global** (user-specific): `~/.flexcrew/projects/<slug>/mcp.json`
- **Local** (project, commit-friendly): `<project>/.flexcrew/mcp.json` — merged at runtime; local overrides global on name conflicts
- CLI: `flexcrew mcp add <name> ...` (global) or `--local` for project config
- Agent calls external tools via `mcp_call`

## Quick start

### CLI

```bash
pnpm install
pnpm build
cp .env.example .env   # set FLEXCREW_MODEL and API key
pnpm start
```

### Desktop

```bash
pnpm install
pnpm build
cp .env.example .env   # same env vars as CLI
pnpm dev:desktop
```

If you see `Error: Electron uninstall`, run `pnpm install` again (the desktop package downloads Electron in `postinstall`), or manually: `pnpm --filter @flexcrew/desktop rebuild:electron`.

**Remote model:**

```env
FLEXCREW_MODEL=anthropic:claude-3-5-sonnet-20241022
ANTHROPIC_API_KEY=sk-ant-...
```

**Local Ollama:**

```env
FLEXCREW_MODEL=ollama:llama3
```

Requires `ollama serve` and `ollama pull <model>`.

**OpenAI-compatible server (custom base URL):**

```env
FLEXCREW_MODEL=gemma26b
FLEXCREW_OPENAI_API_KEY=dummy
FLEXCREW_OPENAI_BASE_URL=http://192.168.31.6/v1
```

Or using standard names:

```env
FLEXCREW_MODEL=openai:gemma26b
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
| `/code-review [PR number]` | Review this chat's changes (or a pull request) for bugs; `--fix` also fixes them |
| `/auto-log` | Show every command Auto mode decided in this chat, and why |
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

**Global runtime store** (`~/.flexcrew/`, override with `FLEXCREW_HOME`):

```
~/.flexcrew/projects/<project-slug>/
├── flexcrew.db        # SQLite — sessions, messages, schedules, schedule runs, cowork projects
├── meta.json            # project root + slug mapping
├── sessions/            # Legacy session JSON (backup; migrated into flexcrew.db)
├── designs/             # Design canvas documents (JSON files, one per session)
├── diagrams/            # Diagram workbook documents (JSON files, one per session)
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
pnpm --filter @flexcrew/core migrate:sqlite
```

Force re-import (overwrites existing SQLite rows from legacy JSON):

```bash
pnpm --filter @flexcrew/core migrate:sqlite -- --force
```

Migration runs automatically on first app launch when legacy JSON is found. Legacy files are kept as backup.

**Desktop dev:** Electron uses a different Node ABI than the CLI. After `pnpm install` or core changes, rebuild the SQLite native module:

```bash
pnpm --filter @flexcrew/desktop rebuild:electron
```

If you see `__filename is not defined` in the desktop app, run the rebuild above — that means `better-sqlite3` was compiled for the wrong Node version.

**Project-local config** (`<project>/.flexcrew/` — stays in the repo):

```
.flexcrew/
├── skills/              # Project skills — metadata catalog; instructions load on demand
├── plugins/             # Plugin packages
├── hooks/               # pre-tool, post-tool, post-edit scripts
└── mcp.json             # Project MCP servers (merged with global store)
```

## Architecture

pnpm workspace monorepo — shared core, separate presentation layers:

```
packages/
├── core/              # @flexcrew/core — agent, tools, services, types
├── client/            # @flexcrew/client — shared React hooks
└── tui/               # @flexcrew/tui — Ink terminal UI

apps/
├── cli/               # flexcrew — commander entry, headless, print, bin
└── desktop/           # @flexcrew/desktop — Electron main + React renderer
```

**`@flexcrew/core`** holds the engine (no React, Ink, or Electron):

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

Desktop runs the agent in the Electron **main process**; the renderer talks over IPC. CLI and desktop both read/write `~/.flexcrew/projects/<slug>/flexcrew.db`.

## Development

```bash
pnpm install          # install all workspace packages
pnpm build            # build core, client, tui, cli, desktop
pnpm test             # run vitest in core, client, tui

pnpm start            # CLI TUI (built)
pnpm dev              # CLI with tsx (no build step)
pnpm dev:desktop      # Electron dev server (restart it after main-process changes)
pnpm start:desktop    # preview built desktop app

pnpm --filter @flexcrew/desktop build:voice-helper   # optional native speech helper for this OS
```

On Linux, if `pnpm install` fails with a 404 from `onnxruntime-node`, skip its optional CUDA download: `ONNXRUNTIME_NODE_INSTALL_CUDA=skip pnpm install` (CI does this).

Run tests or build a single package:

```bash
pnpm --filter @flexcrew/core test
pnpm --filter flexcrew build
```

## Diagram Agent & Mermaid Studio

FlexCrew Desktop includes a dedicated **Diagram** mode (`diagram-*` sessions) powered by `DiagramAgent`. The agent combines specialized diagram tools (`read_diagram`, `update_diagram`, `validate_mermaid`, `export_diagram`) with read-only codebase exploration and search tools (`read_file`, `list_files`, `project_tree`, `text_search`, `symbol_search`, `glob_find`) so it can generate accurate architecture, sequence, ER, state, and flowchart diagrams directly from project source code without modifying application files.

Multi-page diagram workbooks persist atomically at `~/.flexcrew/projects/<slug>/diagrams/<session>.json` alongside up to 50 versioned history snapshots for instant undo and point-in-time restoration. Every Mermaid edit is syntax-checked before it reaches the workbook across 12 supported diagram families: `flowchart`, `sequence`, `er`, `state`, `class`, `architecture`, `c4`, `gantt`, `mindmap`, `timeline`, `gitgraph`, and `pie`.

In the studio workspace, you can switch between **Canvas**, **Split**, and **Code** layouts, resize panes with draggable split handles (**Chat ↔ Studio** and **Code ↔ Canvas**), edit Mermaid source in **Monaco Editor** with live diagnostics, toggle **Rough.js** hand-drawn **Sketch** mode, choose from 5 color themes (`dark-indigo`, `light-clean`, `blueprint`, `emerald`, `monochrome`), pan/zoom/fit to screen, and export full-bounds deliverables (**PNG 1x/2x/3x**, **SVG**, **PDF**, **MMD**, plus one-click **Copy PNG** and **Copy MMD**).

Mermaid code fences rendered in any chat transcript include interactive **Inline Mermaid** previews with **Preview / Code** switching, **Copy**, zoom **Modal**, and **Open in Diagram Studio** promotion.

## Voice, calls & Desktop Crew

FlexCrew Desktop lets you talk instead of type:

- **Dictation:** the microphone button (or hold `Alt+Space`) types what you say at the cursor in any message box.
- **Voice calls:** in Chat, Cowork, Code, Design and Diagram. By default your **chat model** answers (speech → text → your model → spoken reply), so Claude, Ollama and compatible models work, with your project tools and the usual approvals. With an OpenAI or Google key a call can use **OpenAI Realtime** or **Gemini Live** instead; FlexCrew never swaps your model silently. On speakers the mic pauses while FlexCrew talks; press **Interrupt** or **Space** to cut in. Hanging up mid-reply stops it and keeps what was written, and a short **call summary** is added to the chat.
- **Screen & camera:** live calls watch continuously; chat-model calls attach a snapshot each time you speak.
- **Read aloud:** a speaker button on every reply, with the current sentence highlighted.
- **Offline voice (optional):** download Whisper (speech-to-text) and Kokoro (voice) in Settings → Voice; they are pinned and checksum-verified, and speech stays on your computer.
- **Desktop Crew:** a floating companion with status, quick prompts, dictation, call controls, and **Allow once / Deny** for simple approvals.

Set it up in **Settings → Voice** (readiness check, microphone test, voice, speaking speed) and **Settings → Desktop Crew**. See **[docs/voice.md](docs/voice.md)** for the full guide, building the optional native speech helper (`pnpm --filter @flexcrew/desktop build:voice-helper`), and troubleshooting.

## DataHub handoffs, runs, and template repairs

When a visible sign-in, two-factor, or human-verification gate is detected, DataHub waits and asks you
to finish it directly in the shared browser. Choose **Continue** after signing in. The browser checks that
the gate disappeared before resuming the same workflow. Credentials and handoff interactions are excluded
from recordings; the agent does not solve CAPTCHA. Detection uses visible form/challenge evidence and may
not recognize a site's custom access gate.

The browser shows step/page progress, extracted row counts, elapsed time, and the remaining run budget.
**Cancel run** stops execution; failed/cancelled/timed-out runs preserve previous successful records.
Exports use the latest successful run. **Retry run** starts a fresh execution; **Propose repair with agent**
validates a repair proposal. Document replacement retries are limited to safe reads on the same URL;
a changed URL requires fresh inspection. Clicks and submissions are never automatically replayed.

`FLEXCREW_DATAHUB_RUN_TIMEOUT_MS` controls the browser execution budget (default `180000`). Human handoff
pauses that budget and has its own `FLEXCREW_DATAHUB_HANDOFF_TIMEOUT_MS` limit (default `600000`).
Set these in `.env` and restart the app. Allowed values are integers from `100` to `3600000` milliseconds.

Saving a new template still requires successful extraction. Repairing an existing template now stages a
verified proposal instead of replacing the active definition. Open **View template JSON / history** (or
**Review repairs**) to compare current/proposed definitions and sample records, then **Approve replacement**
or **Reject repair**. Approvals are transactional and reject stale competing repairs. Approved definitions
remain available in the version selector, and runs retain the version they used. Existing templates are
imported as their first available version; edits made before version history existed cannot be reconstructed.

## DataHub scheduled runs and change alerts

Open **Templates → Schedule runs** on a saved template. Choose **Daily**, **Weekdays**, or **Weekly**,
a local time, an IANA timezone (for example `Asia/Karachi`), and a **Unique record identity** column.
Use a stable URL or ID that is present and unique on every record. Save the schedule to enable it;
**Edit schedule** lets you disable it, run it now, cancel queued/running work, or remove it with confirmation.
Removing a schedule keeps its template and extracted datasets. DataHub definitions also appear on the
main **Scheduled** page, labelled **DataHub · Template**. Both entry points open the same editor and
manage the same stored definition and job; editing there preserves the original browser login session.
Run and monitor controls work independently of the active chat. **Open monitor** can open an idle window
before the first run, and does not start extraction; choose **Run now** to execute the template.
The button is labelled **Open browser monitor**. Idle windows offer Run now; sign-in and cancellation
controls appear only while relevant. Completed runs show record count, duration, change counts, and
**View results** for the exact saved run (up to 100 records in the monitor preview). Failed runs show
a clear error and **Retry**. Manual runs keep their window visible. Successful automatic runs hide
their monitor unless you explicitly opened it during the run; errors and sign-in requests keep it open.

Schedules run locally while the desktop process is open, without an LLM turn. They do not wake a sleeping
computer or catch up missed runs after shutdown. The selected timezone controls daylight-saving changes;
a repeated wall-clock minute is deduplicated. Definitions, last outcomes, comparison baselines, and alerts
persist in the DataHub SQLite catalog. Interrupted runs are reported on the next startup.

The latest successful extraction becomes the initial baseline when available. Otherwise, the first
successful scheduled run establishes it quietly. Later runs compare added, removed, and updated records,
ignoring row order and nested object property order. Missing/duplicate identities and empty extractions
fail clearly; failed or cancelled runs preserve the previous comparison baseline. Successful runs reuse
the template's dataset and retain run history, so its records can be viewed and exported normally.

Each schedule uses a dedicated native browser monitor, without navigating your interactive tab. It reuses
the source chat's login session within the current app process; **Use this chat's browser login session**
explicitly rebinds it when editing from another chat. Login cookies are not persisted across app restarts.
When a supported login/CAPTCHA gate is detected, an attention alert asks you to open the monitor, finish
signing in yourself, then choose **Continue after sign-in**. An unsuccessful continuation keeps the controls
available. Closing the monitor or cancelling a run stops its extraction. Run and handoff timeout settings
also apply to scheduled work. At most four completed monitors are retained.

**Alerts** in the DataHub header shows the durable inbox, including events missed by system notifications.
Data changes produce counts and **View changes** shows retained before/after records (up to 100 per change
type). Unchanged runs and baseline creation send no notification. Errors and required human sign-in also
notify; repeated identical failures remain quiet until a successful run resets them. OS delivery depends
on system notification permissions; alerts remain available inside the app regardless. Deleting a dataset
disables its schedule and clears its baseline; deleting a template removes its associated schedule/alerts.

## DataHub browser tabs and links

Use **+ (New browser tab)** in the DataHub browser strip to open a blank tab. Enter a full URL or
hostname, then use the tabs to switch pages or the tab's **×** to close it. Up to six tabs are retained
per chat while the app runs. Tabs share that chat's login cookies but retain their own page, history,
recording, and builder draft. Agent tools and template runs use the currently selected tab. Finish or
cancel an active run/sign-in before changing tabs. Closing the browser closes all of its chat's tabs.

Link extraction accepts complete HTTP(S) URLs, `/root/paths`, `relative/paths`, `../parent` paths,
query strings, and protocol-relative links. Relative hrefs use their source document's base URL,
including `<base href>`. Field cards show the resolved destination before opening it. The address
bar also accepts relative paths after a website is open; a blank tab requests a website URL first.
Unsupported protocols and credential-bearing URLs are rejected with readable feedback.

The desktop Vite build resolves workspace core source files so development reloads include changed
IPC schemas. If the renderer was hot-reloaded while an older Electron backend remained running,
restart Electron to load the matching backend. The UI reports this mismatch without a raw schema dump.

## Point-and-click templates

Open a URL in DataHub, then choose the pointer icon (**Build template by selecting elements**).
The compact editor has **Fields** and **Preview & save** tabs. Choose **Pick a field**, click page
content, label it, and choose text, link URL, or image URL. Picking never activates links or buttons.
Escape cancels selection. Editable inputs and embedded frames are excluded.

For repeated cards or table rows, select fields from the same record group and choose **All similar
records** in the preview tab. Optional fields remain empty on their own rows. **Preview rows** reopens
the source URL and displays actual results without saving. Review the results and generated JSON,
then choose **Validate & save template**. Saving reruns extraction and rejects errors or empty results.
Use **Run template** on the saved template to persist a dataset.

For list-to-detail extraction, select a link as **Link URL**, then choose **Open link & add fields**
on its field card. The same Electron browser opens that sample page. Select and label its fields,
then choose **Return to source** and preview. Each source record is captured before navigation;
its linked page's fields are joined to that same record. Missing links leave empty detail cells.
A linked page with no usable detail data fails validation. The source page is restored after success;
failed/cancelled runs leave the relevant page available for inspection. The builder currently supports
one link column and one detail-page level, bounded to 100 linked visits per step. Its generated `follow`
step is a **DataHub desktop-native extension**, not an action supported by the external StepWright runtime.

If the source needs menus or other setup, record those interactions first and enable **Include recorded
navigation/setup**. Draft selections belong to their browser chat and are never saved implicitly.
Selection supports ordinary main-document DOM elements; iframe/shadow DOM content is excluded.
Website changes can require selecting fields again.

## DataHub browser proxy

Set `FLEXCREW_DATAHUB_PROXY_URL` in `.env` and restart the desktop app:

```dotenv
FLEXCREW_DATAHUB_PROXY_URL=http://proxy.example.com:8080
# Optional authentication for HTTP/HTTPS proxies:
FLEXCREW_DATAHUB_PROXY_USERNAME=your-user
FLEXCREW_DATAHUB_PROXY_PASSWORD=your-password
# Optional semicolon-separated Chromium bypass rules:
FLEXCREW_DATAHUB_PROXY_BYPASS=localhost;127.0.0.1;*.internal.example
```

HTTP, HTTPS, and unauthenticated SOCKS5 (`socks5://host:1080`) proxies are supported.
URL-encoded credentials in HTTP/HTTPS proxy URLs are also accepted; separate credential variables take precedence.
Chromium does not support SOCKS5 authentication, so these configurations are rejected.
Credentials are supplied only to the configured proxy's authentication challenge, never website HTTP login prompts.
An unreachable configured proxy causes navigation to fail; no direct fallback is added. Explicit bypass rules and
Chromium's default localhost bypass still apply. Leaving the variables unset preserves the browser's normal system settings.

This configuration applies to DataHub's embedded browser, including validation, saved template runs, navigation,
and page resources. It does not configure model API calls, `web_search`, `read_url`, or an external StepWright CLI runtime.

## Native VM runtime

Cowork shell commands and skill scripts run in an isolated guest, never on the host. FlexCrew ships the host adapters for all three desktop platforms; the guest images are built locally for now (signed release downloads are not published yet):

| Host | Runtime | Requirements |
| --- | --- | --- |
| macOS (Apple Silicon, macOS 12+) | Apple Virtualization.framework | Xcode command-line tools and Docker to build |
| Linux x64 / ARM64 | QEMU + KVM | QEMU with KVM, 9p and VirtIO serial; access to `/dev/kvm` |
| Windows x64 / ARM64 | Dedicated WSL2 distribution | Working WSL2 |

1. Build the package for your OS: macOS uses the three scripts in [native/hypermachine/README.md](native/hypermachine/README.md); Linux and Windows use `python3 native/hypermachine/scripts/build-portable-runtime.py --platform <linux|win32> --arch <x64|arm64> --output <dir>` ([guide](native/hypermachine/PORTABLE_RUNTIME.md)).
2. In the desktop app open **Settings → Virtual machines**, create an **OS native** environment, choose **Install local build** and select the output folder, then **Start & verify**. From the CLI: `pnpm start vm --install-local <dir> --start`.
3. Optionally run the real acceptance test: `node native/hypermachine/scripts/smoke-native.mjs`.

See [VM_CONFIGURATION.md](VM_CONFIGURATION.md) for providers (native, Docker, Lima) and [docs/vm_execution.md](docs/vm_execution.md) for the execution model.

## License

[MIT](LICENSE)

## Upgrading from AgentBuild

The CLI is now `flexcrew`, workspace packages use `@flexcrew/*`, and new settings use the `FLEXCREW_` prefix. Existing `AGENTBUILD_` environment variables are accepted as fallbacks; an explicitly set `FLEXCREW_` value wins.

New installations use `~/.flexcrew`, project configuration in `.flexcrew/`, and `flexcrew.db`. If the new location is absent, existing `.agentbuild` directories and `agentbuild.db` databases are reused in place, including SQLite journals. No user data is moved or deleted. Existing `.agentbuild-plugin` manifests and project memory files remain readable. Avoid creating an empty new directory alongside an old installation until you are ready to switch, as the new directory takes precedence.

The source repository remains at its existing GitHub URL until it is renamed separately.

## Compare saved DataHub runs

Open a dataset's **Open records** view and choose **Compare runs**. Select any two completed runs
from that dataset and choose a stable, unique identity field. Before and After define the direction
of additions/removals; changing an identity value counts as a removal and an addition. Missing or
duplicate identities produce a visible error. Failed and in-progress runs cannot be compared.

The view shows total counts for added, removed, and changed records. Changed records show their
fields side by side with differences highlighted, including fields introduced or removed between runs.
Comparisons use all saved records, ignoring row order and nested object key order, with 50 changes
per page. Switch back to **Records** to inspect the original run. Comparison does not modify data.

Comparison performance: the desktop computes new comparisons in a dedicated worker thread. Records
are read in batches into a disk-backed identity index; full source runs are not sent to the renderer
or held in JavaScript maps. A completed comparison persists in SQLite, keyed by dataset, run pair,
identity field, direction, and algorithm version. Category switches and paging read indexed cached
differences rather than recomputing them, including after app restart.

The comparison view shows progress and **Cancel comparison**; changing selections or closing the view
also cancels its unfinished request. Cancellation and failures never publish a partial ready comparison.
Source changes invalidate cached pairs, and source dataset/run deletion removes dependent cached data.
Expired results are recomputed after 30 days; new computations prune expired entries and retain at most
100 comparisons. Comparisons run one at a time with a five-minute deadline and a bounded queue.

### Repairing the desktop runtime

`pnpm dev:desktop` verifies the Electron executable before compiling the app. If the runtime is missing or partially extracted, startup runs Electron's checksum-verified installer. It also checks SQLite under Electron and rebuilds an incompatible native binding. Failed native rebuilds preserve the previous binding. A normal launch does not repeat the download.

To repair the runtime and native modules explicitly:

```sh
pnpm --filter @flexcrew/desktop rebuild:electron
pnpm dev:desktop
```

The repair needs network access to GitHub and free disk space. `ELECTRON_SKIP_BINARY_DOWNLOAD` is respected for build-only installation; unset it before launching desktop. A failed download stops startup with a repair message rather than the generic `Electron uninstall` error.
