import { describe, expect, it } from 'vitest';
import { BESIDE_IDLE, MAX_BESIDE_QUEUE, besideMessages, canSendBeside, enqueueBeside, isBesideCommand, nextBesideMessage, reduceBeside, type BesideChatState } from './besideChat.js';

const chatState = (extra: Record<string, unknown> = {}) => ({ sessionName: 'code-b', processing: false, messages: [{ id: 'm1', role: 'user', kind: 'text', content: 'hi', timestamp: 't' }], ...extra }) as never;
const run = (events: Array<[string, unknown]>, start: BesideChatState = BESIDE_IDLE) => events.reduce((current, [channel, payload]) => reduceBeside(current, channel, payload), start);

describe('chat beside the open one: events', () => {
  it('follows a turn from start to end', () => {
    let current = run([['agent:state', chatState()], ['agent:turn-start', {}], ['agent:processing', { processing: true, status: 'thinking...' }]]);
    expect(current).toMatchObject({ processing: true, status: 'thinking...', error: null });
    current = run([['agent:stream-token', { full: 'Hel' }], ['agent:stream-token', { full: 'Hello' }], ['agent:append-message', { id: 'a', role: 'assistant', kind: 'text', content: 'x', timestamp: 't' }]], current);
    expect(current.streamText).toBe('Hello');
    expect(current.live).toHaveLength(1);
    current = run([['agent:processing', { processing: false }], ['agent:turn-end', {}]], current);
    expect(current).toMatchObject({ processing: false, streamText: '', live: [], approval: null, qa: null });
  });

  it('keeps an approval or a question until the turn moves on', () => {
    const waiting = run([['agent:approval-needed', { id: 'a1', type: 'shell', details: 'ls' }], ['agent:qa-needed', { id: 'q1', questions: [] }]]);
    expect(waiting.approval?.id).toBe('a1');
    expect(waiting.qa?.id).toBe('q1');
    expect(run([['agent:turn-end', {}]], waiting)).toMatchObject({ approval: null, qa: null });
  });

  it('takes the saved state and drops live messages once the turn is saved', () => {
    const live = run([['agent:state', chatState({ processing: true })], ['agent:append-message', { id: 'a', role: 'assistant', kind: 'text', content: 'x', timestamp: 't' }]]);
    expect(live.live).toHaveLength(1);
    expect(besideMessages(live)).toHaveLength(2);
    const saved = run([['agent:state', chatState({ processing: false })]], live);
    expect(saved.live).toEqual([]);
    expect(besideMessages(saved)).toHaveLength(1);
  });

  it('records errors and ignores events it does not know', () => {
    expect(run([['agent:error', { message: 'boom' }]]).error).toBe('boom');
    expect(reduceBeside(BESIDE_IDLE, 'agent:something-else', {})).toBe(BESIDE_IDLE);
  });
});

describe('chat beside the open one: sending', () => {
  it('needs a known, idle chat that is not waiting for an answer, and some text', () => {
    const idle = run([['agent:state', chatState()]]);
    expect(canSendBeside(idle, 'go')).toBe(true);
    expect(canSendBeside(idle, '   ')).toBe(false);
    expect(canSendBeside(BESIDE_IDLE, 'go')).toBe(false);
    expect(canSendBeside({ ...idle, processing: true }, 'go')).toBe(false);
    expect(canSendBeside(run([['agent:approval-needed', { id: 'a', type: 'shell', details: '' }]], idle), 'go')).toBe(false);
  });
});

describe('chat beside the open one: waiting messages', () => {
  const idle = { ...BESIDE_IDLE, state: { sessionName: 'c' } as never };
  it('queues in order up to the cap and ignores empty text', () => {
    expect(enqueueBeside([], '  ')).toBeNull();
    expect(enqueueBeside([{ text: 'a', attachments: [] }], 'b')).toEqual([{ text: 'a', attachments: [] }, { text: 'b', attachments: [] }]);
    expect(enqueueBeside(Array(MAX_BESIDE_QUEUE).fill({ text: 'x', attachments: [] }), 'y')).toBeNull();
    // Files alone make a message.
    expect(enqueueBeside([], '', ['file'])).toEqual([{ text: '', attachments: ['file'] }]);
  });
  it('sends the next one only when the chat is idle, not held, and needs nothing from the user', () => {
    const a = { text: 'a', attachments: [] };
    expect(nextBesideMessage([a, { text: 'b', attachments: [] }], idle, false)).toBe(a);
    expect(nextBesideMessage([], idle, false)).toBeNull();
    expect(nextBesideMessage([a], idle, true)).toBeNull();
    expect(nextBesideMessage([a], { ...idle, processing: true }, false)).toBeNull();
    expect(nextBesideMessage([a], BESIDE_IDLE, false)).toBeNull();
    expect(nextBesideMessage([a], { ...idle, approval: { id: 'a', type: 'shell', details: '' } as never }, false)).toBeNull();
  });
  it('knows a slash command, which cannot wait', () => {
    expect(isBesideCommand('  /context')).toBe(true);
    expect(isBesideCommand('hello /x')).toBe(false);
  });
});

