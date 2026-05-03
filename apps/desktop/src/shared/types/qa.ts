import type { Question } from '@flexcrew/core/types/qa.js';

export interface PendingQA {
  id: string;
  questions: Question[];
}