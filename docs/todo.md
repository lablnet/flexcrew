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
- [ ] Finance agent — financial-sector workflows (markets, portfolios, statements, reporting)
- [ ] Finance tools — prices, fundamentals, FX, risk metrics (TBD per connector/API)
- [ ] Read-heavy + connector APIs; delegate coding to Code agent
- [ ] Multi-currency workspaces (today one currency per workspace; no invented FX rates)
- [ ] Markets / portfolios / statements — prices, fundamentals, FX, risk metrics (needs connectors/APIs)

### Server
- [ ] Server agent — install & configure software on remote/VPS hosts only
- [ ] Debug errors via logs, process status, service restarts
- [ ] Scheduled log monitoring (tail, pattern alerts, reports)
- [ ] Remote shell tier only (SSH); no local filesystem
- [ ] Delegate from Code/Cowork/Datahub (`delegate_to_server`)
