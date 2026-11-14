import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { FAKE_TITLE, startFakeOpenAi, type FakeOpenAi } from './support/fakeOpenAi.js';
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

describe('account', () => {
  it('exports everything the user owns without secrets', async () => {
    const carol = await h.signUp('carol');
    await h.api(carol, 'PUT', '/api/provider-keys/openai', { apiKey: 'sk-export-9999' });
    const chat = (await h.api(carol, 'POST', '/api/chats', { title: 'exported' })).body;
    await h.container.db.query(`insert into public.chat_messages (chat_id, user_id, role, kind, content) values ($1, $2, 'user', 'text', 'hello export')`, [chat.id, carol.id]);
    const ws = (await h.api(carol, 'POST', '/api/workspaces', { name: 'exp-ws' })).body;
    await h.api(carol, 'PUT', `/api/workspaces/${ws.id}/file?path=a.txt`, { content: 'x' });

    const exported = (await h.api(carol, 'GET', '/api/auth/me/export')).body;
    expect(exported.profile.email).toBe(carol.email);
    expect(exported.chats[0]).toMatchObject({ title: 'exported', messages: [expect.objectContaining({ content: 'hello export' })] });
    expect(exported.workspaces[0].files[0].path).toBe('a.txt');
    expect(exported.providers).toEqual([{ provider: 'openai', last4: '9999', baseUrl: null }]);
    expect(JSON.stringify(exported)).not.toContain('sk-export');
  });

  it('deletes the account, its rows and its stored files after confirmation', async () => {
    const dave = await h.signUp('dave');
    const ws = (await h.api(dave, 'POST', '/api/workspaces', { name: 'doomed' })).body;
    await h.api(dave, 'PUT', `/api/workspaces/${ws.id}/file?path=f.txt`, { content: 'bye' });
    await h.api(dave, 'POST', '/api/chats', {});

    expect((await h.api(dave, 'POST', '/api/auth/me/delete', { confirmEmail: 'wrong@example.com' })).status).toBe(400);
    expect((await h.api(dave, 'POST', '/api/auth/me/delete', { confirmEmail: dave.email.toUpperCase() })).status).toBe(204);

    const count = async (table: string) => Number((await h.container.db.query<{ n: string }>(`select count(*) n from public.${table} where user_id = $1`, [dave.id]))[0]!.n);
    expect([await count('chats'), await count('workspaces')]).toEqual([0, 0]);
    expect(await h.container.workspaceFs.list(`${dave.id}/${ws.id}`)).toEqual([]);
    const gone = await fetch(`${process.env.SUPABASE_URL ?? 'http://127.0.0.1:54421'}/auth/v1/admin/users/${dave.id}`, { headers: { apikey: process.env.SUPABASE_SECRET_KEY!, authorization: `Bearer ${process.env.SUPABASE_SECRET_KEY}` } });
    expect(gone.status).toBe(404);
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

describe('attachments', () => {
  // 1x1 transparent PNG
  const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
  const upload = (user: TestUser, name: string, data: Buffer) => h.api(user, 'POST', '/api/attachments', { name, data: data.toString('base64') });

  it('accepts images and text, rejects everything else', async () => {
    const image = await upload(alice, 'pixel.png', PNG);
    expect(image.status).toBe(201);
    expect(image.body).toMatchObject({ name: 'pixel.png', kind: 'image', mime: 'image/png', size: PNG.length });
    expect((await upload(alice, 'notes.txt', Buffer.from('hello notes'))).body).toMatchObject({ kind: 'file', mime: 'text/plain' });

    expect((await upload(alice, 'fake.png', Buffer.from('<script>alert(1)</script>'))).body.kind).toBe('file'); // not an image: stored as plain text, never as image/png
    expect((await upload(alice, 'bin.exe', Buffer.from([0x4d, 0x5a, 0, 1, 2, 3]))).status).toBe(415);
    expect((await upload(alice, 'bad.txt', Buffer.from([0xff, 0xfe, 0xfd]))).status).toBe(415);
    expect((await upload(alice, 'empty.txt', Buffer.alloc(0))).status).toBe(400);
    expect((await upload(alice, 'big.txt', Buffer.alloc(h.container.env.ATTACHMENT_MAX_BYTES + 1, 97))).status).toBe(413);
    expect((await upload(alice, '../../evil\\name"<>.txt', Buffer.from('x'))).body.name).not.toMatch(/[\\/"<>]/);
  });

  it('serves files only to their owner, never as active content', async () => {
    const stored = (await upload(alice, 'pixel.png', PNG)).body;
    const owner = await fetch(`${h.baseUrl}/api/attachments/${stored.id}`, { headers: { authorization: `Bearer ${alice.token}` } });
    expect(owner.status).toBe(200);
    expect(owner.headers.get('content-type')).toBe('image/png');
    expect(owner.headers.get('content-security-policy')).toContain('sandbox');
    expect(Buffer.from(await owner.arrayBuffer()).equals(PNG)).toBe(true);
    expect((await fetch(`${h.baseUrl}/api/attachments/${stored.id}`, { headers: { authorization: `Bearer ${bob.token}` } })).status).toBe(404);
    expect((await fetch(`${h.baseUrl}/api/attachments/${stored.id}`)).status).toBe(401);

    const text = (await upload(alice, 'page.html', Buffer.from('<h1>hi</h1>'))).body;
    const served = await fetch(`${h.baseUrl}/api/attachments/${text.id}`, { headers: { authorization: `Bearer ${alice.token}` } });
    expect(served.headers.get('content-type')).toContain('text/plain');
    expect(served.headers.get('content-disposition')).toContain('attachment');
  });

  it('shows images and inlined text files to the model, and remembers them in the chat', async () => {
    expect((await h.api(alice, 'PUT', '/api/provider-keys/compatible', { baseUrl: fake.baseUrl })).status).toBe(204);
    fake.onRequest(() => ({ type: 'text', text: 'I see them.' }));
    const image = (await upload(alice, 'pixel.png', PNG)).body;
    const file = (await upload(alice, 'todo.txt', Buffer.from('buy milk\nwrite tests'))).body;
    const chat = (await h.api(alice, 'POST', '/api/chats', {})).body;

    const started = await h.api(alice, 'POST', `/api/chats/${chat.id}/runs`, { message: 'what is attached?', model: 'compatible:fake-model', attachmentIds: [image.id, file.id] });
    expect(started.status).toBe(202);
    expect(started.body.userMessage.attachments.map((a: { name: string }) => a.name)).toEqual(['pixel.png', 'todo.txt']);
    expect(started.body.userMessage.modelText).toBeUndefined();
    await readRunEvents(h.baseUrl, alice, started.body.runId);

    const userTurn = fake.requests.at(-1)!.messages.filter((m) => m.role === 'user').at(-1)!.content as Array<{ type: string; text?: string; image_url?: { url: string } }>;
    expect(userTurn.find((b) => b.type === 'image_url')!.image_url!.url).toBe(`data:image/png;base64,${PNG.toString('base64')}`);
    expect(userTurn.find((b) => b.type === 'text')!.text).toContain('buy milk\nwrite tests');

    // An attachment can only be sent once, and only by its owner.
    const again = await h.api(alice, 'POST', `/api/chats/${chat.id}/runs`, { message: 'again', model: 'compatible:fake-model', attachmentIds: [image.id] });
    expect(again.status).toBe(404);
    const stolen = (await h.api(alice, 'POST', '/api/chats', {})).body;
    const bobAttachment = (await upload(bob, 'b.txt', Buffer.from('bob'))).body;
    expect((await h.api(alice, 'POST', `/api/chats/${stolen.id}/runs`, { message: 'x', model: 'compatible:fake-model', attachmentIds: [bobAttachment.id] })).status).toBe(404);

    // Next turn: the text file is still known to the model; the image is only mentioned.
    fake.onRequest(() => ({ type: 'text', text: 'Second.' }));
    const second = await h.api(alice, 'POST', `/api/chats/${chat.id}/runs`, { message: 'and now?' });
    await readRunEvents(h.baseUrl, alice, second.body.runId);
    const history = fake.requests.at(-1)!.messages.filter((m) => m.role === 'user').map((m) => JSON.stringify(m.content));
    expect(history[0]).toContain('buy milk');
    expect(history[0]).toContain('Earlier image attached: pixel.png');
    expect(history[0]).not.toContain('base64');

    const loaded = (await h.api(alice, 'GET', `/api/chats/${chat.id}`)).body.messages[0];
    expect(loaded.attachments[0]).toMatchObject({ name: 'pixel.png', kind: 'image', storedPath: image.id });
    expect(loaded.modelText).toBeUndefined();
  });

  it('lets users discard unsent files, releases files when a chat is deleted, and purges abandoned uploads', async () => {
    const quotaUsed = async () => Number((await h.container.db.query<{ n: string }>('select coalesce(sum(size),0) n from public.attachments where user_id = $1', [alice.id]))[0]!.n);
    const baseline = await quotaUsed();

    const draft = (await upload(alice, 'draft.txt', Buffer.from('never sent'))).body;
    expect(await quotaUsed()).toBe(baseline + 10);
    expect((await h.api(bob, 'DELETE', `/api/attachments/${draft.id}`)).status).toBe(404);
    expect((await h.api(alice, 'DELETE', `/api/attachments/${draft.id}`)).status).toBe(204);
    expect(await quotaUsed()).toBe(baseline);
    expect((await fetch(`${h.baseUrl}/api/attachments/${draft.id}`, { headers: { authorization: `Bearer ${alice.token}` } })).status).toBe(404);

    // A sent attachment cannot be discarded on its own, but goes away with its chat.
    fake.onRequest(() => ({ type: 'text', text: 'ok' }));
    const sent = (await upload(alice, 'kept.txt', Buffer.from('sent file'))).body;
    const chat = (await h.api(alice, 'POST', '/api/chats', {})).body;
    const started = await h.api(alice, 'POST', `/api/chats/${chat.id}/runs`, { message: 'here', model: 'compatible:fake-model', attachmentIds: [sent.id] });
    await readRunEvents(h.baseUrl, alice, started.body.runId);
    expect((await h.api(alice, 'DELETE', `/api/attachments/${sent.id}`)).status).toBe(404);
    expect((await h.api(alice, 'DELETE', `/api/chats/${chat.id}`)).status).toBe(204);
    expect(await quotaUsed()).toBe(baseline);
    expect(await h.container.workspaceFs.read(`attachments/${alice.id}`, sent.id)).toBeNull();

    // Uploads nobody sent within a day are purged.
    const abandoned = (await upload(alice, 'abandoned.txt', Buffer.from('forgotten'))).body;
    await h.container.db.query(`update public.attachments set created_at = now() - interval '2 days' where id = $1`, [abandoned.id]);
    const { createAttachmentService } = await import('../../src/apps/attachments/routes/index.js');
    expect(await createAttachmentService(h.container).purgeUnsent(24)).toBeGreaterThanOrEqual(1);
    expect(await quotaUsed()).toBe(baseline);
    expect(await h.container.workspaceFs.read(`attachments/${alice.id}`, abandoned.id)).toBeNull();
  });

  it('allows a message that is only an attachment', async () => {
    fake.onRequest(() => ({ type: 'text', text: 'Nice picture.' }));
    const image = (await upload(alice, 'only.png', PNG)).body;
    const chat = (await h.api(alice, 'POST', '/api/chats', {})).body;
    const started = await h.api(alice, 'POST', `/api/chats/${chat.id}/runs`, { message: '', model: 'compatible:fake-model', attachmentIds: [image.id] });
    expect(started.status).toBe(202);
    expect(started.body.userMessage.content).toBe('(attachments only)');
    await readRunEvents(h.baseUrl, alice, started.body.runId);
    expect((await h.api(alice, 'POST', `/api/chats/${chat.id}/runs`, { message: '' })).status).toBe(400);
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

  it('stops commands that try to fill the disk', async () => {
    const { DockerSandbox } = await import('../../src/lib/sandbox/dockerSandbox.js');
    const small = new DockerSandbox({ image: 'alpine:3.20', memory: '128m', cpus: '1', defaultTimeoutMs: 30_000, maxTotalBytes: 8 * 1024 * 1024 });
    const started = Date.now();
    // One huge file hits the per-file ulimit; many small files are caught by the watcher.
    const single = await small.run({ files: new Map(), command: 'dd if=/dev/zero of=big bs=1M count=500 2>&1; echo done', maxFileBytes: 100 });
    expect(single.timedOut).toBe(false);
    expect(single.files.size).toBe(0);
    const many = await small.run({ files: new Map(), command: 'i=0; while true; do head -c 1000000 /dev/zero > f$i; i=$((i+1)); done', maxFileBytes: 100 });
    expect(many.exitCode).toBeNull();
    expect(many.stderr).toContain('stopped');
    expect(Date.now() - started).toBeLessThan(40_000);
  });

  it('kills commands that run too long', async () => {
    const ws = (await h.api(alice, 'POST', '/api/workspaces', { name: 'slow' })).body;
    const sandbox = h.container.sandbox;
    const started = Date.now();
    const result = await sandbox.run({ files: new Map(), command: 'sleep 30', timeoutMs: 1500, maxFileBytes: 1000 });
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
    // The first message names the chat at once; a short model-written title replaces it a moment later.
    await expect.poll(async () => (await h.api(alice, 'GET', `/api/chats/${chat.id}`)).body.chat.title, { timeout: 5000 }).toBe(FAKE_TITLE);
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
    // File writes ask by default; "smart" lets them through (they stay in the user's workspace and keep a backup trail).
    expect((await h.api(alice, 'PUT', '/api/preferences', { approvalMode: 'smart' })).status).toBe(200);
    const ws = (await h.api(alice, 'POST', '/api/workspaces', { name: 'agent-ws' })).body;
    const chat = (await h.api(alice, 'POST', '/api/chats', { workspaceId: ws.id })).body;
    const started = await h.api(alice, 'POST', `/api/chats/${chat.id}/runs`, { message: 'Create a todo file', model: modelId() });
    const events = await readRunEvents(h.baseUrl, alice, started.body.runId);
    expect(events.at(-1)?.type).toBe('done');
    await h.api(alice, 'PUT', '/api/preferences', { approvalMode: 'ask' });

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

    const seen = await readRunEvents(h.baseUrl, alice, started.body.runId, { until: (() => { let deltas = 0; return (e: { type: string }) => e.type === 'delta' && ++deltas >= 3; })() });
    expect((await h.api(alice, 'POST', `/api/runs/${started.body.runId}/cancel`)).status).toBe(202);
    const rest = await readRunEvents(h.baseUrl, alice, started.body.runId, { after: seen.at(-1)!.id });
    expect(rest.at(-1)).toMatchObject({ type: 'done', data: { status: 'cancelled' } });

    const messages = (await h.api(alice, 'GET', `/api/chats/${chat.id}`)).body.messages as Array<{ role: string; content: string }>;
    expect(messages.at(-1)!.role).toBe('assistant');
    expect(messages.at(-1)!.content.startsWith('one two')).toBe(true);
  });

  it('admits no more runs than the per-user limit, even when requests arrive at the same moment', async () => {
    const carol = await h.signUp('carol');
    expect((await h.api(carol, 'PUT', '/api/provider-keys/compatible', { baseUrl: fake.baseUrl })).status).toBe(204);
    fake.onRequest(() => ({ type: 'text', text: 'slow reply that keeps the run open ', delayMs: 200 }));
    const chats = await Promise.all(Array.from({ length: 6 }, async () => (await h.api(carol, 'POST', '/api/chats', {})).body));

    const results = await Promise.all(chats.map((chat) => h.api(carol, 'POST', `/api/chats/${chat.id}/runs`, { message: 'go', model: modelId() })));
    const admitted = results.filter((r) => r.status === 202);
    expect(admitted).toHaveLength(2); // RUN_MAX_CONCURRENT_PER_USER in the harness
    expect(results.filter((r) => r.status === 429).every((r) => r.body.error.code === 'too_many_runs')).toBe(true);

    for (const r of admitted) await h.api(carol, 'POST', `/api/runs/${r.body.runId}/cancel`);
    for (const r of admitted) await readRunEvents(h.baseUrl, carol, r.body.runId);
  });

  it('shows a safe message when the provider fails, never the raw error', async () => {
    const chat = (await h.api(alice, 'POST', '/api/chats', {})).body;
    fake.onRequest(() => ({ type: 'error', status: 401, message: 'Incorrect API key provided: sk-secret-123' }));
    const started = await h.api(alice, 'POST', `/api/chats/${chat.id}/runs`, { message: 'fail please', model: modelId() });
    const events = await readRunEvents(h.baseUrl, alice, started.body.runId);
    const error = events.find((e) => e.type === 'error');
    expect(error).toBeDefined();
    expect(JSON.stringify(events)).not.toContain('sk-secret');
    fake.onRequest(() => ({ type: 'text', text: 'ok' }));
  });

  it('rejects oversized JSON bodies on routes that do not carry files', async () => {
    const response = await h.api(alice, 'POST', '/api/chats', { title: 'x'.repeat(2 * 1024 * 1024) });
    expect(response.status).toBe(413);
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

  it('edits a message into a new version and switches between versions', async () => {
    const answers = ['Answer one.', 'Answer two.', 'Answer two, edited.'];
    let call = 0;
    fake.onRequest(() => ({ type: 'text', text: answers[call++] ?? 'more.' }));
    const chat = (await h.api(alice, 'POST', '/api/chats', {})).body;
    const run = async (body: Record<string, unknown>) => {
      const started = await h.api(alice, 'POST', `/api/chats/${chat.id}/runs`, { model: modelId(), ...body });
      expect(started.status).toBe(202);
      await readRunEvents(h.baseUrl, alice, started.body.runId);
      return started.body;
    };
    const shown = async () => ((await h.api(alice, 'GET', `/api/chats/${chat.id}`)).body.messages as Array<{ id: string; role: string; content: string; branch?: { forkId: string; position: number; count: number } }>);

    await run({ message: 'first question' });
    const second = await run({ message: 'second question' });
    const edited = await run({ message: 'second question, reworded', editMessageId: second.userMessage.id });

    // The model saw the first exchange and the reworded question, never the replaced one.
    const sent = fake.requests.at(-1)!.messages.filter((m) => m.role === 'user').map((m) => m.content);
    expect(sent).toEqual(['first question', 'second question, reworded']);

    let messages = await shown();
    expect(messages.map((m) => m.content)).toEqual(['first question', 'Answer one.', 'second question, reworded', 'Answer two, edited.']);
    expect(messages[2]!.branch).toMatchObject({ position: 2, count: 2 });
    expect(messages[2]!.id).toBe(edited.userMessage.id);

    const fork = messages[2]!.branch!.forkId;
    const switched = await h.api(alice, 'POST', `/api/chats/${chat.id}/versions`, { forkId: fork, index: 0 });
    expect(switched.status).toBe(200);
    expect(switched.body.messages.map((m: { content: string }) => m.content)).toEqual(['first question', 'Answer one.', 'second question', 'Answer two.']);
    expect(switched.body.messages[2].branch).toMatchObject({ position: 1, count: 2 });

    // Continuing from the old version extends that branch; the other version is untouched.
    fake.onRequest(() => ({ type: 'text', text: 'Third.' }));
    await run({ message: 'third question' });
    messages = await shown();
    expect(messages.map((m) => m.content)).toEqual(['first question', 'Answer one.', 'second question', 'Answer two.', 'third question', 'Third.']);
    await h.api(alice, 'POST', `/api/chats/${chat.id}/versions`, { forkId: fork, index: 1 });
    expect((await shown()).map((m) => m.content)).toEqual(['first question', 'Answer one.', 'second question, reworded', 'Answer two, edited.']);

    // Editing the very first message forks at the root.
    fake.onRequest(() => ({ type: 'text', text: 'Fresh start.' }));
    await run({ message: 'a different opening', editMessageId: messages[0]!.id });
    messages = await shown();
    expect(messages.map((m) => m.content)).toEqual(['a different opening', 'Fresh start.']);
    expect(messages[0]!.branch).toMatchObject({ forkId: 'root', position: 2, count: 2 });
    expect((await h.api(alice, 'POST', `/api/chats/${chat.id}/versions`, { forkId: 'root', index: 0 })).body.messages[0].content).toBe('first question');
  });

  it('keeps the conversation intact when an edit cannot be started', async () => {
    fake.onRequest(() => ({ type: 'text', text: 'fine' }));
    const chat = (await h.api(alice, 'POST', '/api/chats', {})).body;
    const first = await h.api(alice, 'POST', `/api/chats/${chat.id}/runs`, { message: 'original', model: modelId() });
    await readRunEvents(h.baseUrl, alice, first.body.runId);
    const before = (await h.api(alice, 'GET', `/api/chats/${chat.id}`)).body.messages;

    const bad = await h.api(alice, 'POST', `/api/chats/${chat.id}/runs`, { message: 'edited', model: modelId(), editMessageId: first.body.userMessage.id, attachmentIds: ['00000000-0000-4000-8000-000000000000'] });
    expect(bad.status).toBe(404);
    expect((await h.api(alice, 'GET', `/api/chats/${chat.id}`)).body.messages).toEqual(before);
  });

  it('protects versions from other users and invalid input', async () => {
    fake.onRequest(() => ({ type: 'text', text: 'ok' }));
    const chat = (await h.api(alice, 'POST', '/api/chats', {})).body;
    const started = await h.api(alice, 'POST', `/api/chats/${chat.id}/runs`, { message: 'mine', model: modelId() });
    await readRunEvents(h.baseUrl, alice, started.body.runId);
    const messageId = started.body.userMessage.id as string;

    expect((await h.api(bob, 'POST', `/api/chats/${chat.id}/versions`, { forkId: 'root', index: 0 })).status).toBe(404);
    expect((await h.api(alice, 'POST', `/api/chats/${chat.id}/versions`, { forkId: 'root', index: 5 })).status).toBe(404);
    expect((await h.api(alice, 'POST', `/api/chats/${chat.id}/versions`, { forkId: 'not-a-uuid', index: 0 })).status).toBe(400);
    // An assistant message cannot be "edited", and a message from another chat is unknown.
    const assistantId = ((await h.api(alice, 'GET', `/api/chats/${chat.id}`)).body.messages as Array<{ id: string; role: string }>).find((m) => m.role === 'assistant')!.id;
    expect((await h.api(alice, 'POST', `/api/chats/${chat.id}/runs`, { message: 'x', model: modelId(), editMessageId: assistantId })).status).toBe(404);
    const other = (await h.api(alice, 'POST', '/api/chats', {})).body;
    expect((await h.api(alice, 'POST', `/api/chats/${other.id}/runs`, { message: 'x', model: modelId(), editMessageId: messageId })).status).toBe(404);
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
