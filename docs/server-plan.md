# Web server architecture

`apps/server` (package `@flexcrew/server`) is the API behind the web app. It handles accounts, chats, agent runs, workspaces and the sandbox. To run it, see [web-app.md](web-app.md); to host it, see [deploy.md](deploy.md).

## What it does and does not do

- Users sign up, log in and reset passwords. Their chats and workspaces live on the server.
- It is cheap to start (one container and a managed Postgres) and runs on any container host.
- Users bring their own model API keys (BYOK). There are no managed keys and no billing.
- There is no desktop control on the web. Shell commands run on the server side, but **always in a separate sandbox**, never in the API process.
- Chats do not sync between desktop and web.

## Why not Lambda + API Gateway + DynamoDB

- Agent turns are 30–120 s streams that are almost all I/O wait. Lambda bills wall-clock time per invocation; one Node container serves hundreds of streams at once.
  Rough estimate for 100k monthly users: ~$1,500/month of Lambda compute against ~$100–150/month for 2–4 small containers.
- Streaming through API Gateway is awkward (29 s default timeout; the WebSocket API bills per message).
- The data is relational: search, message versions, pinned and archived chats.
- Lambda is still a good fit for side jobs such as email, cron and webhooks.

## Stack

Express 5 and TypeScript (ESM) on Node 22 or newer · Supabase Auth and Postgres (`pg`) · zod · pino · `jose` · S3-compatible storage · LangChain model classes · Docker.

For local development, run the full local Supabase stack and `pnpm --filter @flexcrew/server dev`. `compose.yaml` runs the production image beside that stack on port 8081, to test the image itself.

## Layout

```
apps/server/
├─ src/
│  ├─ index.ts            # start and graceful shutdown
│  ├─ core/               # framework plumbing, no business logic
│  │  ├─ app.ts           # middleware order and route mounting
│  │  ├─ container.ts     # the only place that picks concrete adapters
│  │  ├─ config/          # environment, validated with zod
│  │  ├─ errors/          # ApiError
│  │  ├─ middleware/      # request context, validation, auth, rate limits, errors
│  │  ├─ ports/           # interfaces features depend on (Sandbox, WorkspaceFs, ModelFactory, …)
│  │  └─ types/ · utils/
│  ├─ lib/                # adapters, no HTTP awareness: crypto, db, llm, logger, s3, sandbox, supabase
│  ├─ apps/               # features: attachments, auth, chats, health, provider-keys, runs, workspaces
│  │  └─ <feature>/ { routes, controllers, service, model, validations }
│  └─ runner/             # the separate sandbox runner service
├─ supabase/              # local Supabase config and SQL migrations
├─ tests/ { unit, integration }
├─ scripts/dev-fake-llm.ts
└─ Dockerfile (targets: runtime, runner) · compose.yaml · .env.example
```

Rules:

- `route → validations (zod) → controller (HTTP only) → service (business logic, no Express types) → model (SQL) or core port`.
- Shared middleware lives in `core/middleware`. Middleware needed by only one feature lives inside that feature.
- `container.ts` is the only file that wires concrete adapters.
- Every query is limited to the signed-in `user_id`. Another user's id behaves exactly like a missing one (404).

## Routes

Everything under `/api` needs a Supabase access token.

| Area | Routes |
|---|---|
| Health | `GET /health`, `GET /health/ready` |
| Account | `GET` / `PATCH /api/auth/me`, `GET /api/auth/me/export`, `POST /api/auth/me/delete` |
| Provider keys | `GET /api/provider-keys`, `PUT` / `DELETE /api/provider-keys/:provider` |
| Attachments | `POST /api/attachments`, `GET` / `DELETE /api/attachments/:id` |
| Chats | `GET` / `POST /api/chats`, `GET` / `PATCH` / `DELETE /api/chats/:id` |
| Runs | `POST /api/chats/:chatId/runs`, `GET /api/chats/:chatId/runs/active`, `POST /api/chats/:chatId/versions`, `GET /api/runs/:runId/events`, `POST /api/runs/:runId/cancel` |
| Workspaces | `GET` / `POST /api/workspaces`, `PATCH` / `DELETE /api/workspaces/:id`, `GET /api/workspaces/:id/files`, `GET` / `PUT` / `DELETE /api/workspaces/:id/file`, `POST /api/workspaces/:id/exec` |

Requests pass through request context, security headers, CORS and compression, then a per-IP limit, token check, per-user limit and body parsing. Bodies are parsed only for signed-in callers.

## Data

| Table | Holds |
|---|---|
| `profiles` | Display name |
| `provider_keys` | API keys, encrypted with AES-256-GCM. Never returned; only the last four characters are shown |
| `workspaces` | Name and quota. The files are in object storage |
| `chats`, `chat_messages` | Messages form a tree (`parent_id`), and `active_leaf_id` marks the version on screen. Editing a message starts a new branch from its parent |
| `attachments` | File details. The contents are in object storage |
| `runs`, `run_events` | Run status, heartbeat, cancel flag and the events a browser can replay |

The `user_id` in every query is the main isolation. Row-level security is on as a second layer, and browsers have no direct access to the tables.

## Runs

- The agent is a small loop of its own (`apps/runs/service/agentLoop.ts`, 8 steps by default). It does not use core's `BaseAgent`, which relies on process-wide state that is unsafe with several users at once.
- Its tools are `list_files`, `read_file`, `write_file` and `delete_file`, plus `run_command` when a sandbox is configured. They need a workspace attached to the chat, and they run without asking for approval.
- Replies stream over Server-Sent Events. A browser that reconnects continues where it stopped, with `Last-Event-ID` or `?after=`.
- Any instance can serve any run. Events go to `run_events`, the instance that owns a run renews a heartbeat, and cancelling sets a flag that instance checks (`RunSupervisor`). A run whose heartbeat stops for 90 seconds is closed as failed.
- One run per chat is enforced by a unique index. Each user can have 3 runs at a time by default.

## Security

- Access tokens are verified against the Supabase project's public keys (JWKS), with no network call per request.
- Model addresses entered by users must be public https hosts. The resolved address is checked again when connecting, and redirects are refused.
- Sandbox commands run in a new container each time: no network, read-only system, no capabilities, an unprivileged user, and limits on CPU, memory, processes, time and output. Only regular files are copied back to the workspace.
- In production the API uses the separate runner service (`src/runner/`) on its own host. Never give the API container a Docker socket.
- Workspace paths go through one path guard, and file size, file count and total size are limited.

## Notes

- Supabase's transaction pooler works, because the server uses no named prepared statements.
- Compression skips `text/event-stream`; compressing a stream would hold it back.
- In Express 5 `req.query` is read-only, so validated input is read from `req.validated`.

## Current limitations

- Rate limits are counted per instance.
- `SECRETS_MASTER_KEY` cannot be rotated without users entering their API keys again.
- There is no managed model access, no billing and no sync with the desktop app.
