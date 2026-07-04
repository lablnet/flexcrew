import { describe, expect, it } from 'vitest';
import { loadEnv } from '../../src/core/config/env.js';
import { safeRelativePath } from '../../src/core/utils/paths.js';
import { AesSecretBox } from '../../src/lib/crypto/aesSecretBox.js';
import { describeRunFailure } from '../../src/apps/runs/service/runFailure.js';
import { isPrivateAddress } from '../../src/lib/llm/urlGuard.js';
import { RunManager } from '../../src/apps/runs/service/runManager.js';
import { parseModelId, toModelHistory } from '../../src/apps/runs/service/runService.js';
import { bearerToken } from '../../src/core/middleware/requireAuth.js';

describe('safeRelativePath', () => {
  it('normalizes harmless paths', () => {
    expect(safeRelativePath('a//b/./c.txt')).toBe('a/b/c.txt');
  });
  it.each(['', '  ', '/abs', '../x', 'a/../b', 'a\\b', 'a\u0000b', 'x'.repeat(600), 'a/' + 'y'.repeat(300)])('rejects %j', (input) => {
    expect(() => safeRelativePath(input)).toThrow();
  });
  it('rejects non-strings', () => {
    expect(() => safeRelativePath(undefined)).toThrow();
    expect(() => safeRelativePath(42)).toThrow();
  });
});

describe('AesSecretBox', () => {
  const key = Buffer.alloc(32, 7).toString('base64');
  it('round-trips and uses a fresh IV each time', () => {
    const box = new AesSecretBox(key);
    const a = box.encrypt('sk-test'); const b = box.encrypt('sk-test');
    expect(a).not.toBe(b);
    expect(box.decrypt(a)).toBe('sk-test');
  });
  it('detects tampering and wrong keys', () => {
    const box = new AesSecretBox(key);
    const payload = box.encrypt('secret');
    const [iv, tag, data] = payload.split('.');
    expect(() => box.decrypt(`${iv}.${tag}.${Buffer.from('x').toString('base64')}`)).toThrow();
    expect(() => new AesSecretBox(Buffer.alloc(32, 9).toString('base64')).decrypt(payload)).toThrow();
    expect(() => box.decrypt('garbage')).toThrow();
    expect(data).toBeTruthy();
  });
  it('rejects keys of the wrong size', () => {
    expect(() => new AesSecretBox(Buffer.alloc(16).toString('base64'))).toThrow();
  });
});

describe('isPrivateAddress', () => {
  it.each(['127.0.0.1', '10.1.2.3', '172.16.0.1', '172.31.255.255', '192.168.1.1', '169.254.169.254', '100.64.0.1', '0.0.0.0', '::1', 'fd00::1', 'fe80::1', '::ffff:10.0.0.1',
    '::ffff:7f00:1', '::ffff:a9fe:a9fe', '::ffff:c0a8:101', '0:0:0:0:0:ffff:7f00:1', '::127.0.0.1', '64:ff9b::7f00:1', '2002:7f00:1::1', 'ff02::1', 'fec0::1', '192.0.0.8', '198.18.0.1', '224.0.0.1', '255.255.255.255', '240.0.0.1', 'not-an-ip', '::ffff:'])('%s is private', (ip) => {
    expect(isPrivateAddress(ip)).toBe(true);
  });
  it.each(['8.8.8.8', '1.1.1.1', '172.32.0.1', '2606:4700::1111', '::ffff:808:808', '64:ff9b::808:808', '2002:808:808::1', '100.128.0.1'])('%s is public', (ip) => {
    expect(isPrivateAddress(ip)).toBe(false);
  });
});

describe('RunManager', () => {
  it('allows one active run per chat and caps runs per user', () => {
    const manager = new RunManager(2);
    manager.register('r1', 'c1', 'u1');
    expect(() => manager.register('r2', 'c1', 'u1')).toThrow(/already working/);
    manager.register('r3', 'c2', 'u1');
    expect(() => manager.register('r4', 'c3', 'u1')).toThrow(/Too many runs/);
    manager.register('r5', 'c4', 'u2');
  });
  it('frees the slot when a run finishes and hides runs from other users', () => {
    const manager = new RunManager(1);
    const run = manager.register('r1', 'c1', 'u1');
    expect(() => manager.get('r1', 'u2')).toThrow(/not found/);
    run.emit('done', {});
    manager.register('r2', 'c2', 'u1');
  });
  it('replays missed events then streams live ones', () => {
    const manager = new RunManager(1);
    const run = manager.register('r1', 'c1', 'u1');
    run.emit('delta', { text: 'a' }); run.emit('delta', { text: 'b' });
    const seen: number[] = [];
    run.subscribe(1, (event) => seen.push(event.id));
    run.emit('done', {});
    expect(seen).toEqual([2, 3]);
  });
});

