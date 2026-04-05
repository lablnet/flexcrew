import { ApprovalType } from './core.js';

export interface PermissionRules {
  allow?: Partial<Record<ApprovalType, boolean | string[]>>;
  deny?: Partial<Record<ApprovalType, string[]>>;
}

export type PermissionDecision = 'allow' | 'deny' | 'ask';