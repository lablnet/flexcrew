# Documentation Index

Documentation for using and extending FlexCrew.

Start with **[Agent skills: getting started](skills.md)** for the built-in library, @ mentions, custom workflows, readiness diagnostics, and artifact previews.

- [Skill diagnostics](skill-diagnostics.md) — status meanings, dependency probes, and runtime blockers.
- [Skill source confidentiality](skill-confidentiality.md) — private instructions, display boundaries, and protection limits.

## Features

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
9. **[TODO: Deliverable Tools](TODO-deliverable-tools.md)** — Real `.pptx`, `.docx`, PDF exports (future work)