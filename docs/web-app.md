# FlexCrew web app

`apps/web` (React + Vite) talks to `apps/server` and shares its design system with the desktop app through `packages/ui`.

## Try it locally

Requirements: Docker running, `pnpm install` done.

```bash
pnpm --filter @flexcrew/server supabase:start    # Postgres, Auth, Storage (S3), Mailpit; prints keys
```

1. Copy the printed values into `apps/server/.env` (see `.env.example`: S3 key/secret) and `apps/web/.env.local` (`VITE_SUPABASE_ANON_KEY` = the publishable key).
2. Start the pieces (separate terminals):

```bash
pnpm --filter @flexcrew/server dev          # API on :8080
pnpm --filter @flexcrew/web dev             # web on :5173
pnpm --filter @flexcrew/server dev:fake-llm # optional: fake OpenAI-compatible model on :9099
```

3. Open http://localhost:5173, sign up (local Supabase auto-confirms; mail goes to Mailpit at :54424), then in **Settings** add a provider:
   OpenAI / Anthropic / Gemini with your key, or **OpenAI-compatible** with base URL `http://127.0.0.1:9099` for the fake model
   (set `ALLOW_PRIVATE_MODEL_HOSTS=true` and `SANDBOX_ENABLED=true` in `apps/server/.env` for local use).
4. Create a **Workspace**, attach it to a chat, and ask the agent to create a file. Use the workspace page for the editor and the sandbox terminal.

## What exists

| Area | Notes |
|---|---|
| Auth | Supabase signup/login and a full password-reset flow (email link → “Choose a new password”) in the browser; the API verifies JWTs against the project JWKS (no per-request network call) |
| Account | Display name, export all my data (JSON), delete account (files, rows and identity) |
| Chats | Create, rename, pin, archive, delete, full-text search, history persisted in Postgres, read-only share link (`/s/<token>`, messages only, can be turned off; `chat_shares`) |
| Editing | Edit a sent message into a new version, flip between versions (“‹ 2 / 3 ›”), Retry creates a new version of the prompt |
| Attachments | Images (sent to vision models) and text files (inlined) with magic-byte checks, quotas, owner-only download |
| Runs | Streaming replies over SSE, tool steps, cancel, resume after reload, history trimming to a budget, one run per chat, a running turn timer with "Took 1m 05s" afterwards (see `docs/desktop_modes.md`, Turn timer) |
| Scale-out | Run events, heartbeats, cancellation and admission limits live in Postgres, so any API instance can serve any run |
| BYOK | Per-user provider keys, encrypted at rest, write-only; endpoints guarded against SSRF (DNS-pinned, no redirects) |
| Workspaces | Files in S3-compatible storage with path guard and quotas; editor in the web UI |
| Sandbox | `run_command` tool and terminal; locally Docker, in production a separate runner service (`docs/deploy.md`) |
| Limits | Per-user API rate limit, run-start rate limit, concurrent runs and sandbox commands per user |
| UI | Shared `@flexcrew/ui`: desktop-parity `ShellRailFrame`, date-grouped `SessionSidebar`, `ModeSelect`, `CommandPalette` (⌘K), global shortcuts (⌘B, ⌘,, ⇧⌘N), full Custom Theme Builder + Display scaling (`AppearanceSettings`), searchable `SettingsLayout`, transcript, markdown/code/diff blocks, slash commands, voice dictation & read-aloud |
| Surfaces | Chat, Code (split-dock workspace files + inline editor + sandbox terminal), Cowork, Design Studio (canvas, layers, inspector, SVG/JSON export), Diagram Studio (Mermaid editor, live SVG preview, export), DataHub (datasets, CSV/JSON import/export, records table), Finance (multi-currency holdings, Frankfurter FX), Scheduled Tasks (cron + webhook URLs) |
| Settings | Appearance & Custom Theme, BYOK Providers, Chat History (filters + bulk archive/restore/delete), Import Data (ChatGPT/Claude `conversations.json`), Connectors (HTTP/SSE MCP), Skills (`@skill` expansion), Voice, Account & Privacy |

## Agent on web

The web agent loop (`apps/server/src/apps/runs/service/agentLoop.ts`) is its own small loop, not core's `BaseAgent` (process-global state). Its tools:

