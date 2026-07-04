import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startFakeOpenAi, type FakeOpenAi } from './support/fakeOpenAi.js';
import { readRunEvents, startHarness, type Harness, type TestUser } from './support/harness.js';

let h: Harness;
let fake: FakeOpenAi;
let alice: TestUser;
let bob: TestUser;

beforeAll(async () => {
  h = await startHarness();
  fake = await startFakeOpenAi();
  alice = await h.signUp('alice');
  bob = await h.signUp('bob');
});
afterAll(async () => { await fake?.close(); await h?.close(); });

describe('authentication', () => {
  it('rejects missing, malformed and forged tokens', async () => {
    expect((await h.api(null, 'GET', '/api/auth/me')).status).toBe(401);
    expect((await h.api({ ...alice, token: 'nope' }, 'GET', '/api/auth/me')).status).toBe(401);
    const forged = `${alice.token.split('.').slice(0, 2).join('.')}.AAAA`;
    expect((await h.api({ ...alice, token: forged }, 'GET', '/api/auth/me')).status).toBe(401);
  });

  it('creates and returns the profile', async () => {
    const me = await h.api(alice, 'GET', '/api/auth/me');
    expect(me.status).toBe(200);
    expect(me.body).toMatchObject({ id: alice.id, email: alice.email });
    const renamed = await h.api(alice, 'PATCH', '/api/auth/me', { displayName: 'Alice' });
    expect(renamed.body.displayName).toBe('Alice');
  });

  it('keeps health probes public and reports dependencies', async () => {
    const ready = await fetch(`${h.baseUrl}/health/ready`);
    expect(await ready.json()).toEqual({ status: 'ok', checks: { postgres: 'ok', storage: 'ok' } });
  });
});

describe('provider keys (BYOK)', () => {
  it('stores keys encrypted and never returns them', async () => {
    const saved = await h.api(alice, 'PUT', '/api/provider-keys/openai', { apiKey: 'sk-secret-abcd1234' });
    expect(saved.status).toBe(204);
    const list = await h.api(alice, 'GET', '/api/provider-keys');
    expect(list.body.keys).toEqual([expect.objectContaining({ provider: 'openai', last4: '1234', hasKey: true })]);
    expect(JSON.stringify(list.body)).not.toContain('secret');

    const rows = await h.container.db.query<{ secret: string }>('select secret from public.provider_keys where user_id = $1', [alice.id]);
    expect(rows[0]!.secret).not.toContain('sk-secret');
    expect(h.container.secretBox.decrypt(rows[0]!.secret)).toBe('sk-secret-abcd1234');
  });

  it('validates input and isolates users', async () => {
    expect((await h.api(alice, 'PUT', '/api/provider-keys/openai', {})).status).toBe(400);
    expect((await h.api(alice, 'PUT', '/api/provider-keys/madeup', { apiKey: 'x' })).status).toBe(400);
    expect((await h.api(bob, 'GET', '/api/provider-keys')).body.keys).toEqual([]);
    expect((await h.api(bob, 'DELETE', '/api/provider-keys/openai')).status).toBe(404);
  });
});

