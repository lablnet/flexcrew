import type { BaseChatModel } from '@langchain/core/language_models/chat_models';
import { ChatAnthropic } from '@langchain/anthropic';
import { ChatGoogleGenerativeAI } from '@langchain/google-genai';
import { ChatOllama } from '@langchain/ollama';
import { ChatOpenAI } from '@langchain/openai';
import { ApiError } from '../../core/errors/ApiError.js';
import type { ModelFactory, ModelSpec } from '../../core/ports/modelFactory.js';
import { assertSafeModelUrl } from './urlGuard.js';

/**
 * User-supplied endpoints are only validated once, before the request. Refusing redirects stops a public host
 * from bouncing the server to an internal address (cloud metadata, localhost) after that check.
 */
const noRedirectFetch: typeof fetch = (input, init) => fetch(input, { ...init, redirect: 'error' });

/** The SDK default (6 retries with backoff) can leave a user watching a spinner for minutes when a provider is down. */
const MAX_RETRIES = 2;

/** Claude 5 / Fable models reject a custom temperature. */
function anthropicAcceptsTemperature(model: string): boolean {
  const lower = model.toLowerCase();
  if (lower.includes('fable')) return false;
  const match = lower.match(/claude-(?:opus|sonnet|haiku)-(\d+)/);
  return !(match && Number(match[1]) >= 5);
}

/**
 * Builds LangChain chat models from the caller's own credentials. Unlike the desktop engine this never
 * falls back to process-wide environment keys or global credential resolvers, so one user's run can
 * never use another user's (or the server's) key.
 */
export class LangChainModelFactory implements ModelFactory {
  constructor(private readonly allowPrivateHosts: boolean) {}

  async create(spec: ModelSpec): Promise<BaseChatModel> {
    const temperature = spec.temperature ?? 0.2;
    const baseUrl = spec.baseUrl ? (await assertSafeModelUrl(spec.baseUrl, this.allowPrivateHosts)).toString().replace(/\/$/, '') : undefined;

    switch (spec.provider) {
      case 'openai':
      case 'compatible': {
        if (spec.provider === 'compatible' && !baseUrl) throw ApiError.badRequest('An OpenAI-compatible provider needs a base URL');
        return new ChatOpenAI({
          model: spec.model,
          apiKey: spec.apiKey || (baseUrl ? 'not-needed' : undefined),
          temperature,
          streaming: true,
          maxRetries: MAX_RETRIES,
          ...(baseUrl ? { configuration: { baseURL: baseUrl, fetch: noRedirectFetch } } : {}),
        });
      }
      case 'anthropic':
        return new ChatAnthropic({
          model: spec.model,
          apiKey: spec.apiKey,
          streaming: true,
          maxRetries: MAX_RETRIES,
          ...(anthropicAcceptsTemperature(spec.model) ? { temperature } : {}),
          ...(baseUrl ? { clientOptions: { baseURL: baseUrl.replace(/\/v1$/, ''), fetch: noRedirectFetch } } : {}),
        });
      case 'google':
        return new ChatGoogleGenerativeAI({ model: spec.model, apiKey: spec.apiKey, temperature, streaming: true, maxRetries: MAX_RETRIES });
      case 'ollama':
        // Without a base URL ChatOllama would call localhost on the server itself.
        if (!baseUrl && !this.allowPrivateHosts) throw ApiError.badRequest('Ollama needs a public base URL');
        return new ChatOllama({ model: spec.model, temperature, ...(baseUrl ? { baseUrl, fetch: noRedirectFetch } : {}) });
    }
  }
}
