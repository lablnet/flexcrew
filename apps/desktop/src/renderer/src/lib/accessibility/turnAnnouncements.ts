/** What the chat is doing, as far as a screen reader announcement cares. */
export interface AnnouncedTurnState {
  chat: string | null;
  processing: boolean;
  /** How many replies the open chat has; a new one is how a turn too fast to be seen working still ends. */
  replies: number;
  approvalId: string | null;
  questionId: string | null;
}

/** The replies in a chat, for `AnnouncedTurnState.replies`. */
export function replyCount(messages: ReadonlyArray<{ role: string }> | undefined): number {
  return messages?.filter(message => message.role === 'assistant').length ?? 0;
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
  // A quick turn can start and end between two looks, so a new reply also counts as finished.
  if (!next.processing && (previous.processing || next.replies > previous.replies)) return ANNOUNCEMENTS.finished;
  return null;
}
