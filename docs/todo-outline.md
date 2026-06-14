# FlexCrew — Todo

`[x]` done · `[ ]` planned

---

## Desktop agents (done)

### Code

- [x] Code agent — filesystem, git, shell, search, patch, workflow tools
- [x] Code tab — workspace folder picker + file tree sidebar
- [x] Code tab — progress panel (`plan_task` / `update_todos`)
- [x] Code tab — background tasks panel
- [x] Code tab — session context file list
- [x] Code tab — multiline input (Shift+Enter newline, Enter send)
- [x] Code tab — auto-growing textarea
- [x] Code tab — file & directory attachments
- [x] Code tab — slash command autocomplete
- [x] Code agent — delegate to Cowork (`delegate_to_cowork`)

### Chat

- [x] Chat agent — read-only Q&A (web, read files, search, git read-only)
- [x] Chat agent — no shell, edits, or orchestration tools
- [x] Chat tab — dedicated sessions in sidebar
- [x] Chat tab — multiline input + file attachments
- [x] Chat tab — Q&A modal for clarifying questions

### Cowork

- [x] Cowork agent — documents, folders, research synthesis
- [x] Cowork tools — `organize_folder`, `export_deliverable`, `create_document`, `create_presentation`, `create_spreadsheet`
- [x] Cowork — projects (SQLite), per-project sessions, deliverables tray
- [x] Cowork — connected folders + primary workspace
- [x] Cowork — VM/Docker sandboxed execution
- [x] Cowork agent — delegate to Code (`delegate_to_coding`)
- [x] Cowork — scheduled tasks (create, run, history)
- [x] Cowork — projects page (CRUD)
- [x] Cowork — Ask/Act permission UI in input bar (wired to `permissionMode`)

### Design

- [x] Design agent — live canvas UI/UX
- [x] Design tools — `update_design_canvas`, `read_design_canvas`, `validate_design`, `export_design`, `place_reference_image`
- [x] Design — layers panel + inspector
- [x] Design — export SVG, Figma JSON, Adobe XD JSON
- [x] Design — workspace folder picker
- [x] Design — split chat + canvas, fullscreen mode
- [x] Design — live canvas IPC updates

---

## Core platform (done)

- [x] Base agent — LangGraph, checkpoints, token budget
- [x] Agent factory — Code, Chat, Cowork, Design
- [x] Specialist agents — spawn short-lived helpers (`spawn_subagent`) for research, review, test-runner
- [x] Orchestration — `spawn_subagent`, `delegate_to_coding`, `delegate_to_cowork`, `plan_task`, `update_todos`
- [x] Shell pipeline — host / VM / Docker with command policy
- [x] Guardrails + permission rules
- [x] MCP — global + project merge, `mcp_call`, CLI `flexcrew mcp`
- [x] Skills, plugins, hooks
- [x] Sessions in SQLite with JSON migration
- [x] Checkpoints + `/rewind`
- [x] Model-agnostic LLM (OpenAI, Anthropic, Gemini, Ollama)

---

## Clients (done)

### CLI / TUI

- [x] Ink TUI — status bar, approvals, input history
- [x] Multiline input (Option+Enter / Escape+Enter)
- [x] Plan review, Q&A, print/headless/json output

### Desktop

- [x] Electron agent in main process + IPC
- [x] Sidebar tabs — Chat, Cowork, Code, Design
- [x] Streaming chat, tool blocks, diffs, specialist panel
- [x] Approval modal, voice input, attachments, context meter
- [x] Desktop Computer Use — `desktop_observe`, `desktop_accessibility`, `desktop_act`, per-app allowlist, live HUD & emergency stop, native helpers (macOS/Windows/Linux)

---

## Architecture (planned)

### Storage providers

- [x] Storage provider interface — sessions, messages, schedules, projects, checkpoints, datasets
- [x] Storage provider factory — select backend by deployment (desktop local vs hosted web)
- [x] SQLite provider — desktop/local (extract current stores from core)
- [x] Postgres provider — hosted web, multi-tenant
- [x] Move session, schedule, cowork, datahub stores out of core behind provider

### Connectors

- [x] Connector interface — auth, capabilities, expose tools to agents (unified with MCP standard)
- [x] Connector registry + per-user / per-workspace connection store & catalog presets
- [x] Connector tool factory — generate agent tools from active connectors via McpToolFactory
- [x] GitHub connector — repo read/write & pull request triage (@modelcontextprotocol/server-github)
- [x] GitLab connector — repo read/write, pipelines & merge requests (@modelcontextprotocol/server-gitlab)
- [x] Google connector — Gmail, Calendar, Meet & Drive (Google Workspace / Drive MCP presets)
- [x] Zoom connector — meetings, transcripts & AI summaries
- [x] Cowork connectors — Drive, Notion, Slack, Dropbox (docs & files via MCP presets)

### Data runner

- [x] Template runner service — execute saved automation templates on demand (user or LLM triggered)
- [x] Stepwright integration — declarative Playwright scrape/extract flows as reusable templates (`library/stepwright`)

### Hosted platform

- [ ] Hosted web platform — multi-tenant auth, Postgres storage, connector + runner infrastructure

---

## Hosted web surfaces (planned)

- [ ] Web Code — GitHub/GitLab repo connect, edit via API + ephemeral workspace
- [ ] Web Chat — read-only agent over connected repos & docs
- [ ] Web Cowork — document connectors instead of local folders
- [ ] Web Design — browser canvas, state in hosted DB
- [ ] Web Datahub — datasets, templates, runner UI in browser
- [ ] Web Finance — financial tools & datasets in browser
- [ ] Web Diagram — Mermaid editor + LLM assist in browser
- [ ] Web Integration — connector management & SaaS actions in browser
- [ ] Web Server — remote host management UI on hosted platform

