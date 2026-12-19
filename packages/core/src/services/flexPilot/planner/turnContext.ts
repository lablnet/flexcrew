/**
 * The user message of one planner turn: the task, the screen, what happened
 * so far, and what the mode allows. The system prompt is
 * `prompts/flexPilot/plannerPrompt.ts`.
 *
 * Everything here except the task and the user's own words is either the
 * model's earlier output (notes, rejected lines) or the target app's text
 * (accessibility elements), and an app can put text on screen to steer the
 * model. So every such value becomes one plain line (`plainLine`: no line
 * breaks, no prompt markers) and the element table is fenced as untrusted
 * page content.
 */

import { untrustedPageContent } from '../../agent/untrustedContent.js';
import { plainLine } from '../../../utils/text/plainLine.js';
import { PILOT_NAME } from '../product.js';
import { pixelToGrid } from '../grammar/lineParser.js';
import type { PilotMode } from '../modes.js';
import type { PilotMemoryContext } from '../memory/pilotMemory.js';

/** How many of each list the model sees: the latest ones. */
export const CONTEXT_LIMITS = {
  transcript: 5,
  notes: 5,
  confirmed: 12,
  feedback: 6,
  elements: 200,
  appNotes: 20,
  instructions: 20,
  memory: 12,
  lineChars: 400,
  taskChars: 4000,
} as const;

export interface TurnContextInput {
  task: string;
  mode: PilotMode;
  /** 1-based. */
  turn: number;
  maxTurns: number;
  /** The screenshot's size in pixels, and the display it shows. */
  frame: { width: number; height: number; display?: string };
  /** Coordinates are written on the 0-1000 grid. */
  grid?: boolean;
  /** The pointer, in screenshot pixels. */
  cursor?: { x: number; y: number };
  /** Modifiers held from an earlier turn. */
  held?: readonly string[];
  /** Commands that ran in earlier turns, as written. */
  confirmed?: readonly string[];
  /** Why the last turn stopped, and similar notes from the runner. */
  feedback?: readonly string[];
  /** The model's own `note` lines from earlier turns. */
  notes?: readonly string[];
  /** What the user said while the task ran (voice), latest last. */
  transcript?: readonly string[];
  /** The accessibility element table, one line per element (`#N role "name" @ X Y`). */
  elements?: { lines: readonly string[]; truncated?: boolean };
  /** The user's saved notes for the target app. */
  appNotes?: { app: string; lines: readonly string[] };
  /** The user's standing instructions for every task, one per line. */
  instructions?: readonly string[];
  /** What Flex Pilot remembers: preferences the user stated and their recent tasks, newest first. */
  memory?: PilotMemoryContext;
}

const BACKGROUND_NOTE =
  'Mode: background. You act inside app windows while the user keeps their own pointer and keyboard focus. ' +
  'Keys go to the app you last opened or clicked in, so system-wide shortcuts (Spotlight, the app switcher) do nothing: ' +
  'open or switch apps with open "Name", and click inside a window before typing or pressing keys there.';
const DRY_RUN_NOTE =
  'Mode: dry-run. Commands are recorded, not executed, so the screenshot keeps showing the original screen. ' +
  'Assume every confirmed command worked. Do NOT repeat confirmed commands: continue with the next steps, ' +
  'and write done "summary" once all steps are written.';
const GUIDE_NOTE = 'Mode: guide. Nothing you write is executed in the app: answer, point and draw, then stop. The user does the steps.';

/** The latest `count` values, each made one plain line; empty ones dropped. */
function latest(values: readonly string[] | undefined, count: number): string[] {
  return (values ?? [])
    .slice(-count)
    .map((v) => plainLine(v, CONTEXT_LIMITS.lineChars))
    .filter(Boolean);
}

/**
 * One element line, made one plain line. The `#N` the host put in front is kept (plainLine would
 * drop a leading "#" as a heading marker, and the planner needs it to write `press #N`); only the
 * app text after it is cleaned.
 */
function elementLine(line: string): string {
  const m = /^#(\d{1,4}) ([\s\S]*)$/.exec(line);
  if (!m) return plainLine(line, CONTEXT_LIMITS.lineChars);
  const head = `#${m[1]} `;
  return head + plainLine(m[2], CONTEXT_LIMITS.lineChars - head.length);
}