describe('chats', () => {
  it('supports create, rename, pin, archive, search and delete', async () => {
    const created = await h.api(alice, 'POST', '/api/chats', {});
    expect(created.status).toBe(201);
    const id = created.body.id as string;
    await h.container.db.query(`insert into public.chat_messages (chat_id, user_id, role, kind, content) values ($1, $2, 'user', 'text', 'the quokka sails at midnight')`, [id, alice.id]);

    expect((await h.api(alice, 'PATCH', `/api/chats/${id}`, { title: 'Marsupials', pinned: true })).body).toMatchObject({ title: 'Marsupials', pinned: true });
    const found = await h.api(alice, 'GET', '/api/chats?q=quokka');
    expect(found.body.chats.map((c: { id: string }) => c.id)).toContain(id);
    expect((await h.api(alice, 'GET', '/api/chats?q=zebra')).body.chats).toEqual([]);

    await h.api(alice, 'PATCH', `/api/chats/${id}`, { archived: true });
    expect((await h.api(alice, 'GET', '/api/chats')).body.chats.map((c: { id: string }) => c.id)).not.toContain(id);
    expect((await h.api(alice, 'GET', '/api/chats?archived=true')).body.chats.map((c: { id: string }) => c.id)).toContain(id);

    expect((await h.api(alice, 'DELETE', `/api/chats/${id}`)).status).toBe(204);
    expect((await h.api(alice, 'GET', `/api/chats/${id}`)).status).toBe(404);
  });

  it('hides other users data completely', async () => {
    const chat = (await h.api(alice, 'POST', '/api/chats', { title: 'private' })).body;
    expect((await h.api(bob, 'GET', `/api/chats/${chat.id}`)).status).toBe(404);
    expect((await h.api(bob, 'PATCH', `/api/chats/${chat.id}`, { title: 'hacked' })).status).toBe(404);
    expect((await h.api(bob, 'DELETE', `/api/chats/${chat.id}`)).status).toBe(404);
    expect((await h.api(bob, 'GET', '/api/chats')).body.chats).toEqual([]);
    expect((await h.api(bob, 'GET', '/api/chats?q=private')).body.chats).toEqual([]);
    // Bob cannot attach Alice's workspace to his own chat either.
    const ws = (await h.api(alice, 'POST', '/api/workspaces', { name: 'alice-ws' })).body;
    expect((await h.api(bob, 'POST', '/api/chats', { workspaceId: ws.id })).status).toBe(404);
  });
});

describe('workspaces, storage and sandbox', () => {
  it('stores files in object storage with a path guard and quota checks', async () => {
    const ws = (await h.api(alice, 'POST', '/api/workspaces', { name: 'files' })).body;
    const file = (path: string) => `/api/workspaces/${ws.id}/file?path=${encodeURIComponent(path)}`;

    expect((await h.api(alice, 'PUT', file('src/a.txt'), { content: 'hello' })).body).toEqual({ path: 'src/a.txt', size: 5 });
    expect((await h.api(alice, 'GET', file('src/a.txt'))).body.content).toBe('hello');
    for (const bad of ['../x', '/etc/passwd', 'a/../../b', 'a\\b']) {
      expect((await h.api(alice, 'PUT', file(bad), { content: 'x' })).status).toBe(400);
    }
    const listing = await h.api(alice, 'GET', `/api/workspaces/${ws.id}/files`);
    expect(listing.body.files.map((f: { path: string }) => f.path)).toEqual(['src/a.txt']);

    expect((await h.api(bob, 'GET', file('src/a.txt'))).status).toBe(404);
    expect((await h.api(bob, 'PUT', file('src/a.txt'), { content: 'overwritten' })).status).toBe(404);
    expect((await h.api(alice, 'GET', file('src/a.txt'))).body.content).toBe('hello');

    expect((await h.api(alice, 'DELETE', file('src/a.txt'))).status).toBe(204);
    expect((await h.api(alice, 'GET', file('src/a.txt'))).status).toBe(404);
    expect((await h.api(alice, 'DELETE', `/api/workspaces/${ws.id}`)).status).toBe(204);
  });

  it('runs commands isolated, offline, and syncs file changes back', async () => {
    const ws = (await h.api(alice, 'POST', '/api/workspaces', { name: 'sandbox' })).body;
    await h.api(alice, 'PUT', `/api/workspaces/${ws.id}/file?path=data.txt`, { content: 'one\ntwo\n' });

    const run = await h.api(alice, 'POST', `/api/workspaces/${ws.id}/exec`, {
      command: 'wc -l < data.txt > count.txt; rm data.txt; ln -s /etc/passwd evil; (wget -q -T2 -O- http://example.com >/dev/null 2>&1 && echo online) || echo offline; id -u; cat /etc/hostname >/dev/null; touch /readonly-test 2>&1 || echo ro',
    });
    expect(run.status).toBe(200);
    expect(run.body.exitCode).toBe(0);
    expect(run.body.stdout).toContain('offline');
    expect(run.body.stdout).toContain('65534');
    expect(run.body.stdout).toContain('ro');
    expect(run.body.changed).toEqual(['count.txt']);
    expect(run.body.removed).toEqual(['data.txt']);

    const listing = (await h.api(alice, 'GET', `/api/workspaces/${ws.id}/files`)).body.files.map((f: { path: string }) => f.path);
    expect(listing).toEqual(['count.txt']); // the symlink "evil" was not saved
    expect((await h.api(alice, 'GET', `/api/workspaces/${ws.id}/file?path=count.txt`)).body.content.trim()).toBe('2');

    expect((await h.api(bob, 'POST', `/api/workspaces/${ws.id}/exec`, { command: 'ls' })).status).toBe(404);
  });

  it('kills commands that run too long', async () => {
    const ws = (await h.api(alice, 'POST', '/api/workspaces', { name: 'slow' })).body;
    const sandbox = h.container.sandbox;
    const { mkdtemp } = await import('node:fs/promises');
    const { tmpdir } = await import('node:os');
    const directory = await mkdtemp(`${tmpdir()}/fc-timeout-`);
    const started = Date.now();
    const result = await sandbox.run({ directory, command: 'sleep 30', timeoutMs: 1500 });
    expect(result.timedOut).toBe(true);
    expect(Date.now() - started).toBeLessThan(15_000);
    await h.api(alice, 'DELETE', `/api/workspaces/${ws.id}`);
  });
});

