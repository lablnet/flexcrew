/**
 * What the Flex Pilot bar shows, built from the host's events. Pure: the
 * hook feeds events in, the bar draws the result. Text from the run (the
 * planner's lines and what it says) is shown as plain text, never markup.
 */

import type { FlaggedStep } from '@flexcrew/core/services/flexPilot/safety/flaggedSteps.js';
import type { BookTask } from '@flexcrew/core/services/flexPilot/tasks/taskBook.js';
import { formatUsd } from '@flexcrew/core/services/budget/usageBudget.js';
import type { FlexPilotMcpInfo, FlexPilotUsage } from '../../../shared/types/flexPilotBar.js';
import { describeStep, ROUTINE_LIMITS, type PilotRoutine, type PilotRoutinePlan } from '@flexcrew/core/services/flexPilot/routines/pilotRoutines.js';
import type { PilotMode } from '@flexcrew/core/services/flexPilot/modes.js';
import { MAX_HANDOFF_CHARS } from '../../../shared/flexPilotHandoff.js';
import { pilotPhaseLabel } from '@flexcrew/core/services/flexPilot/session/pilotPresence.js';
import { startRequestProblem } from '@flexcrew/core/services/flexPilot/session/startRequest.js';
import type { TaskResult } from '@flexcrew/core/services/flexPilot/planner/taskRunner.js';
import type { PilotRunRecord } from '@flexcrew/core/services/flexPilot/history/runHistory.js';
import type { PilotHostEvent, PilotView, RunTiming } from '@flexcrew/core/services/flexPilot/desktop/pilotController.js';

/** How many lines of the run the panel keeps. */
export const FLEX_PILOT_LOG_LIMIT = 200;

export interface FlexPilotLogEntry {
  id: number;
  kind: 'line' | 'said';
  text: string;
  outcome?: string;
  reason?: string;
}

export interface FlexPilotQuestion {
  id: string;
  summary: string;
  reason: string;
  /** When it ends as a no (wall clock, ms). */
  expiresAt: number;
  /** The countdown's full length, for a risky step; absent for a question with the plain limit. */
  countdownMs?: number;
  /** Held while the user reads it: the countdown stands still with `remainingMs` left. */
  held?: boolean;
  remainingMs?: number;
}

export interface FlexPilotPanel {
  view: PilotView | null;
  log: readonly FlexPilotLogEntry[];
  questions: readonly FlexPilotQuestion[];
  result: TaskResult | null;
  /** How long the finished run's actions took. */
  timing: RunTiming | null;
  /** The finished run as a routine the user may save, when it can be one. */
  routine: PilotRoutinePlan | null;
  /** The latest written answer of the run (the model's words), to read or copy. */
  answer: string | null;
  nextId: number;
}

export const EMPTY_PANEL: FlexPilotPanel = { view: null, log: [], questions: [], result: null, timing: null, routine: null, answer: null, nextId: 1 };

function withEntry(panel: FlexPilotPanel, entry: Omit<FlexPilotLogEntry, 'id'>): FlexPilotPanel {
  const log = [...panel.log, { ...entry, id: panel.nextId }].slice(-FLEX_PILOT_LOG_LIMIT);
  return { ...panel, log, nextId: panel.nextId + 1 };
}