describe('model ids and history', () => {
  it('splits provider and model, keeping colons in the model', () => {
    expect(parseModelId('ollama:llama3:8b')).toEqual({ provider: 'ollama', model: 'llama3:8b' });
    expect(() => parseModelId('nope')).toThrow();
    expect(() => parseModelId('unknown:model')).toThrow();
    expect(() => parseModelId('openai:')).toThrow();
  });
  it('replays only user and assistant text to the model', () => {
    const base = { id: '1', timestamp: '' };
    const history = toModelHistory([
      { ...base, role: 'user', content: 'hi' }, { ...base, role: 'activity', content: 'Read a' },
      { ...base, role: 'tool', content: 'out' }, { ...base, role: 'assistant', content: 'hello' }, { ...base, role: 'assistant', content: '  ' },
    ]);
    expect(history.map((m) => m.getType())).toEqual(['human', 'ai']);
  });
});

describe('misc', () => {
  it('parses bearer tokens strictly', () => {
    expect(bearerToken('Bearer abc.def')).toBe('abc.def');
    expect(bearerToken('bearer abc')).toBe('abc');
    expect(bearerToken('Basic abc')).toBeNull();
    expect(bearerToken('Bearer a b')).toBeNull();
    expect(bearerToken(undefined)).toBeNull();
  });
  it('requires explicit secrets in production and forbids private model hosts', () => {
    expect(() => loadEnv({ NODE_ENV: 'production' })).toThrow(/SECRETS_MASTER_KEY/);
    const prod = { NODE_ENV: 'production', SECRETS_MASTER_KEY: Buffer.alloc(32, 1).toString('base64'), DATABASE_URL: 'postgres://x', SUPABASE_URL: 'https://x.supabase.co', S3_ACCESS_KEY_ID: 'a', S3_SECRET_ACCESS_KEY: 'b' };
    expect(loadEnv(prod).NODE_ENV).toBe('production');
    expect(() => loadEnv({ ...prod, ALLOW_PRIVATE_MODEL_HOSTS: 'true' })).toThrow(/ALLOW_PRIVATE_MODEL_HOSTS/);
  });
});

describe('ConcurrencyLimiter', () => {
  it('rejects beyond the cap per key and releases slots when work ends or throws', async () => {
    const { ConcurrencyLimiter } = await import('../../src/core/utils/concurrencyLimiter.js');
    const limiter = new ConcurrencyLimiter(1, 'busy');
    let release!: () => void;
    const first = limiter.run('u1', () => new Promise<void>((resolve) => { release = resolve; }));
    await expect(limiter.run('u1', async () => 1)).rejects.toMatchObject({ statusCode: 429 });
    await expect(limiter.run('u2', async () => 2)).resolves.toBe(2);
    release();
    await first;
    await expect(limiter.run('u1', async () => { throw new Error('x'); })).rejects.toThrow('x');
    await expect(limiter.run('u1', async () => 3)).resolves.toBe(3);
  });
});

describe('trimHistory', () => {
  it('keeps the newest messages within budget, starts on a human turn, never drops the last message', async () => {
    const { trimHistory } = await import('../../src/apps/runs/service/historyBudget.js');
    const { AIMessage, HumanMessage } = await import('@langchain/core/messages');
    const history = [new HumanMessage('a'.repeat(50)), new AIMessage('b'.repeat(50)), new HumanMessage('c'.repeat(50)), new AIMessage('d'.repeat(50)), new HumanMessage('e'.repeat(50))];
    expect(trimHistory(history, 1000)).toHaveLength(5);
    const trimmed = trimHistory(history, 120);
    expect(trimmed.map((m) => m.getType())).toEqual(['human', 'ai', 'human'].slice(0, 0).concat(['human']));
    expect(trimHistory([new HumanMessage('x'.repeat(500))], 10)).toHaveLength(1);
  });
});

describe('rateLimit', () => {
  it('limits per key within a window and resets after it', async () => {
    const { rateLimit } = await import('../../src/core/middleware/rateLimit.js');
    let time = 0;
    const limiter = rateLimit({ windowMs: 1000, max: 2, key: () => 'k', now: () => time });
    const call = () => { let error: unknown; limiter({ } as never, { setHeader() {} } as never, (e?: unknown) => { error = e; }); return error; };
    expect(call()).toBeUndefined(); expect(call()).toBeUndefined();
    expect(call()).toMatchObject({ statusCode: 429 });
    time = 1500;
    expect(call()).toBeUndefined();
  });
});

