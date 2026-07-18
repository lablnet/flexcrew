import { describe, expect, it } from 'vitest';
import { CHAT_VIEW_POLL_MS, chatToShow, chatViewPollMs, chatViewStatus } from './chatView.js';

const chats = [{ name: 'a', title: 'A', working: false }, { name: 'b', title: 'B', working: true }];

describe('chat view rules', () => {
  it('polls a working chat faster than an idle one', () => {
    expect(chatViewPollMs(true)).toBe(CHAT_VIEW_POLL_MS.working);
    expect(chatViewPollMs(false)).toBe(CHAT_VIEW_POLL_MS.idle);
    expect(CHAT_VIEW_POLL_MS.working).toBeLessThan(CHAT_VIEW_POLL_MS.idle);
  });
  it('shows the remembered chat only while it is still offered', () => {
    expect(chatToShow(chats, 'b')).toBe('b');
    expect(chatToShow(chats, 'gone')).toBeNull();
    expect(chatToShow(chats, null)).toBeNull();
  });
  it('says what the user is looking at', () => {
    expect(chatViewStatus(null, false, null)).toMatch(/Choose/);
    expect(chatViewStatus(null, true, null)).toBe('Loading…');
    expect(chatViewStatus(null, false, 'Not available')).toBe('Not available');
    expect(chatViewStatus({ ...chats[1]!, messages: [] }, false, null)).toMatch(/Working/);
    expect(chatViewStatus({ ...chats[0]!, messages: [] }, false, null)).toBe('No messages yet.');
    expect(chatViewStatus({ ...chats[0]!, messages: [{ role: 'user', text: 'hi' }] }, false, null)).toMatch(/Read only/);
  });
});