/** The panel after one host event. A new run (a new id) starts from an empty log. */
export function reduceFlexPilot(panel: FlexPilotPanel, event: PilotHostEvent): FlexPilotPanel {
  switch (event.type) {
    case 'state':
      if (panel.view?.id !== event.view.id) return { ...EMPTY_PANEL, nextId: panel.nextId, view: event.view };
      return { ...panel, view: event.view };
    case 'line':
      return withEntry(panel, { kind: 'line', text: event.line, outcome: event.outcome, reason: event.reason });
    case 'said':
      return withEntry(panel, { kind: 'said', text: event.text });
    case 'answer':
      return { ...withEntry(panel, { kind: 'said', text: event.text }), answer: event.text };
    case 'confirm': {
      // The same question comes again when it is held or let go: it replaces the one shown.
      const question: FlexPilotQuestion = {
        id: event.id,
        summary: event.summary,
        reason: event.reason,
        expiresAt: event.expiresAt,
        ...(event.countdownMs !== undefined ? { countdownMs: event.countdownMs } : {}),
        ...(event.held !== undefined ? { held: event.held } : {}),
        ...(event.remainingMs !== undefined ? { remainingMs: event.remainingMs } : {}),
      };
      const known = panel.questions.some((q) => q.id === event.id);
      return { ...panel, questions: known ? panel.questions.map((q) => (q.id === event.id ? question : q)) : [...panel.questions, question] };
    }
    case 'confirm-ended':
      return { ...panel, questions: panel.questions.filter((q) => q.id !== event.id) };
    case 'finished':
      return { ...panel, result: event.result, timing: event.timing, routine: event.routine ?? null, questions: [] };
    default:
      return panel;
  }
}

/** What is left of a question's countdown at `now`: whole seconds (rounded up) and the share left; null without one. */
export function countdownLeft(question: FlexPilotQuestion, now: number): { seconds: number; fraction: number } | null {
  const total = question.countdownMs;
  if (total === undefined || !(total > 0)) return null;
  const left = Math.max(0, Math.min(total, question.held ? (question.remainingMs ?? 0) : question.expiresAt - now));
  return { seconds: Math.ceil(left / 1000), fraction: left / total };
}

/** What the bar says about an answer that did not count; null when it did. */
export function answerProblem(outcome: string): string | null {
  if (outcome === 'stale') return 'That question no longer applies; the task moved on.';
  if (outcome === 'early') return 'Read the step first, then choose.';
  return null;
}

/** The bar's switch between talking and typing: ⌘D on macOS, Ctrl+D elsewhere, nothing else held. */
export function isVoiceSwitchKey(event: Pick<KeyboardEvent, 'key' | 'metaKey' | 'ctrlKey' | 'altKey' | 'shiftKey'>, mac: boolean): boolean {
  const mod = mac ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey;
  return mod && !event.altKey && !event.shiftKey && event.key.toLowerCase() === 'd';
}

/** How the switch key and the mute button are named in the bar. */
export function voiceSwitchHint(mac: boolean): string {
  return mac ? '⌘D talk or type' : 'Ctrl+D talk or type';
}

/**
 * What the switch does now: listening goes back to typing (the words so far are kept, nothing
 * starts); typing starts listening, unless the microphone is muted or a task is running.
 */
export function voiceSwitch(state: { listening: boolean; muted: boolean; running: boolean }): 'start' | 'stop' | 'none' {
  if (state.listening) return 'stop';
  if (state.muted || state.running) return 'none';
  return 'start';
}

/** Whether a run is going on (the form is locked and Stop is offered). */
export function isRunning(panel: FlexPilotPanel): boolean {
  return panel.view !== null && panel.result === null;
}

export interface ModeChoice {
  mode: PilotMode;
  label: string;
  description: string;
}

/** The four modes, from the one that only shows to the one that takes the pointer; worded for people who do not know the protocol. */
export const MODE_CHOICES: readonly ModeChoice[] = [
  { mode: 'guide', label: 'Show me', description: 'Points at what to do on screen; you click yourself.' },
  { mode: 'dry-run', label: 'Plan only', description: 'Writes the steps it would take and does nothing.' },
  { mode: 'background', label: 'Background', description: 'Works in the app without taking over your mouse and keyboard.' },
  { mode: 'drive', label: 'Take over', description: 'Moves your pointer and types for you. You allow it for one app.' },
];

/** A run's phase in plain words (shared with the Crew). */
export const phaseLabel = pilotPhaseLabel;

const OUTCOME_LABELS: Readonly<Record<string, string>> = {
  dispatched: 'done',
  shown: 'shown',
  refused: 'refused',
  denied: 'not allowed',
  failed: 'failed',
  rejected: 'not understood',
  stopped: 'stopped',
  uncertain: 'not sure it worked',
};