- Workspace files and the sandbox `run_command` (when a workspace is attached).
- `web_search` and `read_url` (`webTools.ts`: public addresses only, checked at connect time, results marked as untrusted).
- `ask_multiple_choice` (a question card in the chat) and `wake_me_later` (1-60 minutes; one waiting per chat, at most 5 wake-ups per chat per 6 hours; `chat_wakeups` table, claimed by whichever instance's `WakeUpSupervisor` sees it first; the chat shows a banner with Cancel).
- `save_memory` / `read_memory` / `delete_memory`, `list_skills` / `use_skill`, `update_todos` (`userTools.ts`, scoped to the user in server code).
- Remote MCP tools from Settings → Connectors (guarded fetch).
- `spawn_subagent`: a specialist with read-only tools and a step budget.
- Studio modes `design`, `diagram`, `datahub`, `finance` (`studioTools.ts`): the run endpoint accepts them and adds that studio's tools. The studio assistant bars call `POST /api/quick/studio`, which runs the same loop and edits the user's own documents; the design tools return a layout report (overlaps, overflow, outside frame).
- Scheduled tasks run the agent loop (user tools, web tools, MCP tools) with an optional per-schedule `provider:model`.

## Known gaps

- Desktop ↔ web chat sync and managed (non-BYOK) model access with billing — deliberately deferred.
- Approvals: with Approvals on "Ask first" (default, Settings → Preferences; "Smart" runs file writes and read-only commands unasked and still asks for the rest, "Never ask" runs everything) file writes/deletes, sandbox commands, connector calls and holding removals wait for Allow or Deny in the chat (`interactions.ts`, table `run_interactions`, answered through `POST /api/runs/:runId/interactions/:id`; a wait ends as denied after 10 minutes). A file-write approval can be remembered with "Always allow file writes" (`approval_rules`, listed under Settings → Preferences with "Ask again"); commands, deletes and connector calls always ask. A Plan toggle in the chat header gives the agent only tools that change nothing and asks for a plan. The smart mode uses fixed rules (`autoApproval.ts`), not a model. Scheduled runs and studio assistant bars never offer tools that need approval.
- Desktop-only by nature (they need the user's own machine, windows or screen, so there is no web equivalent): Crew, chat in its own window, pop-out panes, screenshot capture, skill recording, the native terminal, and background commands that outlive a request. Steering: "Add to this turn" in the composer hands a message to the running reply before its next step (`run_steering`; text only, up to 5 waiting). Chat beside shows another chat next to the open one and lets you message it; its reply streams in by polling. Not built on web yet: per-chat spending budgets (only the daily token limit below).
- Code dock: Changes lists changed files with per-file diff and a confirmed revert, Tests runs a command in the sandbox and keeps the last 10 results, Tasks shows the agent's plan above a local checklist (all through the sandbox; a review comment on the selected file goes to the chat with the diff quoted; the header Timeline menu forks a new chat from any earlier turn; a PR bar shows a branch's GitHub pull request (state, checks, conflicts) with a token saved in Settings, read-only, no creating or merging).
- DataHub compares two datasets by a key column (added, removed, changed rows) with extraction templates that read a public web page by simple selectors (`.class`, `#id`, `[attr]`, space, `>`), by hand or every N hours (`datahub_templates`; each run is saved as a dataset, newest 30 kept; the page is read as served, so content built by JavaScript is not seen, and there is no recording of clicks or login-protected pages); Finance has holdings, FX, what-if price scenarios, a concentration check, "Refresh prices" and historical risk (volatility, worst fall, one-day loss) from Stooq daily closes, which needs no key (server-side, fixed host; US tickers and `.suffix` listings; symbols it does not know keep the price you entered); Design exports JSON, SVG and a standalone HTML page, and a layer can open a frame, so the HTML export is a clickable prototype; layers have entrance animations in the export, and "Code it" starts a Code chat whose first message is the layers and the prototype.
- Connectors: Bearer tokens or OAuth 2.0 authorization code with PKCE ("Auto-detect" reads the provider's `/.well-known/oauth-authorization-server` and registers FlexCrew as a public PKCE client when the provider allows it; otherwise you enter the endpoints and client yourself), over HTTP/SSE only (no stdio servers, which cannot run on a shared server). Tokens are encrypted and refreshed before they expire.
- Voice calls (OpenAI Realtime) can start a task in a new chat through `run_flexcrew_task` and leave a summary in the chat they began in (`POST /api/runs/chats/:chatId/call-summary`, calls of 4+ lines). The Cascade engine does not start tasks.
- Rate limits are per instance unless `RATE_LIMIT_STORE=postgres` (counters shared across instances in `rate_limits`; if the database errors the request is let through). Rotating `SECRETS_MASTER_KEY`: put the new key in `SECRETS_MASTER_KEY` and the old one in `SECRETS_PREVIOUS_KEYS`, deploy, run `pnpm --filter @flexcrew/server rotate-secrets`, then drop the old key.
- New chats get the first message as a title, then a short model-written one (best effort, skipped if you renamed it). Each reply shows the tokens it used (when the provider reports them); no cost figures. Tokens are counted per user per UTC day (`usage_daily`, shown in Settings → Preferences); set `DAILY_TOKEN_LIMIT` to refuse new runs past a limit (default 0 = unlimited).
