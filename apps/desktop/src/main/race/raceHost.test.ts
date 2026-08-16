import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { RaceStore } from '@flexcrew/core/services/race/raceGroup.js';
import { ChatModelStore } from '@flexcrew/core/services/settings/chatModel.js';
import type { AppSettings } from '@flexcrew/core/services/settings/types.js';
import { createRaceHost } from './raceHost.js';

const settings = { providers: [{ id: 'openai', model: 'a', enabledModels: ['a', 'b', 'c'] }], preferences: {} } as unknown as AppSettings;

let dir: string;
beforeEach(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fc-racehost-')); });
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

const clock = { at: Date.parse('2026-01-01T00:00:00Z') };

function setup(options: { git?: boolean; folder?: string | null; maxRunning?: number; failAt?: number; processing?: boolean; usageLost?: boolean; testRuns?: Record<string, { running: boolean; counts: { passed: number; failed: number } | null }> } = {}) {
  const models = new ChatModelStore(path.join(dir, 'models.json'));
  const races = new RaceStore(path.join(dir, 'races.json'));
  const log: string[] = [];
  const running: string[] = [];
  const archived: string[] = [];
  const started: string[] = [];
  let open = 'code-0';
  let count = 0;
  const host = createRaceHost({
    settings: () => settings, models, races,
    current: () => ({ folder: options.folder === undefined ? '/p' : options.folder, mode: 'build', processing: options.processing === true }),
    canUseWorktree: () => options.git !== false,
    running: () => running,
    waiting: () => [],
    maxRunning: () => options.maxRunning ?? 3,
    newChatName: () => `code-${++count}`,
    createChat: async name => { open = name; log.push(`create ${name} as ${models.get(name)}`); },
    enableWorktree: async () => { log.push(`worktree ${open}`); },
    startTurn: async text => { if (options.failAt === count) return false; running.push(open); log.push(`start ${open}: ${text}`); return true; },
    chatExists: async () => true,
    archive: async name => { archived.push(name); },
    changes: (_folder, name) => (name === 'code-1' ? { files: 2, additions: 10, deletions: 3 } : null),
    startTests: (_folder, name) => { started.push(name); return name === 'code-2' ? 'no test command found.' : null; },
    testRun: name => options.testRuns?.[name] ?? null,
    tests: async name => (name === 'code-1' ? { passed: 7, failed: 1 } : null),
    usage: name => (options.usageLost ? { tokens: 0, usd: 0 } : name === 'code-2' ? { tokens: 500, usd: 0.01 } : { tokens: 0, usd: 0 }),
    now: () => new Date(clock.at),
  });
  return { host, models, races, log, running, archived, started };
}

describe('race host', () => {
  it('says what can race and why a race cannot run here', () => {
    expect(setup().host.options()).toMatchObject({ models: [{ id: 'openai:a' }, { id: 'openai:b' }, { id: 'openai:c' }], problem: undefined });
    expect(setup({ git: false }).host.options().problem).toContain('Git repository');
    expect(setup({ folder: null }).host.options().problem).toContain('project folder');
  });
  it('creates one chat per model, each with its own model and worktree, and starts the same task', async () => {
    const { host, log, models, races } = setup();
    const group = await host.start({ models: ['openai:a', 'openai:b'], prompt: 'add a test' });
    expect(log).toEqual([
      'create code-1 as openai:a', 'worktree code-1', 'start code-1: add a test',
      'create code-2 as openai:b', 'worktree code-2', 'start code-2: add a test',
    ]);
    expect(group.candidates).toEqual([{ sessionName: 'code-1', model: 'openai:a' }, { sessionName: 'code-2', model: 'openai:b' }]);
    expect(models.get('code-2')).toBe('openai:b');
    expect(races.ofChat('code-1')?.id).toBe(group.id);
  });
  it('starts nothing when the request, the folder, the cap or a running task is in the way', async () => {
    for (const [options, input, message] of [
      [{}, { models: ['openai:a'], prompt: 'x' }, /at least 2/],
      [{ git: false }, { models: ['openai:a', 'openai:b'], prompt: 'x' }, /Git repository/],
      [{ maxRunning: 1 }, { models: ['openai:a', 'openai:b'], prompt: 'x' }, /Maximum running chats/],
      [{ processing: true }, { models: ['openai:a', 'openai:b'], prompt: 'x' }, /Wait for the current task/],
    ] as const) {
      const { host, log } = setup(options);
      await expect(host.start(input)).rejects.toThrow(message);
      expect(log).toEqual([]);
    }
  });
  it('keeps what already runs when a later model does not start, and says so', async () => {
    const { host, races, models } = setup({ failAt: 2 });
    await expect(host.start({ models: ['openai:a', 'openai:b', 'openai:c'], prompt: 'x' })).rejects.toThrow(/1 of 3 models started. openai:b did not/);
    expect(races.list()[0]!.candidates).toEqual([{ sessionName: 'code-1', model: 'openai:a' }]);
    expect(models.get('code-1')).toBe('openai:a');
  });
  it('reports each candidate and keeps one by archiving the others once they are idle', async () => {
    const { host, running, archived } = setup();
    const group = await host.start({ models: ['openai:a', 'openai:b'], prompt: 'x' });
    const report = await host.report(group.id);
    expect(report.candidates.map(c => [c.sessionName, c.state, c.filesChanged, c.additions, c.tokens])).toEqual([['code-1', 'working', 2, 10, 0], ['code-2', 'working', 0, 0, 500]]);
    await expect(host.keep(group.id, 'code-1')).rejects.toThrow(/still working/);
    running.length = 0;
    await expect(host.keep(group.id, 'code-9')).rejects.toThrow(/not part/);
    expect((await host.keep(group.id, 'code-1')).kept).toBe('code-1');
    expect(archived).toEqual(['code-2']);
    expect((await host.report(group.id)).candidates.map(c => [c.state, c.kept])).toEqual([['finished', true], ['finished', false]]);
    await expect(host.report('missing')).rejects.toThrow(/no longer exists/);
  });
  it('times a candidate while it works and until it was seen finishing; unknown when nobody saw it work', async () => {
    clock.at = Date.parse('2026-01-01T00:00:00Z');
    const { host, running } = setup();
    const group = await host.start({ models: ['openai:a', 'openai:b'], prompt: 'x' });
    clock.at += 90_000;
    expect((await host.report(group.id)).candidates.map(c => c.elapsedMs)).toEqual([90_000, 90_000]);
    running.splice(0, 1);
    clock.at += 30_000;
    expect((await host.report(group.id)).candidates.map(c => [c.state, c.elapsedMs])).toEqual([['finished', 120_000], ['working', 120_000]]);
    clock.at += 600_000;
    expect((await host.report(group.id)).candidates[0]!.elapsedMs).toBe(120_000);
    const late = setup();
    const quick = await late.host.start({ models: ['openai:a', 'openai:b'], prompt: 'x' });
    late.running.length = 0;
    expect((await late.host.report(quick.id)).candidates.map(c => c.elapsedMs)).toEqual([null, null]);
  });

  it('remembers usage and time of finished candidates across a restart, and reports their test counts', async () => {
    clock.at = Date.parse('2026-01-01T00:00:00Z');
    const first = setup();
    const group = await first.host.start({ models: ['openai:a', 'openai:b'], prompt: 'x' });
    clock.at += 60_000;
    await first.host.report(group.id);
    first.running.length = 0;
    clock.at += 30_000;
    const seen = (await first.host.report(group.id)).candidates;
    expect(seen.map(c => c.elapsedMs)).toEqual([90_000, 90_000]);
    expect(seen[0]!.tests).toEqual({ passed: 7, failed: 1 });
    expect(seen[1]!.tests).toBeNull();
    // A new process: nothing in memory, no usage counted.
    const restarted = setup({ usageLost: true });
    const after = (await restarted.host.report(group.id)).candidates;
    expect(after.map(c => [c.tokens, c.elapsedMs])).toEqual([[0, 90_000], [500, 90_000]]);
  });

  it('runs the tests in finished candidates only, says what could not start, and prefers its own run for the counts', async () => {
    const { host, running, started } = setup({ testRuns: { 'code-1': { running: false, counts: { passed: 9, failed: 0 } }, 'code-2': { running: true, counts: null } } });
    const group = await host.start({ models: ['openai:a', 'openai:b', 'openai:c'], prompt: 'x' });
    running.splice(0, running.length, 'code-3');
    const problems = await host.runTests(group.id);
    expect(started).toEqual(['code-1', 'code-2']);
    expect(problems).toEqual(['openai:b: no test command found.', 'openai:c is still working.']);
    const report = (await host.report(group.id)).candidates;
    expect(report[0]).toMatchObject({ tests: { passed: 9, failed: 0 }, testsRunning: false });
    expect(report[1]).toMatchObject({ testsRunning: true });
  });
});
