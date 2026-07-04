import { ApiError } from '../../../core/errors/ApiError.js';
import type { Database } from '../../../core/ports/database.js';
import type { ProviderId } from '../../../core/ports/modelFactory.js';
import type { SecretBox } from '../../../core/ports/secretBox.js';
import { deleteProviderKey, getProviderKey, listProviderKeys, upsertProviderKey } from '../model/providerKeyModel.js';

export interface ProviderKeyView {
  provider: ProviderId;
  /** Last four characters of the key; the key itself is never returned. */
  last4: string | null;
  baseUrl: string | null;
  hasKey: boolean;
  updatedAt: string;
}

export interface ResolvedCredentials { apiKey?: string; baseUrl?: string }

const KEY_REQUIRED: readonly ProviderId[] = ['openai', 'anthropic', 'google'];
const BASE_URL_REQUIRED: readonly ProviderId[] = ['compatible'];

export class ProviderKeyService {
  constructor(private readonly db: Database, private readonly secretBox: SecretBox) {}

  async list(userId: string): Promise<ProviderKeyView[]> {
    return (await listProviderKeys(this.db, userId)).map((row) => ({
      provider: row.provider, last4: row.last4, baseUrl: row.baseUrl, hasKey: row.secret !== null, updatedAt: row.updatedAt,
    }));
  }

  async save(userId: string, provider: ProviderId, input: { apiKey?: string; baseUrl?: string }): Promise<void> {
    if (KEY_REQUIRED.includes(provider) && !input.apiKey) throw ApiError.badRequest(`${provider} needs an API key`);
    if (BASE_URL_REQUIRED.includes(provider) && !input.baseUrl) throw ApiError.badRequest(`${provider} needs a base URL`);
    if (!input.apiKey && !input.baseUrl) throw ApiError.badRequest('Provide an API key or a base URL');

    // Saving only a base URL keeps an existing key, so users can change the endpoint without retyping it.
    const existing = await getProviderKey(this.db, userId, provider);
    await upsertProviderKey(this.db, userId, provider, {
      secret: input.apiKey ? this.secretBox.encrypt(input.apiKey) : existing?.secret ?? null,
      last4: input.apiKey ? input.apiKey.slice(-4) : existing?.last4 ?? null,
      baseUrl: input.baseUrl ?? existing?.baseUrl ?? null,
    });
  }

  async remove(userId: string, provider: ProviderId): Promise<void> {
    if (!(await deleteProviderKey(this.db, userId, provider))) throw ApiError.notFound('No saved key for that provider');
  }

  /** Decrypts the caller's credentials for one run. Plaintext lives only in memory for the run's duration. */
  async resolve(userId: string, provider: ProviderId): Promise<ResolvedCredentials> {
    const row = await getProviderKey(this.db, userId, provider);
    if (!row) throw ApiError.badRequest(`Add your ${provider} API key in Settings first`);
    return {
      apiKey: row.secret ? this.secretBox.decrypt(row.secret) : undefined,
      baseUrl: row.baseUrl ?? undefined,
    };
  }
}
