import type { SkillSource } from './skill.js';

export type SkillDiagnosticStatus = 'ready' | 'partial' | 'blocked' | 'instructions-only' | 'not-checked';
export type SkillCheckStatus = 'passed' | 'missing' | 'blocked' | 'not-checked' | 'error';

/** Display-safe metadata only. Never include skill bodies, source files or raw guest output. */
export interface SkillDiagnosticCheck {
  id: string;
  label: string;
  status: SkillCheckStatus;
  detail: string;
  nextStep?: string;
}

export interface SkillDiagnosticEntry {
  name: string;
  description: string;
  source?: SkillSource;
  status: SkillDiagnosticStatus;
}

export interface SkillDiagnosticReport extends SkillDiagnosticEntry {
  role: string;
  /** Declared discovery/script roles. Empty means all skill-enabled agents. */
  supportedAgents?: string[];
  canCheck: boolean;
  checkedAt: string | null;
  checks: SkillDiagnosticCheck[];
  scripts: Array<{
    path: string;
    status: SkillDiagnosticStatus;
    checks: SkillDiagnosticCheck[];
    networkApprovalRequired: boolean;
  }>;
}

export interface SkillDiagnosticCatalog {
  scope: string;
  role: string;
  skills: SkillDiagnosticEntry[];
}
