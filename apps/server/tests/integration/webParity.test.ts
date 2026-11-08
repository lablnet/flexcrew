import { afterAll, beforeAll, describe, expect, it } from 'vitest';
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
