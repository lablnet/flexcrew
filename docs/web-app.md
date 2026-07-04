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
| Chats | Create, rename, pin, archive, delete, full-text search, history persisted in Postgres |
| Runs | Streaming replies over SSE, tool steps, cancel, retry, resume after reload (`Last-Event-ID`), one run per chat |
| BYOK | Per-user provider keys, encrypted at rest, write-only |
| Workspaces | Files in S3-compatible storage with path guard and quotas; editor in the web UI |
| Sandbox | `run_command` tool and terminal in a no-network Docker container; changed files sync back |
| UI | Shared `@flexcrew/ui`: transcript, markdown/code/diff blocks, dialogs, menus, theme |

## Known gaps

- Desktop ↔ web chat sync, billing/managed keys, message editing/versions and attachments on web.
- The production image has no Docker daemon, so the sandbox needs a separate runner service before it can be enabled in production.
- Run events live in memory on one API instance; scale-out needs a shared event bus (Redis/Postgres LISTEN).
- Model base URLs are checked against private networks at use time and redirects are refused; DNS rebinding between the check and the request is not fully closed (pin the resolved IP to fix).
- Core's `BaseAgent` is not used on the server (process-global state); the server has its own small agent loop.
