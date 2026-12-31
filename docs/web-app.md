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
   OpenAI / Anthropic / Gemini with your key, Ollama, or **OpenAI-compatible** with base URL `http://127.0.0.1:9099` for the fake model
   (set `ALLOW_PRIVATE_MODEL_HOSTS=true` and `SANDBOX_ENABLED=true` in `apps/server/.env` for local use).
4. Create a **Workspace**, attach it to a chat, and ask the agent to create a file. Use the workspace page for the editor and the sandbox terminal.

## What exists

| Area | Notes |
|---|---|
| Auth | Supabase signup/login and a full password-reset flow (email link → “Choose a new password”) in the browser; the API verifies JWTs against the project JWKS (no per-request network call) |
| Account | Display name, export my data (JSON: chats, profile and a list of workspace files, without file contents or attachments), delete account (files, rows and identity) |
| Chats | Create, rename, pin, archive, delete, full-text search, history persisted in Postgres |
| Editing | Edit a sent message into a new version, flip between versions (“‹ 2 / 3 ›”), Retry creates a new version of the prompt |
| Attachments | Images (sent to vision models) and text files (inlined) with magic-byte checks, quotas, owner-only download |
| Runs | Streaming replies over SSE, tool steps, cancel, resume after reload, history trimming to a budget, one run per chat, a running turn timer with "Took 1m 05s" afterwards (see `docs/desktop_modes.md`, Turn timer) |
| Scale-out | Run events, heartbeats, cancellation and admission limits live in Postgres, so any API instance can serve any run |
| BYOK | Per-user provider keys, encrypted at rest, write-only; endpoints guarded against SSRF (DNS-pinned, no redirects) |
| Workspaces | Files in S3-compatible storage with path guard and quotas; editor in the web UI |
| Sandbox | `run_command` tool and terminal; locally Docker, in production a separate runner service (`docs/deploy.md`) |
| Limits | Per-user API rate limit, run-start rate limit, concurrent runs and sandbox commands per user |
| UI | Shared `@flexcrew/ui`: transcript, markdown/code/diff blocks, editor, dialogs, menus, light/dark theme |

## Current limitations

- Chats do not sync between desktop and web, and there is no managed (non-BYOK) model access or billing.
- Core's `BaseAgent` is not used on the server (process-global state); the server has its own small agent loop, so desktop-only
  features (skills, MCP connectors, Finance/DataHub modes, voice) are not available on the web.
- Rate limits are per instance; `SECRETS_MASTER_KEY` rotation is not implemented.
- Chat title is the first message (no LLM-generated titles); no per-message token/cost display.
