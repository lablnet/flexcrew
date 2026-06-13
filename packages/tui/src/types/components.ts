import { ApprovalChoice } from '@flexcrew/core/types/core.js';
import { Question } from '@flexcrew/core/types/qa.js';

export interface QAPaneProps {
  questions: Question[];
  onSubmit: (answers: Record<string, string>) => void;
}

export interface ApprovalPromptProps {
  command: string;
  type?: string;
  allowAlways?: boolean;
  onConfirm: (choice: ApprovalChoice) => void;
}

export interface StatusBarProps {
  workspaceRoot: string;
  modelName: string;
  tokenUsage: [number, number, number];
}

export interface HistoryPaneProps {
  blocks: string[];
}

export interface InputBufferProps {
  onSubmit: (text: string) => void;
  onShortcut: (shortcut: string) => void;
  onInterrupt?: () => void;
  history: string[];
  isDisabled?: boolean;
}

export interface PlanReviewPaneProps {
  planText: string;
  onApprove: () => void;
  onComment: (comment: string) => void;
  onQuit: () => void;
}