import { BaseChatModel } from '@langchain/core/language_models/chat_models';
import { ChatOpenAI } from '@langchain/openai';
import { ChatAnthropic } from '@langchain/anthropic';
import { ChatGoogleGenerativeAI } from '@langchain/google-genai';
import { ChatOllama } from '@langchain/ollama';
import { AgentConfig } from '../types/core.js';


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
    if (lower.includes('gpt') || lower.includes('o1')) {
      provider = 'openai';
    } else if (lower.includes('claude-') || lower.includes('sonnet') || lower.includes('haiku')) {
      provider = 'anthropic';
    } else if (lower.includes('gemini') || lower.includes('gemma')) {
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
  };

  try {
    switch (provider) {
      case 'openai':
        return new ChatOpenAI({
          model: name,
          ...commonParams,
        });
      case 'anthropic':
        return new ChatAnthropic({
          model: name,
          ...commonParams,
        });
      case 'google':
      case 'google_genai':
        return new ChatGoogleGenerativeAI({
          model: name,
          ...commonParams,
        });
      case 'ollama':
        return new ChatOllama({
          model: name,
          temperature: config.temperature,
        });
      default:
        // Fallback to ChatOpenAI with custom model
        return new ChatOpenAI({
          model: name,
          ...commonParams,
        });
    }
  } catch (e: any) {
    // Provide hints for debugging
    const hint = `
To use model '${modelName}', make sure your API key is correctly configured in your .env:
  - For OpenAI: OPENAI_API_KEY
  - For Anthropic: ANTHROPIC_API_KEY
  - For Gemini: GOOGLE_API_KEY
  
For local Ollama:
  - Make sure 'ollama serve' is running
  - Run 'ollama pull ${name}' to download the model
`;
    throw new Error(`Failed to initialize model '${modelName}': ${e.message || e}\n${hint}`);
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