/** Outcomes that went as planned: their lines need no explanation. */
const QUIET_OUTCOMES: ReadonlySet<string> = new Set(['dispatched', 'shown']);
/** Longest reason shown under a line; the full text stays in its tooltip. */
const MAX_REASON_CHARS = 200;

/** Why a line did not run as planned, to show under it; null for lines that went fine. */
export function lineReason(outcome: string | undefined, reason: string | undefined): string | null {
  const text = reason?.replace(/\s+/g, ' ').trim();
  if (!text || (outcome && QUIET_OUTCOMES.has(outcome))) return null;
  return text.length > MAX_REASON_CHARS ? `${text.slice(0, MAX_REASON_CHARS - 1)}…` : text;
}

export function outcomeLabel(outcome: string | undefined): string {
  return outcome ? OUTCOME_LABELS[outcome] ?? outcome : '';
}

const RESULT_LABELS: Readonly<Record<TaskResult['status'], string>> = {
  done: 'Done',
  asked: 'Flex Pilot has a question',
  unverified: 'Finished, but it could not check the result',
  denied: 'Ended: not allowed',
  stuck: 'Ended: it got stuck',
  max_turns: 'Ended: it took too many steps',
  timeout: 'Ended: it took too long',
  stopped: 'Stopped',
  error: 'Ended by a problem',
  refused: 'Refused',
};

/** Longest thing said aloud about a run. */
const MAX_SPOKEN_CHARS = 300;

/**
 * What to say aloud about a run the user started by speaking: what Flex Pilot says, that it has a
 * question (answered in the app, never by voice), and how it ended. Null for everything else.
 */
export function spokenUpdate(event: PilotHostEvent): string | null {
  const say = (text: string) => text.replace(/\s+/g, ' ').trim().slice(0, MAX_SPOKEN_CHARS) || null;
  switch (event.type) {
    case 'said':
    case 'answer':
      return say(event.text);
    case 'confirm':
      return say(`Flex Pilot asks: ${event.summary}. Answer in the Flex Pilot bar.`);
    case 'finished':
      return say(resultLine(event.result));
    default:
      return null;
  }
}

/** How many past runs the bar lists. */
export const HISTORY_ROWS = 5;

export interface HistoryRow {
  id: string;
  task: string;
  detail: string;
}

/** The newest past runs as rows: the task as one line, then how and when it ended. */
export function historyRows(records: readonly PilotRunRecord[], now: number): HistoryRow[] {
  return records.slice(0, HISTORY_ROWS).map((record) => ({
    id: record.id,
    task: record.task.replace(/\s+/g, ' ').trim(),
    detail: `${RESULT_LABELS[record.status] ?? record.status} · ${record.actions === 1 ? '1 action' : `${record.actions} actions`} · ${ago(now - record.endedAt)}`,
  }));
}

