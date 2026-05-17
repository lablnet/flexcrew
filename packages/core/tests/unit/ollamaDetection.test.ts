import { describe, expect, it, vi } from 'vitest';
import { detectOllama, type OllamaDetectionDependencies } from '../../../../apps/desktop/src/main/settings/ollamaDetection.js';

function dependencies(platform = 'linux'): OllamaDetectionDependencies {
  return { platform, home: '/home/test', exists: () => false, probe: vi.fn().mockRejectedValue(new Error('Connection refused')), executableInstalled: async () => false };
}

describe('Ollama detection', () => {
  it('finds an IPv4 server when localhost resolves to an unavailable IPv6 listener', async () => {
    const deps = dependencies('darwin');
    deps.probe = vi.fn(async endpoint => {
      if (new URL(endpoint).hostname !== '127.0.0.1') throw new Error('Connection refused');
      return { models: [{ id: 'qwen:latest', name: 'qwen:latest' }], fetchedAt: 'now', cached: false };
    });
    const result = await detectOllama('http://localhost:11434', deps);
    expect(result.state).toBe('running'); expect(result.endpoint).toBe('http://127.0.0.1:11434');
    expect(result.models[0].id).toBe('qwen:latest');
  });
  it.each(['darwin','win32','linux'])('recognizes an installation without claiming its server is running on %s', async platform => {
    const deps = dependencies(platform); deps.exists = () => true;
    const result = await detectOllama(undefined, deps);
    expect(result.state).toBe('installed'); expect(result.instructions).toContain('not responding');
    expect(result.diagnostic).toBe('Connection refused');
  });
  it('uses executable detection when GUI application paths are absent', async () => {
    const deps = dependencies('win32'); deps.executableInstalled = async () => true;
    expect((await detectOllama(undefined, deps)).state).toBe('installed');
  });
  it('reports a missing installation and distinguishes a remote unreachable server', async () => {
    expect((await detectOllama(undefined, dependencies())).state).toBe('not-found');
    expect((await detectOllama('https://remote.example/ollama', dependencies())).state).toBe('unreachable');
  });
  it('normalizes pasted API URLs and handles running servers with no models', async () => {
    const deps = dependencies(); deps.probe = vi.fn().mockResolvedValue({ models: [], fetchedAt: 'now', cached: false });
    const result = await detectOllama('http://127.0.0.1:11434/api/tags', deps);
    expect(result.state).toBe('running'); expect(result.endpoint).toBe('http://127.0.0.1:11434');
    expect(result.instructions).toContain('no installed models');
  });
});
