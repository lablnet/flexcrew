import type { StorageProvider, StorageProviderConfig, StorageProviderKind } from './types.js';
import { SqliteStorageProvider } from './providers/sqlite/sqliteProvider.js';
import { PostgresStorageProvider, InMemoryPostgresRunner, type PostgresQueryRunner } from './providers/postgres/postgresProvider.js';

let _activeProvider: StorageProvider | null = null;

/**
 * Determine the default storage provider kind from environment configuration.
 *
 * @returns 'sqlite' | 'postgres' | 'memory'
 */
export function resolveStorageKind(kind?: StorageProviderKind): StorageProviderKind {
  if (kind) return kind;
  const envKind = process.env.STORAGE_PROVIDER || process.env.FLEXCREW_STORAGE_PROVIDER;
  if (envKind === 'postgres' || envKind === 'sqlite' || envKind === 'memory') {
    return envKind;
  }
  const deployment = process.env.FLEXCREW_DEPLOYMENT || process.env.DEPLOYMENT;
  if (deployment === 'web' || deployment === 'hosted') {
    return 'postgres';
  }
  return 'sqlite';
}

/**
 * Factory to create a StorageProvider instance matching the runtime deployment.
 *
 * @param config Optional storage configuration
 * @returns Configured StorageProvider
 */
export function createStorageProvider(config: StorageProviderConfig = {}): StorageProvider {
  const kind = resolveStorageKind(config.kind);

  if (kind === 'postgres') {
    const customRunner = config.options?.queryRunner as PostgresQueryRunner | undefined;
    const runner = customRunner || new InMemoryPostgresRunner();
    return new PostgresStorageProvider(runner);
  }

  // Default: SQLite local provider for Desktop and CLI
  const projectRoot = config.projectRoot || process.cwd();
  return new SqliteStorageProvider(projectRoot);
}

/**
 * Get or initialize the active global storage provider.
 *
 * @param projectRoot Optional project root for local sqlite scoping
 * @returns The active StorageProvider
 */
export function getStorageProvider(projectRoot?: string): StorageProvider {
  if (!_activeProvider) {
    _activeProvider = createStorageProvider({ projectRoot });
  }
  return _activeProvider;
}

/**
 * Set the global storage provider instance (useful for tests or custom backend injection).
 *
 * @param provider StorageProvider instance
 */
export function setStorageProvider(provider: StorageProvider): void {
  _activeProvider = provider;
}

/**
 * Reset the active storage provider instance.
 */
export function resetStorageProvider(): void {
  _activeProvider = null;
}

