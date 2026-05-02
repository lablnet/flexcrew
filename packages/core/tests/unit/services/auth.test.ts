import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { parseProvider, getAuthStatus, formatAuthStatus } from '../../../src/services/auth.js';

describe('parseProvider', () => {
  it('parses provider:model format', () => {
    expect(parseProvider('anthropic:claude-3-5-sonnet')).toBe('anthropic');
    expect(parseProvider('openai:gpt-4o')).toBe('openai');
  });

  it('infers provider from model name', () => {
    expect(parseProvider('claude-3-opus')).toBe('anthropic');
    expect(parseProvider('gpt-4o-mini')).toBe('openai');
    expect(parseProvider('gemini-2.0-flash')).toBe('google');
    expect(parseProvider('llama3')).toBe('ollama');
    expect(parseProvider('ollama:llama3')).toBe('ollama');
  });

  it('defaults to openai for unknown models', () => {
    expect(parseProvider('unknown-model')).toBe('openai');
  });

  it('treats gemma models as openai when OPENAI_BASE_URL is set', () => {
    vi.stubEnv('OPENAI_BASE_URL', 'http://192.168.31.6/v1');
    expect(parseProvider('gemma26b')).toBe('openai');
    expect(parseProvider('gemma2-9b')).toBe('openai');
  });
});

describe('getAuthStatus', () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    vi.stubEnv('ANTHROPIC_API_KEY', '');
    vi.stubEnv('OPENAI_API_KEY', '');
    vi.stubEnv('GOOGLE_API_KEY', '');
    vi.stubEnv('OPENAI_BASE_URL', '');
    vi.stubEnv('AGENTBUILD_OPENAI_BASE_URL', '');
  });

  afterEach(() => {
    process.env = { ...originalEnv };
    vi.unstubAllEnvs();
  });

  it('reports missing keys for cloud providers', () => {
    const status = getAuthStatus('anthropic:claude-3-5-sonnet');
    expect(status.provider).toBe('anthropic');
    expect(status.keys.ANTHROPIC_API_KEY).toBe(false);
  });

  it('reports set keys when env vars are present', () => {
    vi.stubEnv('OPENAI_API_KEY', 'sk-test');
    const status = getAuthStatus('openai:gpt-4o');
    expect(status.keys.OPENAI_API_KEY).toBe(true);
  });

  it('requires no keys for ollama', () => {
    const status = getAuthStatus('ollama:llama3');
    expect(status.keys).toEqual({});
  });
});

describe('formatAuthStatus', () => {
  it('formats status with key presence', () => {
    const formatted = formatAuthStatus({
      model: 'openai:gpt-4o',
      provider: 'openai',
      keys: { OPENAI_API_KEY: true },
    });
    expect(formatted).toContain('Auth Status');
    expect(formatted).toContain('openai:gpt-4o');
    expect(formatted).toContain('[green]set[/green]');
  });

  it('notes when local provider needs no key', () => {
    const formatted = formatAuthStatus({
      model: 'ollama:llama3',
      provider: 'ollama',
      keys: {},
    });
    expect(formatted).toContain('not required');
  });

  it('notes custom base URL for openai compat', () => {
    vi.stubEnv('OPENAI_BASE_URL', 'http://192.168.31.6/v1');
    const formatted = formatAuthStatus({
      model: 'gemma26b',
      provider: 'openai',
      keys: { OPENAI_API_KEY: true },
    });
    expect(formatted).toContain('custom base URL');
    expect(formatted).toContain('192.168.31.6');
  });
});