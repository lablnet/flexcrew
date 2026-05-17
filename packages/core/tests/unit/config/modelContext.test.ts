import { describe, it, expect } from 'vitest';
import {
  resolveContextWindow,
  resolveConfigContextWindow,
  DEFAULT_CONTEXT_WINDOW,
  resolveModelContext,
} from '../../../src/config/modelContext.js';

describe('resolveContextWindow', () => {
  it('does not treat every GPT-5 variant as a 1M model', () => {
    expect(resolveContextWindow('openai:gpt-5')).toBe(400_000);
    expect(resolveContextWindow('openai:gpt-5-mini')).toBe(400_000);
    expect(resolveModelContext('openai:gpt-5.unknown').contextWindowSource).toBe('fallback');
  });
  it('prefers valid overrides and discovered metadata over model defaults', () => {
    expect(resolveModelContext('google:gemini-custom', 256_000)).toEqual({ contextWindow: 256_000, contextWindowSource: 'provider' });
    expect(resolveModelContext('google:gemini-custom', 256_000, 64_000)).toEqual({ contextWindow: 64_000, contextWindowSource: 'override' });
    expect(resolveModelContext('openai:gpt-4o', NaN, -1)).toEqual({ contextWindow: 128_000, contextWindowSource: 'model-default' });
  });
  it('never applies cloud-name defaults to local or compatible model IDs', () => {
    expect(resolveModelContext('compatible:claude-big').contextWindowSource).toBe('fallback');
    expect(resolveModelContext('ollama:llama3.1')).toEqual({ contextWindow: 32_768, contextWindowSource: 'fallback' });
    expect(resolveModelContext('ollama:llama3.1', 8192)).toEqual({ contextWindow: 8192, contextWindowSource: 'provider' });
  });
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

  it('respects explicit FLEXCREW_CONTEXT_WINDOW via loader integration', () => {
    expect(resolveContextWindow('ollama:llama3')).toBe(32_768);
  });
});
