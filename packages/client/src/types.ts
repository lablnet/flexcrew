import { Question } from '@agentbuild/core/types/qa.js';

export interface PendingApproval {
  type: string;
  details: string;
  resolve: (res: [boolean, string, boolean]) => void;
}

export interface PlanState {
  text: string;
  onApprove: () => void;
  onComment: (comment: string) => void;
  onQuit: () => void;
}

export interface QAState {
  questions: Question[];
  resolve: (answers: Record<string, string>) => void;
}