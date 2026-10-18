# TODO

## All-in-One Agent
- [ ] An agent that delegates automatically so users do not need to choose a specific agent (Cowork acts as the all-in-one agent)

### Design & Themes
- [x] Improve the design
- [x] Simplify the design
- [x] Light theme
- [x] Build custom theme

### Data Import
- [x] Copy data from ChatGPT and Claude (in review: PR #70; import exports in Settings → Chat history, see `docs/chat-import.md`)
- [x] Copy data from other browsers like ChatGPT

### Chat Management
- [x] Chat rename, delete, and pin
- [x] Allow to edit message and start new message just like the ChatGPT
- [x] (in review) Show how long the agent has been working on a turn, like Claude Code (see `docs/desktop_modes.md`, Turn timer)
- [x] (in review) Approvals and questions show inside the chat instead of a popup, like Claude (see `docs/desktop_modes.md`)
- [x] (in review) Files open on an in-app page like Settings instead of a popup (see `docs/code-workspace.md`)
- [x] (in review) Hand a task from Side Chat to the main chat with one click (see `docs/code-workspace.md`)
- [x] (in review) Text fits in every panel and window size; a real-app check catches overflow (see `docs/desktop_modes.md`)

### Voice & Interactive Features
- [x] Interactive call mode like ChatGPT
- [x] Type while speaking
- [x] Pets like ChatGPT (Crews)

---

## Architecture & Hosted Platform

### Hosted Platform
- [x] Hosted web platform — multi-tenant auth, Postgres storage, sandbox runner (`apps/server`, `apps/web`; see `docs/web-app.md`)
- [ ] Hosted connectors — MCP connectors and OAuth on the web (see `docs/web_todo.md`)

### Hosted Web Surfaces
- [ ] Web Code — GitHub/GitLab repo connect, edit via API + ephemeral workspace
- [x] Web Chat — general chat with BYOK keys, workspaces, attachments and a sandbox terminal (basic version done)
- [ ] Web Chat connectors — read-only agent over connected repos & docs
- [ ] Web Cowork — document connectors instead of local folders
- [ ] Web Design — browser canvas, state in hosted DB
- [ ] Web Datahub — datasets, templates, runner UI in browser
- [ ] Web Finance — financial tools & datasets in browser
- [ ] Web Diagram — Mermaid editor + LLM assist in browser
- [ ] Web Integration — connector management & SaaS actions in browser
- [ ] Web Server — remote host management UI on hosted platform

---

## Agents & Capabilities

### Datahub
- [ ] Webhook Dispatch for Scheduled Changes — optionally provide an HTTP POST Webhook URL in Schedule settings. When a run finishes with changes or quality failures, dispatches a compact JSON payload with run metrics and added/removed/updated item summaries to Slack, Discord, Zapier, or n8n.

### Finance
- [x] (in review: PR #69) Portfolios: holdings in a workspace, valued at live prices and converted to the workspace currency (see `docs/finance.md`)
- [x] (in review: PR #69) Finance tools: prices, daily history, FX rates, conversion and historical risk (`finance_market`; Twelve Data or Alpha Vantage with the user's key, Frankfurter for FX)
- [x] (in review: PR #69) Multi-currency holdings with cited exchange rates (no invented FX rates)
- [x] (in review) Fundamentals: company profile, key statistics and earnings from the price provider, within the user's plan (see `docs/finance.md`)
- [x] (in review) Statements: import brokerage statements and positions from CSV/XLSX into holdings (see `docs/finance.md`)
- [x] (in review) Portfolio-level risk (correlation, portfolio volatility) and value over time for today's holdings (see `docs/finance.md`)
- [x] (in review) Multi-currency transactions: imports in several currencies are converted at each day's published rate, keeping the original amount (see `docs/finance.md`)
- [ ] Read-heavy + connector APIs; delegate coding to Code agent

### Server
- [x] (in review) Server tools in Code and Cowork: install and configure software on remote/VPS hosts, save a machine from the chat (see `docs/server-agent.md`)
- [x] (in review) Debug errors via logs, process status, service restarts
- [x] (in review) Log watches with alerts (no model per check); scheduled checks run through Schedules
- [x] (in review) Remote shell only (SSH, WSL); passwords pasted in the chat are taken out before the model sees them
- [ ] A separate Server agent and `delegate_to_server`: dropped after review, the tools live in Code and Cowork
