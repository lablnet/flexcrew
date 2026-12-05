/**
 * What one Flex Pilot command asks of the desktop helper, decided without
 * touching it. The executor (`desktopExecutor.ts`) adds the screenshot, the
 * target app and the focus mode, and posts the step.
 *
 * Coordinates stay in screenshot pixels: the helper maps them through the
 * screenshot they were planned on, so a moved window makes the step fail
 * instead of landing elsewhere.
 */

import type { DesktopActRequest } from '../../../types/desktopControl.js';
import type { PilotCommand, Rect } from '../grammar/types.js';
import { helperCombo } from './helperKeys.js';

/** Pixels the planner means by one wheel line (`scroll X Y DX DY` is in pixels). */
export const SCROLL_PIXELS_PER_LINE = 20;
export const MAX_SCROLL_LINES = 30;

/** A pointer step without the parts the executor adds. */
export type ActStep = Omit<DesktopActRequest, 'screenshot_id' | 'focusMode' | 'pid' | 'windowId' | 'appName' | 'restoreFocus'>;

export type DesktopStep =
  | { kind: 'act'; request: ActStep }
  /** An accessibility action on an element; `typeAfter` types into it once focused. */
  | { kind: 'ax'; refId: string; action: 'press' | 'focus'; typeAfter?: string; table?: string }
  | { kind: 'sleep'; ms: number }
  | { kind: 'inspect'; region: Rect }
  | { kind: 'hold_key'; key: string }
  | { kind: 'release_key'; key: string | 'all' }
  | { kind: 'hold_mouse' }
  | { kind: 'release_mouse' }
  | { kind: 'open'; target: string }
  | { kind: 'copy'; region: Rect }
  | { kind: 'show'; command: PilotCommand }
  | { kind: 'refused'; reason: string };

/** What the executor knows while planning a step. */
export interface StepContext {
  /** Modifiers held by earlier `hold` lines. */
  held: readonly string[];
  /** The left button is held (`hold mouse left`). */
  mouseHeld: boolean;
  /** Where the pointer last went, in screenshot pixels. */
  pointer: { x: number; y: number } | null;
}

/** Wheel lines for a pixel distance: at least one line when it moves at all, at most MAX_SCROLL_LINES. */
export function scrollLines(pixels: number): number {
  if (!pixels) return 0;
  const lines = Math.min(MAX_SCROLL_LINES, Math.max(1, Math.round(Math.abs(pixels) / SCROLL_PIXELS_PER_LINE)));
  return Math.sign(pixels) * lines;
}

const CLICK_ACTIONS: Readonly<Record<string, ActStep['action'] | undefined>> = {
  'left:1': 'click',
  'left:2': 'double_click',
  'left:3': 'triple_click',
  'right:1': 'right_click',
  'middle:1': 'middle_click',
};

function refused(reason: string): DesktopStep {
  return { kind: 'refused', reason };
}

/** Pointer steps with held keys: the helper's pointer events carry no modifiers. */
function heldRefusal(ctx: StepContext): DesktopStep | null {
  return ctx.held.length ? refused(`release ${ctx.held.join(', ')} first: a pointer action cannot carry held keys yet`) : null;
}

/** The step for `command`. Message verbs (say, note, task, done) never reach here. */
export function desktopStepFor(command: PilotCommand, ctx: StepContext): DesktopStep {
  switch (command.verb) {
    case 'move': {
      const { x, y } = command.args;
      // With the button held, a move draws: one drag segment from the last point.
      if (ctx.mouseHeld) {
        if (!ctx.pointer) return refused('move the pointer before holding the mouse button');
        return { kind: 'act', request: { action: 'mouse_drag', x: ctx.pointer.x, y: ctx.pointer.y, end_x: x, end_y: y } };
      }
      return { kind: 'act', request: { action: 'mouse_move', x, y } };
    }
    case 'click': {
      const action = CLICK_ACTIONS[`${command.args.button}:${command.args.count}`];
      if (!action) return refused(`a ${command.args.button} click ${command.args.count} times cannot be posted`);
      return heldRefusal(ctx) ?? { kind: 'act', request: { action, x: command.args.x, y: command.args.y } };
    }
    case 'double':
      return heldRefusal(ctx) ?? { kind: 'act', request: { action: 'double_click', x: command.args.x, y: command.args.y } };
    case 'drag': {
      const { x1, y1, x2, y2 } = command.args;
      return heldRefusal(ctx) ?? { kind: 'act', request: { action: 'mouse_drag', x: x1, y: y1, end_x: x2, end_y: y2 } };
    }
    case 'scroll': {
      const { x, y, dx, dy } = command.args;
      // The helper's lines run the other way: positive is up and left.
      return { kind: 'act', request: { action: 'scroll', x, y, delta_x: -scrollLines(dx) || 0, delta_y: -scrollLines(dy) || 0 } };
    }
    case 'type':
      return { kind: 'act', request: { action: 'type_text', text: command.args.text } };
    case 'press': {
      const combo = helperCombo(command.args.keys, ctx.held);
      return 'error' in combo ? refused(combo.error) : { kind: 'act', request: { action: 'press_key', key: combo.key, modifiers: combo.modifiers } };
    }
    case 'hold': {
      const { args } = command;
      if (args.key === 'mouse') {
        if ('button' in args && args.button !== 'left') return refused('only the left button can be held');
        return { kind: 'hold_mouse' };
      }
      if (args.key === 'all' || !('modifier' in args) || !args.modifier) return refused('only modifier keys can be held');
      return { kind: 'hold_key', key: args.key };
    }
    case 'release':
      if (command.args.key === 'mouse') return { kind: 'release_mouse' };
      return { kind: 'release_key', key: command.args.key };
    case 'wait':
      return { kind: 'sleep', ms: command.args.ms };
    case 'inspect':
      return { kind: 'inspect', region: command.args };
    case 'open':
      return { kind: 'open', target: command.args.text };
    case 'el_press':
    case 'el_focus':
    case 'el_type': {
      const ref = command.args.element.ref;
      if (!ref) return refused('that element cannot be reached directly; use its coordinates');
      const table = command.args.table !== undefined ? { table: command.args.table } : {};
      // Typing goes in as keystrokes, as `type` does: setting the value would replace what is there.
      if (command.verb === 'el_type') return { kind: 'ax', refId: ref, action: 'focus', typeAfter: command.args.text, ...table };
      return { kind: 'ax', refId: ref, action: command.verb === 'el_press' ? 'press' : 'focus', ...table };
    }
    case 'draw':
    case 'point_at':
    case 'el_point':
      return { kind: 'show', command };
    case 'copy':
      return { kind: 'copy', region: command.args };
    case 'point':
      return refused('the pointer lane is not available in this session');
    default:
      return refused(`'${command.verb}' is not something the desktop does`);
  }
}
