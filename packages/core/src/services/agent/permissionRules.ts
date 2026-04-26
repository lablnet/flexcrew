import * as fs from 'fs';
import * as path from 'path';
import { minimatch } from 'minimatch';
import { ApprovalType } from '../../types/core.js';
import { PermissionDecision, PermissionRules } from '../../types/permissions.js';
import { getPermissionsPath as resolvePermissionsPath } from '../../paths/agentbuildPaths.js';

const DEFAULT_RULES: PermissionRules = { allow: {}, deny: {} };

export function getPermissionsPath(projectRoot: string): string {
  return resolvePermissionsPath(projectRoot);
}

export function loadPermissionRules(projectRoot: string): PermissionRules {
  const filePath = getPermissionsPath(projectRoot);
  if (!fs.existsSync(filePath)) return { ...DEFAULT_RULES };

  try {
    const parsed = JSON.parse(fs.readFileSync(filePath, { encoding: 'utf-8' }));
    return {
      allow: parsed.allow || {},
      deny: parsed.deny || {},
    };
  } catch {
    return { ...DEFAULT_RULES };
  }
}

export function savePermissionRules(projectRoot: string, rules: PermissionRules): void {
  const filePath = getPermissionsPath(projectRoot);
  const dir = path.dirname(filePath);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(filePath, JSON.stringify(rules, null, 2), { encoding: 'utf-8' });
}

function matchesAnyPattern(value: string, patterns: string[]): boolean {
  const lower = value.toLowerCase();
  return patterns.some(p => {
    if (p.includes('*') || p.includes('?')) {
      return minimatch(lower, p.toLowerCase());
    }
    return lower.includes(p.toLowerCase());
  });
}

export function evaluatePermission(
  type: ApprovalType,
  details: string,
  rules: PermissionRules
): PermissionDecision {
  const denyPatterns = rules.deny?.[type];
  if (denyPatterns && matchesAnyPattern(details, denyPatterns)) {
    return 'deny';
  }

  const allowRule = rules.allow?.[type];
  if (allowRule === true) return 'allow';
  if (Array.isArray(allowRule) && matchesAnyPattern(details, allowRule)) {
    return 'allow';
  }

  return 'ask';
}

export function formatPermissionRules(rules: PermissionRules): string {
  const lines = ['[bold]Permission Rules[/bold] (~/.agentbuild/projects/<project>/permissions.json)\n'];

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