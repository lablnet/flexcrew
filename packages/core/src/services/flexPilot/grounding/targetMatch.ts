/**
 * Finding a control by what the user calls it ("the search field", "the second result", "Send")
 * among the app's numbered controls, without a model. Pure: the table comes from the target app's
 * accessibility tree, which is app text, so a match only ever names an entry of that table; a
 * place on screen is never guessed here.
 *
 * Scoring follows the reference: the share of the user's content words found in the control's
 * names (a word may be the start of a name word), plus a bonus for a role the user named ("field",
 * "button"), less for plain text and non-controls. Ties go to a control in an open menu, sheet or
 * dialog (it is on top), then to the higher one. An ordinal ("second", "last") counts among the
 * good matches of the most common role, in reading order.
 */
import type { PilotElement } from '../grammar/types.js';
import type { PilotElementEntry } from '../desktop/elementTable.js';

const TEXT_ROLES = ['AXTextField', 'AXTextArea', 'AXSearchField', 'AXComboBox'];
const BUTTON_ROLES = ['AXButton', 'AXMenuButton', 'AXPopUpButton', 'AXLink', 'AXCheckBox', 'AXRadioButton', 'AXTab', 'AXMenuItem'];

/** Words that name a kind of control, and the roles they mean. */
const ROLE_WORDS: Readonly<Record<string, readonly string[]>> = {
  field: TEXT_ROLES,
  box: TEXT_ROLES,
  input: TEXT_ROLES,
  textbox: TEXT_ROLES,
  searchbox: TEXT_ROLES,
  bar: TEXT_ROLES,
  button: BUTTON_ROLES,
  link: ['AXLink'],
  checkbox: ['AXCheckBox'],
  tab: ['AXTab', 'AXRadioButton'],
  menu: ['AXMenuItem', 'AXMenuButton', 'AXPopUpButton', 'AXMenuBarItem'],
};

const ORDINALS: Readonly<Record<string, number>> = {
  first: 1, '1st': 1, second: 2, '2nd': 2, third: 3, '3rd': 3, fourth: 4, '4th': 4, fifth: 5, '5th': 5,
  sixth: 6, '6th': 6, seventh: 7, eighth: 8, ninth: 9, tenth: 10, last: -1,
};

/** Words that carry no meaning for finding a control. */
const STOP: ReadonlySet<string> = new Set([
  'the', 'a', 'an', 'on', 'in', 'of', 'to', 'at', 'for', 'please', 'that', 'this', 'it', 'one', 'item', 'element',
  'named', 'called', 'labeled', 'labelled', 'with', 'list', 'page', 'screen', 'window', 'click', 'open', 'press', 'tap',
]);

const INTERACTIVE: ReadonlySet<string> = new Set([
  ...TEXT_ROLES, ...BUTTON_ROLES, 'AXCell', 'AXRow', 'AXMenuBarItem', 'AXDisclosureTriangle', 'AXImage', 'AXStaticText',
]);

/** A match below this share of the user's words is no match. */
export const MATCH_THRESHOLD = 0.5;

export interface TargetMatch {
  entry: PilotElementEntry;
  /** 0 to 1. */
  score: number;
}

/** Lower-case words, with a plural `s` dropped ("results" is "result"). */
export function targetWords(text: string): string[] {
  return (text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).map((w) => (w.length > 3 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w));
}

function namesOf(element: PilotElement): string {
  // Never a field's value: only what the control is called.
  return [element.title, element.label, element.placeholder, element.id].filter(Boolean).join(' ');
}

function score(content: readonly string[], roles: ReadonlySet<string> | null, entry: PilotElementEntry): number {
  const { element } = entry;
  if (element.bounds && (element.bounds.w <= 0 || element.bounds.h <= 0)) return 0;
  const names = new Set(targetWords(namesOf(element)));
  let s: number;
  if (!content.length) s = roles ? 0.6 : 0;
  else {
    const hits = content.filter((w) => names.has(w) || [...names].some((n) => n.length > 2 && (n.startsWith(w) || w.startsWith(n)))).length;
    s = hits / content.length;
  }
  const role = element.role ?? '';
  if (roles) s = roles.has(role) ? s + 0.3 : s * 0.5;
  if (role === 'AXStaticText') s *= 0.8;
  else if (!INTERACTIVE.has(role)) s *= 0.6;
  return Math.min(s, 1);
}

/** Top to bottom, then left to right; rows within 8 px count as one line. */
function readingOrder(a: PilotElementEntry, b: PilotElementEntry): number {
  return Math.round(a.centre.y / 8) - Math.round(b.centre.y / 8) || a.centre.x - b.centre.x;
}

/** The control `target` most likely means, or null when nothing matches well enough. */
export function matchTarget(target: string, entries: readonly PilotElementEntry[], threshold = MATCH_THRESHOLD): TargetMatch | null {
  const words = targetWords(target);
  const ordinal = words.map((w) => ORDINALS[w]).find((n) => n !== undefined);
  let roles: Set<string> | null = null;
  for (const w of words) if (ROLE_WORDS[w]) roles = new Set([...(roles ?? []), ...ROLE_WORDS[w]]);
  const content = words.filter((w) => !STOP.has(w) && ORDINALS[w] === undefined && !ROLE_WORDS[w]);
  const scored = entries.map((entry) => ({ entry, score: score(content, roles, entry) })).filter((m) => m.score > 0);
  if (!scored.length) return null;
  const best = Math.max(...scored.map((m) => m.score));
  if (best < threshold) return null;

  if (ordinal === undefined) {
    // Equal matches: one in an open menu, sheet or dialog wins, then the higher one.
    const ranked = [...scored].sort((a, b) => b.score - a.score || Number(Boolean(b.entry.element.layer)) - Number(Boolean(a.entry.element.layer)) || a.entry.centre.y - b.entry.centre.y);
    return ranked[0];
  }
  // Among the good matches, the most common role (the result rows, not the heading that also says
  // "results"), counted in reading order.
  const good = scored.filter((m) => m.score >= best - 0.15);
  const counts = new Map<string, number>();
  for (const m of good) counts.set(m.entry.element.role ?? '', (counts.get(m.entry.element.role ?? '') ?? 0) + 1);
  const rank = (role: string) => [counts.get(role) ?? 0, INTERACTIVE.has(role) && role !== 'AXStaticText' ? 1 : 0];
  const role = [...counts.keys()].sort((a, b) => {
    const [ca, ia] = rank(a);
    const [cb, ib] = rank(b);
    return cb - ca || ib - ia;
  })[0];
  const group = good.filter((m) => (m.entry.element.role ?? '') === role).sort((a, b) => readingOrder(a.entry, b.entry));
  const index = ordinal === -1 ? group.length - 1 : ordinal - 1;
  const chosen = group[index];
  return chosen ? { entry: chosen.entry, score: best } : null;
}
