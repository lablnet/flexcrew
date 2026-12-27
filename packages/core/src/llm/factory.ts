import { limiterKey } from '../services/llm/providerLimiter.js';
import { LocalAgentModel } from './localAgent.js';
import { isLocalAgent } from '../services/settings/types.js';
import { getFlexCrewEnv } from '../config/env.js';
import { resolveProviderCredentials } from './credentials.js';
import { BaseChatModel } from '@langchain/core/language_models/chat_models';
import { ChatOpenAI } from '@langchain/openai';
import { ChatAnthropic } from '@langchain/anthropic';
import { ChatGoogleGenerativeAI } from '@langchain/google-genai';
import { ChatOllama } from '@langchain/ollama';
import type { AgentConfig } from '../types/core.js';
import { wrapModelRequests } from './modelRequests.js';
import { resolveModelIdentifier } from './modelIdentifier.js';
import { assertPrivateModel, privacyConfiguration } from '../services/privacy/runtime.js';
import { anthropicEffortOptions, openAIEffortOptions } from '../services/llm/effort.js';

/**
 * Whether an Anthropic model accepts a custom `temperature`.
 *
 * Claude Fable models and the Claude 5 family (e.g. claude-sonnet-5-5,
 * claude-opus-5-5) reject non-default temperature values with a 400, so the
 * parameter must be omitted for them. Older models (Claude 3.x / 4.x) accept it.
 *
 * @param name Anthropic model name without provider prefix
 * @returns true when temperature may be sent
 */
export function anthropicSupportsTemperature(name: string): boolean {
  const lower = name.toLowerCase();
  if (lower.includes('fable')) return false;
  const match = lower.match(/claude-(?:opus|sonnet|haiku)-(\d+)/);
  if (match && Number(match[1]) >= 5) return false;
  return true;
}

/**
 * Output allowance for current Claude models while streaming. They accept up to 128K (Haiku 4.5:
 * 64K), and a model that thinks before answering spends part of the allowance on thinking, so a
 * long report needs room. The cap costs nothing by itself: only tokens actually written are billed.
 */
const ANTHROPIC_STREAMING_MAX_TOKENS = 30_000;

/**
 * Output allowance without streaming. The Anthropic SDK refuses a non-streaming request whose
 * `max_tokens` could run past ten minutes (above 21,333: "Streaming is required..."), so the
 * allowance must stay under that when the user has turned streaming off.
 */
const ANTHROPIC_NONSTREAMING_MAX_TOKENS = 16_384;

/**
 * Older Claude models with smaller output limits, which the client library already knows:
 * Claude 3.x, Opus 4 / 4.1 / 4.5 and Sonnet 4 / 4.5 (with or without a date suffix). Anything
 * else, including a model newer than the library, is treated as current.
 */
const LEGACY_ANTHROPIC_MODEL = /^claude-(3|opus-4(-[015])?(-\d{8})?$|sonnet-4(-[05])?(-\d{8})?$)/;

/**
 * Output tokens to request from a Claude model.
 *
 * Without this, a model missing from the client library's table gets the library's 4096-token
 * fallback, and a long answer stops mid-sentence (`stop_reason: max_tokens`).
 *
 * @param name Anthropic model name without provider prefix
 * @param configured The user's "Maximum output tokens" setting, if any
 * @param streaming Whether replies are streamed
 * @returns The setting when there is one; undefined for older models, whose limits the library
 *   knows; otherwise the allowance that fits the way the request is sent
 */
export function anthropicMaxTokens(name: string, configured: number | undefined, streaming: boolean): number | undefined {
  if (configured) return configured;
  if (LEGACY_ANTHROPIC_MODEL.test(name.toLowerCase())) return undefined;
  return streaming ? ANTHROPIC_STREAMING_MAX_TOKENS : ANTHROPIC_NONSTREAMING_MAX_TOKENS;
}

/**
 * Builds the setup hint added to a "could not start the model" error. The CLI reads keys from the
 * environment, so its hint names the variables; a host with its own settings screen (the desktop
 * never reads `.env`) replaces it through `setModelSetupHint`.
 */
