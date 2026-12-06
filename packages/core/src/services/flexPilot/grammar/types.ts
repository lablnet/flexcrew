/**
 * Parsed Flex Pilot commands.
 *
 * A planner writes one command per line. Each line becomes either a typed
 * `PilotCommand` or a `RejectedLine` with a reason the model is shown. Prose
 * is neither and is dropped by the parser.
 */

export type MouseButton = 'left' | 'right' | 'middle';

export interface Point {
  x: number;
  y: number;
}

export interface Rect extends Point {
  w: number;
  h: number;
}

export interface Segment {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

/**
 * One accessibility element as the model was shown it. Every string comes
 * from the target app and is untrusted text.
 */
export interface PilotElement {
  role?: string;
  title?: string;
  label?: string;
  placeholder?: string;
  help?: string;
  id?: string;
  ancestor?: string;
  dialog?: string;
  /** Platform subrole, e.g. `AXSecureTextField` for a password field. */
  subrole?: string;
  /** The layer (sheet, popover) the element sits in. */
  layer?: string;
  /** What the client reports around the focused element. */
  context?: string;
  enabled?: boolean;
  /**
   * The host's own reference for acting on the element (an accessibility ref it made). Never
   * taken from the app: `id` is the app's identifier, which an app can set to anything.
   */
  ref?: string;
  /** Where the element is, in screenshot pixels (host-made, for drawing on it). */
  bounds?: Rect;
}

/** The element table the model was shown this turn. */
export interface PilotElementTable {
  get(id: number): PilotElement | undefined;
  /** Identity of the table, so a client can refuse lines for another one. */
  readonly table?: string;
}

export interface ElementArgs {
  el: number;
  element: PilotElement;
  table?: string;
}

export type HoldArgs =
  | { key: 'mouse'; button: MouseButton; modifier: false }
  | { key: 'all' }
  | { key: string; modifier: boolean };

export type TaskArgs = { op: 'add'; text: string } | { op: 'activate' | 'done'; id: number };

/** Verbs whose only argument is one quoted string. */
export type TextVerb = 'type' | 'say' | 'done' | 'note' | 'point' | 'open';

/** Overlay drawings (`grammar/draw.ts`); `clear` takes nothing. */
export type DrawShape =
  | 'box' | 'highlight' | 'circle' | 'ellipse' | 'line' | 'arrow' | 'stroke' | 'step'
  | 'label' | 'card' | 'text' | 'pen' | 'marker' | 'erase' | 'answer' | 'clear';

/** One drawing: a place (or an element of the turn's table), its text and options. */
export interface DrawArgs {
  shape: DrawShape;
  el?: number;
  element?: PilotElement;
  table?: string;
  x?: number;
  y?: number;
  w?: number;
  h?: number;
  r?: number;
  x1?: number;
  y1?: number;
  x2?: number;
  y2?: number;
  pts?: Array<[number, number]>;
  moves?: Array<[number, number]>;
  /** Step badge number. */
  n?: number;
  label?: string;
  text?: string;
  id?: string;
  color?: string;
  keep?: true;
  icon?: string;
  width?: number;
  speed?: number;
  straight?: true;
}

export type PilotCommandBody =
  | { verb: 'move' | 'double'; args: Point }
  | { verb: 'click'; args: Point & { button: MouseButton; count: number } }
  | { verb: 'drag'; args: Segment }
  | { verb: 'scroll'; args: Point & { dx: number; dy: number } }
  | { verb: 'inspect' | 'copy'; args: Rect }
  | { verb: TextVerb; args: { text: string } }
  | { verb: 'press'; args: { keys: string[] } }
  | { verb: 'hold' | 'release'; args: HoldArgs }
  | { verb: 'wait'; args: { ms: number } }
  | { verb: 'task'; args: TaskArgs }
  | { verb: 'point_at'; args: Point & { label: string } }
  | { verb: 'el_press' | 'el_focus'; args: ElementArgs }
  | { verb: 'el_type'; args: ElementArgs & { text: string } }
  | { verb: 'el_point'; args: ElementArgs & { label: string } }
  | { verb: 'draw'; args: DrawArgs };

export type PilotVerb = PilotCommandBody['verb'];

export type PilotCommand = PilotCommandBody & {
  kind: 'command';
  /** Canonical line; what logs, confirmations and the client see. */
  raw: string;
  /** Position among the commands of one plan. */
  index: number;
  /** The line as the model wrote it, when `raw` was rewritten. */
  source?: string;
};

export interface RejectedLine {
  kind: 'rejected';
  raw: string;
  reason: string;
  index: number;
}

export type ParsedLine = PilotCommand | RejectedLine;
