/**
 * Saved routines: a task that finished can be saved under a name and run again later without
 * planning every step. Pure and free of Node imports; the host keeps routines in a private file
 * and the bar offers, lists and runs them.
 *
 * A routine never stores coordinates, key presses or text the model wrote. A step is one of:
 * - `press` or `focus` a control, named by its role and name in the app (resolved again on the
 *   screen at every run, and run only when exactly one enabled control matches);
 * - `type` one word of the user's own request into a search field (never the model's text);
 * - `open` an app by name;
 * - `plan`: anything else, where the planner takes over and finishes the task.
 * Every step of a replay still goes through the safety gate and the app permissions.
 */

import { looksLikeSecret } from '../../../utils/text/looksLikeSecret.js';
import { mentionsCredential } from '../../../utils/text/mentionsCredential.js';
import { plainLine } from '../../../utils/text/plainLine.js';
import { appOpenedBy } from '../desktop/openTargets.js';
import { elementDialog, elementName } from '../grammar/elements.js';
import type { PilotCommand, PilotElement } from '../grammar/types.js';
import { MUTATING_VERBS } from '../grammar/verbs.js';
import type { PilotMode } from '../modes.js';
import { PILOT_NAME } from '../product.js';

export const ROUTINE_LIMITS = {
  /** Most steps a routine keeps; each replays in its own turn. */
  steps: 10,
  routines: 32,
  nameChars: 80,
  requestChars: 512,
  appChars: 200,
  labelChars: 120,
  roleChars: 40,
  wordChars: 40,
} as const;

export type RoutineAction = 'press' | 'focus' | 'type' | 'open' | 'plan';

export interface RoutineStep {
  action: RoutineAction;
  /** The control's role (`AXButton`) for press, focus and type. */
  role?: string;
  /** The control's name in the app (untrusted app text) for press, focus and type; the app for open. */
  label?: string;
  /** For type: which word of the request (1-based) is typed. */
  word?: number;
}

export interface PilotRoutinePlan {
  /** The user's request the routine was recorded from; it is the task of every run. */
  request: string;
  /** The app the task worked in, or null for the whole screen. */
  app: string | null;
  steps: RoutineStep[];
}

export interface PilotRoutine {
  name: string;
  plan: PilotRoutinePlan;
  savedAt: number;
}

/** One line of text the user, an app or the model wrote, fit to keep: printable, bounded, no secret. */
function keepable(value: unknown, max: number): value is string {
  return typeof value === 'string' && value.trim().length > 0 && value.length <= max && plainLine(value, max) === value && !looksLikeSecret(value) && !mentionsCredential(value);
}

/** A search field the user's words may be typed into: never a password field, never in a dialog. */
export function isSearchField(element: Pick<PilotElement, 'role' | 'subrole' | 'title' | 'label' | 'dialog'> & Partial<PilotElement>): boolean {
  if (element.subrole === 'AXSecureTextField' || element.role === 'AXSecureTextField' || elementDialog(element as PilotElement)) return false;
  return element.role === 'AXSearchField' || /search/i.test(elementName(element as PilotElement));
}

/** Word `index` (1-based) of the request, when it is one plain word that may be typed; else null. */
export function requestWord(request: string, index: unknown): string | null {
  if (!Number.isSafeInteger(index)) return null;
  const words = request.split(/\s+/).filter(Boolean);
  const word = words[(index as number) - 1];
  if (!word || word.length > ROUTINE_LIMITS.wordChars || !/^\p{L}+$/u.test(word)) return null;
  return word;
}

/** A control a step may name: role and name known, in no dialog, not a password field. */
function namedControl(element: PilotElement | undefined): { role: string; label: string } | null {
  if (!element) return null;
  const role = element.role ?? '';
  const label = elementName(element);
  if (!keepable(role, ROUTINE_LIMITS.roleChars) || !keepable(label, ROUTINE_LIMITS.labelChars)) return null;
  if (elementDialog(element) || element.subrole === 'AXSecureTextField' || role === 'AXSecureTextField') return null;
  return { role, label };
}

/** The steps of one run, from the commands it dispatched; ineligible once anything cannot be kept. */
export class RoutineRecording {
  private readonly steps: RoutineStep[] = [];
  private eligible: boolean;

  constructor(private readonly request: string, private readonly app: string | null, mode: PilotMode) {
    // Only runs that act are recorded; a request about a credential is never kept.
    this.eligible = (mode === 'background' || mode === 'drive') && keepable(request.trim(), ROUTINE_LIMITS.requestChars) && (app === null || keepable(app, ROUTINE_LIMITS.appChars));
  }

