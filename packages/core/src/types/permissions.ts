import { ApprovalType } from './core.js';

export interface PermissionRules {
  allow?: Partial<Record<ApprovalType, boolean | string[]>>;
  deny?: Partial<Record<ApprovalType, string[]>>;
  /**
   * Read-only command families the user chose to always allow (for example "git status", "ls").
   * A command is allowed by them only when the deterministic rules confirm, every time, that the
   * whole command only reads and each of its parts belongs to a listed family
   * (`services/agent/allowSuggestions.ts`).
   */
  allowReadOnly?: string[];
}

export type PermissionDecision = 'allow' | 'deny' | 'ask';