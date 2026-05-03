import { getFlexCrewEnv } from '../config/env.js';
import { BaseChatModel } from '@langchain/core/language_models/chat_models';
import { ChatOpenAI } from '@langchain/openai';
import { ChatAnthropic } from '@langchain/anthropic';
import { ChatGoogleGenerativeAI } from '@langchain/google-genai';
import { ChatOllama } from '@langchain/ollama';
import { SystemMessage } from '@langchain/core/messages';
import { AgentConfig } from '../types/core.js';
import * as fs from 'fs';
import * as path from 'path';
import { getLlmDebugLogPath, getProjectStoreDir } from '../paths/flexcrewPaths.js';

/**
 * Serialize messages for log.
 * 
 * @param messages Messages to serialize
 * 
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 * @returns Serialized messages
 */
function serializeMessagesForLog(messages: any): any {
  if (Array.isArray(messages)) {
    return messages.map(m => ({
      role: typeof m.getType === 'function' ? m.getType() : (m.role || m.type),
      content: m.content,
      additional_kwargs: m.additional_kwargs,
    }));
  }
  return messages;
}

/**
 * Save debug log.
 * 
 * @param projectRoot Project root
 * @param entry Entry to save
 * 
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 * @returns void
 */
function saveDebugLog(projectRoot: string, entry: any) {
  try {
    // ensure project store directory exists
    getProjectStoreDir(projectRoot);
    
    // get log file path
    const logFile = getLlmDebugLogPath(projectRoot);
    let logs: any[] = [];
    
    // check if log file exists
    if (fs.existsSync(logFile)) {
      try {
        const content = fs.readFileSync(logFile, { encoding: 'utf-8' });
        logs = JSON.parse(content);
      } catch {
        // ignore
      }
    }
    entry.input = serializeMessagesForLog(entry.input);
    logs.push(entry);
    fs.writeFileSync(logFile, JSON.stringify(logs, null, 2), { encoding: 'utf-8' });
  } catch {
    // ignore
  }
}

/**
 * Sanitize messages.
 * 
 * @param messages Messages to sanitize
 * 
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 * @returns Sanitized messages
 */
function sanitizeMessages(messages: any[]): any[] {
  const systemContents: string[] = [];
  const otherMessages: any[] = [];
  
  for (const msg of messages) {
    if (!msg) continue;

    // Determine if message is system message
    const isSystem = 
      (typeof msg.getType === 'function' && msg.getType() === 'system') ||
      msg.type === 'system' ||
      msg._getType === 'system';
      
    if (isSystem) {
      // get system message content
      const content = typeof msg.content === 'string' ? msg.content : JSON.stringify(msg.content);
      if (content) {
        systemContents.push(content);
      }
    } else {
      // other messages
      otherMessages.push(msg);
    }
  }
  
  const result: any[] = [];
  if (systemContents.length > 0) {
    result.push(new SystemMessage({ content: systemContents.join('\n\n') }));
  }
  result.push(...otherMessages);
  return result;
}

/**
 * Wrap model with sanitizer.
 * 
 * @param model Model to wrap
 * @param projectRoot Project root
 * 
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 * @returns Wrapped model
 */
function wrapModelWithSanitizer(model: any, projectRoot: string): any {
  // wrap invoke method
  const originalInvoke = model.invoke.bind(model);
  model.invoke = async function (input: any, options: any) {
    // sanitize messages
    if (Array.isArray(input)) {
      input = sanitizeMessages(input);
    } else if (input && Array.isArray(input.messages)) {
      input.messages = sanitizeMessages(input.messages);
    }

    // log entry
    const logEntry = {
      timestamp: new Date().toISOString(),
      type: 'invoke',
      input: input,
      output: null as any,
      error: null as any
    };

    try {
      // call invoke
      const response = await originalInvoke(input, options);
      logEntry.output = response;
      return response;
    } catch (err: any) {
      // log error
      logEntry.error = err.message || String(err);
      throw err;
    } finally {
      // save log entry
      saveDebugLog(projectRoot, logEntry);
    }
  };

  // wrap stream method
  const originalStream = model.stream.bind(model);
  model.stream = async function* (input: any, options: any) {
    // sanitize messages
    if (Array.isArray(input)) {
      input = sanitizeMessages(input);
    } else if (input && Array.isArray(input.messages)) {
      input.messages = sanitizeMessages(input.messages);
    }

    // log entry
    const logEntry = {
      timestamp: new Date().toISOString(),
      type: 'stream',
      input: input,
      outputChunks: [] as string[],
      error: null as any
    };

    try {
      // stream invoke
      for await (const chunk of originalStream(input, options)) {
        if (chunk && chunk.content) {
          logEntry.outputChunks.push(typeof chunk.content === 'string' ? chunk.content : JSON.stringify(chunk.content));
        }
        yield chunk;
      }
    } catch (err: any) {
      logEntry.error = err.message || String(err);
      throw err;
    } finally {
      // saveDebugLog(projectRoot, logEntry);
    }
  };

  return model;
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
    let model: any;
    switch (provider) {
      case 'openai':
        const openAIBaseURL = process.env.OPENAI_BASE_URL || getFlexCrewEnv('OPENAI_BASE_URL');
        // For custom base URLs (local OpenAI-compatible servers), default to 'dummy' if no key provided.
        const rawOpenAIKey = process.env.OPENAI_API_KEY || getFlexCrewEnv('OPENAI_API_KEY');
        const openAIApiKey = rawOpenAIKey || (openAIBaseURL ? 'dummy' : undefined);
        model = new ChatOpenAI({
          model: name,
          ...(openAIApiKey ? { apiKey: openAIApiKey } : {}),
          ...commonParams,
          ...(openAIBaseURL ? { configuration: { baseURL: openAIBaseURL } } : {}),
        });
        break;
      case 'anthropic': {
        const anthropicApiKey = process.env.ANTHROPIC_API_KEY;
        const anthropicWorkspaceId = process.env.ANTHROPIC_WORKSPACE_ID;
        const clientOptions: Record<string, any> = {};
        if (anthropicWorkspaceId) {
          clientOptions.defaultHeaders = {
            'anthropic-workspace-id': anthropicWorkspaceId,
          };
        }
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
    return wrapModelWithSanitizer(model, config.projectRoot);
  } catch (e: any) {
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
