/**
 * Whether a task only asks to click or show one control by name ("click Send", "where is the
 * search field"), and which. Pure. Anything longer or vaguer than one short name is left to the
 * planner model, which also handles controls the table does not list.
 */
import { charCount } from '../grammar/text.js';
import { PLEASE_SUFFIX, POLITE, TASKY } from '../instant/instantCommands.js';

export interface NamedTargetRequest {
  /** `press` clicks the control; `point` only shows it. */
  action: 'press' | 'point';
  target: string;
}

export const NAMED_TARGET_LIMITS = { maxChars: 60, maxWords: 5 } as const;

const PRESS = /^(?:click|tap|press|hit)(?:\s+on)?\s+(.+)$/iu;
const POINT = /^(?:show\s+me|where\s+is|where's|point\s+(?:at|to))\s+(.+)$/iu;
/** Not a name: a pronoun, a place, coordinates or keys. */
const NOT_A_NAME = /^(?:it|this|that|here|there|them|everything)$|\d+\s*[, ]\s*\d+|[+#]/iu;

export function namedTargetRequest(text: string): NamedTargetRequest | null {
  if (typeof text !== 'string' || text.includes('\n')) return null;
  let s = text.trim().replace(POLITE, '');
  const please = PLEASE_SUFFIX.exec(s);
  if (please) s = s.slice(0, please.index);
  s = s.replace(/[\s.!?]+$/u, '').replace(/’/g, "'").trim();
  const press = PRESS.exec(s);
  const point = press ? null : POINT.exec(s);
  const raw = (press ?? point)?.[1]?.trim();
  if (!raw) return null;
  // A quoted name is taken as it is; otherwise it must read as one short name.
  const quoted = /^["“'‘](.+)["”'’]$/u.exec(raw)?.[1]?.trim();
  const target = quoted ?? raw;
  if (!target || charCount(target) > NAMED_TARGET_LIMITS.maxChars || target.split(/\s+/u).length > NAMED_TARGET_LIMITS.maxWords) return null;
  if (NOT_A_NAME.test(target) || (!quoted && TASKY.test(target))) return null;
  return { action: press ? 'press' : 'point', target };
}
