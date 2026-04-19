import type { Question } from '@agentbuild/core/types/qa.js';

export interface PendingQA {
  id: string;
  questions: Question[];
}