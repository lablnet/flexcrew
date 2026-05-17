import { getFlexCrewEnv } from '../config/env.js';
import { resolveProviderCredentials } from '../llm/credentials.js';
import { AuthStatus } from '../types/auth.js';

export type { AuthStatus } from '../types/auth.js';

const PROVIDER_KEYS: Record<string, string[]> = {
  openai: ['OPENAI_API_KEY', 'FLEXCREW_OPENAI_API_KEY'],
  anthropic: ['ANTHROPIC_API_KEY'],
  google: ['GOOGLE_API_KEY', 'GOOGLE_GENAI_API_KEY'],
  groq: ['GROQ_API_KEY'],
  ollama: [],
};

export function parseProvider(model: string): string {
  if (model.includes(':')) return model.split(':')[0].toLowerCase();
  const lower = model.toLowerCase();
  const hasOpenAIBase = !!(process.env.OPENAI_BASE_URL || getFlexCrewEnv('OPENAI_BASE_URL'));

  if (hasOpenAIBase) return 'openai';
  if (lower.includes('claude')) return 'anthropic';
  if (lower.includes('gpt') || lower.includes('o1')) return 'openai';
  if (lower.includes('gemini')) return 'google';
  if (lower.includes('llama') || lower.includes('ollama')) return 'ollama';
  return 'openai';
}

export function getAuthStatus(model: string): AuthStatus {
  const provider = parseProvider(model);
  const credentials = resolveProviderCredentials(provider);
  const keysToCheck = PROVIDER_KEYS[provider] || ['OPENAI_API_KEY'];
  const keys: Record<string, boolean> = {};

  for (const k of keysToCheck) {
    keys[k] = credentials ? credentials.configured ?? !!credentials.apiKey : Boolean(process.env[k]?.trim());
  }

  return { model, provider, keys };
}

export function formatAuthStatus(status: AuthStatus): string {
  const credentials = resolveProviderCredentials(status.provider);
  const lines = [
    `[bold]Auth Status[/bold]`,
    `Model: ${status.model}`,
    `Provider: ${status.provider}`,
  ];

  const openAIBase = credentials ? credentials.baseURL : process.env.OPENAI_BASE_URL || getFlexCrewEnv('OPENAI_BASE_URL');

  if (Object.keys(status.keys).length === 0) {
    lines.push('API key: not required (local provider)');
  } else {
    for (const [key, present] of Object.entries(status.keys)) {
      lines.push(`${key}: ${present ? '[green]set[/green]' : '[red]missing[/red]'}`);
    }
    if (!credentials && openAIBase && status.provider === 'openai') {
      lines.push(`[dim]Using custom base URL: ${openAIBase} (OPENAI_API_KEY or FLEXCREW_OPENAI_API_KEY can be any dummy value)[/dim]`);
    }
  }

  lines.push(credentials
    ? '\n[dim]Manage providers and credentials in Settings → Models & providers.[/dim]'
    : '\n[dim]Configure keys in .env at your project root.[/dim]');
  return lines.join('\n');
}