function ago(ms: number): string {
  const minutes = Math.floor(Math.max(0, ms) / 60_000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  return hours < 24 ? `${hours} h ago` : `${Math.floor(hours / 24)} d ago`;
}

/** One line for how a run ended. */
export function resultLine(result: TaskResult): string {
  const label = RESULT_LABELS[result.status] ?? result.status;
  return result.summary ? `${label}: ${result.summary}` : label;
}

/** Most actions a hand-over message lists. */
const HANDOFF_ACTIONS = 20;

/**
 * The message that hands a finished run over to a chat: the task, what Flex Pilot did and how it
 * ended. Only put in the new chat's box, never sent for the user; null while a run goes on.
 */
export function handoffPrompt(panel: FlexPilotPanel): string | null {
  if (!panel.view || !panel.result) return null;
  const done = panel.log.filter((entry) => entry.kind === 'line' && entry.outcome === 'dispatched').slice(-HANDOFF_ACTIONS);
  const parts = [
    `Continue a task Flex Pilot started on this computer: ${panel.view.task}`,
    panel.view.app ? `It worked in ${panel.view.app}.` : '',
    done.length ? `What it did:\n${done.map((entry) => `- ${entry.text}`).join('\n')}` : 'It did not act yet.',
    `How it ended: ${resultLine(panel.result)}`,
  ].filter(Boolean);
  const text = parts.join('\n\n');
  return text.length > MAX_HANDOFF_CHARS ? `${text.slice(0, MAX_HANDOFF_CHARS - 1)}…` : text;
}

/** One line on how quickly the run acted, from seeing the screen to posting an action; null with no action. */
export function timingLine(timing: RunTiming | null): string | null {
  const total = timing?.total;
  if (!total || total.count === 0) return null;
  const seconds = (ms: number) => `${(ms / 1000).toFixed(1)} s`;
  const actions = total.count === 1 ? '1 action' : `${total.count} actions`;
  return `${actions}, usually ${seconds(total.p50)} from seeing the screen to acting (slowest ${seconds(total.max)})`;
}

export interface FlexPilotForm {
  task: string;
  mode: PilotMode;
  /** The app the bar is aimed at (the one in front when it opened); empty means the whole screen. */
  app: string;
  driveConsent: boolean;
}

export const EMPTY_FORM: FlexPilotForm = { task: '', mode: 'background', app: '', driveConsent: false };

/** The request the form describes. An empty app means the whole screen; consent travels only for Drive. The speed comes from Settings. */
export function requestFromForm(form: FlexPilotForm): { task: string; mode: PilotMode; app: string | null; driveConsent?: boolean } {
  const app = form.app.trim() || null;
  return { task: form.task.trim(), mode: form.mode, app, ...(form.mode === 'drive' ? { driveConsent: form.driveConsent } : {}) };
}

/** What the bar is aimed at, in words. */
export function targetLabel(form: FlexPilotForm): string {
  return form.app.trim() || 'Whole screen';
}

/** The bar's one-line status: how the last run ended, the run now, why it cannot start, or ready. */
export function statusLine(panel: FlexPilotPanel, problem: string | null): string {
  if (panel.result) return resultLine(panel.result);
  if (panel.view) return `${phaseLabel(panel.view.phase)} · ${panel.view.steps === 1 ? '1 step' : `${panel.view.steps} steps`}`;
  return problem ?? 'Ready';
}

/** Whether starting this task should close the bar: Take over needs the screen it would cover. */
export function closesOnStart(form: FlexPilotForm): boolean {
  return form.mode === 'drive';
}

/** Whether words can be added to the run now: it is planning, acting or asking. */
export function canSteer(panel: FlexPilotPanel): boolean {
  const phase = panel.view?.phase;
  return isRunning(panel) && (phase === 'thinking' || phase === 'working' || phase === 'confirming');
}

/** Why the form cannot start yet, or null. The host checks again; this only guides the user. */
export function formProblem(form: FlexPilotForm): string | null {
  return startRequestProblem(requestFromForm(form));
}

/** The form after a change. Changing the app or leaving Drive takes consent back: it is given for one app. */
export function updateForm(form: FlexPilotForm, change: Partial<FlexPilotForm>): FlexPilotForm {
  const next = { ...form, ...change };
  if ((change.app !== undefined && change.app !== form.app) || (change.mode !== undefined && change.mode !== 'drive')) {
    if (change.driveConsent === undefined) next.driveConsent = false;
  }
  return next;
}

/** What the dialog knows about a spoken task at one moment. */
export interface SpokenTaskState {
  /** The user dictated into the task since the last start. */
  heard: boolean;
  listening: boolean;
  transcribing: boolean;
  running: boolean;
  /** Why the form cannot start, or null. */
  problem: string | null;
}

/**
 * Whether a spoken task should start now: the user spoke, the microphone is
 * off and the last words are written, nothing runs, and the form can start.
 * Drive still needs its consent box ticked, so speech never gives consent.
 */
export function spokenTaskReady(state: SpokenTaskState): boolean {
  return state.heard && !state.listening && !state.transcribing && !state.running && state.problem === null;
}

/** The task that runs saved routine `name`. */
export function routineTask(name: string): string {
  return `run ${name}`;
}

/** A routine's steps in words, for the user to review before saving. */
export function routineSteps(plan: PilotRoutinePlan): string[] {
  return plan.steps.map((step) => describeStep(step, plan.request));
}

/** The name a routine is offered under: the start of its request, cut at a word. */
export function defaultRoutineName(request: string): string {
  const words = request.trim().split(/\s+/);
  let name = '';
  for (const word of words) {
    const next = name ? `${name} ${word}` : word;
    if (next.length > 40) break;
    name = next;
  }
  return (name || request.trim()).slice(0, ROUTINE_LIMITS.nameChars);
}

export interface RoutineRow {
  name: string;
  detail: string;
  /** Its steps in words, for review. */
  steps: string[];
}

/** Saved routines as the bar lists them. */
export function routineRows(routines: readonly PilotRoutine[]): RoutineRow[] {
  return routines.map((r) => {
    const count = r.plan.steps.length;
    return { name: r.name, detail: `${count} ${count === 1 ? 'step' : 'steps'} · ${r.plan.app ?? 'the whole screen'}`, steps: routineSteps(r.plan) };
  });
}

const FLAGGED_OUTCOMES: Record<FlaggedStep['outcome'], string> = {
  allowed: 'you said yes',
  declined: 'not done: you said no or did not answer',
  refused: 'refused by the safety rules',
  planned: 'only planned',
};

export interface FlaggedRow {
  key: string;
  when: string;
  step: string;
  detail: string;
}

/** Flagged steps as Settings lists them. */
export function flaggedRows(steps: readonly FlaggedStep[]): FlaggedRow[] {
  return steps.map((s, i) => ({
    key: `${s.at}-${i}`,
    when: new Date(s.at).toLocaleString(),
    step: s.app ? `${s.line} in ${s.app}` : s.line,
    detail: `${s.reason} · ${FLAGGED_OUTCOMES[s.outcome]}`,
  }));
}

/** Today's spend for the bar's footer: against the daily limit when one is set. */
export function usageLine(usage: FlexPilotUsage | null): string | null {
  if (!usage) return null;
  return usage.dailyLimitUsd ? `Today ${formatUsd(usage.todayUsd)} of ${formatUsd(usage.dailyLimitUsd)}` : `Today ${formatUsd(usage.todayUsd)}`;
}

/** What finished run `id` cost, when it is the last one the host measured. */
export function taskCostLine(usage: FlexPilotUsage | null, id: string | undefined): string | null {
  if (!usage?.lastTask || !id || usage.lastTask.id !== id) return null;
  return `This task cost about ${formatUsd(usage.lastTask.usd)}.`;
}

export interface BookRow {
  id: number;
  title: string;
  detail: string;
  /** A planner's suggestion: it waits for the user's Start. */
  suggested: boolean;
}

/** The task book as the bar lists it. */
export function bookRows(tasks: readonly BookTask[]): BookRow[] {
  return tasks.map((t) => ({
    id: t.id,
    title: t.title,
    suggested: t.origin === 'model',
    detail: t.origin === 'model' ? 'Suggested by Flex Pilot: starts only if you press Start' : `Next, ${MODE_CHOICES.find((c) => c.mode === t.mode)?.label ?? t.mode}${t.app ? ` in ${t.app}` : ''}`,
  }));
}

/** Whether agents can reach Flex Pilot now, and what to do when they cannot. */
export function mcpStatusLine(info: Pick<FlexPilotMcpInfo, 'allowed' | 'listening'>): string {
  if (info.listening) return 'Ready: agents can reach Flex Pilot while FlexCrew is open.';
  if (info.allowed) return 'The switch is on but FlexCrew is not listening yet. Save Settings, or quit and reopen FlexCrew.';
  return 'Off: turn on "Let other programs use Flex Pilot" above and save. Until then, agents are told Flex Pilot is not available.';
}
