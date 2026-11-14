import { createHash } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startFakeOpenAi, type FakeOpenAi } from './support/fakeOpenAi.js';
import { startHarness, type Harness, type TestUser } from './support/harness.js';

/**
 * Real-database checks for the web parity features: share links, forks, usage, templates, approval rules and
 * the GitHub token. Needs local Supabase like the other integration tests (`pnpm test:integration`).
 */
let h: Harness;
let alice: TestUser;
let bob: TestUser;

beforeAll(async () => { h = await startHarness(); alice = await h.signUp('alice-parity'); bob = await h.signUp('bob-parity'); });
afterAll(async () => { await h?.close(); });

const addMessages = async (chatId: string, userId: string, turns: Array<[string, string]>) => {
  for (const [role, content] of turns) {
    const [leaf] = await h.container.db.query<{ active_leaf_id: string | null }>(`select active_leaf_id from public.chats where id = $1`, [chatId]);
    const [row] = await h.container.db.query<{ id: string }>(
      `insert into public.chat_messages (chat_id, user_id, parent_id, role, kind, content) values ($1, $2, $3, $4, 'text', $5) returning id`, [chatId, userId, leaf?.active_leaf_id ?? null, role, content]);
    await h.container.db.query(`update public.chats set active_leaf_id = $2 where id = $1`, [chatId, row!.id]);
  }
};

describe('share links', () => {
  it('shows only the words to anyone with the link, and stops when turned off', async () => {
    const chat = (await h.api(alice, 'POST', '/api/chats', { title: 'shared' })).body;
    await addMessages(chat.id, alice.id, [['user', 'hello'], ['tool', 'SECRET TOOL OUTPUT'], ['assistant', 'hi there']]);
    const { token } = (await h.api(alice, 'POST', `/api/chats/${chat.id}/share`)).body;

    const open = await fetch(`${h.baseUrl}/api/shared/${token}`);
    const body = await open.json() as { title: string; messages: Array<{ content: string }> };
    expect(open.status).toBe(200);
    expect(body.messages.map((m) => m.content)).toEqual(['hello', 'hi there']);
    expect(JSON.stringify(body)).not.toContain('SECRET');

    expect((await h.api(bob, 'POST', `/api/chats/${chat.id}/share`)).status).toBe(404);
    await h.api(alice, 'DELETE', `/api/chats/${chat.id}/share`);
    expect((await fetch(`${h.baseUrl}/api/shared/${token}`)).status).toBe(404);
  });
});

describe('fork', () => {
  it('copies the conversation up to the chosen message into a new chat', async () => {
    const chat = (await h.api(alice, 'POST', '/api/chats', { title: 'source' })).body;
    await addMessages(chat.id, alice.id, [['user', 'q1'], ['assistant', 'a1'], ['user', 'q2'], ['assistant', 'a2']]);
    const messages = (await h.api(alice, 'GET', `/api/chats/${chat.id}`)).body.messages as Array<{ id: string; content: string }>;
    const forked = (await h.api(alice, 'POST', `/api/chats/${chat.id}/fork`, { messageId: messages[1]!.id })).body;
    const copy = (await h.api(alice, 'GET', `/api/chats/${forked.id}`)).body.messages as Array<{ content: string }>;
    expect(copy.map((m) => m.content)).toEqual(['q1', 'a1']);
    expect((await h.api(bob, 'POST', `/api/chats/${chat.id}/fork`, { messageId: messages[1]!.id })).status).toBe(404);
  });
});

describe('usage and approval rules', () => {
  it('counts tokens per day and lists remembered tools', async () => {
    expect((await h.api(alice, 'GET', '/api/usage/today')).body).toMatchObject({ total: 0 });
    await h.container.db.query(`insert into public.approval_rules (user_id, tool) values ($1, 'write_file')`, [alice.id]);
    expect((await h.api(alice, 'GET', '/api/preferences/approval-rules')).body.tools).toEqual(['write_file']);
    expect((await h.api(bob, 'GET', '/api/preferences/approval-rules')).body.tools).toEqual([]);
    await h.api(alice, 'DELETE', '/api/preferences/approval-rules/write_file');
    expect((await h.api(alice, 'GET', '/api/preferences/approval-rules')).body.tools).toEqual([]);
  });
});

describe('extraction templates', () => {
  it('saves, lists per user, validates selectors and deletes', async () => {
    const input = { name: 'T', url: 'https://example.com/list', rowSelector: 'li.item', fields: [{ name: 'Title', selector: 'a' }], intervalHours: 24 };
    const created = await h.api(alice, 'POST', '/api/datasets/templates', input);
    expect(created.status).toBe(201);
    expect(created.body.nextRunAt).not.toBeNull();
    expect((await h.api(alice, 'POST', '/api/datasets/templates', { ...input, rowSelector: 'li:nth-child(2)' })).status).toBe(400);
    expect((await h.api(bob, 'GET', '/api/datasets/templates')).body.templates).toEqual([]);
    expect((await h.api(bob, 'DELETE', `/api/datasets/templates/${created.body.id}`)).status).toBe(404);
    expect((await h.api(alice, 'DELETE', `/api/datasets/templates/${created.body.id}`)).status).toBe(204);
  });
});

