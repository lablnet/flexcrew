/** Resolve the adapter while preserving the complete model ID after the first colon. */
export function resolveModelIdentifier(model: string, preferOpenAI: boolean): { provider: string; name: string } {
  const separator = model.indexOf(':');
  if (separator !== -1) {
    return { provider: model.slice(0, separator).toLowerCase(), name: model.slice(separator + 1) };
  }

  const lower = model.toLowerCase();
  let provider = 'openai';
  if (!preferOpenAI && !lower.includes('gpt') && !lower.includes('o1')) {
    if (lower.includes('claude-') || lower.includes('sonnet') || lower.includes('haiku')) {
      provider = 'anthropic';
    } else if (lower.includes('gemini')) {
      provider = 'google';
    } else if (lower.includes('llama') || lower.includes('mistral') || lower.includes('phi')) {
      provider = 'ollama';
    }
  }
  return { provider, name: model };
}
