import { describe, expect, it } from 'vitest';
import { nestedSessionView, type NestedSessionFacts } from './nestedSession.js';

const card = { sessionName: 'code-2', title: 'Fix login' };
const facts = (extra: Partial<NestedSessionFacts> = {}): NestedSessionFacts => ({
  exists: true, openChat: 'code-1', activity: { running: [], finished: [], waiting: [] }, savedTitle: '', ...extra,
});

describe('nestedSessionView', () => {
  it('shows what the chat is doing', () => {
    expect(nestedSessionView(card, facts({ activity: { running: ['code-2'], finished: [], waiting: [] } }))).toMatchObject({ state: 'working', status: 'Working', canOpen: true });
    expect(nestedSessionView(card, facts({ activity: { running: [], finished: ['code-2'], waiting: [] } }))).toMatchObject({ state: 'finished', canOpen: true });
    expect(nestedSessionView(card, facts())).toMatchObject({ state: 'idle', canOpen: true });
  });
  it('waiting for the user wins over working', () => {
    const activity = { running: ['code-2'], finished: [], waiting: [{ sessionName: 'code-2', kind: 'approval' as const, summary: 'Shell command' }] };
    expect(nestedSessionView(card, facts({ activity }))).toMatchObject({ state: 'waiting', status: 'Needs you' });
  });
  it('uses the chat\'s current title when it has one', () => {
    expect(nestedSessionView(card, facts()).title).toBe('Fix login');
    expect(nestedSessionView(card, facts({ savedTitle: 'Login fix, renamed' })).title).toBe('Login fix, renamed');
  });
  it('cannot open a chat that does not exist, or the one already open', () => {
    expect(nestedSessionView(card, facts({ exists: false }))).toMatchObject({ state: 'gone', canOpen: false });
    expect(nestedSessionView(card, facts({ openChat: 'code-2' }))).toMatchObject({ state: 'open', canOpen: false });
    // A name a model made up while some other chat happens to be listed as running under it is still not openable.
    expect(nestedSessionView(card, facts({ exists: false, activity: { running: ['code-2'], finished: [], waiting: [] } })).canOpen).toBe(false);
  });
});
