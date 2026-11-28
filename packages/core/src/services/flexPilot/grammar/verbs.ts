/**
 * Verb classes of the Flex Pilot grammar. Safety, timing, mode gating and
 * coordinate conversion all read these sets, so a verb's class is defined
 * once, here.
 */

import type { PilotVerb } from './types.js';

/** Verbs a planner line may start with (after aliases). */
export const LINE_VERBS: ReadonlySet<string> = new Set([
  'move', 'click', 'double', 'drag', 'scroll', 'type', 'press', 'hold', 'release', 'wait',
  'inspect', 'say', 'done', 'task', 'note', 'point', 'focus', 'open', 'copy',
]);

export const VERB_ALIASES: Readonly<Record<string, string>> = {
  doubleclick: 'double',
  double_click: 'double',
  dblclick: 'double',
  rightclick: 'click',
  right_click: 'click',
  mouse_move: 'move',
  hover: 'move',
  key: 'press',
  hotkey: 'press',
  keypress: 'press',
  sleep: 'wait',
  finish: 'done',
  write: 'type',
};

/** Element commands: act on an accessibility element by its table id. */
export const ELEMENT_VERBS: ReadonlySet<PilotVerb> = new Set(['el_press', 'el_type', 'el_focus']);

/** Commands that change the outside world. */
export const MUTATING_VERBS: ReadonlySet<PilotVerb> = new Set([
  'click', 'double', 'drag', 'type', 'press', 'hold', 'scroll', 'open', 'copy', ...ELEMENT_VERBS,
]);

/** Commands that move or use the pointer. */
export const POINTER_VERBS: ReadonlySet<PilotVerb> = new Set(['move', 'click', 'double', 'drag', 'scroll', 'inspect']);

/** Commands that only show something on the overlay. */
export const SHOW_VERBS: ReadonlySet<PilotVerb> = new Set(['point_at', 'el_point', 'draw']);

/** Element-id commands the client resolves in its table, acting or not. */
export const ELEMENT_REF_VERBS: ReadonlySet<PilotVerb> = new Set([...ELEMENT_VERBS, 'el_point', 'draw']);

/** Commands carrying screenshot coordinates (grid conversion, stale checks). */
export const COORD_VERBS: ReadonlySet<PilotVerb> = new Set([...POINTER_VERBS, 'point_at', 'copy']);

/** Commands written as a rectangle `X Y W H`. */
export const RECT_VERBS: ReadonlySet<PilotVerb> = new Set(['inspect', 'copy']);

/**
 * Everything Guide mode lets through. Any other verb, including one added
 * later, is refused until it is listed here.
 */
export const GUIDE_VERBS: ReadonlySet<PilotVerb> = new Set([
  'say', 'done', 'note', 'task', 'wait', 'inspect', ...SHOW_VERBS,
]);

/** Verbs whose argument is one quoted string. */
export const STRING_VERBS: ReadonlySet<string> = new Set(['type', 'say', 'done', 'note', 'point', 'open']);

export const GRAMMAR_LIMITS = {
  maxWaitMs: 10_000,
  minCopyPx: 8,
  maxTypeChars: 2_000,
  maxPointChars: 200,
  maxOpenChars: 200,
  maxLabelChars: 120,
  maxElementId: 100_000,
  /** Coordinates beyond a 32-bit integer are a mistake, not a place. */
  maxCoordinate: 2 ** 31 - 1,
  /** Mouse drawing per turn: strokes, and `move` points while a button is held. */
  maxStrokesPerTurn: 6,
  maxStrokePoints: 40,
} as const;