  /** A command that was dispatched. */
  acknowledge(command: PilotCommand): void {
    if (!this.eligible || !MUTATING_VERBS.has(command.verb)) return;
    // After a planned step the planner finishes the task: nothing later is replayed.
    if (this.steps.at(-1)?.action === 'plan') return;
    if (this.steps.length >= ROUTINE_LIMITS.steps) {
      this.eligible = false;
      return;
    }
    const step = this.stepFor(command);
    if (step) this.steps.push(step);
    else this.eligible = false;
  }

  /** The routine to offer for saving once the run ended with `status`, or null. */
  candidate(status: string): PilotRoutinePlan | null {
    if (status !== 'done' || !this.eligible || !this.steps.some((s) => s.action !== 'plan')) return null;
    return { request: this.request.trim(), app: this.app, steps: this.steps.map((s) => ({ ...s })) };
  }

  /** The step a command becomes; null when the whole run cannot be kept (typing the model wrote). */
  private stepFor(command: PilotCommand): RoutineStep | null {
    switch (command.verb) {
      case 'el_press':
      case 'el_focus': {
        const control = namedControl(command.args.element);
        return control ? { action: command.verb === 'el_press' ? 'press' : 'focus', ...control } : { action: 'plan' };
      }
      case 'el_type': {
        // Only a word of the user's own request, typed into a search field.
        const control = namedControl(command.args.element);
        if (!control || !isSearchField(command.args.element)) return null;
        const words = this.request.split(/\s+/).filter(Boolean);
        const index = words.indexOf(command.args.text) + 1;
        return index > 0 && requestWord(this.request, index) ? { action: 'type', ...control, word: index } : null;
      }
      case 'type':
        return null;
      case 'open': {
        const app = appOpenedBy(command.args.text);
        return app && keepable(app, ROUTINE_LIMITS.appChars) ? { action: 'open', label: app } : { action: 'plan' };
      }
      default:
        return { action: 'plan' };
    }
  }
}

/** A step read back from disk, or null when it would not have been recorded. */
function parseStep(raw: unknown, request: string): RoutineStep | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const r = raw as Record<string, unknown>;
  switch (r.action) {
    case 'plan':
      return { action: 'plan' };
    case 'open':
      return keepable(r.label, ROUTINE_LIMITS.appChars) && appOpenedBy(r.label) === r.label ? { action: 'open', label: r.label } : null;
    case 'press':
    case 'focus':
    case 'type': {
      if (!keepable(r.role, ROUTINE_LIMITS.roleChars) || !keepable(r.label, ROUTINE_LIMITS.labelChars)) return null;
      if (r.role === 'AXSecureTextField') return null;
      if (r.action !== 'type') return { action: r.action, role: r.role, label: r.label };
      if (!isSearchField({ role: r.role, title: r.label }) || !requestWord(request, r.word)) return null;
      return { action: 'type', role: r.role, label: r.label, word: r.word as number };
    }
    default:
      return null;
  }
}

/** A plan read back from disk or the host's own candidate, checked again; null when any part fails. */
export function parseRoutinePlan(raw: unknown): PilotRoutinePlan | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const r = raw as Record<string, unknown>;
  if (!keepable(r.request, ROUTINE_LIMITS.requestChars)) return null;
  if (r.app !== null && !keepable(r.app, ROUTINE_LIMITS.appChars)) return null;
  if (!Array.isArray(r.steps) || r.steps.length < 1 || r.steps.length > ROUTINE_LIMITS.steps) return null;
  const steps: RoutineStep[] = [];
  for (const item of r.steps) {
    const step = parseStep(item, r.request);
    if (!step) return null;
    steps.push(step);
  }
  return { request: r.request, app: (r.app as string | null) ?? null, steps };
}

/** Names match ignoring case and spacing. */
export function routineKey(name: string): string {
  return name.trim().replace(/\s+/g, ' ').toLowerCase();
}

/** Why `name` cannot name a routine, or null. */
export function routineNameProblem(name: unknown): string | null {
  if (typeof name !== 'string' || !name.trim()) return 'give the routine a name';
  const clean = name.trim().replace(/\s+/g, ' ');
  if (clean.length > ROUTINE_LIMITS.nameChars) return `keep the name under ${ROUTINE_LIMITS.nameChars} characters`;
  if (plainLine(clean, ROUTINE_LIMITS.nameChars) !== clean) return 'use plain words for the name';
  if (looksLikeSecret(clean) || mentionsCredential(clean)) return 'that name looks like it is about a password or key';
  return null;
}

