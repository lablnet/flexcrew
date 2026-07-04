import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { createApplication } from '../../../src/core/app.js';
import { loadEnv } from '../../../src/core/config/env.js';
import { createContainer, type Container } from '../../../src/core/container.js';

const SUPABASE_URL = process.env.SUPABASE_URL ?? 'http://127.0.0.1:54421';
const PUBLISHABLE_KEY = process.env.SUPABASE_PUBLISHABLE_KEY ?? '';

export interface TestUser { id: string; email: string; token: string }

export interface Harness {
  baseUrl: string;
  container: Container;
  supervisor: { tick(now?: number): Promise<void> };
  signUp(label: string): Promise<TestUser>;
  api(user: TestUser | null, method: string, path: string, body?: unknown): Promise<{ status: number; body: any }>;
  close(): Promise<void>;
}

/** Boots the real application (real Postgres, real storage, real Docker sandbox) on a random port. */
export async function startHarness(overrides: Parameters<typeof createContainer>[1] = {}): Promise<Harness> {
  const env = loadEnv({ ...process.env, NODE_ENV: 'test', LOG_LEVEL: 'silent', PORT: '8080', ALLOW_PRIVATE_MODEL_HOSTS: 'true', RUN_MAX_CONCURRENT_PER_USER: '2' });
  const container = createContainer(env, overrides);
  const { app, shutdown, supervisor } = createApplication(container);
  const server: Server = await new Promise((resolve) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
  const baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

  return {
    baseUrl,
    container,
    supervisor,
    async signUp(label) {
      const email = `${label}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@example.com`;
      const response = await fetch(`${SUPABASE_URL}/auth/v1/signup`, {
        method: 'POST', headers: { apikey: PUBLISHABLE_KEY, 'content-type': 'application/json' },
        body: JSON.stringify({ email, password: 'password-12345' }),
      });
      const json = await response.json() as { access_token?: string; user?: { id: string } };
      if (!json.access_token || !json.user) throw new Error(`Sign-up failed (is local Supabase running?): ${JSON.stringify(json)}`);
      return { id: json.user.id, email, token: json.access_token };
    },
    async api(user, method, path, body) {
      const response = await fetch(`${baseUrl}${path}`, {
        method,
        headers: { ...(body === undefined ? {} : { 'content-type': 'application/json' }), ...(user ? { authorization: `Bearer ${user.token}` } : {}) },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      const text = await response.text();
      return { status: response.status, body: text ? JSON.parse(text) : null };
    },
    async close() {
      await shutdown();
      server.closeAllConnections();
      await new Promise<void>((resolve) => server.close(() => resolve()));
      await container.dispose();
    },
  };
}

export interface SseEvent { id: number; type: string; data: any }

/** Reads a run's event stream until it ends, optionally stopping early when `until` returns true. */
export async function readRunEvents(baseUrl: string, user: TestUser, runId: string, options: { after?: number; until?: (e: SseEvent) => boolean } = {}): Promise<SseEvent[]> {
  const controller = new AbortController();
  const response = await fetch(`${baseUrl}/api/runs/${runId}/events${options.after ? `?after=${options.after}` : ''}`, {
    headers: { authorization: `Bearer ${user.token}` }, signal: controller.signal,
  });
  if (response.status !== 200) throw new Error(`events returned ${response.status}`);
  const events: SseEvent[] = [];
  const decoder = new TextDecoder();
  let buffer = '';
  try {
    for await (const chunk of response.body as unknown as AsyncIterable<Uint8Array>) {
      buffer += decoder.decode(chunk, { stream: true });
      let index: number;
      while ((index = buffer.indexOf('\n\n')) >= 0) {
        const block = buffer.slice(0, index); buffer = buffer.slice(index + 2);
        const id = /^id: (\d+)$/m.exec(block)?.[1]; const type = /^event: (.+)$/m.exec(block)?.[1]; const data = /^data: (.+)$/m.exec(block)?.[1];
        if (!id || !type || !data) continue;
        const event = { id: Number(id), type, data: JSON.parse(data) };
        events.push(event);
        if (options.until?.(event)) { controller.abort(); return events; }
      }
    }
  } catch (error) {
    if (!controller.signal.aborted) throw error;
  }
  return events;
}