describe('guardedFetch', () => {
  it('refuses private addresses unless allowed, and never follows redirects', async () => {
    const { createServer } = await import('node:http');
    const { createGuardedFetch } = await import('../../src/lib/llm/guardedFetch.js');
    const server = createServer((req, res) => { if (req.url === '/redirect') res.writeHead(302, { Location: '/ok' }).end(); else res.end('ok'); });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address() as import('node:net').AddressInfo;
    try {
      await expect(createGuardedFetch(false)(`http://127.0.0.1:${port}/ok`)).rejects.toThrow(/private/i);
      await expect(createGuardedFetch(false)(`http://localhost:${port}/ok`)).rejects.toThrow();
      const open = createGuardedFetch(true);
      expect(await (await open(`http://127.0.0.1:${port}/ok`)).text()).toBe('ok');
      await expect(open(`http://127.0.0.1:${port}/redirect`)).rejects.toThrow();
    } finally { server.closeAllConnections(); server.close(); }
  });
});

describe('env quirks', () => {
  it('treats empty strings as unset and requires runner url and token together', () => {
    expect(loadEnv({ SANDBOX_RUNNER_URL: '', SANDBOX_RUNNER_TOKEN: '' }).SANDBOX_RUNNER_URL).toBeUndefined();
    expect(() => loadEnv({ SANDBOX_RUNNER_URL: 'http://runner:8090' })).toThrow(/together/);
    expect(() => loadEnv({ SANDBOX_RUNNER_URL: 'http://runner:8090', SANDBOX_RUNNER_TOKEN: 'short' })).toThrow(/24 characters/);
    expect(loadEnv({ SANDBOX_RUNNER_URL: 'http://runner:8090', SANDBOX_RUNNER_TOKEN: 'x'.repeat(24) }).SANDBOX_RUNNER_URL).toBe('http://runner:8090');
  });
});

describe('describeRunFailure', () => {
  it('maps provider failures to safe messages without echoing the raw error', () => {
    const leaky = Object.assign(new Error('401 Incorrect API key provided: sk-live-abc123 at https://internal.example/v1'), { status: 401 });
    const message = describeRunFailure(leaky);
    expect(message).toMatch(/API key/);
    expect(message).not.toContain('sk-live');
    expect(message).not.toContain('internal.example');

    expect(describeRunFailure(Object.assign(new Error('x'), { status: 429 }))).toMatch(/rate limiting/);
    expect(describeRunFailure(Object.assign(new Error('x'), { status: 503 }))).toMatch(/problem/);
    expect(describeRunFailure(new Error("This model's maximum context length is 8192 tokens"))).toMatch(/too long/);
    expect(describeRunFailure(new Error('Blocked: the endpoint resolves to a private address'))).toMatch(/reach/);
    expect(describeRunFailure('weird')).toMatch(/returned an error/);
  });
});

describe('production runner transport', () => {
  const prod = { NODE_ENV: 'production', SECRETS_MASTER_KEY: 'a'.repeat(44), DATABASE_URL: 'postgres://x', SUPABASE_URL: 'https://x.supabase.co', S3_ACCESS_KEY_ID: 'k', S3_SECRET_ACCESS_KEY: 's', SANDBOX_RUNNER_TOKEN: 'x'.repeat(24) };
  it('requires https for the runner unless explicitly waived', () => {
    expect(() => loadEnv({ ...prod, SANDBOX_RUNNER_URL: 'http://runner:8090' })).toThrow(/https/);
    expect(loadEnv({ ...prod, SANDBOX_RUNNER_URL: 'https://runner.internal' }).SANDBOX_RUNNER_URL).toBe('https://runner.internal');
    expect(loadEnv({ ...prod, SANDBOX_RUNNER_URL: 'http://runner:8090', ALLOW_INSECURE_RUNNER: 'true' }).ALLOW_INSECURE_RUNNER).toBe(true);
  });
  it('refuses to start in production on the built-in development key', () => {
    const { SECRETS_MASTER_KEY: _key, SANDBOX_RUNNER_TOKEN: _token, ...withoutKey } = prod;
    expect(() => loadEnv(withoutKey)).toThrow(/SECRETS_MASTER_KEY/);
  });
});
