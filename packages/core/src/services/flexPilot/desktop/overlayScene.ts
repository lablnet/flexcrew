/**
 * What Flex Pilot shows on the screen: drawing lines (`box`, `arrow`, `step`, `card`, …) and
 * `point at` turned into shapes in screen points, kept as one scene the host draws in a
 * see-through window. Pure. Every text is model output, already checked by the grammar; here it
 * is cut to size, and colours are mapped to fixed values, so the page only ever gets plain data.
 */

import { imagePixelToLogicalPoint } from '../../desktopControl/coordinates.js';
import type { DesktopCaptureResult } from '../../../types/desktopControl.js';
import type { DrawArgs, PilotCommand, Rect } from '../grammar/types.js';

/** Most shapes on screen at once; the oldest go first. */
export const MAX_OVERLAY_SHAPES = 40;
/** Longest text a shape carries. */
const MAX_TEXT = 600;
/** Where an answer with no place goes when the user's pointer is not known: this far into the screenshot. */
const ANSWER_MARGIN_PX = 24;

const COLOR_VALUES: Readonly<Record<string, string>> = {
  red: '#ff3b30', orange: '#ff9500', yellow: '#ffcc00', green: '#34c759', mint: '#00c7be', teal: '#30b0c7',
  cyan: '#32ade6', blue: '#007aff', indigo: '#5856d6', purple: '#af52de', pink: '#ff2d55', brown: '#a2845e',
  gray: '#8e8e93', white: '#ffffff', black: '#000000',
};
const DEFAULT_COLOR = COLOR_VALUES.orange!;
const HEX = /^#(?:[0-9a-f]{6}|[0-9a-f]{8})$/i;

/** A point on the screen, in the OS's points (the same space as window bounds). */
export interface ScreenPoint {
  x: number;
  y: number;
}

interface Base {
  id: string;
  color: string;
}

export type OverlayShape =
  | (Base & { kind: 'box' | 'ellipse'; at: ScreenPoint; w: number; h: number; label?: string })
  | (Base & { kind: 'line' | 'arrow'; from: ScreenPoint; to: ScreenPoint; label?: string })
  | (Base & { kind: 'stroke'; points: ScreenPoint[]; width: number })
  | (Base & { kind: 'step'; at: ScreenPoint; n: number; label?: string })
  | (Base & { kind: 'text' | 'card'; at: ScreenPoint; text: string })
  | (Base & { kind: 'pointer'; at: ScreenPoint; label?: string });

export type SceneResult = { ok: true } | { ok: false; error: string };

function colorOf(color: string | undefined): string {
  if (!color) return DEFAULT_COLOR;
  return COLOR_VALUES[color] ?? (HEX.test(color) ? color.toLowerCase() : DEFAULT_COLOR);
}

function cut(text: string | undefined): string | undefined {
  const value = text?.trim();
  return value ? Array.from(value).slice(0, MAX_TEXT).join('') : undefined;
}

/** Screenshot pixels -> screen points, through the screenshot the line was written for. */
function pointer(capture: DesktopCaptureResult) {
  const { imageWidth, imageHeight, logicalBounds } = capture;
  const scaleX = logicalBounds.width / Math.max(1, imageWidth);
  const scaleY = logicalBounds.height / Math.max(1, imageHeight);
  return {
    at: (x: number, y: number): ScreenPoint => imagePixelToLogicalPoint(x, y, imageWidth, imageHeight, logicalBounds),
    w: (w: number) => Math.max(1, Math.round(w * scaleX)),
    h: (h: number) => Math.max(1, Math.round(h * scaleY)),
  };
}

/** Where a drawing goes: its own place, or the element it names. */
function placeOf(a: DrawArgs): Rect | null {
  const b = a.element?.bounds;
  if (a.el !== undefined) return b ?? null;
  if (a.x !== undefined && a.y !== undefined) return { x: a.x, y: a.y, w: a.w ?? a.r ?? 0, h: a.h ?? a.r ?? 0 };
  return null;
}

export class OverlayScene {
  private shapes: OverlayShape[] = [];
  private counter = 0;

  /** The shapes to show now, oldest first. */
  get current(): readonly OverlayShape[] {
    return this.shapes;
  }

  clear(): void {
    this.shapes = [];
  }

  /**
   * Apply one drawing or `point at` line written for `capture`. `userPointer` is where the user's
   * mouse is now: an `answer` with no place of its own is shown there, as the reference does.
   */
  apply(command: PilotCommand, capture: DesktopCaptureResult, userPointer: ScreenPoint | null = null): SceneResult {
    const to = pointer(capture);
    if (command.verb === 'point_at') {
      return this.add({ id: this.nextId(), color: DEFAULT_COLOR, kind: 'pointer', at: to.at(command.args.x, command.args.y), label: cut(command.args.label) });
    }
    if (command.verb === 'el_point') {
      const b = command.args.element.bounds;
      if (!b) return { ok: false, error: 'that element has no place on screen' };
      return this.add({ id: this.nextId(), color: DEFAULT_COLOR, kind: 'pointer', at: to.at(b.x + b.w / 2, b.y + b.h / 2), label: cut(command.args.label) });
    }
    if (command.verb !== 'draw') return { ok: false, error: `'${command.verb}' is not something the overlay shows` };
    return this.draw(command.args, to, userPointer);
  }

