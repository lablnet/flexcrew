import { z } from 'zod';

/** Comma-separated list → trimmed, non-empty entries. */
const csv = z
  .string()
  .default('')
  .transform((value) => value.split(',').map((entry) => entry.trim()).filter(Boolean));

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(8080),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  /** Origins allowed to call the API from a browser. Non-browser clients (no Origin header) are always allowed. */
  ALLOWED_ORIGINS: csv,
  /** Number of reverse proxies in front of the server (load balancer = 1). Needed for correct client IPs. */
  TRUST_PROXY: z.coerce.number().int().min(0).default(0),
  APP_VERSION: z.string().default('dev'),
});

export type Env = z.infer<typeof envSchema>;

/**
 * Parses and validates configuration. Fails fast with every problem listed,
 * so a misconfigured deploy never starts accepting traffic.
 */
export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const parsed = envSchema.safeParse(source);
  if (!parsed.success) {
    const problems = parsed.error.issues
      .map((issue) => `  - ${issue.path.join('.') || '(root)'}: ${issue.message}`)
      .join('\n');
    throw new Error(`Invalid environment configuration:\n${problems}`);
  }
  return parsed.data;
}
