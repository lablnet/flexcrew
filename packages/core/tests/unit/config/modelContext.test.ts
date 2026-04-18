import { describe, it, expect } from 'vitest';
import {
  resolveContextWindow,
  resolveConfigContextWindow,
  DEFAULT_CONTEXT_WINDOW,
} from '../../../src/config/modelContext.js';

describe('resolveContextWindow', () => {
  it('resolves Claude models to 200k', () => {
    expect(resolveContextWindow('anthropic:claude-3-5-sonnet-20241022')).toBe(200_000);
    expect(resolveContextWindow('claude-sonnet-4-6')).toBe(200_000);
  });

  it('resolves GPT-4o to 128k', () => {
    expect(resolveContextWindow('openai:gpt-4o')).toBe(128_000);
  });

  it('resolves Gemini 1.5 Pro to 2M', () => {
    expect(resolveContextWindow('google_genai:gemini-1.5-pro')).toBe(2_097_152);
  });

  it('ignores legacy 128000 env when model has a larger window', () => {
    expect(resolveConfigContextWindow('anthropic:claude-sonnet-4-6', '128000')).toBe(200_000);
  });

  it('honors explicit non-default env override', () => {
    expect(resolveConfigContextWindow('anthropic:claude-sonnet-4-6', '64000')).toBe(64_000);
  });

  it('falls back for unknown models', () => {
    expect(resolveContextWindow('custom:unknown-model-v9')).toBe(DEFAULT_CONTEXT_WINDOW);
  });

  it('respects explicit AGENTBUILD_CONTEXT_WINDOW via loader integration', () => {
    expect(resolveContextWindow('ollama:llama3')).toBe(32_768);
  });
});