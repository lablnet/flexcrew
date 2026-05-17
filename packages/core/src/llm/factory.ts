import { getFlexCrewEnv } from '../config/env.js';
import { resolveProviderCredentials } from './credentials.js';
import { BaseChatModel } from '@langchain/core/language_models/chat_models';
import { ChatOpenAI } from '@langchain/openai';
import { ChatAnthropic } from '@langchain/anthropic';
import { ChatGoogleGenerativeAI } from '@langchain/google-genai';
import { ChatOllama } from '@langchain/ollama';
import type { AgentConfig } from '../types/core.js';
import { wrapModelRequests } from './modelRequests.js';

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
  
  // Parse provider prefix, e.g. "openai:gpt-4o"
  let provider = '';
  let name = modelName;

  // If model name contains ':', then parse the provider and model name
  if (modelName.includes(':')) {
    const splitIndex = modelName.indexOf(':');
    provider = modelName.substring(0, splitIndex).toLowerCase();
    name = modelName.substring(splitIndex + 1);
  } else {
    // Infer provider
    const lower = modelName.toLowerCase();
    const hasOpenAIBase = !!(process.env.OPENAI_BASE_URL || getFlexCrewEnv('OPENAI_BASE_URL'));

    // Strong priority: if user configured a custom OpenAI-compatible base URL, use openai provider
    if (hasOpenAIBase) {
      provider = 'openai';
    } else if (lower.includes('gpt') || lower.includes('o1')) {
      provider = 'openai';
    } else if (lower.includes('claude-') || lower.includes('sonnet') || lower.includes('haiku')) {
      provider = 'anthropic';
    } else if (lower.includes('gemini')) {
      // Only 'gemini' (not loose 'gemma') maps to Google by default.
      // For local Gemma models served via OpenAI compat, use prefix or set OPENAI_BASE_URL.
      provider = 'google';
    } else if (lower.includes('llama') || lower.includes('mistral') || lower.includes('phi')) {
      provider = 'ollama';
    } else {
      provider = 'openai'; // fallback default
    }
  }

  // Common parameters for all models
  const commonParams = {
    temperature: config.temperature,
    maxTokens: config.maxTokens,
    streaming: config.stream,
  };

  try {
    const credentials = resolveProviderCredentials(provider);
    let model: BaseChatModel;
    switch (provider) {
      case 'compatible':
      case 'openai':
        const openAIBaseURL = credentials?.baseURL ?? process.env.OPENAI_BASE_URL ?? getFlexCrewEnv('OPENAI_BASE_URL');
        // For custom base URLs (local OpenAI-compatible servers), default to 'dummy' if no key provided.
        const rawOpenAIKey = credentials ? credentials.apiKey : process.env.OPENAI_API_KEY || getFlexCrewEnv('OPENAI_API_KEY');
        const openAIApiKey = rawOpenAIKey || (openAIBaseURL ? 'dummy' : undefined);
        model = new ChatOpenAI({
          model: name,
          ...(openAIApiKey ? { apiKey: openAIApiKey } : {}),
          ...commonParams,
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
        model = new ChatAnthropic({
          model: name,
          apiKey: anthropicApiKey,
          anthropicApiKey: anthropicApiKey,
          ...commonParams,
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
          ...(['provider', 'override'].includes(config.contextWindowSource ?? '') ? { numCtx: config.contextWindow } : {}),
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
    wrapModelRequests(model, modelName.includes(':') ? modelName : `${provider}:${name}`);
    return model;
  } catch (e: unknown) {
    // Provide hints for debugging
    const hint = `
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
    throw new Error(`Failed to initialize model '${modelName}': ${e instanceof Error ? e.message : String(e)}\n${hint}`);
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
