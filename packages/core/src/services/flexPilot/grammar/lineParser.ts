/**
 * Streaming planner output -> commands, one complete line at a time.
 *
 * A command is returned the moment its newline arrives, so the first action
 * can run while the planner is still writing the rest. A partial line is held
 * until it is complete (or the stream ends), so an argument is never acted on
 * half-written.
 *
 * Models write coordinates either as screenshot pixels or on a 0-1000 grid
 * (Gemini, Qwen3-VL). Grid lines are validated on the grid, then rewritten in
 * frame pixels, so everything after the parser only sees pixels.
 */

import type { DesktopPlatform } from '../../../types/desktopControl.js';
import { drawShapeOf, drawToFrame } from './draw.js';
import { parseLine } from './parseLine.js';
import { quote } from './text.js';
import type { ParsedLine, PilotCommand, PilotElementTable } from './types.js';
import { COORD_VERBS, LINE_VERBS, RECT_VERBS } from './verbs.js';

export const COORDINATE_SPACES = ['pixels', 'norm1000'] as const;
export type CoordinateSpace = (typeof COORDINATE_SPACES)[number];

/** Size of the normalized grid some models write coordinates on. */
export const GRID = 1000;

/** 0-1000 grid -> [0, size - 1] pixels (the Gemini computer-use rule). */
export function gridToPixel(value: number, size: number): number {
  const v = Math.max(0, Math.min(GRID - 1, value));
  return Math.max(0, Math.min(size - 1, Math.trunc((v / GRID) * size)));
}

/** Screenshot pixels -> the 0-1000 grid, for telling a grid model where something is. */
export function pixelToGrid(value: number, size: number): number {
  return Math.round((value * GRID) / Math.max(1, size));
}

/** A width or height on the grid -> pixels, at least 1. */
export function gridLengthToPixels(value: number, size: number): number {
  return Math.max(1, Math.round((Math.max(0, Math.min(GRID, value)) / GRID) * size));
}

/** Canonical line for a coordinate command, used after a coordinate change. */
export function formatCommand(command: PilotCommand): string {
  switch (command.verb) {
    case 'move':
    case 'double':
      return `${command.verb} ${command.args.x} ${command.args.y}`;
    case 'click': {
      const { x, y, button, count } = command.args;
      return `click ${x} ${y} ${button}` + (count > 1 ? ` x${count}` : '');
    }
    case 'drag':
      return `drag ${command.args.x1} ${command.args.y1} ${command.args.x2} ${command.args.y2}`;
    case 'scroll':
      return `scroll ${command.args.x} ${command.args.y} ${command.args.dx} ${command.args.dy}`;
    case 'inspect':
    case 'copy':
      return `${command.verb} ${command.args.x} ${command.args.y} ${command.args.w} ${command.args.h}`;
    case 'point_at':
      return `point ${command.args.x} ${command.args.y}` + (command.args.label ? ` ${quote(command.args.label)}` : '');
    default:
      return command.raw;
  }
}

/**
 * Convert a command written on the 0-1000 grid to frame pixels. Points and
 * rectangle sizes are scaled; scroll amounts are amounts, not places, so they
 * stay as written.
 */
export function gridToFrame(command: PilotCommand, width: number, height: number): ParsedLine {
  if (command.verb === 'draw') return drawToFrame(command, width, height, gridToPixel, gridLengthToPixels);
  if (!COORD_VERBS.has(command.verb)) return command;
  const args: Record<string, unknown> = { ...command.args };
  for (const [kx, ky] of [['x', 'y'], ['x1', 'y1'], ['x2', 'y2']] as const) {
    if (typeof args[kx] === 'number' && typeof args[ky] === 'number') {
      args[kx] = gridToPixel(args[kx] as number, width);
      args[ky] = gridToPixel(args[ky] as number, height);
    }
  }
  if (RECT_VERBS.has(command.verb)) {
    args.w = gridLengthToPixels(args.w as number, width);
    args.h = gridLengthToPixels(args.h as number, height);
  }
  const converted = { ...command, args, source: command.raw } as PilotCommand;
  return { ...converted, raw: formatCommand(converted) };
}

