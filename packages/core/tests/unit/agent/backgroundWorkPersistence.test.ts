/**
 * What a chat is still to be told, and what it waits for, across a restart of the app: finished
 * work and wake-ups are saved, restored, and a command that ended unwatched is reported.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import {
  beginBackgroundWork, endBackgroundWork, forgetBackgroundWork, hasBackgroundWork, pendingFinishedWork, reportFinishedWork, restoreFinishedWork,
  subscribeFinishedWork, takeFinishedWork, useFinishedWorkStore, wakeMessage, type FinishedWork, type FinishedWorkStore,
} from '../../../src/services/agent/backgroundWork.js';
import { WAKE_UP_LIMITS, cancelWakeUp, cancelWakeUpsFor, pendingWakeUp, scheduleWakeUp, useWakeUpStore, type PendingWakeUp, type WakeUpClock, type WakeUpStore } from '../../../src/services/agent/wakeUps.js';
import { persistBackgroundWork } from '../../../src/services/agent/backgroundWorkFiles.js';
import { activeTasks, watchedTasks } from '../../../src/services/tasks/activeTasks.js';
import { UNWATCHED_EXIT_NOTE, listBackgroundTasks, loadPersistedBackgroundTasks } from '../../../src/services/tasks/taskManager.js';
import { getBackgroundTasksFile, getTasksDir } from '../../../src/paths/flexcrewPaths.js';

const chatsUsed = ['code-1', 'code-2'];
const item = (id: string, text = 'report'): FinishedWork => ({ id, kind: 'specialist', title: id, outcome: 'finished', text, at: '2026-01-01T00:00:00.000Z' });

function memoryStore<T>(initial: Record<string, T> = {}) {
  const state = { saved: structuredClone(initial) as Record<string, T>, saves: 0 };
  return { state, store: { load: () => structuredClone(state.saved), save: (value: Record<string, T>) => { state.saved = structuredClone(value); state.saves++; } } };
}

function fakeClock() {
  let now = 0;
  let next = 1;
  const timers = new Map<number, { at: number; action: () => void }>();
  const clock: WakeUpClock = { setTimeout: (action, ms) => { timers.set(next, { at: now + ms, action }); return next++; }, clearTimeout: (handle) => { timers.delete(handle as number); } };
  const advance = (ms: number) => {
    const until = now + ms;
    for (;;) {
      const due = [...timers].filter(([, timer]) => timer.at <= until).sort((a, b) => a[1].at - b[1].at)[0];
      if (!due) break;
      now = due[1].at; timers.delete(due[0]); due[1].action();
    }
    now = until;
  };
  return { clock, advance, pending: () => timers.size };
}

beforeEach(() => {
  useFinishedWorkStore(null);
  useWakeUpStore(null);
  for (const chat of chatsUsed) { cancelWakeUpsFor(chat); forgetBackgroundWork(chat); }
});
afterEach(() => { useFinishedWorkStore(null); useWakeUpStore(null); });

describe('finished work across a restart', () => {
  it('is saved when it finishes and removed from the store once it is told', () => {
    const { state, store } = memoryStore<FinishedWork[]>();
    useFinishedWorkStore(store as FinishedWorkStore);
    beginBackgroundWork('code-1', 'sub-a');
    endBackgroundWork('code-1', 'sub-a', { kind: 'specialist', title: 'A', outcome: 'finished', text: 'found it' });
    expect(state.saved['code-1'].map((entry) => entry.id)).toEqual(['sub-a']);
    const taken = takeFinishedWork('code-1');
    expect(state.saved['code-1']).toBeUndefined();
    // A turn that did not start puts it back, in the store too.
    restoreFinishedWork('code-1', taken);
    expect(state.saved['code-1']).toHaveLength(1);
    forgetBackgroundWork('code-1');
    expect(state.saved['code-1']).toBeUndefined();
  });

  it('comes back after a restart and announces the chats that have something to hear', () => {
    const { store } = memoryStore<FinishedWork[]>({ 'code-1': [item('sub-a', 'from the last run')] });
    const heard: string[] = [];
    const stop = subscribeFinishedWork((owner) => heard.push(owner));
    useFinishedWorkStore(store as FinishedWorkStore);
    stop();
    expect(heard).toEqual(['code-1']);
    expect(wakeMessage(takeFinishedWork('code-1'))).toContain('from the last run');
  });

  it('takes only well-formed entries from a file that may have been edited', () => {
    const bad = { 'code-1': [item('ok'), { id: 5, kind: 'specialist' }, { ...item('wrong-kind'), kind: 'shell' }, null], 'code-2': 'not a list' } as unknown as Record<string, FinishedWork[]>;
    useFinishedWorkStore(memoryStore(bad).store as FinishedWorkStore);
    expect(pendingFinishedWork('code-1').map((entry) => entry.id)).toEqual(['ok']);
    expect(pendingFinishedWork('code-2')).toEqual([]);
  });

  it('does not lose the work when the store cannot be written or read', () => {
    useFinishedWorkStore({ load: () => { throw new Error('unreadable'); }, save: () => { throw new Error('disk full'); } });
    reportFinishedWork('code-1', { id: 'x', kind: 'reminder', title: 'wake-up', outcome: 'finished', text: 'check it' });
    expect(pendingFinishedWork('code-1')).toHaveLength(1);
  });
});

describe('wake-ups across a restart', () => {
  it('saves a wake-up when it is set and removes it when it fires or is cancelled', () => {
    const { state, store } = memoryStore<PendingWakeUp>();
    const { clock, advance } = fakeClock();
    useWakeUpStore(store as WakeUpStore, clock, () => 0);
    scheduleWakeUp({ owner: 'code-1', minutes: 5, note: 'check the deploy' }, clock, () => 0);
    expect(state.saved['code-1']).toMatchObject({ note: 'check the deploy', dueAt: new Date(5 * 60_000).toISOString() });
    advance(5 * 60_000);
    expect(state.saved['code-1']).toBeUndefined();
    scheduleWakeUp({ owner: 'code-1', minutes: 5, note: 'again' }, clock, () => 0);
    cancelWakeUp('code-1');
    expect(state.saved['code-1']).toBeUndefined();
  });

  it('reports a wake-up that came due while the app was closed', () => {
    const due = new Date(1_000).toISOString();
    const { state, store } = memoryStore<PendingWakeUp>({ 'code-1': { id: 'wake_old', dueAt: due, note: 'look at CI' } });
    const { clock, pending } = fakeClock();
    useWakeUpStore(store as WakeUpStore, clock, () => 60_000);
    expect(pending()).toBe(0);
    expect(pendingFinishedWork('code-1')).toMatchObject([{ id: 'wake_old', kind: 'reminder', text: 'look at CI' }]);
    expect(pendingWakeUp('code-1')).toBeNull();
    expect(state.saved['code-1']).toBeUndefined();
  });

  it('arms a later wake-up again for its original time', () => {
    const { store } = memoryStore<PendingWakeUp>({ 'code-1': { id: 'wake_later', dueAt: new Date(10 * 60_000).toISOString(), note: 'still due' } });
    const { clock, advance } = fakeClock();
    useWakeUpStore(store as WakeUpStore, clock, () => 4 * 60_000);
    expect(pendingWakeUp('code-1')?.id).toBe('wake_later');
    expect(hasBackgroundWork('code-1')).toBe(true);
    advance(6 * 60_000 - 1);
    expect(pendingFinishedWork('code-1')).toEqual([]);
    advance(1);
    expect(pendingFinishedWork('code-1').map((entry) => entry.text)).toEqual(['still due']);
  });

  it('ignores entries that are malformed or lie further ahead than a wake-up can be set', () => {
    const far = new Date((WAKE_UP_LIMITS.maxMinutes + 5) * 60_000).toISOString();
    const saved = { 'code-1': { id: 'far', dueAt: far, note: 'x' }, 'code-2': { id: 7, dueAt: 'never', note: 'x' } } as unknown as Record<string, PendingWakeUp>;
    const { clock, pending } = fakeClock();
    useWakeUpStore(memoryStore(saved).store as WakeUpStore, clock, () => 0);
    expect(pending()).toBe(0);
    expect(pendingWakeUp('code-1')).toBeNull();
    expect(pendingWakeUp('code-2')).toBeNull();
  });
});

describe('on disk', () => {
  let home: string;
  let root: string;
  const savedHome = process.env.FLEXCREW_HOME;
  beforeEach(() => {
    home = fs.mkdtempSync(path.join(os.tmpdir(), 'bg-persist-'));
    root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'bg-project-')));
    process.env.FLEXCREW_HOME = home;
    activeTasks.clear();
    watchedTasks.clear();
  });
  afterEach(() => {
    if (savedHome === undefined) delete process.env.FLEXCREW_HOME; else process.env.FLEXCREW_HOME = savedHome;
    for (const dir of [home, root]) fs.rmSync(dir, { recursive: true, force: true });
    activeTasks.clear();
    watchedTasks.clear();
  });

  it('keeps finished work in a private file and reads it back in a later run', () => {
    persistBackgroundWork(home);
    reportFinishedWork('code-1', { id: 'sub-a', kind: 'specialist', title: 'A', outcome: 'finished', text: 'kept' });
    const file = path.join(home, 'finished-work.json');
    expect(JSON.parse(fs.readFileSync(file, 'utf8'))['code-1'][0].text).toBe('kept');
    if (process.platform !== 'win32') expect(fs.statSync(file).mode & 0o077).toBe(0);
    // "Restart": memory is empty, the file is not.
    useFinishedWorkStore(null);
    forgetBackgroundWork('code-1');
    persistBackgroundWork(home);
    expect(pendingFinishedWork('code-1').map((entry) => entry.text)).toEqual(['kept']);
  });

  it('tells the chat about a command that ended while the app was closed, without claiming it succeeded', () => {
    fs.mkdirSync(getTasksDir(root), { recursive: true });
    fs.writeFileSync(path.join(getTasksDir(root), 'task_gone.log'), 'last line of output\n');
    // A process id that cannot be alive.
    fs.writeFileSync(getBackgroundTasksFile(), JSON.stringify([{ id: 'task_gone', command: 'pnpm build', pid: 2147483646, root, owner: 'code-1', status: 'running' }]));
    loadPersistedBackgroundTasks();
    expect(activeTasks.get('task_gone')?.status).toBe('stopped');
    const [told] = pendingFinishedWork('code-1');
    expect(told).toMatchObject({ id: 'task_gone', kind: 'task', title: 'pnpm build', text: 'last line of output\n', detail: UNWATCHED_EXIT_NOTE });
    const text = wakeMessage([told]);
    expect(text).toContain('Background command task_gone (`pnpm build`) ended. FlexCrew was not running it any more when it ended');
    expect(text).not.toMatch(/\) finished\./);
  });

  it('leaves a command that outlived the app running and to its watcher, whatever lists it meanwhile', () => {
    fs.writeFileSync(getBackgroundTasksFile(), JSON.stringify([{ id: 'task_alive', command: 'sleep 999', pid: process.pid, root, owner: 'code-1', status: 'running' }]));
    loadPersistedBackgroundTasks();
    expect(watchedTasks.has('task_alive')).toBe(true);
    expect(listBackgroundTasks(root).find((task) => task.id === 'task_alive')?.status).toBe('running');
    expect(pendingFinishedWork('code-1')).toEqual([]);
  });

  it('does not let a task list mark a watched command as stopped before its watcher reports it', () => {
    activeTasks.set('task_w', { id: 'task_w', command: 'x', pid: 2147483646, root, status: 'running' });
    watchedTasks.add('task_w');
    expect(listBackgroundTasks(root)[0].status).toBe('running');
    watchedTasks.delete('task_w');
    expect(listBackgroundTasks(root)[0].status).toBe('stopped');
  });
});
