import { AgentConfig, ApprovalChoice } from '@agentbuild/core/types/core.js';
import { Question } from '@agentbuild/core/types/qa.js';

export interface ThemeColors {
  primary: string;
  secondary: string;
  accent: string;
  error: string;
  success: string;
  warning: string;
}

export interface AppProps {
  config: AgentConfig;
}

export interface QAPaneProps {
  questions: Question[];
  onSubmit: (answers: Record<string, string>) => void;
}

export interface ApprovalPromptProps {
  command: string;
  type?: string;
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