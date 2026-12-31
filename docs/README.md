# Documentation Index

Documentation for using and extending FlexCrew. New here? Read the [setup guide](setup.md), then the [Terminal CLI](cli.md) or [Code workspace](code-workspace.md) guide. To work on FlexCrew itself, see the [contributor guide](../CONTRIBUTING.md).

## Skills

**[Agent skills: getting started](skills.md)** covers the built-in library, @ mentions, custom workflows, readiness diagnostics, and artifact previews.

- [Skill diagnostics](skill-diagnostics.md) — status meanings, dependency probes, and runtime blockers.
- [Skill source confidentiality](skill-confidentiality.md) — private instructions, display boundaries, and protection limits.

## Features

- **[Terminal CLI](cli.md)**: options, scripts and CI, slash commands and shortcuts.
- **[Code workspace](code-workspace.md)** — everything around a Code or Cowork chat: several chats working at once, a worktree per chat, racing models on a task, nested chats, specialists (parallel, background, your own), permission modes including Plan and Auto, the terminal, panes beside the chat, Changes and `/code-review`, pull requests with Auto-fix, the Tests pane, timeline and fork, agent memory, spending limits, and `flexcrew://` links.
- **[Remote machines (SSH, WSL)](remote-sessions.md)** — Code chats that work in a folder on another machine.
- **[Remote machines in Code and Cowork](server-agent.md)**: save a machine from the chat, look after its services, packages, logs and config files, and log watches that alert you.
- **[Local code index](code-index.md)**: how the index works, languages and benchmarks.
- **[DataHub](datahub.md)**: web templates, scheduled runs, change alerts, comparing runs and the browser proxy.
- **[Diagram Studio](diagrams.md)**: Mermaid workbooks, sketch mode and exports.
- **[Connected apps in Cowork](integration.md)**: connectors, sign-in and permissions.
- **[Private mode](private-mode.md)**: working offline with a local model.
- **[Desktop settings](desktop-settings.md)** — what each Settings section controls.
- **[Finance](finance.md)** — cash analysis workspaces, imports, budgets, scenarios, records editing, investment holdings with live prices and exchange rates, and agent proposals.
- **[Import chats from ChatGPT and Claude](chat-import.md)**, bringing your exported conversations into the Chat tab.
- **[Voice, calls, Read aloud & Desktop Crew](voice.md)** — dictation, voice calls (your chat model or live OpenAI/Gemini), offline speech, the Desktop Crew, building the native speech helper, and troubleshooting.

## Architecture and setup

1. **[System Architecture](architecture.md)** — Monorepo packages, stack, design principles
2. **[Setup & Configuration Guide](setup.md)** — Installation, environment variables, provider configs, running CLI & Desktop
3. **[Agent Lifecycle & Execution Flow](agent_lifecycle.md)** — Startup, invoke, checkpoints
4. **[Tool Execution & Hook System](tool_execution.md)** — Tool wrapping, hooks, execution routing
5. **[Multi-Agent Architecture](multi_agent.md)** — Primary vs specialist agents, roles, orchestration
6. **[Guardrails](guardrails.md)** — Six policy layers, permissions, command blocks
7. **[VM Execution](vm_execution.md)** — Host vs VM vs Docker shell isolation and native Hypermachine
8. **[Desktop Modes & UI Architecture](desktop_modes.md)** — Chat, Cowork, Code, Design workspaces, IPC bridge, and UI components
9. **[Where FlexCrew keeps its data](storage.md)**: folders, permission rules and upgrades
10. **[Execution providers](../VM_CONFIGURATION.md)**: native VM, Docker and Lima
11. **[Web app](web-app.md)**, its [server](server-plan.md) and [deployment](deploy.md) (in progress)
12. **[TODO: Deliverable Tools](TODO-deliverable-tools.md)** — Real `.pptx`, `.docx`, PDF exports (future work)
