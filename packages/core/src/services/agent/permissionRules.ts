import { minimatch } from 'minimatch';
import { ApprovalType } from '../../types/core.js';
import { PermissionDecision, PermissionRules } from '../../types/permissions.js';
import { getPermissionsPath as resolvePermissionsPath } from '../../paths/flexcrewPaths.js';
import { readJsonFile, writeJsonFile } from '../workspace/jsonFileStore.js';

const DEFAULT_RULES: PermissionRules = { allow: {}, deny: {} };

export function getPermissionsPath(projectRoot: string): string {
  return resolvePermissionsPath(projectRoot);
}

export function loadPermissionRules(projectRoot: string): PermissionRules {
  const filePath = getPermissionsPath(projectRoot);
  const parsed = readJsonFile<Partial<PermissionRules>>(filePath, DEFAULT_RULES);
  // The file can be edited by hand: only short strings are kept as read-only families.
  const families = Array.isArray(parsed.allowReadOnly) ? parsed.allowReadOnly.filter((family): family is string => typeof family === 'string' && family.length > 0 && family.length <= 60).slice(0, 200) : [];
  return {
    allow: parsed.allow || {},
    deny: parsed.deny || {},
    ...(families.length > 0 ? { allowReadOnly: families } : {}),
  };
}

export function savePermissionRules(projectRoot: string, rules: PermissionRules): void {
  const filePath = getPermissionsPath(projectRoot);
  writeJsonFile(filePath, rules, { mode: 0o600 });
}

function matchesAnyPattern(value: string, patterns: string[], matchBase: boolean): boolean {
  const lower = value.toLowerCase();
  return patterns.some(p => {
    if (p.includes('*') || p.includes('?')) {
      return minimatch(lower, p.toLowerCase(), { matchBase, dot: matchBase });
    }
    return lower.includes(p.toLowerCase());
  });
}

export function evaluatePermission(
  type: ApprovalType,
  details: string,
  rules: PermissionRules,
  matchBase = false
): PermissionDecision {
  const denyPatterns = rules.deny?.[type];
  if (denyPatterns && matchesAnyPattern(details, denyPatterns, matchBase)) {
    return 'deny';
  }

  const allowRule = rules.allow?.[type];
  if (allowRule === true) return 'allow';
  if (Array.isArray(allowRule) && matchesAnyPattern(details, allowRule, matchBase)) {
    return 'allow';
  }

  return 'ask';
}

export function formatPermissionRules(rules: PermissionRules): string {
  const lines = ['[bold]Permission Rules[/bold] (~/.flexcrew/projects/<project>/permissions.json)\n'];

  const formatSection = (title: string, section?: Partial<Record<ApprovalType, boolean | string[]>>) => {
    if (!section || Object.keys(section).length === 0) return;
    lines.push(`[cyan]${title}:[/cyan]`);
    for (const [key, val] of Object.entries(section)) {
      if (val === true) {
        lines.push(`  ${key}: always`);
      } else if (Array.isArray(val)) {
        lines.push(`  ${key}: ${val.join(', ')}`);
      }
    }
    lines.push('');
  };

  formatSection('allow', rules.allow);
  formatSection('deny', rules.deny);

  if (lines.length === 1) {
    lines.push('[dim]No rules configured. All actions prompt for approval.[/dim]');
    lines.push('');
    lines.push('Example permissions.json:');
    lines.push('{');
    lines.push('  "allow": { "shell": ["npm test", "pnpm build"], "file_edit": true },');
    lines.push('  "deny": { "shell": ["rm -rf *"] }');
    lines.push('}');
  }

  return lines.join('\n');
}
