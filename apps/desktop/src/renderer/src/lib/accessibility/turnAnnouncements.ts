/** What the chat is doing, as far as a screen reader announcement cares. */
export interface AnnouncedTurnState {
  chat: string | null;
  processing: boolean;
  approvalId: string | null;
  questionId: string | null;
}

export const ANNOUNCEMENTS = {
  finished: 'FlexCrew finished replying.',
  approval: 'FlexCrew needs your approval.',
  question: 'FlexCrew has a question for you.',
} as const;

/**
 * The sentence to announce when the open chat's state changes, or null. Opening another chat
 * announces nothing, so switching chats never sounds like a reply arriving.
 */
export function announcementFor(previous: AnnouncedTurnState, next: AnnouncedTurnState): string | null {
  if (previous.chat !== next.chat) return null;
  if (next.approvalId && next.approvalId !== previous.approvalId) return ANNOUNCEMENTS.approval;
  if (next.questionId && next.questionId !== previous.questionId) return ANNOUNCEMENTS.question;
  if (previous.processing && !next.processing) return ANNOUNCEMENTS.finished;
  return null;
}
