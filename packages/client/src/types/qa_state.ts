import { Question } from '@agentbuild/core/types/qa.js';

export interface QAState {
  questions: Question[];
  resolve: (answers: Record<string, string>) => void;
}