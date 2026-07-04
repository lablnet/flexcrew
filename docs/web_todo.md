# Web app: to do

The initial version (auth, chats, workspaces, BYOK keys, attachments, sandbox) is done. See `docs/web-app.md` and `docs/server-plan.md`.
This list is what comes next.

## Modes and features from desktop

* [ ] Add the DataHub mode
* [ ] Add the Finance mode
* [ ] Add the Design mode
* [ ] Add the Diagram mode
* [ ] Add the Cowork mode (documents, research, connected apps)
* [ ] Skills (`SKILL.md`, `use_skill`, `search_skills`) running through the sandbox
* [ ] MCP connectors and OAuth (Settings → Connectors)
* [ ] Voice: dictation, read aloud and call mode
* [ ] Slash commands (`/compact`, `/init`, `/rewind`, and others)
* [ ] Scheduled tasks and recurring runs
* [ ] Sub-agents and delegation

## Product

* [ ] Sync chats between desktop and web
* [ ] Managed model keys (no BYOK) with billing and usage metering
* [ ] LLM-generated chat titles
* [ ] Share a chat or workspace by link
* [ ] Export a chat (Markdown, PDF)
* [ ] Pin and archive chats, and bulk actions in a chat history settings page
* [ ] Project instructions and memory per workspace

## Backend

* [ ] Rotate `SECRETS_MASTER_KEY` (key versions, re-encrypt saved keys)
* [ ] Rate limiter shared across API instances (Redis)
* [ ] Switch the web agent loop to the core `BaseAgent` once its process-global state is made per-agent
* [ ] Per-user quotas for workspaces, runs and storage, with a usage page
* [ ] Audit log for account and key changes
* [ ] Metrics and tracing (request rate, run duration, errors)

## Launch and operations

* [ ] Test against a real hosted Supabase project and a real SMTP inbox
* [ ] Deploy the API, the web app and the sandbox runner, following `docs/deploy.md`
* [ ] Run the `docs/deploy.md` pre-launch checklist (CORS, backups, alerts)
* [ ] Add end-to-end browser tests (signup, chat, workspace)
* [ ] Test with a real provider (OpenAI, Anthropic, Gemini, Ollama)
* [ ] Add a seed script: demo user, fake-model provider and a sample workspace
