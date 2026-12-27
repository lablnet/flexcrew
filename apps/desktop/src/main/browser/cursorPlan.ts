import type { BrowserCommand } from '@flexcrew/core/types/datahubBrowser.js';

/** Pure rules for the agent's cursor: what its label says, where it goes and how long it travels. */

export interface CursorPoint {
  x: number;
  y: number;
}

/** What the overlay draws. A step without a point leaves the cursor where it is. */
export interface CursorStep {
  /** Empty hides the label. */
  label: string;
  point?: CursorPoint;
  travelMs?: number;
}

const LABELS: Record<BrowserCommand['action'], string> = {
  navigate: 'Opening page',
  snapshot: 'Reading page',
  screenshot: 'Looking at page',
  click: 'Clicking',
  fill: 'Typing',
  scroll: 'Scrolling',
  wait: 'Waiting',
  back: 'Going back',
  mouse_move: 'Moving',
  mouse_click: 'Clicking',
  mouse_drag: 'Dragging',
  mouse_scroll: 'Scrolling',
  press_key: 'Pressing a key',
  type_text: 'Typing',
  resize: 'Resizing page',
  popout: 'Moving page',
  console_logs: 'Reading console',
  network_requests: 'Reading network',
  list_tabs: 'Reading tabs',
};

/** Label for an action. Always one of ours: never page text and never what is being typed. */
export function cursorLabel(action: BrowserCommand['action']): string {
  return LABELS[action];
}

const MIN_TRAVEL_MS = 120;
const MAX_TRAVEL_MS = 260;

/** Longer moves take a little longer, within limits that keep the agent quick. */
export function travelMs(from: CursorPoint, to: CursorPoint, reducedMotion: boolean): number {
  if (reducedMotion) return 0;
  const distance = Math.hypot(to.x - from.x, to.y - from.y);
  if (distance < 2) return 0;
  return Math.round(Math.min(MAX_TRAVEL_MS, MIN_TRAVEL_MS + distance / 5));
}

/** Page CSS pixels to overlay pixels (the page can be zoomed, the overlay never is), kept inside the view. */
export function toOverlayPoint(point: CursorPoint, zoom: number, size: { width: number; height: number }): CursorPoint {
  const clamp = (value: number, max: number) => Math.round(Math.max(0, Math.min(Math.max(0, max - 1), value)));
  return { x: clamp(point.x * zoom, size.width), y: clamp(point.y * zoom, size.height) };
}