  private draw(a: DrawArgs, to: ReturnType<typeof pointer>, userPointer: ScreenPoint | null): SceneResult {
    const id = a.id ?? this.nextId();
    const color = colorOf(a.color);
    const label = cut(a.label);
    switch (a.shape) {
      case 'clear':
        this.clear();
        return { ok: true };
      case 'erase':
        return this.erase(a, to);
      case 'line':
      case 'arrow': {
        if (a.el !== undefined) {
          const b = a.element?.bounds;
          if (!b) return { ok: false, error: 'that element has no place on screen' };
          // An arrow at an element comes in from above and to the left of it.
          return this.add({ id, color, kind: a.shape, from: to.at(Math.max(0, b.x - 60), Math.max(0, b.y - 60)), to: to.at(b.x, b.y), label });
        }
        if ([a.x1, a.y1, a.x2, a.y2].some((v) => v === undefined)) return { ok: false, error: `${a.shape} needs two points` };
        return this.add({ id, color, kind: a.shape, from: to.at(a.x1!, a.y1!), to: to.at(a.x2!, a.y2!), label });
      }
      case 'stroke':
        if (!a.pts || a.pts.length < 2) return { ok: false, error: 'stroke needs at least two points' };
        return this.add({ id, color, kind: 'stroke', points: a.pts.map(([x, y]) => to.at(x, y)), width: a.width ?? 4 });
      case 'pen':
      case 'marker': {
        if (a.x === undefined || a.y === undefined || !a.moves?.length) return { ok: false, error: `${a.shape} needs a start and moves` };
        const points = [to.at(a.x, a.y)];
        let x = a.x;
        let y = a.y;
        for (const [dx, dy] of a.moves) points.push(to.at((x += dx), (y += dy)));
        return this.add({ id, color, kind: 'stroke', points, width: a.width ?? (a.shape === 'marker' ? 14 : 4) });
      }
      default:
        return this.placed(a, id, color, label, to, userPointer);
    }
  }

  /** Shapes anchored at a place or an element. */
  private placed(a: DrawArgs, id: string, color: string, label: string | undefined, to: ReturnType<typeof pointer>, userPointer: ScreenPoint | null): SceneResult {
    // `answer "text"` names no place: it goes by the user's pointer, or near the screenshot's corner.
    if (a.shape === 'answer' && a.el === undefined && a.x === undefined) {
      return this.card(id, color, a, userPointer ?? to.at(ANSWER_MARGIN_PX, ANSWER_MARGIN_PX), 'card');
    }
    const place = placeOf(a);
    if (!place) return { ok: false, error: a.el !== undefined ? 'that element has no place on screen' : `${a.shape} needs a place` };
    const at = to.at(place.x, place.y);
    switch (a.shape) {
      case 'box':
      case 'highlight':
        return this.add({ id, color, kind: 'box', at, w: to.w(place.w), h: to.h(place.h), label });
      case 'ellipse':
        return this.add({ id, color, kind: 'ellipse', at, w: to.w(place.w), h: to.h(place.h), label });
      case 'circle': {
        // A circle is written by its centre and radius; an element's circle goes round its box.
        const box = a.el !== undefined ? place : { x: place.x - place.w, y: place.y - place.w, w: place.w * 2, h: place.w * 2 };
        return this.add({ id, color, kind: 'ellipse', at: to.at(box.x, box.y), w: to.w(box.w), h: to.h(box.h), label });
      }
      case 'step':
        return this.add({ id, color, kind: 'step', at, n: a.n ?? 1, label });
      case 'label':
      case 'text':
      case 'card':
      case 'answer':
        return this.card(id, color, a, at, a.shape === 'card' || a.shape === 'answer' ? 'card' : 'text');
      default:
        return { ok: false, error: `${a.shape} is not shown on this computer yet` };
    }
  }

  /** A shape that carries text (label, text, card, answer). */
  private card(id: string, color: string, a: DrawArgs, at: ScreenPoint, kind: 'card' | 'text'): SceneResult {
    const text = cut(a.text ?? a.label);
    if (!text) return { ok: false, error: `${a.shape} needs text` };
    return this.add({ id, color, kind, at, text });
  }

  private erase(a: DrawArgs, to: ReturnType<typeof pointer>): SceneResult {
    if (a.id) {
      this.shapes = this.shapes.filter((s) => s.id !== a.id);
      return { ok: true };
    }
    if (a.x === undefined || a.y === undefined || a.w === undefined || a.h === undefined) return { ok: false, error: 'erase needs @id or a region' };
    const from = to.at(a.x, a.y);
    const end = to.at(a.x + a.w, a.y + a.h);
    const inside = (p: ScreenPoint) => p.x >= from.x && p.x <= end.x && p.y >= from.y && p.y <= end.y;
    this.shapes = this.shapes.filter((s) => !inside(shapeAnchor(s)));
    return { ok: true };
  }

  private add(shape: OverlayShape): SceneResult {
    // Drawing again with the same id moves that drawing instead of adding one.
    this.shapes = [...this.shapes.filter((s) => s.id !== shape.id), shape].slice(-MAX_OVERLAY_SHAPES);
    return { ok: true };
  }

  private nextId(): string {
    return `~${++this.counter}`; // "~" never appears in an id a line may set
  }
}

/** The point a shape starts at (to erase by region, or to choose the display it is on). */
export function shapeAnchor(shape: OverlayShape): ScreenPoint {
  switch (shape.kind) {
    case 'line':
    case 'arrow':
      return shape.from;
    case 'stroke':
      return shape.points[0]!;
    default:
      return shape.at;
  }
}
