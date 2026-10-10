/**
 * "Always allow" suggestions for read-only commands. In Ask mode a command that only reads
 * (`git status`, `ls`, `grep …`) asks every time. After the user has allowed the same family of
 * such a command a few times, the approval offers to always allow that family.
 *
 * The rule that is saved names families, not command text, and never works by pattern matching:
 * every later command is cleared again by the deterministic read-only rules of Auto mode
 * (`autoClassifier.ts`) and each of its parts must belong to a saved family. A family can
 * therefore never allow a command that writes, chains something else, or is on the always-ask
 * list, and a rule is only ever written by the user's click.
 */
import type { PermissionRules } from '../../types/permissions.js';
import { readOnlyParts } from './autoClassifier.js';
import { loadPermissionRules, savePermissionRules } from './permissionRules.js';

/** Approvals of a family before the approval offers to always allow it. */
export const ALLOW_SUGGESTION_AFTER = 3;

/** Programs whose first argument names what they do; their family is the program plus that word. */
const PROGRAMS_WITH_SUBCOMMANDS: ReadonlySet<string> = new Set(['git']);

/** Families remembered per project while the app runs; the least recently allowed is dropped beyond this. */
const MAX_COUNTED_FAMILIES = 200;

/**
 * The families of a read-only command (one per part of a pipeline or chain), without duplicates,
 * or null when the command is not one the read-only rules clear.
 *
 * @param command The shell command
 */
export function readOnlyFamilies(command: string): string[] | null {
  const parts = readOnlyParts(command);
  if (!parts) return null;
  const families = parts.map(([program, sub]) => (PROGRAMS_WITH_SUBCOMMANDS.has(program) && sub ? `${program} ${sub}` : program));
  return [...new Set(families)];
}

/** Whether saved read-only families allow this command: it only reads, and every part of it is a saved family. */
export function allowedByReadOnlyFamilies(command: string, rules: Pick<PermissionRules, 'allowReadOnly'>): boolean {
  const saved = rules.allowReadOnly;
  if (!saved || saved.length === 0) return false;
  const families = readOnlyFamilies(command);
  return !!families && families.every((family) => saved.includes(family));
}

export interface AllowSuggestion {
  /** The families that would be allowed from now on. */
  families: string[];
  /** The button's text. */
  label: string;
}

/** How often the user allowed each read-only family, per project. Memory only: a restart starts counting again. */
export class ApprovalHistory {
  private readonly counts = new Map<string, Map<string, number>>();

  /** The user allowed this command once. Commands that are not read-only are not counted. */
  record(projectRoot: string, command: string): void {
    const families = readOnlyFamilies(command);
    if (!families) return;
    const ofProject = this.counts.get(projectRoot) ?? new Map<string, number>();
    for (const family of families) {
      const count = (ofProject.get(family) ?? 0) + 1;
      // Re-inserting keeps the map ordered by last use.
      ofProject.delete(family);
      ofProject.set(family, count);
    }
    for (const oldest of [...ofProject.keys()].slice(0, Math.max(0, ofProject.size - MAX_COUNTED_FAMILIES))) ofProject.delete(oldest);
    this.counts.set(projectRoot, ofProject);
  }

  /**
   * What to offer for a command that is asking now, or null: it must be read-only, every family of
   * it must have been allowed often enough, and at least one must not be saved yet.
   *
   * @param projectRoot The chat's project
   * @param command The command waiting for approval
   * @param rules The project's saved rules
   */
  suggestion(projectRoot: string, command: string, rules: Pick<PermissionRules, 'allowReadOnly'>): AllowSuggestion | null {
    const families = readOnlyFamilies(command);
    if (!families) return null;
    const ofProject = this.counts.get(projectRoot);
    const saved = rules.allowReadOnly ?? [];
    const fresh = families.filter((family) => !saved.includes(family));
    if (fresh.length === 0 || !fresh.every((family) => (ofProject?.get(family) ?? 0) >= ALLOW_SUGGESTION_AFTER)) return null;
    return { families: fresh, label: `Always allow ${fresh.map((family) => `“${family}”`).join(' and ')} (read only)` };
  }

  forgetProject(projectRoot: string): void {
    this.counts.delete(projectRoot);
  }
}

/** The one history of the app: approvals are counted per project, across its chats. */
export const approvalHistory = new ApprovalHistory();

/**
 * Save read-only families to the project's rules. Only families of a command the read-only rules
 * clear can be saved: the caller passes the command, never a list of its own.
 *
 * @param projectRoot The chat's project
 * @param command The command the user was asked about
 * @returns The families that are now allowed, or null when the command is not read-only
 */
export function saveReadOnlyFamilies(projectRoot: string, command: string): string[] | null {
  const families = readOnlyFamilies(command);
  if (!families) return null;
  const rules = loadPermissionRules(projectRoot);
  const merged = [...new Set([...(rules.allowReadOnly ?? []), ...families])];
  savePermissionRules(projectRoot, { ...rules, allowReadOnly: merged });
  return families;
}
