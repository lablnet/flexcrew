import { describe, expect, it, vi } from 'vitest';
import type { Database } from '../../src/core/ports/database.js';
import type { Logger } from '../../src/lib/logger/index.js';
import { WakeUpSupervisor, type DueWakeUp } from '../../src/apps/runs/service/wakeUps.js';

const wake: DueWakeUp = { id: 'w1', chat_id: 'c1', user_id: 'u1', model: 'openai:gpt', mode: 'code', note: 'check the build' };
const logger = { warn: () => undefined, error: () => undefined } as unknown as Logger;

function dbReturning(due: DueWakeUp[]) {
  const calls: string[] = [];
  const db = { query: async (sql: string) => { calls.push(sql); return sql.includes("set status = 'fired'") ? due : []; } } as unknown as Database;
  return { db, calls };
}

describe('WakeUpSupervisor', () => {
  it('starts a run for each wake-up it claims', async () => {
    const { db } = dbReturning([wake]);
    const startRun = vi.fn(async () => undefined);
    await new WakeUpSupervisor(db, logger, startRun).tick();
    expect(startRun).toHaveBeenCalledWith(wake);
  });

  it('puts a wake-up back shortly when its chat is busy instead of losing it', async () => {
    const { db, calls } = dbReturning([wake]);
    await new WakeUpSupervisor(db, logger, async () => { throw new Error('busy'); }).tick();
    expect(calls.some((sql) => sql.includes('insert into public.chat_wakeups'))).toBe(true);
  });

  it('does nothing when nothing is due', async () => {
    const { db } = dbReturning([]);
    const startRun = vi.fn();
    await new WakeUpSupervisor(db, logger, startRun).tick();
    expect(startRun).not.toHaveBeenCalled();
  });
});
