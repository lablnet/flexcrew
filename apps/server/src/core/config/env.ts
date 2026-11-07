import { z } from 'zod';

/** Comma-separated list → trimmed, non-empty entries. */
const csv = z
  .string()
  .default('')
  .transform((value) => value.split(',').map((entry) => entry.trim()).filter(Boolean));

/** "true"/"1" → true; anything else (or unset) → false. */
const flag = z
  .string()
  .optional()
  .transform((value) => value === 'true' || value === '1');

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(8080),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  /** Origins allowed to call the API from a browser. Non-browser clients (no Origin header) are always allowed. */
  ALLOWED_ORIGINS: csv,
  /** Number of reverse proxies in front of the server (load balancer = 1). Needed for correct client IPs. */
  TRUST_PROXY: z.coerce.number().int().min(0).default(0),
  APP_VERSION: z.string().default('dev'),

  /** Supabase project URL (Auth issues the JWTs we verify). */
  SUPABASE_URL: z.url().default('http://127.0.0.1:54421'),
  /** Override when the server reaches Supabase on a different host than the one baked into tokens. */
  SUPABASE_JWT_ISSUER: z.string().optional(),
  SUPABASE_JWKS_URL: z.url().optional(),
  /** Service-role/secret key. Only needed for account deletion; keep it server-side. */
  SUPABASE_SECRET_KEY: z.string().optional(),

  DATABASE_URL: z.string().default('postgresql://postgres:postgres@127.0.0.1:54422/postgres'),
  DATABASE_POOL_MAX: z.coerce.number().int().min(1).max(100).default(10),

  /** 32 random bytes, base64. Encrypts BYOK provider keys at rest. Generate with `openssl rand -base64 32`. */
  SECRETS_MASTER_KEY: z.string().min(32, 'SECRETS_MASTER_KEY must be a base64-encoded 32-byte key').default('dGVzdC1vbmx5LWtleS1kby1ub3QtdXNlLWluLXByb2Q='),

  /** Comma-separated older master keys, still accepted for decrypting while stored secrets are re-encrypted (`pnpm rotate-secrets`). */
  SECRETS_PREVIOUS_KEYS: z.string().default(''),

  /** S3-compatible object storage for workspace files (Supabase Storage locally, S3/R2 in production). */
  S3_ENDPOINT: z.url().default('http://127.0.0.1:54421/storage/v1/s3'),
  S3_REGION: z.string().default('local'),
  S3_BUCKET: z.string().default('workspaces'),
  S3_ACCESS_KEY_ID: z.string().default(''),
  S3_SECRET_ACCESS_KEY: z.string().default(''),
  S3_FORCE_PATH_STYLE: z.string().optional().transform((value) => value !== 'false' && value !== '0'),

  /** Message attachments: per-file cap and total stored bytes per user. */
  ATTACHMENT_MAX_BYTES: z.coerce.number().int().positive().default(5 * 1024 * 1024),
  ATTACHMENT_USER_QUOTA_BYTES: z.coerce.number().int().positive().default(200 * 1024 * 1024),

  /** Per-workspace caps that keep one user from exhausting storage. */
  WORKSPACE_MAX_FILE_BYTES: z.coerce.number().int().positive().default(5 * 1024 * 1024),
  WORKSPACE_MAX_FILES: z.coerce.number().int().positive().default(2000),

  /** Run shell commands for agents in a disposable Docker container. Needs a Docker daemon next to the API. */
  SANDBOX_ENABLED: flag,
  /** Use a separate sandbox runner service instead of local Docker (production). Requires both. */
  SANDBOX_RUNNER_URL: z.url().optional(),
  SANDBOX_RUNNER_TOKEN: z.string().min(24, 'SANDBOX_RUNNER_TOKEN must be at least 24 characters').optional(),
  SANDBOX_IMAGE: z.string().default('alpine:3.20'),
  SANDBOX_TIMEOUT_MS: z.coerce.number().int().positive().default(30_000),
  SANDBOX_MEMORY: z.string().default('256m'),
  SANDBOX_CPUS: z.string().default('1'),
  /** Most a single command may write into its working directory before it is stopped. */
  SANDBOX_MAX_TOTAL_BYTES: z.coerce.number().int().positive().default(256 * 1024 * 1024),
  SANDBOX_MAX_CONCURRENT_PER_USER: z.coerce.number().int().positive().default(2),

  /** Agent run limits. */
  /** Tokens one user's runs may use per UTC day; 0 turns the limit off. */
  DAILY_TOKEN_LIMIT: z.coerce.number().int().min(0).default(0),
  /** `postgres` shares request counts across API instances; `memory` counts per instance. */
  RATE_LIMIT_STORE: z.enum(['memory', 'postgres']).default('memory'),
  RUN_MAX_CONCURRENT_PER_USER: z.coerce.number().int().positive().default(3),
  /** Character budget (~4 per token) of past messages sent to the model; older ones are dropped. */
  RUN_MAX_HISTORY_CHARS: z.coerce.number().int().positive().default(400_000),
  /** Per-IP ceiling checked before the token is verified (generous: many users can share one address). */
  PRE_AUTH_RATE_LIMIT_PER_MINUTE: z.coerce.number().int().positive().default(1200),
  /** Largest JSON body for routes that do not carry file contents. Chat messages can be 200k characters. */
  JSON_BODY_LIMIT_BYTES: z.coerce.number().int().positive().default(1024 * 1024),
  /** Requests per minute per user across the API, and for starting runs. */
  API_RATE_LIMIT_PER_MINUTE: z.coerce.number().int().positive().default(600),
  RUN_START_RATE_LIMIT_PER_MINUTE: z.coerce.number().int().positive().default(30),
  RUN_MAX_STEPS: z.coerce.number().int().positive().default(8),

  /** Permit an http:// runner URL in production, for a runner reachable only over a private network. */
  ALLOW_INSECURE_RUNNER: flag,

  /** Allow BYOK base URLs that point at private networks (local Ollama / dev servers). Never enable in production. */
  ALLOW_PRIVATE_MODEL_HOSTS: flag,
});

