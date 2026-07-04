import type { ProviderId } from './types.js';

export interface ProviderInfo {
  id: ProviderId;
  label: string;
  /** Suggested models; providers with an empty list take a free-text model name. */
  models: readonly string[];
  needsKey: boolean;
  needsBaseUrl: boolean;
  hint: string;
}

export const PROVIDERS: readonly ProviderInfo[] = [
  { id: 'openai', label: 'OpenAI', models: ['gpt-4o-mini', 'gpt-4o', 'gpt-4.1', 'gpt-4.1-mini'], needsKey: true, needsBaseUrl: false, hint: 'Starts with sk-' },
  { id: 'anthropic', label: 'Anthropic', models: ['claude-sonnet-5-5', 'claude-opus-5-5', 'claude-haiku-5-5'], needsKey: true, needsBaseUrl: false, hint: 'Starts with sk-ant-' },
  { id: 'google', label: 'Google Gemini', models: ['gemini-2.5-flash', 'gemini-2.5-pro'], needsKey: true, needsBaseUrl: false, hint: 'From Google AI Studio' },
  { id: 'compatible', label: 'OpenAI-compatible', models: [], needsKey: false, needsBaseUrl: true, hint: 'Any server that speaks the OpenAI API (vLLM, LM Studio, OpenRouter…)' },
  { id: 'ollama', label: 'Ollama', models: [], needsKey: false, needsBaseUrl: true, hint: 'URL of an Ollama server the FlexCrew server can reach' },
];

export const providerInfo = (id: ProviderId): ProviderInfo => PROVIDERS.find((provider) => provider.id === id)!;

/** `openai:gpt-4o` → "gpt-4o · OpenAI". Falls back to the raw id. */
export function modelLabel(modelId: string): string {
  const index = modelId.indexOf(':');
  const provider = PROVIDERS.find((entry) => entry.id === modelId.slice(0, index));
  return provider ? modelId.slice(index + 1) : modelId;
}
