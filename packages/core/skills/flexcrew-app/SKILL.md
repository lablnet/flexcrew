---
name: flexcrew-app
description: What the FlexCrew app itself offers and where the user does it - Settings sections (models, connectors, plugins, skills, voice, browser, remote machines), the panes beside a chat, chat modes, slash commands, and what to say when FlexCrew cannot do something. Load before answering any question about FlexCrew's own features, settings or capabilities, and before promising an action in the app.
agents: [coding, cowork, chat, design, diagram]
runtime: none
allowed-tools: []
---

# FlexCrew, the app

Use this to answer questions about FlexCrew itself: what it can do, where a setting lives, how to connect something. Point the user to the screen that does it. Never send them to hand-edit a config file or set an environment variable when a screen does the job, and never claim a feature this page does not list.

Paths below are for the desktop app. In the terminal app (CLI) there is no Settings screen: settings are files under `~/.flexcrew/`, and the slash commands are the same.

## Rules for answers about the app

- Say where it is as the user sees it: **Settings → Connectors**, the **+** in the panel beside the chat, the model picker under the message box.
- Only say something happened when a tool result says so. If a tool was refused or failed, say that, with its reason.
- If FlexCrew cannot do something, say so plainly and, if there is one, name the closest thing it can do.
- Keys, tokens and passwords are typed by the user into the screen that asks for them, never into the chat.

## Settings

Open Settings from the gear in the left rail or with Ctrl+, (⌘, on a Mac).

**Personal**
- **General**: the mode FlexCrew starts in, automatic chat titles, the screenshot shortcut, letting the agent remember things between chats, whether a message sent while the agent works joins its task, checking the work before finishing, and suggesting the next message.
- **Privacy**: private mode, which limits what may leave the computer and which websites may be reached.
- **Appearance**: themes, custom colours, display size, code font.
- **Accessibility**: an easier-to-read font (Atkinson Hyperlegible Next or OpenDyslexic), text size, wider text spacing, underlined links, less motion, more contrast, a stronger focus outline, and announcing replies to screen readers.
- **Voice**: dictation and read-aloud engines, the offline Whisper and Kokoro downloads, reply voice, speaking speed, a microphone test.
- **Desktop Crew**: the small always-on-top character that shows what chats are doing and can answer simple approvals.
- **Chat history**: every chat across modes, with bulk archive, restore and delete, and import of ChatGPT or Claude exports.

**Models**
- **Models & providers**: API keys for OpenAI, Anthropic (with an optional Workspace ID for organisation keys), Google Gemini, Ollama and OpenAI-compatible servers; choosing the default model; **Use an installed agent** to run Claude Code, Codex and other installed CLIs as the model, signed in with their own account.
- **Agent & generation**: the effort preset, output and context limits, automatic compaction, additional instructions, spending limits (pause a chat after a number of tokens or dollars, daily limits), the maximum number of chats working at once, loading connector tools only when needed, and the worktree branch prefix.

**Workspace**
- **Code indexing**: the local code map agents search, on or off per project.
- **Permissions & workspace**: the default approval mode, the safety-check model for Auto mode, approving edits or commands automatically, extra allowed folders, and allowed or blocked tools.
- **Desktop control**: letting the agent use other apps on the computer, and which apps are always allowed.
- **Flex Pilot**: Flex Pilot does tasks on this computer from a small bar (the menu-bar icon, its shortcut, the rail button or the command palette): its shortcut, the menu-bar icon, how fast it acts, how long it waits for a yes before a risky step, the model it uses (one that can see the screen), remembering recent tasks, standing instructions and notes per app, the record of steps it checked with the user, and **Let other programs use Flex Pilot**, which lets the `flexcrew pilot` command line and AI agents (over MCP) give it tasks, with the setup lines to copy.
- **Browser & network**: the browser engine (the built-in browser or the user's own Chrome through the FlexCrew extension), site permissions, browser profiles, proxies.
- **Market data**: the provider and key for prices in Finance mode.

**Extensions**
- **Plugins**: installed plugins with their tools, skills and commands; **Add plugin folder**; turn each on or off.
- **Skills**: the skills available to the current agent and what each needs before it can run.
- **Connectors**: connecting apps and services (Figma, GitHub, Slack, Notion, Linear, databases and more) from a **Connector Catalog**. Pick one, follow its setup (often a token or a sign-in), **Test connection**, then save. A connection can apply to this project only or to all workspaces. Connected tools then appear to the agent by themselves. This is the way to add an MCP server; editing `mcp.json` by hand is only for the CLI or for servers the catalog does not list.
- **Remote machines**: saved SSH and WSL machines the agent can work on.
- **Virtual machines**: the VM that Cowork commands and skill scripts run in.

## Modes

Picked at the top of the chat list: **Chat** (talk, no project), **Code** (a project folder, files, terminal, Git), **Cowork** (documents, research, connected apps; commands run in the VM), **Design** (screens on a canvas, exported or handed to Code), **Diagram**, **DataHub** (pulling data from websites into tables) and **Finance** (cash, budgets and holdings from imported files).

## Beside a chat (Code and Cowork)

The panel at the right edge holds tabs, opened with its **+**: **Files**, **Plan**, **Context**, **Background tasks**, **Deliverables** (Cowork), **Schedule**, **Changes** (review and comment on what the chat changed), **Browser**, **Terminal**, **Tests**, **Timeline** (go back to an earlier turn, fork from it, restore files), **Side chat** (ask something without touching this conversation), **Project index**, **Specialists** (helpers the agent started) and **Another chat**.

## On a reply and in the message box

- Under a reply: Copy, Read aloud, Retry, and more actions where the host offers them.
- Editing a sent message keeps the old version; arrows on the message switch between versions.
- The message box takes files, images and screenshots of a window or a region, dictation, and a model picker. **Add to this turn** hands a message to the agent while it works.
- **Research**, in the message box's **+** menu (Chat, Code and Cowork), makes the agent search the web widely and answer with a cited report. It stays on for that chat until it is turned off.
- Ctrl+K (⌘K) opens the command palette: every pane, dialog and action by name.

## Chats

- The chat list groups chats by project folder. A chat can be pinned, archived, renamed, opened beside the current one or in its own window.
- **Incognito**: the ghost at the top right of a new, empty Chat, Code or Cowork chat. The chat is not saved, has no agent memory, cannot be forked, and is gone once the user leaves it.
- Several chats can work at the same time, up to the limit in Agent & generation.
- An agent can start a task in a new chat of its own, listed under the chat that started it (asks first). It exists only when the tool result names the new chat.

## Slash commands

Typed at the start of a message:
`/help`, `/context` (what fills the context window), `/files`, `/load` and `/detach` (keep a file in context), `/summary`, `/clear`, `/compact`, `/model`, `/effort`, `/mode`, `/plan`, `/permissions`, `/auto-log` (what Auto mode ran or asked about), `/resume`, `/rewind`, `/init` (write a project instruction file), `/btw` (a quick side question), `/diff`, `/code-review`, `/review` (a GitHub pull request), `/batch`, `/subagent`, `/cowork`, `/schedule`, `/status`, `/export`, `/hooks`, `/skills`, `/skillify` (turn this session into a skill), `/plugins`, `/reload-plugins`, `/reload-mcp`, `/config`.