export type RoutinesChange = { ok: true; routines: PilotRoutine[] } | { ok: false; reason: string };

/** The list with `plan` saved as `name`; a routine of the same name is replaced. */
export function saveRoutine(routines: readonly PilotRoutine[], name: unknown, plan: PilotRoutinePlan, now: number): RoutinesChange {
  const problem = routineNameProblem(name);
  if (problem) return { ok: false, reason: problem };
  const checked = parseRoutinePlan(plan);
  if (!checked) return { ok: false, reason: 'that task cannot be saved as a routine' };
  const clean = (name as string).trim().replace(/\s+/g, ' ');
  const rest = routines.filter((r) => routineKey(r.name) !== routineKey(clean));
  if (rest.length >= ROUTINE_LIMITS.routines) return { ok: false, reason: `at most ${ROUTINE_LIMITS.routines} routines are kept; remove one first` };
  return { ok: true, routines: [{ name: clean, plan: checked, savedAt: now }, ...rest] };
}

/** The list without the routine called `name`. */
export function removeRoutine(routines: readonly PilotRoutine[], name: unknown): RoutinesChange {
  if (typeof name !== 'string') return { ok: false, reason: 'invalid routine' };
  const rest = routines.filter((r) => routineKey(r.name) !== routineKey(name));
  return rest.length === routines.length ? { ok: false, reason: 'that routine is gone' } : { ok: true, routines: rest };
}

/** The list with the routine called `name` renamed to `newName`; its steps are unchanged. */
export function renameRoutine(routines: readonly PilotRoutine[], name: unknown, newName: unknown): RoutinesChange {
  if (typeof name !== 'string') return { ok: false, reason: 'invalid routine' };
  const problem = routineNameProblem(newName);
  if (problem) return { ok: false, reason: problem };
  const routine = routines.find((r) => routineKey(r.name) === routineKey(name));
  if (!routine) return { ok: false, reason: 'that routine is gone' };
  const clean = (newName as string).trim().replace(/\s+/g, ' ');
  if (routines.some((r) => r !== routine && routineKey(r.name) === routineKey(clean))) return { ok: false, reason: 'another routine has that name' };
  return { ok: true, routines: routines.map((r) => (r === routine ? { ...r, name: clean } : r)) };
}

/** The routine a request asks to run (`run <name>`, a spoken final period allowed), or null. */
export function routineToRun(routines: readonly PilotRoutine[], task: string): PilotRoutine | null {
  const m = /^\s*run\s+(.+?)\s*$/i.exec(task);
  if (!m) return null;
  const name = routineKey(m[1]!);
  return routines.find((r) => routineKey(r.name) === name) ?? routines.find((r) => routineKey(r.name) === name.replace(/\.$/, '')) ?? null;
}

/** Routines read back from disk: anything that would not pass the rules above is dropped. */
export function parseRoutines(raw: unknown): PilotRoutine[] {
  if (!Array.isArray(raw)) return [];
  const out: PilotRoutine[] = [];
  for (const item of raw) {
    if (out.length >= ROUTINE_LIMITS.routines || typeof item !== 'object' || item === null) continue;
    const r = item as Record<string, unknown>;
    const plan = parseRoutinePlan(r.plan);
    if (!plan || routineNameProblem(r.name) || typeof r.savedAt !== 'number' || !Number.isFinite(r.savedAt)) continue;
    const name = (r.name as string).trim().replace(/\s+/g, ' ');
    if (out.some((o) => routineKey(o.name) === routineKey(name))) continue;
    out.push({ name, plan, savedAt: r.savedAt });
  }
  return out;
}

/** One step in words, for the user to review before saving. */
export function describeStep(step: RoutineStep, request: string): string {
  const role = (step.role ?? '').replace(/^AX/, '').toLowerCase() || 'control';
  switch (step.action) {
    case 'press':
      return `Press the ${role} "${step.label}"`;
    case 'focus':
      return `Go to the ${role} "${step.label}"`;
    case 'type':
      return `Type "${requestWord(request, step.word) ?? '?'}" into the ${role} "${step.label}"`;
    case 'open':
      return `Open ${step.label}`;
    default:
      return `${PILOT_NAME} looks at the screen and finishes the task`;
  }
}
