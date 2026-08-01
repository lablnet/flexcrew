import { describe, expect, it } from 'vitest';
import { RUN_FLEXCREW_TASK_TOOL } from '../../../src/prompts/tools/voice/index.js';
import {
  announcementText,
  announcementsBetween,
  liveAnnouncementPrompt,
  newSessionRefusal,
  newSessionStarted,
  type ActivityLike,
} from '../../../src/services/voice/index.js';
import { preferencesSchema } from '../../../src/services/settings/preferences.js';

const none: ActivityLike = { running: [], finished: [], waiting: [] };
const title = (name: string) => ({ a: 'Fix login', b: 'Write docs', c: 'Refactor' }[name] ?? name);

describe('announcementsBetween', () => {
  it('reports a chat that finished and one that started waiting, once', () => {
    const next: ActivityLike = { running: [], finished: ['a'], waiting: [{ sessionName: 'b', kind: 'approval', summary: 'Run npm test' }] };
    const events = announcementsBetween(none, next, 'main');
    expect(events).toEqual([
      { kind: 'finished', sessionName: 'a' },
      { kind: 'approval', sessionName: 'b', summary: 'Run npm test' },
    ]);
    expect(announcementsBetween(next, next, 'main')).toEqual([]);
  });
  it('ignores the chat the call is in', () => {
    const next: ActivityLike = { running: [], finished: ['main'], waiting: [{ sessionName: 'main', kind: 'question', summary: 'x' }] };
    expect(announcementsBetween(none, next, 'main')).toEqual([]);
  });
  it('announces a changed request of an already waiting chat', () => {
    const before: ActivityLike = { ...none, waiting: [{ sessionName: 'b', kind: 'approval', summary: 'one' }] };
    const after: ActivityLike = { ...none, waiting: [{ sessionName: 'b', kind: 'approval', summary: 'one' }, { sessionName: 'b', kind: 'approval', summary: 'two' }] };
    expect(announcementsBetween(before, after, 'main')).toHaveLength(1);
  });
});

describe('announcementText', () => {
  it('is null for nothing and short for a few', () => {
    expect(announcementText([], title)).toBeNull();
    expect(announcementText([{ kind: 'finished', sessionName: 'a' }], title)).toBe('"Fix login" finished.');
    expect(announcementText([{ kind: 'approval', sessionName: 'b', summary: 'Run npm test' }], title)).toBe('"Write docs" needs your approval: Run npm test.');
  });
  it('folds a long list into a count and bounds long titles', () => {
    const many = ['a', 'b', 'c', 'd', 'e'].map(sessionName => ({ kind: 'finished' as const, sessionName }));
    expect(announcementText(many, title)).toMatch(/2 more updates are waiting/);
    expect(announcementText([{ kind: 'finished', sessionName: 'z' }], () => 'x'.repeat(200))!.length).toBeLessThan(90);
  });
  it('marks a live notice as not from the user', () => {
    expect(liveAnnouncementPrompt('"A" finished.')).toMatch(/did not say this/);
  });
});

describe('newSessionRefusal', () => {
  const ok = { mode: 'build', remote: false, atCap: false };
  it('allows Code, Cowork and Chat', () => {
    for (const mode of ['build', 'cowork', 'chat']) expect(newSessionRefusal({ ...ok, mode })).toBeNull();
  });
  it('says why not, in words the model can relay', () => {
    expect(newSessionRefusal({ ...ok, mode: undefined })).toMatch(/not ready/);
    expect(newSessionRefusal({ ...ok, mode: 'finance' })).toMatch(/Code, Cowork or Chat/);
    expect(newSessionRefusal({ ...ok, remote: true })).toMatch(/another machine/);
    expect(newSessionRefusal({ ...ok, atCap: true })).toMatch(/Too many/);
    expect(newSessionStarted('chat-1')).toMatch(/chat-1/);
  });
});

describe('run_flexcrew_task', () => {
  it('offers new_session to both live providers and the preference defaults on', () => {
    expect(RUN_FLEXCREW_TASK_TOOL.newSessionDescription).toMatch(/NEW chat/);
    expect(preferencesSchema.parse({}).voiceAnnounceChats).toBe(true);
  });
});
