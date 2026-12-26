import { describe, expect, it } from 'vitest';
import { ANNOUNCEMENTS, announcementFor, type AnnouncedTurnState } from './turnAnnouncements.js';

const idle: AnnouncedTurnState = { chat: 'a', processing: false, approvalId: null, questionId: null };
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
  it('stays quiet when another chat is opened, even if that one just stopped working', () => {
    expect(announcementFor(working, { ...idle, chat: 'b' })).toBeNull();
  });
  it('stays quiet while nothing changes', () => {
    expect(announcementFor(idle, idle)).toBeNull();
    expect(announcementFor(idle, working)).toBeNull();
  });
});
