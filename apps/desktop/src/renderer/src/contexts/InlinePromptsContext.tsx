import { createContext, type ReactNode } from 'react';
import type { ApprovalChoice } from '@flexcrew/core/types/core.js';
import type { PendingApproval } from '../../../shared/types/approval.js';
import type { PendingQA } from '../../../shared/types/qa.js';
import type { PromptSurface } from '../lib/pendingPrompts.js';

/** The prompts to show inside a conversation, and the answers they send (see `usePendingPrompts`). */
export interface InlinePromptsApi {
  /** Set only while the approval is placed inline (`lib/pendingPrompts.ts`). */
  approval: PendingApproval | null;
  qa: PendingQA | null;
  approve: (choice: ApprovalChoice) => void;
  submitQA: (answers: Record<string, string>) => void;
  cancelQA: () => void;
  /** A conversation view is on screen; returns the call that says it left. */
  register: (surface: PromptSurface) => () => void;
}

export const InlinePromptsContext = createContext<InlinePromptsApi | null>(null);

export function InlinePromptsProvider({ value, children }: { value: InlinePromptsApi; children: ReactNode }) {
  return <InlinePromptsContext.Provider value={value}>{children}</InlinePromptsContext.Provider>;
}
