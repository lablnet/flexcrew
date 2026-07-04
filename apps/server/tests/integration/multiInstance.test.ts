import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startFakeOpenAi, type FakeOpenAi } from './support/fakeOpenAi.js';
import { readRunEvents, startHarness, type Harness, type TestUser } from './support/harness.js';

// Two API instances sharing one database, like two containers behind a load balancer.
let a: Harness;
let b: Harness;
let fake: FakeOpenAi;
let user: TestUser;
const MODEL = 'compatible:fake-model';

beforeAll(async () => {
  a = await startHarness();
  b = await startHarness();
  fake = await startFakeOpenAi();
  user = await a.signUp('multi');
  await a.api(user, 'PUT', '/api/provider-keys/compatible', { baseUrl: fake.baseUrl });
});
afterAll(async () => { await fake?.close(); await a?.close(); await b?.close(); });

const newChat = async () => (await a.api(user, 'POST', '/api/chats', {})).body.id as string;

describe('runs across API instances', () => {
  it('lets another instance follow a run to the end with identical, contiguous events', async () => {
    fake.onRequest(() => ({ type: 'text', text: 'one two three four five six ', delayMs: 60 }));
    const chatId = await newChat();
    const started = await a.api(user, 'POST', `/api/chats/${chatId}/runs`, { message: 'go', model: MODEL });
    expect(started.status).toBe(202);

    // B has never seen this run in memory: it must serve it from the database.
    expect((await b.api(user, 'GET', `/api/chats/${chatId}/runs/active`)).body.runId).toBe(started.body.runId);
    const viaB = await readRunEvents(b.baseUrl, user, started.body.runId);
    expect(viaB.at(-1)).toMatchObject({ type: 'done', data: { status: 'completed' } });
    expect(viaB.map((e) => e.id)).toEqual(viaB.map((_, i) => i + 1));
    expect(viaB.filter((e) => e.type === 'delta').map((e) => e.data.text).join('')).toBe('one two three four five six ');

    const viaA = await readRunEvents(a.baseUrl, user, started.body.runId);
    expect(viaA.map((e) => [e.id, e.type])).toEqual(viaB.map((e) => [e.id, e.type]));
    // Resuming on the other instance from a midpoint returns only what was missed.
    const rest = await readRunEvents(b.baseUrl, user, started.body.runId, { after: 3 });
    expect(rest.map((e) => e.id)).toEqual(viaB.slice(3).map((e) => e.id));
  });

  it('enforces one active run per chat across instances and cancels remotely', async () => {
    fake.onRequest(() => ({ type: 'text', text: 'a b c d e f g h i j k l m n o p ', delayMs: 120 }));
    const chatId = await newChat();
    const started = await a.api(user, 'POST', `/api/chats/${chatId}/runs`, { message: 'slow', model: MODEL });
    expect((await b.api(user, 'POST', `/api/chats/${chatId}/runs`, { message: 'second', model: MODEL })).status).toBe(409);
    expect((await b.api(user, 'POST', `/api/chats/${chatId}/versions`, { forkId: 'root', index: 0 })).status).toBe(409);

    expect((await b.api(user, 'POST', `/api/runs/${started.body.runId}/cancel`)).status).toBe(202);
    await a.supervisor.tick(); // the owner notices the request on its next pass
    const events = await readRunEvents(b.baseUrl, user, started.body.runId);
    expect(events.at(-1)).toMatchObject({ type: 'done', data: { status: 'cancelled' } });
    expect((await b.api(user, 'GET', `/api/chats/${chatId}/runs/active`)).body.runId).toBeNull();
  });

  it('recovers when the owning instance disappears', async () => {
    const chatId = await newChat();
    // A run whose owner died mid-reply: still "running", heartbeat long overdue, nobody holds it in memory.
    const runId = (await a.container.db.query<{ id: string }>(
      `insert into public.runs (chat_id, user_id, heartbeat_at) values ($1, $2, now() - interval '10 minutes') returning id`, [chatId, user.id],
    ))[0]!.id;
    await a.container.db.query(`insert into public.run_events (run_id, seq, type, data) values ($1, 1, 'delta', '{"text":"partial "}'::jsonb)`, [runId]);
    expect((await b.api(user, 'GET', `/api/chats/${chatId}/runs/active`)).body.runId).toBeNull(); // stale runs do not count as active

    await b.supervisor.tick(Date.now() + 60_000);
    expect((await a.container.db.query<{ status: string }>('select status from public.runs where id = $1', [runId]))[0]!.status).toBe('failed');

    // A follower gets the partial text and then a clean ending instead of hanging.
    const events = await readRunEvents(b.baseUrl, user, runId);
    expect(events.map((e) => e.type)).toEqual(['delta', 'error']);

    // The chat is usable again.
    fake.onRequest(() => ({ type: 'text', text: 'back' }));
    const next = await b.api(user, 'POST', `/api/chats/${chatId}/runs`, { message: 'again', model: MODEL });
    expect(next.status).toBe(202);
    await readRunEvents(b.baseUrl, user, next.body.runId);
  });

  it('lets a new run replace a stale one without waiting for the sweep', async () => {
    const chatId = await newChat();
    await a.container.db.query(`insert into public.runs (chat_id, user_id, heartbeat_at) values ($1, $2, now() - interval '10 minutes')`, [chatId, user.id]);
    fake.onRequest(() => ({ type: 'text', text: 'fine' }));
    const started = await a.api(user, 'POST', `/api/chats/${chatId}/runs`, { message: 'hello', model: MODEL });
    expect(started.status).toBe(202);
    await readRunEvents(a.baseUrl, user, started.body.runId);
  });

  it('hides other users runs from every instance', async () => {
    fake.onRequest(() => ({ type: 'text', text: 'private ', delayMs: 100 }));
    const other = await a.signUp('stranger');
    const chatId = await newChat();
    const started = await a.api(user, 'POST', `/api/chats/${chatId}/runs`, { message: 'mine', model: MODEL });
    for (const h of [a, b]) {
      expect((await fetch(`${h.baseUrl}/api/runs/${started.body.runId}/events`, { headers: { authorization: `Bearer ${other.token}` } })).status).toBe(404);
      expect((await h.api(other, 'POST', `/api/runs/${started.body.runId}/cancel`)).status).toBe(404);
    }
    await readRunEvents(a.baseUrl, user, started.body.runId);
  });
});
