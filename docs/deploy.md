# Deploying the FlexCrew web app

Four deployables, all optional to scale independently:

```
 Browser ──► web (static)  ──► Supabase Auth (sign-in, password reset)
    │
    └──────► API (apps/server) ──► Supabase Postgres  (chats, runs, keys)
                  │            └─► Object storage / S3 (workspace files, attachments)
                  └──(optional)──► Sandbox runner ──► Docker engine (one throwaway container per command)
```

Start cheap: one small API container, Supabase's hosted Postgres/Auth/Storage, static hosting for the web app. Add the
sandbox runner only when you want agents to run shell commands.

## 1. Supabase project

1. Create a project. Note the project URL, the **publishable** key (browser) and the **secret** key (server only).
2. Apply the schema from your machine: `cd apps/server && supabase link --project-ref <ref> && supabase db push`.
   The migrations create the tables, row-level security and the private `workspaces` storage bucket, and block direct
   browser access to the tables (only the API reads them).
3. Authentication → URL configuration: set the **Site URL** to your web origin and add it to the redirect allow-list
   (password-reset links return there).
4. Authentication → Providers → Email: keep "Confirm email" on, and configure a real SMTP provider (the built-in mailer is rate-limited).
5. Storage → S3 connection: create access keys. Region and endpoint are shown there
   (`https://<ref>.supabase.co/storage/v1/s3`).
6. Database URL: use the **connection pooler** string (transaction mode). The API uses only unnamed prepared statements, so this is safe and keeps connection counts low.

## 2. API

Build: `docker build -f apps/server/Dockerfile -t flexcrew-api .` (repo root as context).

| Variable | Value |
|---|---|
| `NODE_ENV` | `production` (enforces the required secrets below) |
| `PORT` | `8080` |
| `ALLOWED_ORIGINS` | your web origin(s), comma-separated |
| `TRUST_PROXY` | `1` behind a load balancer |
| `SUPABASE_URL` | project URL |
| `SUPABASE_SECRET_KEY` | secret key (only used for "delete my account") |
| `DATABASE_URL` | pooler connection string |
| `SECRETS_MASTER_KEY` | `openssl rand -base64 32`. Encrypts users' API keys. **Changing it makes saved keys unreadable**; keep it in your secret manager |
| `S3_ENDPOINT`, `S3_REGION`, `S3_BUCKET` (`workspaces`), `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` | from step 1.5 (any S3/R2 also works) |
| `SANDBOX_RUNNER_URL`, `SANDBOX_RUNNER_TOKEN` | only if you run the sandbox runner (step 3) |

Do **not** set `ALLOW_PRIVATE_MODEL_HOSTS` (the server refuses to start with it in production) or `SANDBOX_ENABLED`
(the API container has no Docker engine).

Hosting notes:

- **Health check:** `GET /health` (liveness) and `GET /health/ready` (database and storage reachable).
- **Streaming:** replies are Server-Sent Events that can run for minutes. Set the load balancer / platform idle and request timeouts to at least 10 minutes
  (ALB idle timeout ≥ 600 s; Cloud Run request timeout up to 60 min). The API already sends heartbeats and disables proxy buffering.
- **Scaling out:** run as many instances as you like. Run events, cancellation and the one-run-per-chat rule go through Postgres,
  so a browser can reconnect to any instance. Rate limits are per instance.
- **Shutdown:** on SIGTERM the API aborts in-flight runs and exits within 15 s; give containers a matching termination grace period.

Cheap starting points: Cloud Run or Fly.io (scale to zero), one ECS Fargate task + ALB (≈ $50–90/mo), or a small VPS with Docker Compose.

## 3. Sandbox runner (optional)

Lets agents and the workspace terminal run commands. The runner is the only component that talks to a Docker engine,
which is a very privileged capability, so give it **its own host**.

1. On a dedicated VM with Docker: `docker run -d --restart unless-stopped -p 8090:8090 -e RUNNER_TOKEN=<24+ random chars>
   -e SANDBOX_WORK_ROOT=/var/lib/fc-sandbox -v /var/run/docker.sock:/var/run/docker.sock -v /var/lib/fc-sandbox:/var/lib/fc-sandbox flexcrew-runner`
   (build with `--target runner`). The work directory must be mounted at the same path inside and outside the container.
2. Only the API may reach port 8090 (security group / firewall) and use TLS if it crosses networks.
3. Set `SANDBOX_RUNNER_URL` and `SANDBOX_RUNNER_TOKEN` on the API. In production the URL must be `https://` (the token is a bearer secret); `ALLOW_INSECURE_RUNNER=true` waives this for a runner on a private network only.

Every command runs in a fresh container with no network, no capabilities, a read-only root filesystem, an unprivileged user and
CPU / memory / process / time limits. Only a copy of that workspace is mounted, and only regular files are saved back.
`RUNNER_MAX_CONCURRENT` (default 4) bounds the load; extra requests get a "busy" error rather than queueing.
A command that writes more than `SANDBOX_MAX_TOTAL_BYTES` (default 256 MB) into its working directory is stopped; also put `SANDBOX_WORK_ROOT` on a volume with its own disk quota so a runaway command can never exhaust the host.

## 4. Web app

Build the static bundle with the three public values baked in:

```bash
docker build -f apps/web/Dockerfile \
  --build-arg VITE_SUPABASE_URL=https://<ref>.supabase.co \
  --build-arg VITE_SUPABASE_ANON_KEY=<publishable key> \
  --build-arg VITE_API_URL=https://api.example.com -t flexcrew-web .
```

Serve it with the included nginx image, or upload `apps/web/dist` to any static host (Cloudflare Pages, S3 + CloudFront, Netlify)
with a fallback of all unknown paths to `index.html`.

## 5. Before launch

- [ ] `pnpm --filter @flexcrew/server test:integration` passes against your staging project (or local Supabase).
- [ ] CORS: `ALLOWED_ORIGINS` lists only your web origin.
- [ ] Email confirmation, SMTP and the password-reset flow tested end to end with a real inbox.
- [ ] `SECRETS_MASTER_KEY` and the Supabase secret key live in a secret manager, not in the repo or image.
- [ ] Backups: enable Supabase point-in-time recovery; object storage is not covered by it (use bucket versioning / replication if files matter).
- [ ] Alerts on `/health/ready`, 5xx rate, and the runner's `/health`.
- [ ] Decide quotas: `WORKSPACE_*`, `ATTACHMENT_*`, `RUN_MAX_CONCURRENT_PER_USER`, `SANDBOX_MAX_CONCURRENT_PER_USER`, `API_RATE_LIMIT_PER_MINUTE`, `RUN_START_RATE_LIMIT_PER_MINUTE`.

## Current limitations

- There is no managed (non-BYOK) model access or billing, and chats do not sync between desktop and web.
- `SECRETS_MASTER_KEY` cannot be rotated without users entering their API keys again.
- Rate limits are counted per API instance, not across instances.

See also [web-app.md](web-app.md).
