import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { OLLAMA_REQUESTED_CONTEXT, ollamaContextWindow, readOllamaModels } from './providerDiscovery.js';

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
