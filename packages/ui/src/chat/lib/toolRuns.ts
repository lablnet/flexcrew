import type { DisplayChatItem, ToolOutputItem } from '@flexcrew/client/types/chat.js';
import { isToolOutputError } from './toolOutput.js';

/**
 * Folding a run of tool steps into one line, the way Claude shows "Read 6 files, searched 3 times".
 *
 * A review used to fill the screen with one row per step (Project tree, Read, List files, …). Steps
 * that follow each other with nothing between them become one `tool-run` item: while the turn works
 * it shows the summary and the step running now; when it is done, only the summary, with the full
 * list one click away. A step a host draws its own way (a card), a step with attachments (a
 * screenshot) and a lone step stay as they are.
 */

export interface ToolRunItem {
  type: 'tool-run';
  /** Stable while the run grows: the id of its first step. */
  id: string;
  steps: ToolOutputItem[];
}

export type FoldedChatItem = DisplayChatItem | ToolRunItem;

export function isToolRunItem(item: FoldedChatItem): item is ToolRunItem {
  return 'type' in item && item.type === 'tool-run';
}

function isToolOutput(item: DisplayChatItem): item is ToolOutputItem {
  return 'type' in item && item.type === 'tool-output';
}

/** Fewest consecutive steps worth folding; a single step reads fine on its own. */
const MIN_RUN = 2;

/**
 * Groups consecutive plain tool steps. `keepApart` names steps that must stay visible on their own
 * (the host draws them as cards); they also end a run.
 */
export function foldToolRuns(items: DisplayChatItem[], keepApart: (item: ToolOutputItem) => boolean = () => false): FoldedChatItem[] {
  const out: FoldedChatItem[] = [];
  let run: ToolOutputItem[] = [];
  const flush = () => {
    if (run.length >= MIN_RUN) out.push({ type: 'tool-run', id: run[0].id, steps: run });
    else out.push(...run);
    run = [];
  };
  for (const item of items) {
    if (isToolOutput(item) && !item.attachments?.length && !keepApart(item)) {
      run.push(item);
      continue;
    }
    flush();
    out.push(item);
  }
  flush();
  return out;
}

type StepKind = 'read' | 'search' | 'command' | 'list' | 'edit' | 'other';

const KIND_BY_ACTION: Record<string, StepKind> = {
  Read: 'read', 'Read memory': 'read', 'Read env example': 'read',
  Search: 'search', 'Text search': 'search', 'Glob find': 'search', 'Symbol search': 'search',
  'Filename search': 'search', 'Find references': 'search', 'Code index': 'search',
  Run: 'command', 'Run script': 'command', 'Run tests': 'command', Typecheck: 'command', Lint: 'command',
  'List files': 'list', 'Project tree': 'list', 'List scripts': 'list',
  Edit: 'edit', Write: 'edit',
};

/** The action part of a step label such as "Read · README.md". */
function actionOf(label: string): string {
  const separator = label.indexOf(' · ');
  return (separator >= 0 ? label.slice(0, separator) : label).trim();
}

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

const PHRASES: Record<StepKind, (count: number) => string> = {
  read: count => `read ${plural(count, 'file', 'files')}`,
  search: count => `searched ${count === 1 ? 'once' : `${count} times`}`,
  command: count => `ran ${plural(count, 'command', 'commands')}`,
  list: count => `listed ${plural(count, 'folder', 'folders')}`,
  edit: count => `edited ${plural(count, 'file', 'files')}`,
  other: count => plural(count, 'other step', 'other steps'),
};

export interface ToolRunSummary {
  /** "Read 6 files, searched 3 times, ran a command". */
  text: string;
  failed: number;
  /** The label of the step still running, when one is. */
  running?: string;
}

/** What a folded run says about itself. */
export function toolRunSummary(steps: ToolOutputItem[]): ToolRunSummary {
  const counts = new Map<StepKind, number>();
  for (const step of steps) {
    const kind = KIND_BY_ACTION[actionOf(step.label)] ?? 'other';
    counts.set(kind, (counts.get(kind) ?? 0) + 1);
  }
  const order: StepKind[] = ['read', 'search', 'list', 'command', 'edit', 'other'];
  const parts = order.filter(kind => counts.has(kind)).map(kind => PHRASES[kind](counts.get(kind)!));
  const text = parts.join(', ');
  const failed = steps.filter(step => !step.pending && isToolOutputError(step.content)).length;
  const running = [...steps].reverse().find(step => step.pending)?.label;
  return { text: text.charAt(0).toUpperCase() + text.slice(1), failed, ...(running ? { running } : {}) };
}
