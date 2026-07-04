import { Router } from 'express';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { createApp } from '../../src/core/app.js';
import { loadEnv } from '../../src/core/config/env.js';
import { createContainer } from '../../src/core/container.js';
import type { ReadinessCheck } from '../../src/core/ports/readiness.js';

function buildApp(checks: ReadinessCheck[] = [], env: NodeJS.ProcessEnv = {}) {
  const container = createContainer(loadEnv({ NODE_ENV: 'test', LOG_LEVEL: 'silent', ...env }), { readinessChecks: checks });
  return createApp(container);
}

describe('health', () => {
  it('reports liveness without touching dependencies', async () => {
    const failing: ReadinessCheck = { name: 'db', check: async () => { throw new Error('down'); } };
    const res = await request(buildApp([failing])).get('/health');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
  });

  it('is ready when every check passes', async () => {
    const res = await request(buildApp([{ name: 'db', check: async () => {} }])).get('/health/ready');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok', checks: { db: 'ok' } });
  });

  it('is unavailable when a check fails, without leaking the reason', async () => {
    const failing: ReadinessCheck = { name: 'db', check: async () => { throw new Error('password=secret'); } };
    const res = await request(buildApp([failing])).get('/health/ready');
    expect(res.status).toBe(503);
    expect(res.body.checks).toEqual({ db: 'failed' });
    expect(JSON.stringify(res.body)).not.toContain('secret');
  });
});

describe('request pipeline', () => {
  it('echoes a safe request id and replaces an unsafe one', async () => {
    const app = buildApp();
    const kept = await request(app).get('/health').set('x-request-id', 'trace-12345678');
    expect(kept.headers['x-request-id']).toBe('trace-12345678');

    const replaced = await request(app).get('/health').set('x-request-id', 'forged id with spaces');
    expect(replaced.headers['x-request-id']).not.toContain('forged');
  });

  it('returns a JSON 404 for unknown routes', async () => {
    const res = await request(buildApp()).get('/nope');
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('not_found');
  });

  it('requires authentication before parsing request bodies', async () => {
    const res = await request(buildApp()).post('/api/chats').set('content-type', 'application/json').send('{bad');
    expect(res.status).toBe(401);
  });

  it('returns 400 for malformed JSON from an authenticated caller', async () => {
    const container = createContainer(loadEnv({ NODE_ENV: 'test', LOG_LEVEL: 'silent' }), {
      readinessChecks: [], tokenVerifier: { verify: async () => ({ id: 'u1', email: null }) },
    });
    const res = await request(createApp(container)).post('/api/chats').set('authorization', 'Bearer x').set('content-type', 'application/json').send('{bad');
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('invalid_body');
  });

  it('only allows configured CORS origins', async () => {
    const app = buildApp([], { ALLOWED_ORIGINS: 'https://app.example.com' });
    const allowed = await request(app).get('/health').set('origin', 'https://app.example.com');
    const denied = await request(app).get('/health').set('origin', 'https://evil.example.com');
    expect(allowed.headers['access-control-allow-origin']).toBe('https://app.example.com');
    expect(denied.headers['access-control-allow-origin']).toBeUndefined();
  });
});

describe('env', () => {
  it('lists every invalid variable at once', () => {
    expect(() => loadEnv({ PORT: 'abc', LOG_LEVEL: 'loud' })).toThrow(/PORT[\s\S]*LOG_LEVEL/);
  });
});

describe('validateZod', () => {
  it('rejects bad input with details and exposes parsed input otherwise', async () => {
    const { validateZod } = await import('../../src/core/middleware/validateZod.js');
    const { errorHandler } = await import('../../src/core/middleware/errorHandler.js');
    const express = (await import('express')).default;

    const router = Router();
    router.get('/items/:id', validateZod({ params: z.object({ id: z.coerce.number().int() }) }), (req, res) => {
      res.json(req.validated);
    });
    const app = express();
    app.use((req, _res, next) => { req.log = { error() {} } as never; next(); });
    app.use(router);
    app.use(errorHandler);

    const ok = await request(app).get('/items/42');
    expect(ok.body.params).toEqual({ id: 42 });

    const bad = await request(app).get('/items/abc');
    expect(bad.status).toBe(400);
    expect(bad.body.error.code).toBe('validation_error');
  });
});
