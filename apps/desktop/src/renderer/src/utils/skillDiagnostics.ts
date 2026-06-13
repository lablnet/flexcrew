import type { SkillCheckStatus, SkillDiagnosticStatus } from '@flexcrew/core/types/skillDiagnostics.js';

export const skillStatusPresentation: Record<SkillDiagnosticStatus, { label: string; className: string }> = {
  ready: { label: 'Ready', className: 'bg-emerald-500/10 text-emerald-300' },
  partial: { label: 'Partly ready', className: 'bg-amber-500/10 text-amber-300' },
  blocked: { label: 'Blocked', className: 'bg-rose-500/10 text-rose-300' },
  'instructions-only': { label: 'Instructions only', className: 'bg-indigo-500/10 text-indigo-300' },
  'not-checked': { label: 'Not checked', className: 'bg-white/5 text-muted-foreground' },
};

export const checkStatusPresentation: Record<SkillCheckStatus, { label: string; className: string }> = {
  passed: { label: 'Passed', className: 'text-emerald-300' },
  missing: { label: 'Missing', className: 'text-rose-300' },
  blocked: { label: 'Blocked', className: 'text-amber-300' },
  'not-checked': { label: 'Not checked', className: 'text-muted-foreground' },
  error: { label: 'Check failed', className: 'text-rose-300' },
};

export function skillCheckTimestamp(checkedAt: string | null): string {
  return checkedAt ? `Last checked ${new Date(checkedAt).toLocaleString()}. Recheck after changing the VM or its packages.` : 'Guest dependencies have not been verified.';
}

export function skillAgentLabel(role: string): string {
  return `${role.charAt(0).toUpperCase()}${role.slice(1)} agent`;
}

export function supportedSkillAgentsLabel(roles?: string[]): string {
  return roles?.length ? roles.map(skillAgentLabel).join(', ') : 'All skill-enabled agents';
}
