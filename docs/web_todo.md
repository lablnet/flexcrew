# Web app: to do

The initial version (auth, chats, workspaces, BYOK keys, attachments, sandbox) is done. See `docs/web-app.md` and `docs/server-plan.md`.
This list is what comes next.

## Modes and features from desktop

* [x] Add the DataHub mode
* [x] Add the Finance mode
* [x] Add the Design mode
* [x] Add the Diagram mode
* [x] Add the Cowork mode (mode switcher, skills, connected apps UI)
* [x] Skills (`SKILL.md`, `@skill` mention expansion, Settings → Skills)
* [x] MCP connectors UI (Settings → Connectors; server-side OAuth/tool execution pending)
* [x] Voice: browser dictation, read-aloud TTS, and Voice settings
* [x] Slash commands (`/new`, `/export`, `/mode`, `/theme`, `/settings`, `/help` with autocomplete menu)
* [x] Scheduled tasks UI with cron & webhook URLs (server-side runner pending)
* [ ] Sub-agents and delegation (requires server `BaseAgent` migration)

## Product

* [ ] Sync chats between desktop and web
* [ ] Managed model keys (no BYOK) with billing and usage metering
* [ ] LLM-generated chat titles
* [ ] Share a chat or workspace by link
* [x] Export a chat (Markdown)
* [x] Pin and archive chats, and bulk actions in a chat history settings page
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