export interface LineParserOptions {
  /** Frame size in pixels; required for the grid space. */
  width?: number;
  height?: number;
  space?: CoordinateSpace;
  elements?: PilotElementTable;
  platform?: DesktopPlatform;
}

/** Feed streamed text; get complete, validated commands back immediately. */
export class LineParser {
  private buffer = '';
  private count = 0;
  private inFence = false;
  private readonly proseLines: string[] = [];
  private readonly options: LineParserOptions;
  private readonly space: CoordinateSpace;

  constructor(options: LineParserOptions = {}) {
    const space = options.space ?? 'pixels';
    if (!(COORDINATE_SPACES as readonly string[]).includes(space)) {
      throw new Error(`unknown coordinate space '${space}'; use one of ${COORDINATE_SPACES.join(', ')}`);
    }
    if (space === 'norm1000' && !(options.width && options.height && options.width > 0 && options.height > 0)) {
      // Without the frame size grid points would reach the client as if they were pixels.
      throw new Error(`norm1000 needs the frame width and height, got ${options.width}x${options.height}`);
    }
    this.options = options;
    this.space = space;
  }

  /** Text not yet ended by a newline. */
  get pending(): string {
    return this.buffer;
  }

  /** Non-command lines the model wrote, for logs and feedback. */
  get prose(): readonly string[] {
    return this.proseLines;
  }

  /** Add streamed text; returns every line it completed. */
  feed(chunk: string): ParsedLine[] {
    this.buffer += chunk;
    const out: ParsedLine[] = [];
    let newline = this.buffer.indexOf('\n');
    while (newline !== -1) {
      const line = this.buffer.slice(0, newline);
      this.buffer = this.buffer.slice(newline + 1);
      out.push(...this.line(line));
      newline = this.buffer.indexOf('\n');
    }
    return out;
  }

  /** End of stream: parse whatever is left as the last line. */
  flush(): ParsedLine[] {
    const line = this.buffer;
    this.buffer = '';
    return line.trim() ? this.line(line) : [];
  }

  private line(input: string): ParsedLine[] {
    let line = input;
    const stripped = line.trim();
    if (stripped.startsWith('```')) {
      this.inFence = !this.inFence;
      const rest = stripped.replace(/^`+/, '').trim();
      // ```text is a language tag; ```click 1 2``` is a command.
      if (!rest || (/^[A-Za-z0-9_-]+$/.test(rest) && !isLineVerb(rest))) return [];
      line = rest;
    }
    const { elements, platform } = this.options;
    let parsed: ParsedLine | null;
    if (this.space === 'norm1000') {
      parsed = parseLine(line, { width: GRID + 1, height: GRID + 1, index: this.count, elements, platform });
      if (parsed?.kind === 'command') {
        parsed = gridToFrame(parsed, this.options.width as number, this.options.height as number);
      }
    } else {
      const { width, height } = this.options;
      parsed = parseLine(line, { width, height, index: this.count, elements, platform });
    }
    if (!parsed) {
      if (stripped) this.proseLines.push(stripped);
      return [];
    }
    this.count++;
    return [parsed];
  }
}

/** A word a planner line may start with: a verb, a drawing or the `ink` prefix. */
function isLineVerb(word: string): boolean {
  const w = word.toLowerCase();
  return LINE_VERBS.has(w) || w === 'ink' || drawShapeOf(w) !== null;
}

/** Parse a whole plan at once. */
export function parseAll(text: string, options: LineParserOptions = {}): ParsedLine[] {
  const parser = new LineParser(options);
  return [...parser.feed(text), ...parser.flush()];
}

/**
 * The space a model writes coordinates in, by its id, for adapters serving
 * many vendors' models: Gemini and Qwen3-VL use the grid, others pixels.
 */
export function coordinateSpaceForModel(model: string): CoordinateSpace {
  const id = model.toLowerCase();
  const name = id.slice(id.lastIndexOf('/') + 1);
  if (/^qwen3-vl(?:$|[:-])/.test(name)) return 'norm1000';
  return id.includes('gemini') ? 'norm1000' : 'pixels';
}
