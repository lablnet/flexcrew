# AgentBuild — Complete Feature Testing Guide

Hands-on documentation for testing **every** feature in AgentBuild. Work through sections in order, or jump to what you need.

**Quick checklist version:** [try.md](./try.md)

---

## Table of contents

1. [Prerequisites](#1-prerequisites)
2. [Start the TUI](#2-start-the-tui)
3. [Slash commands (all 30+)](#3-slash-commands-all-30)
4. [CLI flags & subcommands](#4-cli-flags--subcommands)
5. [Sessions](#5-sessions)
6. [Print & headless mode](#6-print--headless-mode)
7. [Permission rules](#7-permission-rules)
8. [Checkpoints & rewind (LangGraph)](#8-checkpoints--rewind-langgraph)
9. [Skills (markdown)](#9-skills-markdown)
10. [Plugins (runtime reload)](#10-plugins-runtime-reload)
11. [Subagents](#11-subagents)
12. [Agent tools (natural language)](#12-agent-tools-natural-language)
13. [Project memory (AGENT.md)](#13-project-memory-agentmd)
14. [Plan review mode](#14-plan-review-mode)
15. [Approval prompts](#15-approval-prompts)
16. [Hooks](#16-hooks)
17. [MCP](#17-mcp)
18. [Background tasks](#18-background-tasks)
19. [Worktree isolation](#19-worktree-isolation)
20. [Example plugins in this folder](#20-example-plugins-in-this-folder)
21. [Unit tests](#21-unit-tests)
22. [Troubleshooting](#22-troubleshooting)
23. [Master checklist](#23-master-checklist)

---

## 1. Prerequisites

From the **agentbuild repo root** (not `example/`):

```bash
pnpm install
pnpm build
cp .env.example .env
```

Edit `.env`:

```env
# Remote model (pick one provider)
AGENTBUILD_MODEL=anthropic:claude-3-5-sonnet-20241022
ANTHROPIC_API_KEY=sk-ant-...

# OR local Ollama (no API key)
# AGENTBUILD_MODEL=ollama:llama3
```

Verify install:

```bash
pnpm test                    # 19 unit tests
pnpm start -- doctor         # health check (CLI only, not /doctor)
pnpm start -- auth status    # API key status
```

**Expected:** build succeeds, tests pass, `doctor` reports model/tools OK.

---

## 2. Start the TUI

```bash
pnpm start
```

**You should see:**
- Full-screen Ink UI (alternate screen buffer)
- Status bar: git branch, project path, model name, token usage
- Welcome message with keyboard hints
- Input prompt at the bottom
- Divider line with `┼` and status on the right (`ready` or `subagent: …`)

**Test basic chat:**

```
give me a one-paragraph overview of this codebase
```

**Test @file mentions:**

```
@README.md summarize this file in 3 bullets
```

**Expected:** file attaches (`⊕ Attached via mention`), agent answers using file content.

**Keyboard shortcuts:**

| Shortcut | Action |
|----------|--------|
| `Enter` | Send |
| `Option+Enter` / `Escape+Enter` | New line |
| `Ctrl+K` | `/help` |
| `Ctrl+L` | Load file hint |
| `Up` / `Down` | Input history |
| `Esc` | Interrupt running agent turn |

---

## 3. Slash commands (all 30+)

Type each command in the TUI. Use `/help` to see the live list.

### Core

| Command | How to test | Expected |
|---------|-------------|----------|
| `/help` | `/help` | Lists all commands + shortcuts |
| `/context` | `/context` | Token usage, attached files, message count |
| `/status` | `/status` | Version, model, session, auth, budget |
| `/config` | `/config` | Shows current agent config |
| `/model` | `/model` | Current model string |
| `/clear` | chat a bit, then `/clear` | Conversation reset; project memory kept |

### Files & context

| Command | How to test | Expected |
|---------|-------------|----------|
| `/files` | `/files` | Lists project files |
| `/files tree 2` | `/files tree 2` | Directory tree depth 2 |
| `/load README.md` | `/load README.md` then `/context` | File attached to context |
| `/detach README.md` | `/detach README.md` | File removed from context |

### Conversation management

| Command | How to test | Expected |
|---------|-------------|----------|
| `/compact` | Long chat, then `/compact` | Older messages summarized |
| `/summary` | `/summary` | Agent writes project summary |
| `/btw what is 2+2?` | `/btw what is 2+2?` | Side answer; main history unchanged |
| `/export` | `/export` | Exports conversation |

### Sessions & undo

| Command | How to test | Expected |
|---------|-------------|----------|
| `/resume` | `/resume` | Lists `.agentbuild/sessions/` |
| `/resume <name>` | `/resume my-session` | Loads named session |
| `/rewind list` | After a file edit | Lists LangGraph + file checkpoints |
| `/rewind` | After edit | Restores previous conversation + files |

### Planning & review

| Command | How to test | Expected |
|---------|-------------|----------|
| `/plan add a hello script` | `/plan add a hello script` | Plan review pane (approve / comment / quit) |
| `/review` | `/review` | Code review workflow |
| `/code-review` | `/code-review src/agent/` | Targeted code review |
| `/diff` | `/diff` | Shows git diff via agent |

### Skills & plugins

| Command | How to test | Expected |
|---------|-------------|----------|
| `/skills` | `/skills` | Lists `.agentbuild/skills/*/SKILL.md` |
| `/skillify demo` | `/skillify demo` | Creates `.agentbuild/skills/demo/SKILL.md` |
| `/plugins` | `/plugins` | Lists loaded plugin commands |
| `/reload-plugins` | Edit a plugin, then `/reload-plugins` | Hot-reload without restart |
| `/greeting:hello Alex` | With `--plugin-dir` (see §10) | Plugin skill runs |

### Power user

| Command | How to test | Expected |
|---------|-------------|----------|
| `/permissions` | Create `permissions.json` (§7) | Shows allow/deny rules |
| `/hooks` | `/hooks` | Lists hook scripts |
| `/init` | `/init` (no existing AGENT.md) | Generates starter AGENT.md |
| `/effort high` | `/effort high` | Raises temperature for reasoning |
| `/effort` | `/effort` | Shows current effort level |
| `/batch` | `/batch` | Batch command runner |
| `/subagent review auth in src/cli/` | `/subagent review auth in src/cli/` | Spawns child agent; divider shows status |

---

## 4. CLI flags & subcommands

All flags work with `pnpm start -- <flags>`.

### Common flags

```bash
# Model override
pnpm start -- -m ollama:llama3

# Project root
pnpm start -- --project /path/to/repo

# One-shot print (no TUI)
pnpm start -- -p "list top-level files"

# JSON output
pnpm start -- -p "what is 2+2" --output-format json

# Auto-approve everything (careful!)
pnpm start -- -p "pnpm test" --yes

# Reasoning effort
pnpm start -- --effort high -p "explain LangGraph checkpoints"

# Limit tool turns
pnpm start -- --max-turns 5 -p "explore src/agent"

# Budget cap (USD estimate)
pnpm start -- --max-budget-usd 0.50 -p "long task"

# Restrict tools
pnpm start -- --allowed-tools read_file,text_search -p "find CodingAgent"

# Extra readable directories
pnpm start -- --add-dir /tmp/shared

# Plugin directory (repeatable)
pnpm start -- --plugin-dir ./example/plugins/greeting

# Git worktree isolation
pnpm start -- -w experiment-branch
```

### CLI subcommands (not slash commands)

```bash
pnpm start -- doctor
pnpm start -- auth status
pnpm start -- update
pnpm start -- --version
```

**Test doctor:**

```bash
pnpm start -- doctor
```

**Expected:** plain-text report for model, tools, project layout. Exit 0 if healthy.

---

## 5. Sessions

Sessions persist in `.agentbuild/sessions/<name>.json`.

### Named session

```bash
pnpm start -- -n experiment-1
```

Chat a few messages, exit (`Ctrl+C`).

### Continue last

```bash
pnpm start -- -c
```

**Expected:** previous messages restored.

### Resume by name

```bash
pnpm start -- -r experiment-1
```

### Inside TUI

```
/resume
/resume experiment-1
```

**Verify on disk:**

```bash
ls .agentbuild/sessions/
```

---

## 6. Print & headless mode

### One-shot print

```bash
pnpm start -- -p "what files are in src/cli/"
```

### Stdin pipe

```bash
cat package.json | pnpm start -- -p "list dependencies"
```

### JSON for scripting

```bash
pnpm start -- -p "summarize README" --output-format json | jq .
```

### Interactive headless (no TUI)

```bash
pnpm start -- --headless
```

Type queries at `›` prompt. Exit with `exit` or `Ctrl+C`.

---

## 7. Permission rules

Create `.agentbuild/permissions.json` in your **project root**:

```json
{
  "allow": {
    "shell": ["pnpm test", "pnpm build"],
    "file_edit": true
  },
  "deny": {
    "shell": ["rm -rf *", "rm -rf /"]
  }
}
```

Restart AgentBuild (or `/reload-plugins` does not reload permissions — restart needed).

```
/permissions
```

**Test allow:** ask agent to run `pnpm test` → auto-approved.

**Test deny:** ask agent to run `rm -rf foo` → blocked.

**Test prompt:** ask agent to run `echo hello` → approval prompt (once / always / deny).

---

## 8. Checkpoints & rewind (LangGraph)

AgentBuild uses **two layers**:

| Layer | Storage | What it saves |
|-------|---------|---------------|
| LangGraph checkpointer | `.agentbuild/langgraph/` | Conversation graph state per step |
| Edit snapshots | `.agentbuild/checkpoints/` | File content before edits |

### Test rewind

1. Ask: `add a one-line comment at the top of src/index.ts`
2. Approve the edit when prompted
3. Run:

```
/rewind list
/rewind
```

**Expected:**
- `/rewind list` shows checkpoint IDs with labels and file counts
- `/rewind` restores messages **and** file content to before the edit

**Restore specific checkpoint:**

```
/rewind <checkpoint-id>
```

---

## 9. Skills (markdown)

Skills are **markdown instructions** in `.agentbuild/skills/`, injected into the system prompt.

### Create a skill

```
/skillify myworkflow
```

**Creates:** `.agentbuild/skills/myworkflow/SKILL.md`

### List skills

```
/skills
```

### Apply skill

Restart AgentBuild (skills load into system prompt at startup), then ask naturally:

```
run the myworkflow skill to check our test setup
```

Skills are **not** slash commands — they guide the agent via system prompt. For invocable `/plugin:skill` commands, use plugins (§10).

---

## 10. Plugins (runtime reload)

Plugins extend AgentBuild with **namespaced slash commands**, **tools**, and **skills**.

### Layout (Claude-compatible)

```
my-plugin/
├── .agentbuild-plugin/plugin.json   # or .claude-plugin/plugin.json
├── skills/
│   └── hello/
│       └── SKILL.md                 # → /my-plugin:hello
└── index.js                         # optional: custom tools + commands
```

### Test bundled example (no compile step)

```bash
pnpm start -- --plugin-dir ./example/plugins/greeting
```

In TUI:

```
/plugins
/greeting:hello Alex
/reload-plugins
```

Edit `example/plugins/greeting/skills/hello/SKILL.md`, then:

```
/reload-plugins
/greeting:hello Alex
```

**Expected:** changes apply **without restart**.

### Test JS plugin (tools + commands)

```bash
pnpm start -- --plugin-dir ./example/plugins/hello
```

Requires `example/plugins/hello/index.js` (compiled AgentPlugin). List with `/plugins`.

### Install to project permanently

Copy plugin into project:

```bash
mkdir -p .agentbuild/plugins/greeting
cp -r example/plugins/greeting/* .agentbuild/plugins/greeting/
pnpm start
```

Then `/greeting:hello` works without `--plugin-dir`.

---

## 11. Subagents

Subagents are child `CodingAgent` instances spawned by the main agent.

### Via slash command

```
/subagent review src/agent/CodingAgent.ts for bugs and summarize findings
```

**Expected:** divider shows `subagent: reviewing...` then `subagent: finished`.

### Via agent tool (natural language)

```
spawn a subagent to run pnpm test and report only failures
```

The agent calls the `spawn_subagent` tool internally.

### How it works

```
User message
  → main CodingAgent (LangGraph)
    → LLM calls spawn_subagent tool
      → new CodingAgent(child)
      → child.invoke(task)
      → report returned to main context
```

Subagents share config/workspace but run with a separate graph session.

---

## 12. Agent tools (natural language)

Ask in plain English — the agent picks tools. Verify in tool output lines.

### Filesystem

```
list files in src/commands/
read src/index.ts
show project tree depth 2
```

### Search

```
search for "PluginManager" in the codebase
find all files named "*.test.ts"
```

### Git

```
git status
show unstaged diff for src/agent/
```

### Shell (approval required unless --yes or permissions)

```
run pnpm test
```

### Web

```
web search langgraph js checkpointer 2026
read https://example.com
```

### Patch / diff preview

```
propose an edit to README.md adding a "Plugins" section
```

### Memory

```
read project memory
write to project memory: always run pnpm test after edits
```

### Background tasks

```
start a background task: sleep 5 && echo done
list background tasks
```

### MCP (if configured)

```
call MCP tool on my-server
```

### Q&A (agent asks you)

When the agent needs clarification, the Q&A pane appears with multiple-choice options. Use arrow keys + Enter.

---

## 13. Project memory (AGENT.md)

On startup, AgentBuild auto-loads the first file found:

1. `AGENT.md`
2. `CLAUDE.md`
3. `AGENTS.md`

### Generate starter memory

```
/init
```

**Or** create `AGENT.md` manually in project root with project conventions.

**Test:** restart AgentBuild and ask `what project rules do you follow?` — it should reference AGENT.md content.

---

## 14. Plan review mode

```
/plan add a scripts/healthcheck.sh that runs pnpm test and pnpm build
```

**You should see the plan review pane:**

| Key | Action |
|-----|--------|
| `a` | Approve — agent executes plan |
| `c` | Comment — revise plan |
| `q` | Quit — abort |

---

## 15. Approval prompts

Triggered for shell commands and file writes/edits/deletes (unless `--yes`, permissions allow, or auto-approve flags).

**Test:**

```
run echo "approval test"
```

**Expected:** prompt with **once / always / deny**.

**Auto-approve edits flag:**

```bash
pnpm start -- --auto-approve-edits
```

File edits skip approval; shell still prompts.

---

## 16. Hooks

Add scripts in `.agentbuild/hooks/`:

| File | When it runs |
|------|--------------|
| `pre-tool.js` / `pre-tool.sh` | Before each tool call |
| `post-tool.js` | After each tool call |
| `post-edit.js` | After file edits |

**Minimal test hook** (`.agentbuild/hooks/pre-tool.sh`):

```bash
#!/bin/sh
echo "[hook] pre-tool: $1" >> /tmp/agentbuild-hooks.log
```

```bash
chmod +x .agentbuild/hooks/pre-tool.sh
```

Restart, trigger any tool, check:

```bash
cat /tmp/agentbuild-hooks.log
```

```
/hooks
```

---

## 17. MCP

Create `.agentbuild/mcp.json`:

```json
{
  "mcpServers": {
    "my-server": {
      "command": "node",
      "args": ["path/to/mcp-server.js"]
    }
  }
}
```

Ask the agent to use MCP via `mcp_call`. Requires a running MCP server.

---

## 18. Background tasks

```
start a background shell task that runs "for i in 1 2 3; do echo tick $i; sleep 1; done"
```

Then:

```
list background tasks
get output of the background task
stop the background task
```

---

## 19. Worktree isolation

Run agent in an isolated git worktree:

```bash
pnpm start -- -w my-experiment
```

**Expected:** agent operates in a new worktree branch; main working tree untouched.

---

## 20. Example plugins in this folder

This `example/` directory includes ready-to-test plugins:

```
example/
├── README.md              ← this guide
├── try.md                 ← quick checklist
└── plugins/
    ├── greeting/          ← manifest + SKILL.md only (no build)
    │   ├── .agentbuild-plugin/plugin.json
    │   └── skills/hello/SKILL.md
    └── hello/               ← JS plugin with tool + command
        └── index.js
```

**Greeting plugin (markdown only):**

```bash
cd /path/to/agentbuild
pnpm start -- --plugin-dir ./example/plugins/greeting
# TUI: /greeting:hello World
```

**Hello plugin (JS tools):**

```bash
pnpm start -- --plugin-dir ./example/plugins/hello
# TUI: /hello-plugin  and agent can call plugin_greet tool
```

---

## 21. Unit tests

Automated tests (no API key needed):

```bash
pnpm test
```

**Covers:**
- Workspace, sessions, permissions, skills loader
- Plugin manager + hot reload (PluginHost)
- Token estimation, file change formatting

**Expected:** 19 tests, all pass.

---

## 22. Troubleshooting

| Problem | Fix |
|---------|-----|
| `Unknown command` for plugin skill | Run with `--plugin-dir` or copy to `.agentbuild/plugins/`, then `/reload-plugins` |
| Skill not in system prompt | Restart TUI (skills load at startup) |
| Plugin JS not loading | Must be `.js` (compile TS first) or use manifest+SKILL.md only |
| Permission rules ignored | Restart after editing `permissions.json` |
| Ollama errors | Run `ollama serve` and `ollama pull <model>` |
| API key errors | `pnpm start -- auth status` and check `.env` |
| `/rewind` no checkpoints | Make a file edit first (checkpoints created before edits) |
| Esc doesn't interrupt | Only works during active agent turn (processing spinner visible) |

**Health check:**

```bash
pnpm start -- doctor
```

---

## 23. Master checklist

Copy and tick off as you test:

### Setup
- [ ] `pnpm install && pnpm build`
- [ ] `.env` configured (API key or Ollama)
- [ ] `pnpm test` — 19 pass
- [ ] `pnpm start -- doctor` — healthy

### TUI
- [ ] TUI starts with status bar + `┼` divider
- [ ] Basic chat works
- [ ] `@file` mention attaches context
- [ ] `Esc` interrupts long turn

### Slash commands
- [ ] `/help`, `/context`, `/status`, `/config`
- [ ] `/files`, `/load`, `/detach`
- [ ] `/compact`, `/summary`, `/btw`, `/clear`
- [ ] `/resume`, `/rewind list`, `/rewind`
- [ ] `/plan` (approve flow)
- [ ] `/permissions`, `/hooks`, `/init`
- [ ] `/skills`, `/skillify`
- [ ] `/plugins`, `/reload-plugins`
- [ ] `/subagent`
- [ ] `/effort`, `/diff`, `/code-review`, `/export`

### CLI
- [ ] `-p` print mode
- [ ] `--output-format json`
- [ ] stdin pipe
- [ ] `--headless`
- [ ] `-c` / `-r` / `-n` sessions
- [ ] `--plugin-dir ./example/plugins/greeting`
- [ ] `--yes`, `--effort`, `--max-turns`
- [ ] `doctor`, `auth status`

### Advanced
- [ ] `permissions.json` allow/deny
- [ ] Checkpoint + `/rewind` after file edit
- [ ] Plugin hot-reload without restart
- [ ] `/greeting:hello` with example plugin
- [ ] Subagent via `/subagent` and natural language
- [ ] Agent tools: search, git, shell, web
- [ ] Plan review approve/comment/quit
- [ ] `AGENT.md` auto-load or `/init`

---

## What AgentBuild is (and isn't)

**AgentBuild is:** a terminal-first, model-agnostic coding agent with TUI, tools, sessions, permissions, LangGraph checkpoints, plugins, and skills.

**AgentBuild is not:** full Claude Code parity (no IDE extension, marketplace, GitHub PR flow, 60+ Claude-only commands).

For architecture details see [AGENT.md](../AGENT.md) in the repo root.