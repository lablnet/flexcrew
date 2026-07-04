# Web server (`apps/server`) — architecture plan

Status: Phases 1–6 implemented in a first working form (auth, chats, BYOK runs with SSE, S3 workspaces, Docker sandbox) and verified against the local Supabase stack. Package: `@flexcrew/server`. See `docs/web-app.md` for how to run it and the known gaps.

## Goals

- Web-hosted FlexCrew: users sign up / log in / reset passwords, chats and workspaces live on our server.
- Cheap to start (one container + managed Postgres), portable to ECS/Fargate later without code changes.
- BYOK first (users bring LLM keys). Managed keys + billing are a later phase.
- No desktop control on the web. Shell/code execution is server-side but **always in a separate sandbox**.
- Desktop ↔ web chat sync is out of scope for now.

## Why not Lambda + API Gateway + DynamoDB

- Agent turns are 30–120 s streams that are almost all I/O wait. Lambda bills wall-clock per invocation; a Node container multiplexes hundreds of streams.
  Rough 100k-MAU estimate: ~$1,500/mo Lambda compute vs ~$100–150/mo on 2–4 small containers.
- Streaming through API Gateway is awkward (29 s default timeout; WebSocket API bills per message).
- The data is relational (search, branches, pin/archive); `@flexcrew/core` already ships a Postgres storage provider and a LangGraph checkpointer story.
- Lambda stays useful for side jobs (email, cron, webhooks).

## Stack

Express 5 + TypeScript (ESM/NodeNext) · Supabase Auth + Postgres · zod · pino · Docker.
Local dev: full local Supabase (`supabase start`) + the server container from `compose.yaml`.

## Layout

```
apps/server/
├─ src/
│  ├─ index.ts            # bootstrap + graceful shutdown
│  ├─ core/               # framework plumbing, no business logic
│  │  ├─ config/          # zod-validated env
│  │  ├─ app.ts           # createApp(container): middleware order + route mounting
│  │  ├─ container.ts     # composition root (only place that knows concrete adapters)
│  │  ├─ errors/          # ApiError
│  │  ├─ ports/           # interfaces apps depend on (e.g. ReadinessCheck)
│  │  └─ middleware/      # SHARED middleware (request context, validation, errors, auth later)
│  ├─ lib/                # thin clients/adapters, no HTTP awareness (logger, db, supabase, s3, crypto)
│  └─ apps/               # feature modules
│     └─ <feature>/ { routes, controllers, service, model, validations }
├─ supabase/              # local Supabase config + SQL migrations
├─ tests/ { unit, integration }
├─ Dockerfile · compose.yaml · .env.example
```

Rules:

- `route → validations (zod) → controller (HTTP only) → service (business logic, no Express types) → model (SQL) or core port`.
- Shared middleware lives in `core/middleware`. Middleware needed by only one feature lives inside that app.
- `container.ts` is the only file that wires concrete adapters (DI).

## Server-owned tables (Phase 2)

`profiles`, `workspaces`, `provider_keys` (BYOK, AES-GCM encrypted, never returned), `runs` (+ `run_events` if resumable SSE needs it).
Chat/session/branch/search/checkpoint tables come from `@flexcrew/core`'s Postgres provider, scoped with `StorageTenantContext { userId, workspaceId }`.
RLS stays on as defense in depth; the primary isolation is `user_id` in every query.

## Phases

1. **Scaffold** — package, env, logger, errors, request context, `createApp`, `/health`, Dockerfile, compose, local Supabase config.
2. **Auth + data** — JWKS JWT verification (`jose`, cached; no per-request network call), `/api/auth/me`, migrations, `pg` Pool → `PostgresQueryRunner`, tenant context middleware. Starts with an audit of core's Postgres provider for multi-user safety. Cross-user isolation tests.
3. **Chats** — CRUD, search, branches via core's session provider.
4. **Runs** — BYOK key store, `RunManager`, SSE with `Last-Event-ID` resume, cancel, approvals via core `approvalPolicy`.
5. **Workspaces** — S3-compatible virtual FS, canonical path guard, quotas, web tool profile (no desktop control / host shell, SSRF-guarded URL tools).
6. **Sandbox** — `SandboxPort` + separate runner (no secrets, no network by default, CPU/memory/time limits). The API container never runs user shell commands.

## Notes

- Supabase pooler: transaction pooler for plain queries; session/direct URL for the LangGraph checkpointer (prepared statements).
- Compression must skip `text/event-stream` (done in `createApp`).
- Express 5: `req.query` is read-only, so validated input is exposed as `req.validated`.
