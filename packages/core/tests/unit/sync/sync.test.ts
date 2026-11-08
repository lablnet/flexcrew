import { describe, expect, it } from 'vitest';
import { syncPolicy, showsSyncSwitch } from '../../../src/services/sync/syncPolicy.js';
import { planUpload, SYNCED_FLAG, MAX_BATCH } from '../../../src/services/sync/planUpload.js';
import { applyDownload } from '../../../src/services/sync/applyDownload.js';
import { cloudMessageId, isUuid } from '../../../src/services/sync/syncIds.js';
import type { SerializedMessage } from '../../../src/types/session.js';

const msg = (type: string, content: unknown, id: string, extra: Partial<SerializedMessage> = {}): SerializedMessage =>
  ({ type, content, additional_kwargs: { flexcrew_message_id: id }, ...extra });

describe('syncPolicy', () => {
  it('keeps everything on the device when signed out', () => {
    for (const mode of ['chat', 'build', 'cowork', 'design'] as const) expect(syncPolicy({ mode, signedIn: false })).toBe('unavailable');
  });
  it('makes plain Chat cloud and every other mode device-only by default', () => {
    expect(syncPolicy({ mode: 'chat', signedIn: true })).toBe('cloud');
    for (const mode of ['build', 'cowork', 'design', 'diagram'] as const) expect(syncPolicy({ mode, signedIn: true })).toBe('device');
  });
  it('honours the user\'s choice in either direction', () => {
    expect(syncPolicy({ mode: 'build', signedIn: true, choice: 'cloud' })).toBe('cloud');
    expect(syncPolicy({ mode: 'chat', signedIn: true, choice: 'device' })).toBe('device');
  });
  it('never offers sync for finance, datahub, private or remote chats, even with a choice', () => {
    expect(syncPolicy({ mode: 'finance', signedIn: true, choice: 'cloud' })).toBe('unavailable');
    expect(syncPolicy({ mode: 'datahub', signedIn: true, choice: 'cloud' })).toBe('unavailable');
    expect(syncPolicy({ mode: 'build', signedIn: true, choice: 'cloud', isPrivate: true })).toBe('unavailable');
    expect(syncPolicy({ mode: 'build', signedIn: true, choice: 'cloud', isRemote: true })).toBe('unavailable');
    expect(showsSyncSwitch({ mode: 'build', signedIn: true })).toBe(true);
    expect(showsSyncSwitch({ mode: 'finance', signedIn: true })).toBe(false);
  });
});

describe('planUpload', () => {
  const history = [
    msg('human', 'hello', 'a1'),
    msg('ai', '', 'a2', { tool_calls: [{ name: 'read_file' }] }),
    msg('tool', 'file contents /Users/me/secret.txt', 'a3'),
    msg('ai', [{ type: 'text', text: 'hi ' }, { type: 'image_url', image_url: 'x' }, { type: 'text', text: 'there' }], 'a4'),
    msg('system', 'note', 'a5'),
  ];
  it('sends only the words, chained, with stable uuids', () => {
    const plan = planUpload('chat-1', history, null);
    if (plan.status !== 'ok') throw new Error('expected ok');
    const sent = plan.batches.flatMap((b) => b.messages);
    expect(sent.map((m) => [m.role, m.content])).toEqual([['user', 'hello'], ['assistant', 'hi there']]);
    expect(sent.every((m) => isUuid(m.clientId))).toBe(true);
    expect(sent[1]!.parentClientId).toBe(sent[0]!.clientId);
    expect(plan.batches[0]!.afterClientId).toBeNull();
    expect(planUpload('chat-1', history, null)).toEqual(plan);
  });
  it('masks secrets', () => {
    const plan = planUpload('c', [msg('human', 'my password=hunter2 ok', 'x')], null);
    expect(plan.status === 'ok' && JSON.stringify(plan)).not.toContain('hunter2');
  });
  it('continues after the server tail and says nothing when there is nothing new', () => {
    const first = planUpload('c', history, null);
    if (first.status !== 'ok') throw new Error();
    const again = planUpload('c', history, first.tailClientId);
    expect(again).toEqual({ status: 'ok', batches: [], tailClientId: first.tailClientId });
    const grown = planUpload('c', [...history, msg('human', 'more', 'a6')], first.tailClientId);
    if (grown.status !== 'ok') throw new Error();
    expect(grown.batches[0]!.afterClientId).toBe(first.tailClientId);
    expect(grown.batches[0]!.messages.map((m) => m.content)).toEqual(['more']);
  });
  it('asks for a resync when the server tail is no longer in the local history', () => {
    expect(planUpload('c', history, cloudMessageId('c', 'gone'))).toEqual({ status: 'resync', reason: 'tail-missing' });
  });
  it('splits long histories into batches that each continue from the last', () => {
    const many = Array.from({ length: MAX_BATCH + 5 }, (_, i) => msg('human', `m${i}`, `id${i}`));
    const plan = planUpload('c', many, null);
    if (plan.status !== 'ok') throw new Error();
    expect(plan.batches.map((b) => b.messages.length)).toEqual([MAX_BATCH, 5]);
    expect(plan.batches[1]!.afterClientId).toBe(plan.batches[0]!.messages.at(-1)!.clientId);
  });
  it('never sends back a message that came from the cloud', () => {
    const down = { type: 'ai', content: 'from web', additional_kwargs: { flexcrew_message_id: 'x', [SYNCED_FLAG]: true } };
    const plan = planUpload('c', [msg('human', 'q', 'q1'), down, msg('human', 'next', 'q2')], null);
    if (plan.status !== 'ok') throw new Error();
    expect(plan.batches[0]!.messages.map((m) => m.content)).toEqual(['q', 'next']);
  });
});

describe('applyDownload', () => {
  const remote = [
    { seq: 2, id: 'bbbbbbbb-0000-4000-8000-000000000002', clientId: null, role: 'assistant', content: 'web answer', createdAt: '2026-12-05T10:00:00Z' },
    { seq: 1, id: 'aaaaaaaa-0000-4000-8000-000000000001', clientId: null, role: 'user', content: 'web question', createdAt: '2026-12-05T09:00:00Z' },
    { seq: 3, id: 'cccccccc-0000-4000-8000-000000000003', clientId: null, role: 'tool', content: 'step', createdAt: '2026-12-05T10:01:00Z' },
  ];
  it('appends only user/assistant words in order, flagged as synced, and advances the cursor', () => {
    const r = applyDownload('c', [], remote, 0);
    expect(r.append.map((m) => [m.type, m.content])).toEqual([['human', 'web question'], ['ai', 'web answer']]);
    expect(r.append.every((m) => m.additional_kwargs?.[SYNCED_FLAG] === true)).toBe(true);
    expect(r.cursor).toBe(3);
  });
  it('skips messages this device already has, so a download is idempotent', () => {
    const first = applyDownload('c', [], remote, 0);
    expect(applyDownload('c', first.append, remote, 0).append).toEqual([]);
    const own = msg('human', 'mine', 'local-1');
    const echoed = [{ seq: 5, id: 'dddddddd-0000-4000-8000-000000000005', clientId: cloudMessageId('c', 'local-1'), role: 'user', content: 'mine', createdAt: '2026-12-05T11:00:00Z' }];
    expect(applyDownload('c', [own], echoed, 4).append).toEqual([]);
  });
  it('round-trips: downloaded messages are not uploaded again', () => {
    const down = applyDownload('c', [], remote, 0).append;
    const plan = planUpload('c', down, null);
    expect(plan).toEqual({ status: 'ok', batches: [], tailClientId: null });
  });
});
