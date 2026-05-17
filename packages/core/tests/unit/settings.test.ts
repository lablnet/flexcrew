import { afterEach, describe, expect, it, vi } from 'vitest';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { SettingsStore } from '../../src/services/settings/store.js';
import { discoverModels, validateEndpoint } from '../../../../apps/desktop/src/main/settings/providerDiscovery.js';
import { resolveMcpValues, setMcpCredentialResolver } from '../../src/services/mcp/credentials.js';

const homes: string[] = [];
afterEach(() => { for (const home of homes.splice(0)) fs.rmSync(home, { recursive: true, force: true }); vi.unstubAllGlobals(); setMcpCredentialResolver(undefined); });

describe('Settings persistence', () => {
  it('preserves saved data on stale revision and refuses corrupt documents', () => {
    const home = fs.mkdtempSync(path.join(os.tmpdir(), 'flexcrew-settings-')); homes.push(home);
    const store = new SettingsStore(home);
    const initial = store.read();
    const next = store.save({ ...initial, defaultProvider: 'ollama', providers: [{ id: 'ollama', model: 'qwen:latest', endpoint: 'http://localhost:11434' }] }, 0);
    expect(next.revision).toBe(1);
    expect(() => store.save(initial, 0)).toThrow('Settings changed');
    expect(store.read()).toEqual(next);
    expect(fs.readdirSync(home)).toEqual(['config.json']);
    fs.writeFileSync(path.join(home, 'config.json'), '{broken');
    expect(() => store.read()).toThrow();
    expect(() => store.save(initial, 1)).toThrow();
    expect(fs.readFileSync(path.join(home, 'config.json'), 'utf8')).toBe('{broken');
  });
});

describe('Provider discovery', () => {
  it('keeps Gemini input limits and compatible context metadata while rejecting invalid sizes', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(new Response(JSON.stringify({ models: [
      { name: 'models/gemini-new', inputTokenLimit: 234567, supportedGenerationMethods: ['generateContent'] },
    ] }))).mockResolvedValueOnce(new Response(JSON.stringify({ data: [
      { id: 'custom-chat', context_length: 65536 }, { id: 'invalid-chat', context_length: -1 },
    ] }))));
    expect((await discoverModels('google', 'https://generativelanguage.googleapis.com/v1beta', 'key')).models[0].contextWindow).toBe(234567);
    const models = (await discoverModels('compatible', 'http://localhost:1234/v1')).models;
    expect(models.find(model => model.id === 'custom-chat')?.contextWindow).toBe(65536);
    expect(models.find(model => model.id === 'invalid-chat')?.contextWindow).toBeUndefined();
  });
  it('fetches every Anthropic page and preserves model IDs', async () => {
    const fetcher = vi.fn().mockResolvedValueOnce(new Response(JSON.stringify({ data: [{ id: 'model-a', display_name: 'A', max_input_tokens: 200000 }], has_more: true, last_id: 'model-a' })))
      .mockResolvedValueOnce(new Response(JSON.stringify({ data: [{ id: 'model-b' }], has_more: false })));
    vi.stubGlobal('fetch', fetcher);
    const result = await discoverModels('anthropic', 'https://api.anthropic.com/v1', 'test-key');
    expect(result.models.map(m => m.id)).toEqual(['model-a', 'model-b']);
    expect(result.models[0].contextWindow).toBe(200000);
    expect(String(fetcher.mock.calls[1][0])).toContain('after_id=model-a');
    expect(fetcher.mock.calls[0][1].redirect).toBe('error');
  });
  it('filters non-chat models and never exposes provider error bodies', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ data: [{ id: 'gpt-chat' }, { id: 'text-embedding-3-small' }, { id: 'gpt-image-1' }] }))));
    expect((await discoverModels('openai', 'https://api.openai.com/v1', 'test-key')).models.map(m => m.id)).toEqual(['gpt-chat']);
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('secret-key-in-error', { status: 401 })));
    await expect(discoverModels('openai', 'https://api.openai.com/v1', 'test-key')).rejects.toThrow('rejected these credentials');
  });
  it('includes only Gemini content-generation models', async () => {
    const fetcher = vi.fn().mockResolvedValueOnce(new Response(JSON.stringify({ models: [{ name: 'models/gemini-chat', supportedGenerationMethods: ['generateContent'] }, { name: 'models/embed', supportedGenerationMethods: ['embedContent'] }] })));
    vi.stubGlobal('fetch', fetcher);
    expect((await discoverModels('google', 'https://generativelanguage.googleapis.com/v1beta', 'key')).models.map(m => m.id)).toEqual(['gemini-chat']);
  });
  it('reports the structured Gemini HTTP 400 reason without leaking the response message', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ error: {
      message: 'invalid secret-test-key', details: [{ reason: 'API_KEY_INVALID', metadata: { key: 'secret-test-key' } }],
    } }), { status: 400 })));
    const error = await discoverModels('google', 'https://generativelanguage.googleapis.com/v1beta', 'secret-test-key').catch(error => error);
    expect(error.message).toContain('API_KEY_INVALID');
    expect(error.message).not.toContain('secret-test-key');
  });
  it('explains Gemini website-only restrictions instead of recommending an unchanged retry', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ error: { details: [{ reason: 'API_KEY_HTTP_REFERRER_BLOCKED' }] } }), { status: 403 })));
    await expect(discoverModels('google', 'https://generativelanguage.googleapis.com/v1beta', 'key')).rejects.toThrow('specific websites');
  });
  it('paginates Gemini discovery with its API key in a header, never in the URL', async () => {
    const fetcher = vi.fn().mockResolvedValueOnce(new Response(JSON.stringify({ models: [{ name: 'models/gemini-a', supportedGenerationMethods: ['generateContent'] }], nextPageToken: 'next' })))
      .mockResolvedValueOnce(new Response(JSON.stringify({ models: [{ name: 'models/gemini-b', supportedGenerationMethods: ['generateContent'] }] })));
    vi.stubGlobal('fetch', fetcher);
    expect((await discoverModels('google', 'https://generativelanguage.googleapis.com/v1beta', 'private-key')).models).toHaveLength(2);
    expect(String(fetcher.mock.calls[0][0])).toContain('pageSize=100');
    expect(String(fetcher.mock.calls[1][0])).toContain('pageToken=next');
    expect(String(fetcher.mock.calls[0][0])).not.toContain('private-key');
    expect(fetcher.mock.calls[0][1].headers['x-goog-api-key']).toBe('private-key');
  });
  it('rejects credential-bearing URLs, insecure remote endpoints and cloud endpoint substitution', () => {
    expect(() => validateEndpoint('compatible', 'https://key@example.com/v1')).toThrow();
    expect(() => validateEndpoint('compatible', 'http://remote.example/v1')).toThrow();
    expect(() => validateEndpoint('openai', 'https://untrusted.example/v1')).toThrow();
    expect(validateEndpoint('compatible', 'http://127.0.0.1:1234/v1/')).toBe('http://127.0.0.1:1234/v1');
  });
});

describe('MCP credential boundary', () => {
  it('resolves opaque references at transport creation and fails closed without a keyring', () => {
    expect(() => resolveMcpValues({ Authorization: 'flexcrew-secret:id' })).toThrow('Unlock');
    setMcpCredentialResolver(id => id === 'id' ? 'Bearer secret' : undefined);
    expect(resolveMcpValues({ Authorization: 'flexcrew-secret:id', PORT: '1234' })).toEqual({ Authorization: 'Bearer secret', PORT: '1234' });
  });
});