---

## Agents (planned)

### Datahub (desktop implemented)

- [x] Datahub agent — acquire, store, and refresh user datasets
- [x] Save Stepwright templates per data source (scrape, extract, paginate, parallel flows)
- [x] Run template on demand when user or LLM needs fresh data
- [x] Dataset catalog, run history, scheduled re-fetch
- [x] Tools — `list_datasets`, `run_template`, `save_template`, `validate_template`, `discover_and_extract`
- [x] Point-and-click template builder with multi-page pagination & detail link extraction
- [x] Deterministic field quality rules & versioned policies
- [x] Post-extraction field cleaning & normalization transformers (`parse_number`, `strip_whitespace`, `regex_extract`)
- [x] Visual run comparisons with worker caching & "Export Changes Only" (Excel, CSV, JSON)
- [ ] Webhook Dispatch for Scheduled Changes — optionally provide an HTTP POST Webhook URL in Schedule settings. When a run finishes with changes or quality failures, dispatches a compact JSON payload with run metrics and added/removed/updated item summaries to Slack, Discord, Zapier, or n8n.

### Finance

- [ ] Finance agent — financial-sector workflows (markets, portfolios, statements, reporting)
- [ ] Finance tools — prices, fundamentals, FX, risk metrics (TBD per connector/API)
- [ ] Read-heavy + connector APIs; delegate coding to Code agent

### Diagram

- [x] Diagram agent — create and edit diagrams from Mermaid source
- [x] Tools — `read_diagram`, `update_diagram`, `validate_mermaid`, `export_diagram`
- [x] LLM generates/edits Mermaid (flowchart, sequence, ER, architecture)
- [x] Export PNG, SVG, PDF from Mermaid

### Cowork connected apps

- [x] Connected-app workflows inside Cowork using existing SaaS connectors (Gmail, GMeet, Zoom, calendars, CRMs)
- [x] Cowork document/skill/VM tools plus scoped connector/file access; explicit approval for connector actions and additional paths; existing Cowork execution policy retained
- [x] Workspace-scoped API credential references and OAuth tokens; public native HTTP OAuth supports PKCE sign-in, refresh, and disconnect
- [x] Cowork connector specialists — email, calendar, meetings, CRM via `spawn_subagent`, inheriting parent access limits without recursive delegation
- [x] Regression tests and [Cowork connector documentation](integration.md)
- [x] Cowork consolidation verification — monorepo build, desktop type checks, focused connector/approval tests, and legacy-history checks
- [ ] Full-suite follow-up — four storage migration/schedule assertions failed in the broader regression run

### Server

- [ ] Server agent — install & configure software on remote/VPS hosts only
- [ ] Debug errors via logs, process status, service restarts
- [ ] Scheduled log monitoring (tail, pattern alerts, reports)
- [ ] Remote shell tier only (SSH); no local filesystem
- [ ] Delegate from Code/Cowork/Datahub (`delegate_to_server`)

---

## Improvements (planned)

- [x] Real `.pptx` / `.docx` deliverables (OOXML `.docx`/`.pptx` + `.xlsx` + Markdown/CSV)
- [x] Zero-setup bundled hypervisor VM (hypermachine)
- [x] LLM-powered `/compact` summarization
- [x] Desktop model picker (today hardcoded label)
- [x] Wire Cowork & Code Ask/Act UI to `permissionMode`
- [x] Update docs for four desktop tabs (Chat, Cowork, Code, Design)
- [x] Design export — true binary `.fig` / `.xd` (`.fig` `fig-kiwi` `canvas.fig` + `.xd` DCX/UCF `graphicContent.agc`)
- [x] Supervisor auto-delegate — better desktop surfacing

---

## Workflow

```mermaid
flowchart TB
    subgraph clients["Clients"]
        Desktop["Desktop app<br/>Electron + SQLite"]
        Web["Hosted web<br/>Browser + Postgres"]
        CLI["CLI / TUI"]
    end

    subgraph arch["Architecture layer"]
        SPF["Storage provider factory"]
        SQLite[("SQLite")]
        Postgres[("Postgres")]
        CR["Connector registry"]
        TR["Template runner<br/>Stepwright"]
    end

    subgraph agents["Agents"]
        Code["Code agent"]
        Chat["Chat agent"]
        Cowork["Cowork agent"]
        Design["Design agent"]
        Datahub["Datahub agent"]
        Finance["Finance agent"]
        Diagram["Diagram agent"]
        Integration["Integration agent"]
        Server["Server agent"]
        Spec["Specialist agents<br/>spawn_subagent"]
    end

    subgraph exec["Execution tiers"]
        Host["Host shell"]
        VM["VM / Docker"]
        SSH["Remote SSH"]
        API["Connector APIs"]
    end

    Desktop --> SPF
    Web --> SPF
    CLI --> SPF
    SPF --> SQLite
    SPF --> Postgres

    Desktop --> Code & Chat & Cowork & Design
    Web --> Code & Chat & Cowork & Design & Datahub & Finance & Diagram & Integration & Server
    CLI --> Code & Cowork

    CR --> Integration & Cowork & Finance & Code
    TR --> Datahub
    Datahub --> TR

    Code -->|delegate_to_cowork| Cowork
    Cowork -->|delegate_to_coding| Code
    Code & Cowork & Datahub -->|delegate_to_server| Server
    Integration --> Spec

    Code --> Host & VM
    Cowork --> VM
    Server --> SSH
    Datahub --> TR
    Integration & Finance --> API
    Chat --> Host

    TR -.->|Playwright scrape| API
```
