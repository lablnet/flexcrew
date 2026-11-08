import { CompositeTokenVerifier, DesktopAuthService } from '../apps/desktop-auth/service/desktopAuthService.js';
import type { Env } from './config/env.js';
import type { AuthUser, TokenVerifier } from './ports/auth.js';
import type { Database } from './ports/database.js';
import type { IdentityAdmin } from './ports/identityAdmin.js';
import type { ModelFactory } from './ports/modelFactory.js';
import type { ReadinessCheck } from './ports/readiness.js';
import type { Sandbox } from './ports/sandbox.js';
import type { SecretBox } from './ports/secretBox.js';
import type { WorkspaceFs } from './ports/workspaceFs.js';
import { AesSecretBox } from '../lib/crypto/aesSecretBox.js';
import { KeyRingSecretBox } from '../lib/crypto/keyRingSecretBox.js';
import { PostgresDatabase } from '../lib/db/postgres.js';
import { LangChainModelFactory } from '../lib/llm/langchainModelFactory.js';
import { S3WorkspaceFs } from '../lib/s3/s3WorkspaceFs.js';
import { DisabledSandbox, DockerSandbox } from '../lib/sandbox/dockerSandbox.js';
import { RemoteSandbox } from '../lib/sandbox/remoteSandbox.js';
import { createLogger, type Logger } from '../lib/logger/index.js';
import { DisabledIdentityAdmin, SupabaseIdentityAdmin } from '../lib/supabase/adminClient.js';
import { SupabaseTokenVerifier } from '../lib/supabase/jwtVerifier.js';

export type { AuthUser };

/**
 * Everything the app needs, built once at startup. This is the composition root:
 * the only place that picks concrete adapters, so feature code depends on ports
 * and tests can pass a container with fakes.
 */
export interface Container {
  readonly env: Env;
  readonly logger: Logger;
  readonly db: Database;
  readonly tokenVerifier: TokenVerifier;
  readonly secretBox: SecretBox;
  readonly workspaceFs: WorkspaceFs;
  readonly sandbox: Sandbox;
  readonly modelFactory: ModelFactory;
  readonly identityAdmin: IdentityAdmin;
  readonly readinessChecks: readonly ReadinessCheck[];
  /** Releases pools/sockets on shutdown. */
  dispose(): Promise<void>;
}

type Overrides = Partial<Omit<Container, 'env' | 'dispose'>> & { dispose?: () => Promise<void> };

/**
 * Builds the container. Adapters connect lazily, so constructing one (e.g. in unit tests) opens no sockets;
 * tests replace individual ports through `overrides`.
 */
export function createContainer(env: Env, overrides: Overrides = {}): Container {
  const db = overrides.db ?? new PostgresDatabase(env.DATABASE_URL, env.DATABASE_POOL_MAX);
  const workspaceFs = overrides.workspaceFs ?? new S3WorkspaceFs({
    endpoint: env.S3_ENDPOINT,
    region: env.S3_REGION,
    bucket: env.S3_BUCKET,
    accessKeyId: env.S3_ACCESS_KEY_ID,
    secretAccessKey: env.S3_SECRET_ACCESS_KEY,
    forcePathStyle: env.S3_FORCE_PATH_STYLE,
  });
  const sandbox = overrides.sandbox ?? (env.SANDBOX_RUNNER_URL && env.SANDBOX_RUNNER_TOKEN
    ? new RemoteSandbox({ url: env.SANDBOX_RUNNER_URL, token: env.SANDBOX_RUNNER_TOKEN, defaultTimeoutMs: env.SANDBOX_TIMEOUT_MS })
    : env.SANDBOX_ENABLED
    ? new DockerSandbox({ image: env.SANDBOX_IMAGE, memory: env.SANDBOX_MEMORY, cpus: env.SANDBOX_CPUS, defaultTimeoutMs: env.SANDBOX_TIMEOUT_MS, maxTotalBytes: env.SANDBOX_MAX_TOTAL_BYTES })
    : new DisabledSandbox());

  return {
    env,
    logger: overrides.logger ?? createLogger(env),
    db,
    tokenVerifier: overrides.tokenVerifier ?? new CompositeTokenVerifier(new SupabaseTokenVerifier({
      supabaseUrl: env.SUPABASE_URL, issuer: env.SUPABASE_JWT_ISSUER, jwksUrl: env.SUPABASE_JWKS_URL,
    }), new DesktopAuthService(db)),
    secretBox: overrides.secretBox ?? new KeyRingSecretBox(new AesSecretBox(env.SECRETS_MASTER_KEY), env.SECRETS_PREVIOUS_KEYS.split(',').map((k) => k.trim()).filter(Boolean).map((k) => new AesSecretBox(k))),
    workspaceFs,
    sandbox,
    modelFactory: overrides.modelFactory ?? new LangChainModelFactory(env.ALLOW_PRIVATE_MODEL_HOSTS),
    identityAdmin: overrides.identityAdmin ?? (env.SUPABASE_SECRET_KEY ? new SupabaseIdentityAdmin(env.SUPABASE_URL, env.SUPABASE_SECRET_KEY) : new DisabledIdentityAdmin()),
    readinessChecks: overrides.readinessChecks ?? [
      { name: 'postgres', check: () => db.ping() },
      { name: 'storage', check: () => workspaceFs.ping() },
    ],
    dispose: overrides.dispose ?? (async () => { await db.close(); }),
  };
}
