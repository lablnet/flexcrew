import { describe, expect, it } from 'vitest';
import { ANNOUNCEMENTS, announcementFor, type AnnouncedTurnState } from './turnAnnouncements.js';

const idle: AnnouncedTurnState = { chat: 'a', processing: false, replies: 1, approvalId: null, questionId: null };
const working = { ...idle, processing: true };

describe('announcementFor', () => {
  it('announces a reply that finished in the open chat', () => {
    expect(announcementFor(working, idle)).toBe(ANNOUNCEMENTS.finished);
  });
  it('announces a new approval or question, but not the same one again', () => {
    expect(announcementFor(working, { ...working, approvalId: 'x' })).toBe(ANNOUNCEMENTS.approval);
    expect(announcementFor({ ...working, approvalId: 'x' }, { ...working, approvalId: 'x' })).toBeNull();
    expect(announcementFor(working, { ...working, questionId: 'q' })).toBe(ANNOUNCEMENTS.question);
  });
  it('announces a reply that came so fast the chat was never seen working', () => {
    expect(announcementFor(idle, { ...idle, replies: 2 })).toBe(ANNOUNCEMENTS.finished);
    // Not while the turn is still going.
    expect(announcementFor(idle, { ...working, replies: 2 })).toBeNull();
  });
  it('stays quiet when another chat is opened, even if that one just stopped working', () => {
    expect(announcementFor(working, { ...idle, chat: 'b' })).toBeNull();
    expect(announcementFor(idle, { ...idle, chat: 'b', replies: 9 })).toBeNull();
  });
  it('stays quiet while nothing changes', () => {
    expect(announcementFor(idle, idle)).toBeNull();
    expect(announcementFor(idle, working)).toBeNull();
  });
});
