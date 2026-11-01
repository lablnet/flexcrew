import { describe, expect, it } from 'vitest';
import type { Database } from '../../src/core/ports/database.js';
import { APPROVED, InteractionService, type InteractionEventData } from '../../src/apps/runs/service/interactions.js';

/** A tiny in-memory stand-in for the run_interactions table. */
function fakeDb() {
  const rows = new Map<string, { run_id: string; user_id: string; status: string; answer: string | null }>();
  const db = {
    async query(sql: string, params: readonly unknown[] = []) {
      if (sql.includes('insert into public.run_interactions')) { rows.set(String(params[0]), { run_id: String(params[1]), user_id: String(params[2]), status: 'pending', answer: null }); return []; }
      if (sql.includes('select status, answer')) { const r = rows.get(String(params[0])); return r && r.user_id === params[1] ? [{ status: r.status, answer: r.answer }] : []; }
      if (sql.includes("set status = 'expired'")) { const r = rows.get(String(params[0])); if (r?.status === 'pending') r.status = 'expired'; return []; }
      if (sql.includes("set status = 'answered'")) {
        const r = rows.get(String(params[0]));
        if (!r || r.run_id !== params[1] || r.user_id !== params[2] || r.status !== 'pending') return [];
        r.status = 'answered'; r.answer = String(params[3]); return [{ id: params[0] }];
      }
      throw new Error(`unexpected sql: ${sql}`);
    },
  } as unknown as Database;
  return { db, rows };
}

const makeRun = () => {
  const events: Array<{ type: string; data: { id: string; resolved?: boolean } }> = [];
  const abort = new AbortController();
  return { run: { id: 'run-1', userId: 'u1', signal: abort.signal, emit: (type: 'interaction', data: InteractionEventData) => { events.push({ type, data }); } }, events, abort };
};

describe('InteractionService', () => {
  it('waits for the owner to answer and announces the card and its end', async () => {
    const { db } = fakeDb();
    const svc = new InteractionService(db, 5);
    const { run, events } = makeRun();
    const pending = svc.ask(run, { kind: 'approval', title: 'Write a.txt' });
    await new Promise((r) => setTimeout(r, 20));
    const id = events[0]!.data.id;
    expect(await svc.answer('u1', 'run-1', id, APPROVED)).toBe(true);
    expect(await pending).toBe(APPROVED);
    expect(events.map((e) => e.data.resolved ?? false)).toEqual([false, true]);
  });

  it("refuses another user's answer and a second answer", async () => {
    const { db } = fakeDb();
    const svc = new InteractionService(db, 5);
    const { run, events } = makeRun();
    const pending = svc.ask(run, { kind: 'question', title: 'Which?', options: ['a', 'b'] });
    await new Promise((r) => setTimeout(r, 20));
    const id = events[0]!.data.id;
    expect(await svc.answer('intruder', 'run-1', id, 'a')).toBe(false);
    expect(await svc.answer('u1', 'run-1', id, 'b')).toBe(true);
    expect(await svc.answer('u1', 'run-1', id, 'a')).toBe(false);
    expect(await pending).toBe('b');
  });

  it('returns null on timeout and when the run is cancelled', async () => {
    const { db, rows } = fakeDb();
    const svc = new InteractionService(db, 5);
    const first = makeRun();
    expect(await svc.ask(first.run, { kind: 'approval', title: 't' }, 30)).toBeNull();
    expect([...rows.values()][0]!.status).toBe('expired');
    const second = makeRun();
    const pending = svc.ask(second.run, { kind: 'approval', title: 't' });
    setTimeout(() => second.abort.abort(), 15);
    expect(await pending).toBeNull();
  });
});