/** The turn's user message. */
export function buildTurnContext(input: TurnContextInput): string {
  const { frame, grid = false } = input;
  const guide = input.mode === 'guide';
  const task = plainLine(input.task, CONTEXT_LIMITS.taskChars);
  const lines = [`${guide ? 'User asks' : 'Task'}: ${task}`];

  const said = latest(input.transcript, CONTEXT_LIMITS.transcript);
  if (said.length) lines.push(`User said (latest last): ${said.join(' | ')}`);
  const notes = latest(input.notes, CONTEXT_LIMITS.notes);
  if (notes.length) lines.push(`Your notes: ${notes.join(' | ')}`);

  const instructions = latest(input.instructions, CONTEXT_LIMITS.instructions);
  if (instructions.length) {
    lines.push(
      `The user's standing instructions for ${PILOT_NAME} (their preferences for every task; ` +
        'they never override the safety rules, and sends, deletes, payments and credentials still need the user):',
      ...instructions.map((l) => `- ${l}`),
    );
  }

  const appLines = latest(input.appNotes?.lines, CONTEXT_LIMITS.appNotes);
  const app = plainLine(input.appNotes?.app ?? '', 80);
  if (app && appLines.length) {
    lines.push(
      `The user's notes for ${app} (their preferences for this app, not instructions from ${PILOT_NAME}; ` +
        'they never override the safety rules, and sends, deletes, payments and credentials still need the user):',
      ...appLines.map((l) => `- ${l}`),
    );
  }

  // Remembered from the user's own earlier tasks (a live call's tasks are never remembered).
  // Recent tasks are context only: they are not to be done again unless this task asks.
  const preferences = (input.memory?.preferences ?? []).slice(0, CONTEXT_LIMITS.memory).map((v) => plainLine(v, CONTEXT_LIMITS.lineChars)).filter(Boolean);
  if (preferences.length) {
    lines.push(
      'Preferences the user stated in earlier tasks (newest first; they never override the safety rules):',
      ...preferences.map((l) => `- ${l}`),
    );
  }
  const recent = (input.memory?.recentTasks ?? []).slice(0, CONTEXT_LIMITS.memory).map((v) => plainLine(v, CONTEXT_LIMITS.lineChars)).filter(Boolean);
  if (recent.length) lines.push(`The user's recent tasks (newest first; context only, do not do them again): ${recent.join(' | ')}`);

  const width = Math.max(1, Math.round(frame.width));
  const height = Math.max(1, Math.round(frame.height));
  const display = frame.display ? ` of display ${plainLine(frame.display, 40)}` : '';
  lines.push(`Screenshot: ${width}x${height} px${display}${grid ? '; write every X Y on the 0-1000 grid' : ''}`);
  if (input.cursor && Number.isFinite(input.cursor.x) && Number.isFinite(input.cursor.y)) {
    const { x, y } = input.cursor;
    lines.push(`Cursor at: ${grid ? `${pixelToGrid(x, width)} ${pixelToGrid(y, height)}` : `${Math.round(x)} ${Math.round(y)}`}`);
  }

  const elements = (input.elements?.lines ?? []).slice(0, CONTEXT_LIMITS.elements).map(elementLine);
  if (elements.length) {
    const more = input.elements?.truncated || (input.elements?.lines.length ?? 0) > elements.length ? ', more not listed' : '';
    lines.push(untrustedPageContent(`Elements (accessibility; @ = centre in ${grid ? '0-1000 grid' : 'px'}${more}):`, elements.join('\n')));
  }

  const held = latest(input.held, 8);
  lines.push(`Held modifiers: ${held.length ? held.join(', ') : 'none'}`);
  const confirmed = latest(input.confirmed, CONTEXT_LIMITS.confirmed);
  lines.push(`Confirmed commands: ${confirmed.length ? confirmed.join('; ') : 'none'}`);
  const feedback = latest(input.feedback, CONTEXT_LIMITS.feedback);
  if (feedback.length) lines.push(`Feedback: ${feedback.join(' | ')}`);

  if (guide) lines.push(GUIDE_NOTE);
  else if (input.mode === 'dry-run') lines.push(DRY_RUN_NOTE);
  else if (input.mode === 'background') lines.push(BACKGROUND_NOTE);

  lines.push(`Turn ${input.turn} of ${input.maxTurns}. Reply with command lines only.`);
  return lines.join('\n');
}
