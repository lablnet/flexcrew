/**
 * The record of Flex Pilot's past runs, for the history list and "plan it again". Pure and free
 * of Node imports. A record is text only: the user's task, the lines the planner wrote (as plain
 * text, bounded) and how the run ended; never a screenshot or audio, and never what was typed:
 * a typing line keeps its verb and target only, since typed text can be personal. Records read back from disk are checked again, since
 * the file can be edited.
 */

import { plainLine } from '../../../utils/text/plainLine.js';
import { isPilotMode, type PilotMode } from '../modes.js';
import type { PilotHostEvent } from '../desktop/pilotController.js';
import type { TaskStatus } from '../planner/taskRunner.js';

/** Most runs kept; the oldest go first. */
export const MAX_RUN_RECORDS = 50;
/** Most lines kept per run, and their longest length. */
export const MAX_RECORD_LINES = 60;
const MAX_LINE_CHARS = 300;
const MAX_TASK_CHARS = 4000;
const MAX_SUMMARY_CHARS = 500;
const MAX_APP_CHARS = 200;
const MAX_ID_CHARS = 128;

const STATUSES: readonly TaskStatus[] = ['done', 'asked', 'unverified', 'denied', 'stuck', 'max_turns', 'timeout', 'stopped', 'error', 'refused'];

export interface PilotRunLine {
  line: string;
  outcome: string;
}

export interface PilotRunRecord {
  id: string;
  task: string;
  mode: PilotMode;
  app: string | null;
  startedAt: number;
  endedAt: number;
  status: TaskStatus;
  summary: string;
  actions: number;
  lines: PilotRunLine[];
}

/** A typing line (`type "…"`, `type #3 "…"`, `write …`): the verb and target are kept. */
const TYPING_LINE = /^\s*(type|write)\b(\s+#\d+)?/i;

/** The line as a record keeps it: what was typed is left out. */
export function recordedLine(line: string): string {
  const typing = TYPING_LINE.exec(line);
  return typing ? `${typing[1]!.toLowerCase()}${typing[2] ?? ''} "…"` : line;
}

/** Builds one record per run from the controller's events. */
export class RunRecorder {
  private current: { id: string; task: string; mode: PilotMode; app: string | null; startedAt: number; lines: PilotRunLine[] } | null = null;

  constructor(private readonly now: () => number = Date.now) {}

  /** Feed an event; returns the finished run's record when `event` ends it. */
  feed(event: PilotHostEvent): PilotRunRecord | null {
    switch (event.type) {
      case 'state':
        if (this.current?.id !== event.view.id) {
          this.current = { id: event.view.id, task: event.view.task, mode: event.view.mode, app: event.view.app, startedAt: this.now(), lines: [] };
        } else if (!this.current.task && event.view.task) {
          this.current.task = event.view.task;
        }
        return null;
      case 'line': {
        const lines = this.current?.lines;
        if (lines) {
          lines.push({ line: plainLine(recordedLine(event.line), MAX_LINE_CHARS), outcome: plainLine(event.outcome, 40) });
          if (lines.length > MAX_RECORD_LINES) lines.shift();
        }
        return null;
      }
      case 'finished': {
        const run = this.current;
        if (!run || run.id !== event.id) return null;
        this.current = null;
        return clean({
          ...run,
          endedAt: this.now(),
          status: event.result.status,
          summary: event.result.summary,
          actions: event.result.commands,
        });
      }
      default:
        return null;
    }
  }
}

/** The list with `record` added, newest first and bounded. */
export function withRecord(records: readonly PilotRunRecord[], record: PilotRunRecord): PilotRunRecord[] {
  return [record, ...records.filter((r) => r.id !== record.id)].slice(0, MAX_RUN_RECORDS);
}

/** Records read back from disk: anything malformed is dropped, everything kept is bounded again. */
export function parseRunRecords(raw: unknown): PilotRunRecord[] {
  if (!Array.isArray(raw)) return [];
  const out: PilotRunRecord[] = [];
  for (const item of raw.slice(0, MAX_RUN_RECORDS)) {
    const record = parseRecord(item);
    if (record) out.push(record);
  }
  return out;
}

function parseRecord(item: unknown): PilotRunRecord | null {
  if (typeof item !== 'object' || item === null) return null;
  const r = item as Record<string, unknown>;
  if (typeof r.id !== 'string' || !r.id || r.id.length > MAX_ID_CHARS) return null;
  if (typeof r.task !== 'string' || !r.task.trim()) return null;
  if (!isPilotMode(r.mode)) return null;
  if (r.app !== null && typeof r.app !== 'string') return null;
  if (!isTime(r.startedAt) || !isTime(r.endedAt)) return null;
  if (!STATUSES.includes(r.status as TaskStatus)) return null;
  if (typeof r.summary !== 'string' || !Number.isSafeInteger(r.actions) || (r.actions as number) < 0) return null;
  if (!Array.isArray(r.lines)) return null;
  const lines = r.lines
    .filter((l): l is PilotRunLine => typeof l === 'object' && l !== null && typeof (l as PilotRunLine).line === 'string' && typeof (l as PilotRunLine).outcome === 'string')
    .slice(-MAX_RECORD_LINES);
  return clean({ id: r.id, task: r.task, mode: r.mode, app: r.app as string | null, startedAt: r.startedAt as number, endedAt: r.endedAt as number, status: r.status as TaskStatus, summary: r.summary, actions: r.actions as number, lines });
}

function isTime(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

/** Every text bounded; the task keeps its line breaks (it is the user's own request). */
function clean(record: PilotRunRecord): PilotRunRecord {
  return {
    ...record,
    task: record.task.slice(0, MAX_TASK_CHARS),
    app: record.app ? plainLine(record.app, MAX_APP_CHARS) || null : null,
    summary: plainLine(record.summary, MAX_SUMMARY_CHARS),
    lines: record.lines.map((l) => ({ line: plainLine(recordedLine(l.line), MAX_LINE_CHARS), outcome: plainLine(l.outcome, 40) })),
  };
}
