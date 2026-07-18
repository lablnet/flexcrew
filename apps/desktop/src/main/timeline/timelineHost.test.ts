import { describe, expect, it } from 'vitest';
import type { EditSnapshot } from '@flexcrew/core/services/agent/editSnapshotStore.js';
import type { TimelineMessage } from '@flexcrew/core/services/timeline/timeline.js';
import { createTimelineHost, type TimelineChat } from './timelineHost.js';

const T = (minute: number) => `2026-01-01T00:${String(minute).padStart(2, '0')}:00.000Z`;
const human = (id: string, text: string, at: string): TimelineMessage => ({ getType: () => 'human', id, content: text, additional_kwargs: { timestamp: at } });
const ai = (text: string): TimelineMessage => ({ getType: () => 'ai', content: text });
const messages = [human('m1', 'Create a', T(1)), ai('done'), human('m2', 'Change a', T(10)), ai('ok')];
const snapshots: EditSnapshot[] = [
  { id: '1', label: 'e', createdAt: T(2), files: {}, missingFiles: ['a.txt'] },
  { id: '2', label: 'e', createdAt: T(11), files: { 'a.txt': 'one\n' } },
];

function setup(overrides: Partial<TimelineChat> = {}, git = true) {
  let open: TimelineChat | null = { sessionName: 'code-1', folder: '/not-a-real-folder', processing: false, messages, snapshots, snapshotsDropped: false, readFile: () => 'one\ntwo\n', ...overrides };
  const saved: Array<[string, number]> = [];
  const opened: string[] = [];
  const host = createTimelineHost({
    current: () => open,
    canUseWorktree: () => git,
    branchPrefix: () => undefined,
    newChatName: () => 'code-2',
    saveHistory: async (name, history) => { saved.push([name, history.length]); },
    adoptWorktree: () => undefined,
    openChat: async name => { opened.push(name); },
  });
  return { host, saved, opened, close: () => { open = null; } };
}

describe('timeline host', () => {
  it('lists the open Code chat\'s turns and says when forking is not possible here', async () => {
    const view = await setup().host.view();
    expect(view.turns.map(turn => [turn.title, turn.files])).toEqual([['Create a', ['a.txt']], ['Change a', ['a.txt']]]);
    expect(view.forkProblem).toBeUndefined();
    expect((await setup({}, false).host.view()).forkProblem).toContain('Git repository');
    const closed = setup();
    closed.close();
    await expect(closed.host.view()).rejects.toThrow(/Code chats/);
  });
  it('gives a turn\'s changes with line counts', async () => {
    const { host } = setup();
    expect(await host.changes(0)).toEqual([{ path: 'a.txt', status: 'added', before: null, after: 'one\n', additions: 1, deletions: 0 }]);
    expect(await host.changes(1)).toEqual([{ path: 'a.txt', status: 'modified', before: 'one\n', after: 'one\ntwo\n', additions: 1, deletions: 0 }]);
    for (const bad of [-1, 2, 1.5, '0', null]) await expect(host.changes(bad)).rejects.toThrow(/does not exist/);
  });
  it('refuses a fork while working, without Git, for a bad turn, or when the files cannot be rebuilt', async () => {
    await expect(setup({ processing: true }).host.fork(0)).rejects.toThrow(/Wait/);
    await expect(setup({}, false).host.fork(0)).rejects.toThrow(/Git repository/);
    await expect(setup().host.fork(7)).rejects.toThrow(/does not exist/);
    const dropped = setup({ snapshots: [snapshots[1]!], snapshotsDropped: true, messages: [...messages, human('m3', 'More', T(20))] });
    // The oldest snapshot kept is from minute 11: what happened right after turn 0 may be gone, turn 1 is safe.
    const rows = (await dropped.host.view()).turns;
    expect(rows[0]!.forkProblem).toContain('too far back');
    expect(rows[1]!.forkProblem).toBeUndefined();
    const tooFar = setup({ snapshots: [{ id: '3', label: 'e', createdAt: T(21), files: { 'a.txt': 'x' } }], snapshotsDropped: true, messages: [...messages, human('m3', 'More', T(20))] });
    await expect(tooFar.host.fork(0)).rejects.toThrow(/too far back/);
    expect(tooFar.saved).toEqual([]);
    expect(tooFar.opened).toEqual([]);
  });
});
