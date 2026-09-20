import type { Question } from '@flexcrew/core/types/qa.js';

export interface PendingQA {
  id: string;
  questions: Question[];
  /** Raised by a Side Chat turn: shown in the Side Chat panel instead of the chat. */
  sideChat?: boolean;
  /** The Side Chat tab that asked; the prompt shows only while that tab is in front. */
  sideChatId?: string;
}