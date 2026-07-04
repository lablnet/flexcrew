import type { BaseChatModel } from '@langchain/core/language_models/chat_models';

export type ProviderId = 'openai' | 'anthropic' | 'google' | 'ollama' | 'compatible';

export const PROVIDER_IDS: readonly ProviderId[] = ['openai', 'anthropic', 'google', 'ollama', 'compatible'];

export interface ModelSpec {
  provider: ProviderId;
  /** Model name without the provider prefix, e.g. `gpt-4o-mini`. */
  model: string;
  apiKey?: string;
  baseUrl?: string;
  temperature?: number;
}

/** Builds a chat model from a user's own credentials. Never reads credentials from the process environment. */
export interface ModelFactory {
  create(spec: ModelSpec): Promise<BaseChatModel>;
}