describe('agent runs', () => {
  const modelId = () => 'compatible:fake-model';

  beforeAll(async () => {
    expect((await h.api(alice, 'PUT', '/api/provider-keys/compatible', { baseUrl: fake.baseUrl })).status).toBe(204);
  });

  it('streams a plain answer and persists the conversation', async () => {
    fake.onRequest(() => ({ type: 'text', text: 'Hello from the fake model.' }));
    const chat = (await h.api(alice, 'POST', '/api/chats', {})).body;
    const started = await h.api(alice, 'POST', `/api/chats/${chat.id}/runs`, { message: 'Say hello please', model: modelId() });
    expect(started.status).toBe(202);

    const events = await readRunEvents(h.baseUrl, alice, started.body.runId);
    const types = events.map((e) => e.type);
    expect(types).toContain('delta');
    expect(types.at(-1)).toBe('done');
    expect(events.filter((e) => e.type === 'delta').map((e) => e.data.text).join('')).toBe('Hello from the fake model.');
    expect(events.find((e) => e.type === 'title')?.data.title).toBe('Say hello please');

    const loaded = (await h.api(alice, 'GET', `/api/chats/${chat.id}`)).body;
    expect(loaded.chat.title).toBe('Say hello please');
    expect(loaded.chat.model).toBe(modelId());
    expect(loaded.messages.map((m: { role: string; content: string }) => [m.role, m.content])).toEqual([
      ['user', 'Say hello please'], ['assistant', 'Hello from the fake model.'],
    ]);

    // The second turn replays the first as model history.
    fake.onRequest(() => ({ type: 'text', text: 'Second answer.' }));
    const second = await h.api(alice, 'POST', `/api/chats/${chat.id}/runs`, { message: 'And again?' });
    await readRunEvents(h.baseUrl, alice, second.body.runId);
    const last = fake.requests.at(-1)!;
    expect(last.messages.map((m) => m.role)).toEqual(['system', 'user', 'assistant', 'user']);
  });

  it('lets the agent use workspace tools and records the activity', async () => {
    fake.onRequest((request) => request.messages.some((m) => m.role === 'tool')
      ? { type: 'text', text: 'I created todo.md for you.' }
      : { type: 'tool', name: 'write_file', args: { path: 'todo.md', content: '- ship it\n' } });
    const ws = (await h.api(alice, 'POST', '/api/workspaces', { name: 'agent-ws' })).body;
    const chat = (await h.api(alice, 'POST', '/api/chats', { workspaceId: ws.id })).body;
    const started = await h.api(alice, 'POST', `/api/chats/${chat.id}/runs`, { message: 'Create a todo file', model: modelId() });
    const events = await readRunEvents(h.baseUrl, alice, started.body.runId);
    expect(events.at(-1)?.type).toBe('done');

    const file = await h.api(alice, 'GET', `/api/workspaces/${ws.id}/file?path=todo.md`);
    expect(file.body.content).toBe('- ship it\n');

    const messages = (await h.api(alice, 'GET', `/api/chats/${chat.id}`)).body.messages as Array<{ role: string; content: string; meta?: string }>;
    expect(messages.map((m) => m.role)).toEqual(['user', 'activity', 'tool', 'assistant']);
    expect(messages[1]!.content).toBe('Write todo.md');
    expect(messages[2]).toMatchObject({ content: '[OK] Wrote todo.md (10 bytes)', meta: 'Write todo.md' });
    expect(fake.requests.at(-1)!.tools?.map((t) => t.function.name)).toEqual(expect.arrayContaining(['list_files', 'read_file', 'write_file', 'delete_file', 'run_command']));
  });

  it('cannot be steered into another users workspace through tool arguments', async () => {
    const bobWs = (await h.api(bob, 'POST', '/api/workspaces', { name: 'bob-private' })).body;
    await h.api(bob, 'PUT', `/api/workspaces/${bobWs.id}/file?path=secret.txt`, { content: 'bobs secret' });
    fake.onRequest((request) => request.messages.some((m) => m.role === 'tool')
      ? { type: 'text', text: 'done' }
      : { type: 'tool', name: 'read_file', args: { path: `../${bobWs.id}/secret.txt` } });
    const ws = (await h.api(alice, 'POST', '/api/workspaces', { name: 'alice-agent' })).body;
    const chat = (await h.api(alice, 'POST', '/api/chats', { workspaceId: ws.id })).body;
    const started = await h.api(alice, 'POST', `/api/chats/${chat.id}/runs`, { message: 'read it', model: modelId() });
    await readRunEvents(h.baseUrl, alice, started.body.runId);
    const messages = (await h.api(alice, 'GET', `/api/chats/${chat.id}`)).body.messages as Array<{ role: string; content: string }>;
    const tool = messages.find((m) => m.role === 'tool')!;
    expect(tool.content).toContain('[ERROR]');
    expect(JSON.stringify(messages)).not.toContain('bobs secret');
  });

  it('cancels a running reply and keeps what was streamed', async () => {
    fake.onRequest(() => ({ type: 'text', text: 'one two three four five six seven eight nine ten ', delayMs: 150 }));
    const chat = (await h.api(alice, 'POST', '/api/chats', {})).body;
    const started = await h.api(alice, 'POST', `/api/chats/${chat.id}/runs`, { message: 'count slowly', model: modelId() });

    const second = await h.api(alice, 'POST', `/api/chats/${chat.id}/runs`, { message: 'again' });
    expect(second.status).toBe(409);

    const seen = await readRunEvents(h.baseUrl, alice, started.body.runId, { until: (e) => e.type === 'delta' && e.id >= 3 });
    expect((await h.api(alice, 'POST', `/api/runs/${started.body.runId}/cancel`)).status).toBe(202);
    const rest = await readRunEvents(h.baseUrl, alice, started.body.runId, { after: seen.at(-1)!.id });
    expect(rest.at(-1)).toMatchObject({ type: 'done', data: { status: 'cancelled' } });

    const messages = (await h.api(alice, 'GET', `/api/chats/${chat.id}`)).body.messages as Array<{ role: string; content: string }>;
    expect(messages.at(-1)!.role).toBe('assistant');
    expect(messages.at(-1)!.content.startsWith('one two')).toBe(true);
  });

  it('tells a reloaded page which run to re-attach to', async () => {
    fake.onRequest(() => ({ type: 'text', text: 'a b c d e f ', delayMs: 80 }));
    const chat = (await h.api(alice, 'POST', '/api/chats', {})).body;
    expect((await h.api(alice, 'GET', `/api/chats/${chat.id}/runs/active`)).body.runId).toBeNull();
    const started = await h.api(alice, 'POST', `/api/chats/${chat.id}/runs`, { message: 'active?', model: modelId() });
    expect((await h.api(alice, 'GET', `/api/chats/${chat.id}/runs/active`)).body.runId).toBe(started.body.runId);
    expect((await h.api(bob, 'GET', `/api/chats/${chat.id}/runs/active`)).body.runId).toBeNull();
    await readRunEvents(h.baseUrl, alice, started.body.runId);
    expect((await h.api(alice, 'GET', `/api/chats/${chat.id}/runs/active`)).body.runId).toBeNull();
  });

  it('resumes the event stream from Last-Event-ID without duplicates', async () => {
    fake.onRequest(() => ({ type: 'text', text: 'a b c d e f g h ', delayMs: 40 }));
    const chat = (await h.api(alice, 'POST', '/api/chats', {})).body;
    const started = await h.api(alice, 'POST', `/api/chats/${chat.id}/runs`, { message: 'resume me', model: modelId() });
    const first = await readRunEvents(h.baseUrl, alice, started.body.runId, { until: (e) => e.id >= 3 });
    const rest = await readRunEvents(h.baseUrl, alice, started.body.runId, { after: first.at(-1)!.id });
    const ids = [...first, ...rest].map((e) => e.id);
    expect(ids).toEqual([...new Set(ids)].sort((a, b) => a - b));
    expect(rest.at(-1)?.type).toBe('done');
  });

  it('reports a missing key, a bad model and foreign runs', async () => {
    const chat = (await h.api(bob, 'POST', '/api/chats', {})).body;
    const noKey = await h.api(bob, 'POST', `/api/chats/${chat.id}/runs`, { message: 'hi', model: 'openai:gpt-4o-mini' });
    expect(noKey.status).toBe(400);
    expect(noKey.body.error.message).toContain('API key');
    expect((await h.api(bob, 'POST', `/api/chats/${chat.id}/runs`, { message: 'hi', model: 'nonsense' })).status).toBe(400);
    expect((await h.api(alice, 'POST', `/api/chats/${chat.id}/runs`, { message: 'hi', model: modelId() })).status).toBe(404);

    fake.onRequest(() => ({ type: 'text', text: 'x' }));
    const mine = (await h.api(alice, 'POST', '/api/chats', {})).body;
    const started = await h.api(alice, 'POST', `/api/chats/${mine.id}/runs`, { message: 'hi', model: modelId() });
    await readRunEvents(h.baseUrl, alice, started.body.runId);
    expect((await h.api(bob, 'POST', `/api/runs/${started.body.runId}/cancel`)).status).toBe(404);
    const response = await fetch(`${h.baseUrl}/api/runs/${started.body.runId}/events`, { headers: { authorization: `Bearer ${bob.token}` } });
    expect(response.status).toBe(404);
  });

  it('does not follow redirects from a model endpoint to another host', async () => {
    const { createServer } = await import('node:http');
    const before = fake.requests.length;
    const redirector = createServer((_req, res) => { res.writeHead(302, { Location: `${fake.baseUrl}/chat/completions` }).end(); });
    await new Promise<void>((resolve) => redirector.listen(0, '127.0.0.1', resolve));
    const { port } = redirector.address() as import('node:net').AddressInfo;
    try {
      expect((await h.api(bob, 'PUT', '/api/provider-keys/compatible', { baseUrl: `http://127.0.0.1:${port}` })).status).toBe(204);
      const chat = (await h.api(bob, 'POST', '/api/chats', {})).body;
      const started = await h.api(bob, 'POST', `/api/chats/${chat.id}/runs`, { message: 'hi', model: 'compatible:m' });
      const events = await readRunEvents(h.baseUrl, bob, started.body.runId);
      expect(events.at(-1)?.type).toBe('error');
      expect(fake.requests.length).toBe(before);
    } finally {
      redirector.closeAllConnections(); redirector.close();
    }
  });

  it('refuses model endpoints on private networks unless explicitly allowed', async () => {
    const { LangChainModelFactory } = await import('../../src/lib/llm/langchainModelFactory.js');
    const strict = new LangChainModelFactory(false);
    for (const baseUrl of ['http://127.0.0.1:11434', 'https://localhost/v1', 'https://169.254.169.254/latest', 'https://10.0.0.5/v1', 'ftp://example.com']) {
      await expect(strict.create({ provider: 'compatible', model: 'm', baseUrl })).rejects.toMatchObject({ statusCode: 400 });
    }
    await expect(strict.create({ provider: 'ollama', model: 'm' })).rejects.toMatchObject({ statusCode: 400 });
  });
});
