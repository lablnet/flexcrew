import { afterEach, describe, expect, it, vi } from 'vitest';
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// Make selected fs calls fail on demand, to prove the workspace lock is always released.
const failures = vi.hoisted(() => ({ closeSync: false }));
vi.mock('node:fs', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:fs')>();
  return {
    ...actual,
    closeSync: (fd: number) => {
      actual.closeSync(fd);
      if (failures.closeSync) throw new Error('simulated close failure');
    },
  };
});

const { FinanceStore } = await import('../../../src/services/finance/store.js');
const { importCashCsv } = await import('../../../src/services/finance/analysis.js');

const folders: string[] = [];
afterEach(() => {
  failures.closeSync = false;
  for (const folder of folders.splice(0)) rmSync(folder, { recursive: true, force: true });
});

const input = () => ({
  name: 'Business', source: 'cash.csv', budgets: [], scenarios: [],
  data: importCashCsv('date,description,category,type,amount,currency\n2026-01-01,Client,Sales,income,1000,USD'),
});

describe('FinanceStore lock release', () => {
  it('removes the lock file even when closing the lock descriptor fails', () => {
    const root = mkdtempSync(join(tmpdir(), 'finance-lock-'));
    folders.push(root);
    const store = new FinanceStore(root);
    failures.closeSync = true;
    expect(() => store.save(input())).toThrow('simulated close failure');
    failures.closeSync = false;
    expect(readdirSync(root).filter((name) => name.endsWith('.lock'))).toEqual([]);
    // The next save is not blocked by a leftover lock.
    const saved = store.save(input());
    expect(store.load(saved.id).revision).toBe(1);
  });
});

describe('FinanceStore locks', () => {
  it('replaces a lock left behind by a crashed process, but not a fresh one', async () => {
    const { writeFileSync, utimesSync } = await import('node:fs');
    const root = mkdtempSync(join(tmpdir(), 'finance-stale-'));
    folders.push(root);
    const store = new FinanceStore(root);
    const saved = store.save(input());
    const lock = join(root, `${saved.id}.json.lock`);

    writeFileSync(lock, '');
    expect(() => store.save({ ...input(), id: saved.id, revision: saved.revision })).toThrow('another FlexCrew window');

    const old = new Date(Date.now() - 5 * 60_000);
    utimesSync(lock, old, old);
    expect(store.save({ ...input(), id: saved.id, revision: saved.revision }).revision).toBe(2);
    expect(readdirSync(root).filter((name) => name.endsWith('.lock'))).toEqual([]);
  });

  it('delete removes the workspace, refuses a stale revision, and reports one that is already gone', () => {
    const root = mkdtempSync(join(tmpdir(), 'finance-delete-'));
    folders.push(root);
    const store = new FinanceStore(root);
    const saved = store.save(input());
    expect(() => store.delete(saved.id, saved.revision + 1)).toThrow('Workspace changed');
    store.delete(saved.id, saved.revision);
    expect(store.list()).toEqual([]);
    expect(() => store.delete(saved.id, saved.revision)).toThrow('no longer exists');
    expect(readdirSync(root).filter((name) => name.endsWith('.lock'))).toEqual([]);
  });
});
