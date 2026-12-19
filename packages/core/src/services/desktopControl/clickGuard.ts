/**
 * Whether a pointer action aimed at one app would land on that app. Pure, so the rule is tested
 * on its own; the host supplies the window stack as the OS reports it at the moment of the action.
 *
 * When input goes to the screen (the real pointer moves), a click reaches whatever window is on
 * top at that point: another app's window lying over the target, or whatever shows through a gap
 * between the target's windows. Such an action is refused. A release is never refused, so a
 * held button can always be let go, and moving the pointer without pressing is harmless.
 */

import type { DesktopActRequest, DesktopBounds } from '../../types/desktopControl.js';

/** One on-screen window, front to back as the OS lists them, on any layer (menus included). */
export interface StackedWindow {
  pid: number;
  appName: string;
  bounds: DesktopBounds;
}

/** A point in global screen points. */
export interface ScreenPointXY {
  x: number;
  y: number;
}

/** Where a refused action would have landed, and the window there instead (null: no window, a gap). */
export interface OffAppPoint {
  point: ScreenPointXY;
  blocker: StackedWindow | null;
}

/** The points of an action that press or scroll; a drag presses at its start and releases at its end. */
export function pressedPoints(action: DesktopActRequest['action'], start: ScreenPointXY, end: ScreenPointXY): ScreenPointXY[] {
  switch (action) {
    case 'click':
    case 'double_click':
    case 'triple_click':
    case 'right_click':
    case 'middle_click':
    case 'mouse_down':
    case 'scroll':
      return [start];
    case 'mouse_drag':
      return [start, end];
    default:
      return [];
  }
}

function contains(bounds: DesktopBounds, point: ScreenPointXY): boolean {
  return point.x >= bounds.x && point.x < bounds.x + bounds.width && point.y >= bounds.y && point.y < bounds.y + bounds.height;
}

/** The front-most window at `point`, or null when no window covers it. */
export function windowAt(stack: readonly StackedWindow[], point: ScreenPointXY): StackedWindow | null {
  return stack.find((w) => contains(w.bounds, point)) ?? null;
}

/** The first point that would land on something other than process `pid`'s windows, or null when all are on them. */
export function offAppPoint(stack: readonly StackedWindow[], points: readonly ScreenPointXY[], pid: number): OffAppPoint | null {
  for (const point of points) {
    const top = windowAt(stack, point);
    if (top?.pid !== pid) return { point, blocker: top };
  }
  return null;
}

/** What the user and the planner are told about a refused action. */
export function offAppMessage(off: OffAppPoint, appName: string): string {
  const app = appName.trim() || 'the app';
  return off.blocker
    ? `Nothing was clicked: ${off.blocker.appName || 'another app'}'s window lies over ${app} at that point.`
    : `Nothing was clicked: that point is not on a window of ${app}.`;
}