type ModelSetupHint = (modelName: string, modelShortName: string) => string;

const environmentSetupHint: ModelSetupHint = (modelName, name) => `
To use model '${modelName}', make sure your API key is correctly configured in your .env:
  - For OpenAI: OPENAI_API_KEY (or FLEXCREW_OPENAI_API_KEY)
  - For Anthropic: ANTHROPIC_API_KEY
  - For Gemini: GOOGLE_API_KEY

For OpenAI-compatible servers (vLLM, LM Studio, local proxies, etc.):
  FLEXCREW_MODEL=openai:your-model   (or bare name if OPENAI_BASE_URL set)
  OPENAI_API_KEY=dummy-or-your-key     # or FLEXCREW_OPENAI_API_KEY
  OPENAI_BASE_URL=http://host:port/v1  # or FLEXCREW_OPENAI_BASE_URL

For local Ollama:
  - Make sure 'ollama serve' is running
  - Run 'ollama pull ${name}' to download the model
`;

let modelSetupHint: ModelSetupHint = environmentSetupHint;

/**
 * Replace the setup hint shown when a model cannot be created (the desktop points to its Settings).
 * Host configuration, set once at startup like the credential resolver.
 */
export function setModelSetupHint(hint: ModelSetupHint): void {
  modelSetupHint = hint;
}

/**
 * Create a chat model for the given configuration.
 * 
 * @param config Agent configuration
 * @param modelString Optional model string
 * 
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 * @returns Chat model
 */