export type Env = z.infer<typeof envSchema>;

/**
 * Parses and validates configuration. Fails fast with every problem listed,
 * so a misconfigured deploy never starts accepting traffic.
 */
export function loadEnv(raw: NodeJS.ProcessEnv = process.env): Env {
  // Orchestrators often pass unset variables as empty strings (`FOO=${FOO:-}`); treat those as not set.
  const source = Object.fromEntries(Object.entries(raw).filter(([, value]) => value !== ''));
  const parsed = envSchema.safeParse(source);
  if (!parsed.success) {
    const problems = parsed.error.issues
      .map((issue) => `  - ${issue.path.join('.') || '(root)'}: ${issue.message}`)
      .join('\n');
    throw new Error(`Invalid environment configuration:\n${problems}`);
  }
  const env = parsed.data;
  if (Boolean(env.SANDBOX_RUNNER_URL) !== Boolean(env.SANDBOX_RUNNER_TOKEN)) {
    throw new Error('Invalid environment configuration:\n  - SANDBOX_RUNNER_URL and SANDBOX_RUNNER_TOKEN must be set together');
  }
  if (env.NODE_ENV === 'production') {
    const missing = [
      !source.SECRETS_MASTER_KEY && 'SECRETS_MASTER_KEY',
      !source.DATABASE_URL && 'DATABASE_URL',
      !source.SUPABASE_URL && 'SUPABASE_URL',
      !source.S3_ACCESS_KEY_ID && 'S3_ACCESS_KEY_ID',
      !source.S3_SECRET_ACCESS_KEY && 'S3_SECRET_ACCESS_KEY',
    ].filter(Boolean);
    if (missing.length) throw new Error(`Invalid environment configuration:\n  - production requires: ${missing.join(', ')}`);
    if (env.SANDBOX_RUNNER_URL && new URL(env.SANDBOX_RUNNER_URL).protocol !== 'https:' && !env.ALLOW_INSECURE_RUNNER) {
      throw new Error('Invalid environment configuration:\n  - SANDBOX_RUNNER_URL must use https in production (the runner token would travel in clear text); set ALLOW_INSECURE_RUNNER=true only for a private network');
    }
    if (env.ALLOW_PRIVATE_MODEL_HOSTS) throw new Error('Invalid environment configuration:\n  - ALLOW_PRIVATE_MODEL_HOSTS must not be enabled in production');
  }
  return env;
}
