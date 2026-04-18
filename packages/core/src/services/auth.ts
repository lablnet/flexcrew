export interface AuthStatus {
  model: string;
  provider: string;
  keys: Record<string, boolean>;
}

const PROVIDER_KEYS: Record<string, string[]> = {
  openai: ['OPENAI_API_KEY'],
  anthropic: ['ANTHROPIC_API_KEY'],
  google: ['GOOGLE_API_KEY', 'GOOGLE_GENAI_API_KEY'],
  groq: ['GROQ_API_KEY'],
  ollama: [],
};

export function parseProvider(model: string): string {
  if (model.includes(':')) return model.split(':')[0].toLowerCase();
  const lower = model.toLowerCase();
  if (lower.includes('claude')) return 'anthropic';
  if (lower.includes('gpt') || lower.includes('o1')) return 'openai';
  if (lower.includes('gemini') || lower.includes('gemma')) return 'google';
  if (lower.includes('llama') || lower.includes('ollama')) return 'ollama';
  return 'openai';
}

export function getAuthStatus(model: string): AuthStatus {
  const provider = parseProvider(model);
  const keysToCheck = PROVIDER_KEYS[provider] || ['OPENAI_API_KEY'];
  const keys: Record<string, boolean> = {};

  for (const k of keysToCheck) {
    keys[k] = Boolean(process.env[k]?.trim());
  }

  return { model, provider, keys };
}

export function formatAuthStatus(status: AuthStatus): string {
  const lines = [
    `[bold]Auth Status[/bold]`,
    `Model: ${status.model}`,
    `Provider: ${status.provider}`,
  ];

  if (Object.keys(status.keys).length === 0) {
    lines.push('API key: not required (local provider)');
  } else {
    for (const [key, present] of Object.entries(status.keys)) {
      lines.push(`${key}: ${present ? '[green]set[/green]' : '[red]missing[/red]'}`);
    }
  }

  lines.push('\n[dim]Configure keys in .env at your project root.[/dim]');
  return lines.join('\n');
}