describe('GitHub token', () => {
  it('is write-only and only the last four characters come back', async () => {
    const saved = await h.api(alice, 'PUT', '/api/integrations/github', { token: 'ghp_abcdefghijklmnop1234' });
    expect(saved.body).toEqual({ connected: true, last4: '1234' });
    const [row] = await h.container.db.query<{ secret: string }>(`select secret from public.integration_tokens where user_id = $1`, [alice.id]);
    expect(row!.secret).not.toContain('ghp_');
    expect((await h.api(bob, 'GET', '/api/integrations/github')).body).toEqual({ connected: false, last4: null });
    expect((await h.api(bob, 'GET', '/api/integrations/github/pull?repo=o/r&branch=main')).status).toBe(400);
  });
});

describe('desktop sync', () => {
  const device = 'desktop-a';
  const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
  const msg = (n: number, role: 'user' | 'assistant') => ({ clientId: id(n), role, kind: 'text', content: `m${n}` });

  it('upserts a chat by sync key, appends under a lease, dedupes retries and rejects gaps', async () => {
    const chat = (await h.api(alice, 'POST', '/api/sync/chats', { syncKey: 'chat-1', title: 'From desktop' })).body;
    expect((await h.api(alice, 'POST', '/api/sync/chats', { syncKey: 'chat-1', title: 'ignored' })).body.id).toBe(chat.id);
    const url = `/api/sync/chats/${chat.id}`;

    expect((await h.api(alice, 'POST', `${url}/messages`, { device, afterClientId: null, messages: [msg(1, 'user')] })).status).toBe(409); // no lease yet
    expect((await h.api(alice, 'POST', `${url}/lease`, { device })).status).toBe(200);
    const first = await h.api(alice, 'POST', `${url}/messages`, { device, afterClientId: null, messages: [msg(1, 'user'), msg(2, 'assistant')] });
    expect(first.body).toEqual({ accepted: 2, duplicates: 0 });
    expect((await h.api(alice, 'POST', `${url}/messages`, { device, afterClientId: null, messages: [msg(1, 'user'), msg(2, 'assistant')] })).body).toEqual({ accepted: 0, duplicates: 2 });
    expect((await h.api(alice, 'POST', `${url}/messages`, { device, afterClientId: id(99), messages: [msg(3, 'user')] })).status).toBe(409); // gap
    expect((await h.api(alice, 'POST', `${url}/messages`, { device, afterClientId: id(2), messages: [msg(3, 'user')] })).body.accepted).toBe(1);

    const down = (await h.api(alice, 'GET', `${url}/messages?after=0`)).body.messages as Array<{ content: string; parentClientId: string | null }>;
    expect(down.map((m) => m.content)).toEqual(['m1', 'm2', 'm3']);
    expect(down[1]!.parentClientId).toBe(id(1));
  });

  it('keeps another device out until it takes over, and hides the chat from other users', async () => {
    const chat = (await h.api(alice, 'POST', '/api/sync/chats', { syncKey: 'chat-2', title: 'Lease' })).body;
    const url = `/api/sync/chats/${chat.id}`;
    await h.api(alice, 'POST', `${url}/lease`, { device: 'desktop-a' });
    expect((await h.api(alice, 'POST', `${url}/lease`, { device: 'web' })).status).toBe(409);
    expect((await h.api(alice, 'POST', `${url}/lease`, { device: 'web', takeOver: true })).status).toBe(200);
    expect((await h.api(bob, 'POST', `${url}/lease`, { device: 'x' })).status).toBe(404);
    expect((await h.api(bob, 'GET', `${url}/messages`)).status).toBe(404);
    expect((await h.api(bob, 'GET', '/api/sync/chats')).body.chats).toEqual([]);
  });

  it('rejects a metadata change made against a stale revision', async () => {
    const chat = (await h.api(alice, 'POST', '/api/sync/chats', { syncKey: 'chat-3', title: 'Meta' })).body;
    const ok = await h.api(alice, 'PATCH', `/api/sync/chats/${chat.id}`, { metaRev: chat.metaRev, title: 'Renamed' });
    expect(ok.body).toMatchObject({ title: 'Renamed', metaRev: chat.metaRev + 1 });
    expect((await h.api(alice, 'PATCH', `/api/sync/chats/${chat.id}`, { metaRev: chat.metaRev, title: 'Stale' })).status).toBe(409);
  });
});

