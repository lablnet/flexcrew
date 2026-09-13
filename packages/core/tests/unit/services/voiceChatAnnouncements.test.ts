import { crewChatSummary, pickShownApproval } from '../../../src/services/crew/index.js';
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



describe('pickShownApproval', () => {
  const a = (id: string, type: string, since: number, crewCanAnswer = true) => ({ id, type, since, crewCanAnswer });
  it('shows the oldest approval the Crew may answer and counts the rest', () => {
    const { shown, others } = pickShownApproval([a('late', 'shell', 30), a('old-sensitive', 'file_delete', 10, false), a('mid', 'file_write', 20)]);
    expect(shown?.id).toBe('mid');
    expect(others).toBe(2);
  });
  it('still shows the oldest when none can be answered from the Crew', () => {
    const { shown, others } = pickShownApproval([a('b', 'file_delete', 20, false), a('a', 'desktop_control', 10, false)]);
    expect(shown?.id).toBe('a');
    expect(shown?.crewCanAnswer).toBe(false);
    expect(others).toBe(1);
  });
  it('does not trust the flag alone: an unknown or sensitive type is never picked as answerable', () => {
    const { shown } = pickShownApproval([a('x', 'made_up_type', 1, true), a('y', 'shell', 2, true)]);
    expect(shown?.id).toBe('y');
  });
  it('is empty without approvals and breaks ties by arrival', () => {
    expect(pickShownApproval([])).toEqual({ shown: null, others: 0 });
    expect(pickShownApproval([a('first', 'shell', 5), a('second', 'shell', 5)]).shown?.id).toBe('first');
  });
});

describe('crewChatSummary', () => {
  it('summarises states and is null when nothing happens', () => {
    expect(crewChatSummary({ running: 0, waiting: 0, finished: 0 })).toBeNull();
    expect(crewChatSummary({ running: 2, waiting: 1, finished: 3 })).toBe('2 working · 1 needs you · 3 done');
    expect(crewChatSummary({ running: 0, waiting: 2, finished: 0 })).toBe('2 need you');
  });
});

import { moreApprovalsText } from '../../../src/services/crew/index.js';
describe('moreApprovalsText', () => {
  it('words the count and says nothing for none', () => {
    expect(moreApprovalsText(0)).toBeNull();
    expect(moreApprovalsText(1)).toBe('1 more request is waiting in the app.');
    expect(moreApprovalsText(3)).toBe('3 more requests are waiting in the app.');
  });
});
