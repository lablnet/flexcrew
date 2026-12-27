import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { discoverModels, KeyRefusedError, OLLAMA_REQUESTED_CONTEXT, ollamaContextWindow, readOllamaModels } from './providerDiscovery.js';

describe('ollamaContextWindow', () => {
  it('does not take Ollama\'s 4,096 default as the limit', () => {
    expect(ollamaContextWindow(262_144, 4096)).toBe(OLLAMA_REQUESTED_CONTEXT);
    expect(ollamaContextWindow(undefined, 4096)).toBeUndefined();
  });

  it('never asks for more than the model allows', () => {
    expect(ollamaContextWindow(8192, undefined)).toBe(8192);
  });

  it('keeps a larger window the user already chose', () => {
    expect(ollamaContextWindow(262_144, 65_536)).toBe(65_536);
    expect(ollamaContextWindow(undefined, 65_536)).toBe(65_536);
  });
});

describe('readOllamaModels', () => {
  let server: http.Server | undefined;
  afterEach(() => new Promise<void>(resolve => server ? server.close(() => resolve()) : resolve()));

  it('reads each model\'s maximum from /api/show', async () => {
    server = http.createServer((request, response) => {
      let body = '';
      request.on('data', chunk => { body += chunk; });
      request.on('end', () => {
        response.setHeader('Content-Type', 'application/json');
        if (request.url === '/api/tags') return response.end(JSON.stringify({ models: [{ name: 'big' }, { name: 'small' }] }));
        if (request.url === '/api/ps') return response.end(JSON.stringify({ models: [{ name: 'big', context_length: 4096 }] }));
        if (request.url === '/api/show' && request.method === 'POST') {
          const name = (JSON.parse(body) as { model: string }).model;
          return response.end(JSON.stringify({ model_info: { 'arch.context_length': name === 'big' ? 262_144 : 2048 } }));
        }
        response.statusCode = 404;
        response.end();
      });
    });
    await new Promise<void>(resolve => server!.listen(0, '127.0.0.1', resolve));
    const { port } = server.address() as AddressInfo;
    const found = await readOllamaModels(`http://127.0.0.1:${port}`);
    expect(found.models).toEqual([
      { id: 'big', name: 'big', contextWindow: OLLAMA_REQUESTED_CONTEXT },
      { id: 'small', name: 'small', contextWindow: 2048 },
    ]);
  });
});

describe('discoverModels for Anthropic keys', () => {
  afterEach(() => { vi.unstubAllGlobals(); });
  const anthropic = 'https://api.anthropic.com/v1';
  const answer = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
  // The bodies are what Anthropic answered on 21 Dec 2026 for these cases, without the request ids.
  const refused = { type: 'error', error: { type: 'authentication_error', message: 'invalid x-api-key' } };
  const badWorkspace = { type: 'error', error: { type: 'invalid_request_error', message: 'anthropic-workspace-id header must be a valid workspace ID.' } };

  it('sends the workspace ID with the model list when one is given', async () => {
    const seen: Array<Record<string, string>> = [];
    vi.stubGlobal('fetch', vi.fn(async (_url: unknown, init?: RequestInit) => {
      seen.push(init?.headers as Record<string, string>);
      return answer(200, { data: [{ id: 'claude-sonnet-5-5', display_name: 'Claude Sonnet 5.5' }], has_more: false });
    }));
    await discoverModels('anthropic', anthropic, 'sk-ant-test', 'wrkspc_abc-123');
    await discoverModels('anthropic', anthropic, 'sk-ant-test');
    expect(seen[0]['anthropic-workspace-id']).toBe('wrkspc_abc-123');
    expect(seen[1]['anthropic-workspace-id']).toBeUndefined();
  });

  it('refuses a workspace ID that could not be a header value, before any request', async () => {
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    await expect(discoverModels('anthropic', anthropic, 'sk-ant-test', 'my workspace\n')).rejects.toBeInstanceOf(KeyRefusedError);
    expect(fetch).not.toHaveBeenCalled();
  });

  it('reports a refused key and a wrong workspace ID as refusals, in plain words', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => answer(401, refused)));
    const key = await discoverModels('anthropic', anthropic, 'sk-ant-wrong').catch(error => error);
    expect(key).toBeInstanceOf(KeyRefusedError);
    expect(key.message).toContain('Anthropic refused the API key');
    vi.stubGlobal('fetch', vi.fn(async () => answer(400, badWorkspace)));
    const workspace = await discoverModels('anthropic', anthropic, 'sk-ant-test', 'wrkspc_wrong').catch(error => error);
    expect(workspace).toBeInstanceOf(KeyRefusedError);
    expect(workspace.message).toContain("doesn't recognise the workspace ID");
  });

  it('does not call a network failure or an overloaded provider a refusal', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('fetch failed'); }));
    const offline = await discoverModels('anthropic', anthropic, 'sk-ant-test').catch(error => error);
    expect(offline).not.toBeInstanceOf(KeyRefusedError);
    vi.stubGlobal('fetch', vi.fn(async () => answer(529, { type: 'error', error: { type: 'overloaded_error', message: 'Overloaded' } })));
    expect(await discoverModels('anthropic', anthropic, 'sk-ant-test').catch(error => error)).not.toBeInstanceOf(KeyRefusedError);
  });
});