describe('desktop browser sign-in', () => {
  const verifier = 'x'.repeat(43);
  const challenge = createHash('sha256').update(verifier).digest('base64url');
  const exchange = (code: string, v: string) => fetch(`${h.baseUrl}/api/desktop-auth/token`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code, verifier: v }) });

  it('trades a one-time code for a scoped token that works for sync only', async () => {
    const { code } = (await h.api(alice, 'POST', '/api/desktop-auth/authorize', { challenge })).body;
    expect((await exchange(code, 'y'.repeat(43))).status).toBe(401); // wrong verifier burns the code
    expect((await exchange(code, verifier)).status).toBe(401);

    const second = (await h.api(alice, 'POST', '/api/desktop-auth/authorize', { challenge })).body.code;
    const { token } = await (await exchange(second, verifier)).json() as { token: string };
    expect((await exchange(second, verifier)).status).toBe(401); // single use
    const call = (path: string, method = 'GET', body?: unknown) => fetch(`${h.baseUrl}${path}`, { method, headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
    expect((await call('/api/auth/me')).status).toBe(200);
    expect((await call('/api/sync/chats')).status).toBe(200);
    expect((await call('/api/provider-keys')).status).toBe(403);
    expect((await call('/api/desktop-auth/authorize', 'POST', { challenge })).status).toBe(403);
    expect((await call('/api/desktop-auth/logout', 'POST')).status).toBe(204);
    expect((await call('/api/sync/chats')).status).toBe(401);
  });
});

describe('desktop sync: turning sync off', () => {
  it('deletes only the desktop chat the user asked about, never a web chat or another user\'s', async () => {
    const mine = (await h.api(alice, 'POST', '/api/sync/chats', { syncKey: 'chat-del', title: 'Gone' })).body;
    expect((await h.api(bob, 'DELETE', `/api/sync/chats/${mine.id}`)).status).toBe(404);
    const web = (await h.api(alice, 'POST', '/api/chats', { title: 'web chat' })).body;
    expect((await h.api(alice, 'DELETE', `/api/sync/chats/${web.id}`)).status).toBe(404);
    expect((await h.api(alice, 'DELETE', `/api/sync/chats/${mine.id}`)).status).toBe(204);
  });
});

describe('desktop sync: the web composer while a desktop holds the chat', () => {
  let fake: FakeOpenAi;
  beforeAll(async () => {
    fake = await startFakeOpenAi();
    fake.onRequest(() => ({ type: 'text', text: 'Answer from the web.' }));
    expect((await h.api(alice, 'PUT', '/api/provider-keys/compatible', { baseUrl: fake.baseUrl })).status).toBe(204);
  });
  afterAll(async () => { await fake?.close(); });

  const run = (chatId: string) => h.api(alice, 'POST', `/api/chats/${chatId}/runs`, { message: 'from the web', model: 'compatible:fake-model' });

  it('refuses a run while the lease is live, shows who holds it, and allows it once released or expired', async () => {
    const chat = (await h.api(alice, 'POST', '/api/sync/chats', { syncKey: 'chat-web-lease', title: 'Shared' })).body;
    await h.api(alice, 'POST', `/api/sync/chats/${chat.id}/lease`, { device: 'desktop-a' });

    const held = await run(chat.id);
    expect(held.status).toBe(409);
    expect(held.body.error.code).toBe('lease_held');
    const shown = (await h.api(alice, 'GET', `/api/chats/${chat.id}`)).body.chat;
    expect(shown).toMatchObject({ origin: 'desktop', leaseOwner: 'desktop-a' });
    expect((await h.api(alice, 'GET', '/api/chats')).body.chats.find((c: { id: string }) => c.id === chat.id)).toMatchObject({ leaseOwner: 'desktop-a' });
    expect(fake.requests.length).toBe(0); // the model was never asked

    // An expired lease (a desktop that vanished) frees the chat on its own.
    await h.container.db.query(`update public.chats set sync_lease_until = now() - interval '1 minute' where id = $1`, [chat.id]);
    expect((await h.api(alice, 'GET', `/api/chats/${chat.id}`)).body.chat.leaseOwner).toBeNull();
    expect((await run(chat.id)).status).toBe(202);

    // A released lease frees it too.
    await h.api(alice, 'POST', `/api/sync/chats/${chat.id}/lease`, { device: 'desktop-a', takeOver: true });
    expect((await run(chat.id)).status).toBe(409);
    await h.api(alice, 'DELETE', `/api/sync/chats/${chat.id}/lease?device=desktop-a`);
    await expect.poll(async () => (await run(chat.id)).status, { timeout: 15000 }).toBe(202);
  });

  it('never blocks a chat that has no lease, or another user\'s view of it', async () => {
    const web = (await h.api(alice, 'POST', '/api/chats', { title: 'plain web chat' })).body;
    expect((await run(web.id)).status).toBe(202);
    const mine = (await h.api(alice, 'POST', '/api/sync/chats', { syncKey: 'chat-web-lease-2', title: 'Other' })).body;
    await h.api(alice, 'POST', `/api/sync/chats/${mine.id}/lease`, { device: 'desktop-a' });
    expect((await h.api(bob, 'POST', `/api/chats/${mine.id}/runs`, { message: 'x', model: 'compatible:fake-model' })).status).toBe(404);
  });
});
