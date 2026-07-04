import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DockerSandbox } from '../../src/lib/sandbox/dockerSandbox.js';
import { RemoteSandbox } from '../../src/lib/sandbox/remoteSandbox.js';
import { createRunnerApp } from '../../src/runner/runnerApp.js';
import { startHarness, type Harness, type TestUser } from './support/harness.js';

const TOKEN = 'runner-token-for-tests-0123456789';
let runner: Server;
let runnerUrl: string;
let h: Harness;
let user: TestUser;

const docker = new DockerSandbox({ image: 'alpine:3.20', memory: '128m', cpus: '1', defaultTimeoutMs: 20_000 });

beforeAll(async () => {
  runner = await new Promise((resolve) => {
    const server = createRunnerApp({ sandbox: docker, token: TOKEN, maxConcurrent: 1, maxPayloadBytes: 1024 * 1024, maxTimeoutMs: 20_000 }).listen(0, '127.0.0.1', () => resolve(server));
  });
  runnerUrl = `http://127.0.0.1:${(runner.address() as AddressInfo).port}`;
  h = await startHarness({ sandbox: new RemoteSandbox({ url: runnerUrl, token: TOKEN, defaultTimeoutMs: 20_000 }) });
  user = await h.signUp('remote');
});
afterAll(async () => { runner?.closeAllConnections(); runner?.close(); await h?.close(); });

describe('remote sandbox runner', () => {
  it('runs workspace commands through the runner and syncs changes back', async () => {
    const ws = (await h.api(user, 'POST', '/api/workspaces', { name: 'remote' })).body;
    await h.api(user, 'PUT', `/api/workspaces/${ws.id}/file?path=in.txt`, { content: 'alpha\nbeta\n' });
    const run = await h.api(user, 'POST', `/api/workspaces/${ws.id}/exec`, { command: 'wc -l < in.txt > out.txt; rm in.txt; (wget -q -T2 -O- http://example.com >/dev/null 2>&1 && echo online) || echo offline' });
    expect(run.status).toBe(200);
    expect(run.body).toMatchObject({ exitCode: 0, changed: ['out.txt'], removed: ['in.txt'] });
    expect(run.body.stdout).toContain('offline');
    expect((await h.api(user, 'GET', `/api/workspaces/${ws.id}/file?path=out.txt`)).body.content.trim()).toBe('2');
  });

  it('only accepts requests with the shared token and valid input', async () => {
    const call = (headers: Record<string, string>, body: unknown) => fetch(`${runnerUrl}/run`, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });
    const valid = { command: 'echo hi', timeoutMs: 5000, maxFileBytes: 1000, files: [] };
    expect((await call({}, valid)).status).toBe(401);
    expect((await call({ authorization: 'Bearer wrong-token-wrong-token-xx' }, valid)).status).toBe(401);
    const auth = { authorization: `Bearer ${TOKEN}` };
    expect((await call(auth, valid)).status).toBe(200);
    expect((await call(auth, { ...valid, files: [{ path: '../escape.txt', data: 'eA==' }] })).status).toBe(400);
    expect((await call(auth, { ...valid, command: '' })).status).toBe(400);
    expect((await call(auth, { ...valid, files: [{ path: 'big.bin', data: Buffer.alloc(2 * 1024 * 1024).toString('base64') }] })).status).toBe(413);
    expect((await fetch(`${runnerUrl}/health`)).status).toBe(200);
  });

  it('refuses extra concurrent work with a busy error instead of queueing', async () => {
    const ws = (await h.api(user, 'POST', '/api/workspaces', { name: 'busy' })).body;
    const ws2 = (await h.api(user, 'POST', '/api/workspaces', { name: 'busy2' })).body;
    const first = h.api(user, 'POST', `/api/workspaces/${ws.id}/exec`, { command: 'sleep 3' });
    await new Promise((resolve) => setTimeout(resolve, 600));
    const second = await h.api(user, 'POST', `/api/workspaces/${ws2.id}/exec`, { command: 'echo x' });
    expect(second.status).toBe(503);
    expect(second.body.error.code).toBe('sandbox_busy');
    expect((await first).status).toBe(200);
  });

  it('reports an unavailable runner as a clean 503', async () => {
    const down = await startHarness({ sandbox: new RemoteSandbox({ url: 'http://127.0.0.1:1', token: TOKEN, defaultTimeoutMs: 2000 }) });
    try {
      const u = await down.signUp('down');
      const ws = (await down.api(u, 'POST', '/api/workspaces', { name: 'x' })).body;
      const res = await down.api(u, 'POST', `/api/workspaces/${ws.id}/exec`, { command: 'ls' });
      expect(res.status).toBe(503);
      expect(res.body.error.code).toBe('sandbox_unavailable');
    } finally { await down.close(); }
  });
});
