import { ModelContextRule } from '../types/model_context.js';

/**
 * Known context window sizes (input tokens) by model id.
 * Matched against the full provider:model string and the bare model id.
 */
const MODEL_CONTEXT_RULES: ModelContextRule[] = [
  // Google Gemini
  { pattern: /gemini-?2\.5-pro|gemini-2\.5-flash/i, contextWindow: 1_048_576 },
  { pattern: /gemini-?2\.0-flash/i, contextWindow: 1_048_576 },
  { pattern: /gemini-?1\.5-pro/i, contextWindow: 2_097_152 },
  { pattern: /gemini-?1\.5-flash/i, contextWindow: 1_048_576 },
  { pattern: /gemini/i, contextWindow: 1_048_576 },

  // Anthropic Claude
  { pattern: /claude-(sonnet-4|opus-4|haiku-4)/i, contextWindow: 200_000 },
  { pattern: /claude-3-7|claude-3\.7/i, contextWindow: 200_000 },
  { pattern: /claude-3-5|claude-3\.5/i, contextWindow: 200_000 },
  { pattern: /claude-3-opus/i, contextWindow: 200_000 },
  { pattern: /claude/i, contextWindow: 200_000 },

  // OpenAI
  { pattern: /gpt-4\.1|gpt-5/i, contextWindow: 1_047_576 },
  { pattern: /\bo[134](?:-mini)?\b/i, contextWindow: 200_000 },
  { pattern: /gpt-4o-mini/i, contextWindow: 128_000 },
  { pattern: /gpt-4o/i, contextWindow: 128_000 },
  { pattern: /gpt-4-turbo/i, contextWindow: 128_000 },
  { pattern: /gpt-4(?!o)/i, contextWindow: 128_000 },
  { pattern: /gpt-3\.5/i, contextWindow: 16_385 },

  // xAI Grok
  { pattern: /grok-3|grok-2/i, contextWindow: 131_072 },
  { pattern: /grok/i, contextWindow: 131_072 },

  // Local / Ollama (conservative defaults)
  { pattern: /llama3\.1|llama-3\.1|llama3\.2/i, contextWindow: 128_000 },
  { pattern: /ollama:|llama|mistral|qwen|deepseek|phi/i, contextWindow: 32_768 },
];

export const DEFAULT_CONTEXT_WINDOW = 128_000;

/**
 * Pick context window for config: model-auto by default.
 * Honors AGENTBUILD_CONTEXT_WINDOW when set to a non-legacy value.
 * Ignores the old default 128000 in .env when the model supports a larger window.
 * 
 * @param model Model name
 * @param envOverride Optional environment override
 * 
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 * @returns Context window
 */
export function resolveConfigContextWindow(model: string, envOverride?: string): number {
  const fromModel = resolveContextWindow(model);
  const trimmed = envOverride?.trim();
  if (!trimmed) return fromModel;

  const parsed = parseInt(trimmed, 10);
  if (Number.isNaN(parsed) || parsed <= 0) return fromModel;

  if (parsed === DEFAULT_CONTEXT_WINDOW && fromModel !== DEFAULT_CONTEXT_WINDOW) {
    return fromModel;
  }

  return parsed;
}

/**
 * Resolve input context window for a provider:model id (or bare model name).
 * 
 * @param model Model name
 * 
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 * @returns Context window
 */
export function resolveContextWindow(model: string): number {
  const bare = model.includes(':') ? model.split(':').slice(1).join(':') : model;
  const haystack = `${model} ${bare}`;

  for (const rule of MODEL_CONTEXT_RULES) {
    if (rule.pattern.test(haystack)) {
      return rule.contextWindow;
    }
  }

  return DEFAULT_CONTEXT_WINDOW;
}