export function createChatModel(config: AgentConfig, modelString?: string): BaseChatModel {
  const modelName = modelString || config.model;
  
  const preferOpenAI = !modelName.includes(':') && Boolean(process.env.OPENAI_BASE_URL || getFlexCrewEnv('OPENAI_BASE_URL'));
  const { provider, name } = resolveModelIdentifier(modelName, preferOpenAI);
  const modelId = `${provider}:${name}`;
  assertPrivateModel(modelId);

  if (isLocalAgent(provider)) {
    const model = new LocalAgentModel(config, modelName);
    wrapModelRequests(model, modelName);
    return model;
  }

  // Common parameters for all models
  const commonParams = {
    temperature: config.temperature,
    maxTokens: config.maxTokens,
    streaming: config.stream,
  };

  try {
    const credentials = resolveProviderCredentials(provider);
    const isPrivate = privacyConfiguration().privateMode;
    const effectiveOpenAIBaseURL = (provider === 'compatible' || provider === 'openai')
      ? (credentials?.baseURL ?? (isPrivate ? undefined : (process.env.OPENAI_BASE_URL ?? getFlexCrewEnv('OPENAI_BASE_URL'))))
      : undefined;
    const effectiveBaseURL = provider === 'compatible' || provider === 'openai' ? effectiveOpenAIBaseURL : credentials?.baseURL;
    assertPrivateModel(modelId, effectiveBaseURL);
    let model: BaseChatModel;
    switch (provider) {
      case 'compatible':
      case 'openai':
        const openAIBaseURL = effectiveOpenAIBaseURL;
        // For custom base URLs (local OpenAI-compatible servers), default to 'dummy' if no key provided.
        const rawOpenAIKey = credentials ? credentials.apiKey : process.env.OPENAI_API_KEY || getFlexCrewEnv('OPENAI_API_KEY');
        const openAIApiKey = rawOpenAIKey || (openAIBaseURL ? 'dummy' : undefined);
        // Reasoning models only (services/llm/effort.ts); other models get nothing.
        const reasoning = provider === 'openai' ? openAIEffortOptions(name, config.effort) : {};
        model = new ChatOpenAI({
          model: name,
          ...reasoning,
          ...(openAIApiKey ? { apiKey: openAIApiKey } : {}),
          // Gateways (OpenRouter, proxies) forward Claude models such as `anthropic/claude-fable-5`
          // and relay Anthropic's 400 for a custom temperature, so apply the same rule as above.
          // Reasoning models reject a custom temperature too.
          ...(anthropicSupportsTemperature(name) && !reasoning.reasoning ? commonParams : { ...commonParams, temperature: undefined }),
          ...(openAIBaseURL ? { configuration: { baseURL: openAIBaseURL } } : {}),
        });
        break;
      case 'anthropic': {
        const anthropicApiKey = credentials ? credentials.apiKey : process.env.ANTHROPIC_API_KEY;
        const anthropicWorkspaceId = credentials ? credentials.workspaceId : process.env.ANTHROPIC_WORKSPACE_ID;
        const clientOptions: NonNullable<ConstructorParameters<typeof ChatAnthropic>[0]>['clientOptions'] = {};
        if (anthropicWorkspaceId) {
          clientOptions.defaultHeaders = {
            'anthropic-workspace-id': anthropicWorkspaceId,
          };
        }
        if (credentials?.baseURL) clientOptions.baseURL = credentials.baseURL.replace(/\/v1\/?$/, '');
        const { temperature: _temperature, ...anthropicParams } = commonParams;
        const effort = anthropicEffortOptions(name, config.effort);
        model = new ChatAnthropic({
          model: name,
          apiKey: anthropicApiKey,
          anthropicApiKey: anthropicApiKey,
          // A model that thinks takes no custom temperature, so thinking turned on by effort drops it.
          ...(anthropicSupportsTemperature(name) && !effort.thinking ? commonParams : anthropicParams),
          ...effort,
          maxTokens: anthropicMaxTokens(name, config.maxTokens, config.stream !== false),
          ...(Object.keys(clientOptions).length > 0 ? { clientOptions } : {}),
        });
        break;
      }
      case 'google':
      case 'google_genai':
        const isThinkingSupported = 
          name.startsWith('gemini-2') || 
          name.startsWith('gemini-3') ||
          name.startsWith('gemma-3');
        model = new ChatGoogleGenerativeAI({
          model: name,
          ...(credentials ? { apiKey: credentials.apiKey } : {}),
          ...commonParams,
          ...(isThinkingSupported ? {
            thinkingConfig: {
              includeThoughts: true,
            },
          } : {}),
        });
        break;
      case 'ollama':
        model = new ChatOllama({
          model: name,
          temperature: config.temperature,
          // Keep the allocated window aligned with the budget when its size is known or explicitly chosen.
          ...(['provider', 'override'].includes(config.contextWindowSource ?? '') && config.contextWindow && config.contextWindow > 0 ? { numCtx: config.contextWindow } : {}),
          ...(credentials?.baseURL ? { baseUrl: credentials.baseURL } : {}),
        });
        break;
      default:
        // Fallback to ChatOpenAI with custom model
        const fallbackBaseURL = process.env.OPENAI_BASE_URL || getFlexCrewEnv('OPENAI_BASE_URL');
        const fallbackApiKey = process.env.OPENAI_API_KEY || getFlexCrewEnv('OPENAI_API_KEY') || 'dummy';
        model = new ChatOpenAI({
          model: name,
          apiKey: fallbackApiKey,
          ...commonParams,
          ...(fallbackBaseURL ? { configuration: { baseURL: fallbackBaseURL } } : {}),
        });
    }
    // The limiter key names the provider and a fingerprint of the credential, never the key itself.
    wrapModelRequests(model, modelName.includes(':') ? modelName : `${provider}:${name}`, limiterKey(provider, credentials?.apiKey), effectiveBaseURL);
    return model;
  } catch (e: unknown) {
    throw new Error(`Failed to initialize model '${modelName}': ${e instanceof Error ? e.message : String(e)}\n${modelSetupHint(modelName, name)}`);
  }
}

/**
 * Get the display name of a chat model.
 * 
 * @param llm Chat model
 * 
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 * @returns Chat model
 */
export function getModelDisplayName(llm: BaseChatModel): string {
  if ('model' in llm && llm.model) {
    return String(llm.model);
  }
  if ('modelName' in llm && llm.modelName) {
    return String(llm.modelName);
  }
  return llm.constructor.name;
}
