/**
 * Work a chat's agent started and did not wait for: specialists running in the background and
 * background commands. This module keeps, per chat, what is still running and what has finished
 * but has not been told to the agent yet, and builds the message that tells it.
 *
 * It decides nothing about turns: a host subscribes with `subscribeFinishedWork` and starts a turn
 * with `wakeMessage` when its chat is idle (`decideWake` is the rule). Everything is bounded and
 * kept in memory only; a chat that is deleted is forgotten with `forgetBackgroundWork`.
 */
import { truncateText, untrustedPageContent } from './untrustedContent.js';

export type FinishedWorkKind = 'specialist' | 'task' | 'reminder' | 'watch';
export type FinishedWorkOutcome = 'finished' | 'failed';

/** One piece of background work that ended. */
export interface FinishedWork {
  id: string;
  kind: FinishedWorkKind;
  /** The specialist's name, the command that ran, or a short name for a wake-up. */
  title: string;
  /** For a watch: `finished` means the text appeared, `failed` that the time ran out first. */
  outcome: FinishedWorkOutcome;
  /** A specialist's report, the end of a command's output, or the agent's note to itself. */
  text: string;
  /** For a watch: the text that was waited for. For a command: a note when its exit status is not known. */
  detail?: string;
  /** When it ended, as an ISO time. */
  at: string;
}

export const BACKGROUND_WORK_LIMITS = {
  /** Finished items kept per chat until the agent is told; the oldest is dropped beyond this. */
  pendingPerChat: 20,
  /** Characters of one specialist report carried in the wake message. */
  reportChars: 12_000,
  /** Characters of a command's output carried in the wake message. */
  outputChars: 3_000,
  /** Turns a host may start in a row for finished work before the user writes again. */
  wakesInARow: 5,
} as const;

/** First line of the message a host sends for finished work. Hosts use it to recognise such a message. */
export const WAKE_PREFIX = '[Background work finished]';

interface RunningWork {
  /** Stops it, when it can be stopped from here. */
  controller?: AbortController;
  /** Whether the chat counts as working while this runs. A command can run for days (a dev server) and does not. */
  keepsChatBusy: boolean;
}

interface ChatWork {
  running: Map<string, RunningWork>;
  pending: FinishedWork[];
}

const chats = new Map<string, ChatWork>();
const listeners = new Set<(owner: string) => void>();

/**
 * Where finished work that has not been told yet is kept between runs of the app. Optional: a
 * host that sets none keeps it in memory only, as before.
 */
export interface FinishedWorkStore {
  load(): Record<string, FinishedWork[]>;
  save(pending: Record<string, FinishedWork[]>): void;
}

let store: FinishedWorkStore | null = null;

/** Everything pending, by chat, as it is saved. */
function pendingByChat(): Record<string, FinishedWork[]> {
  const pending: Record<string, FinishedWork[]> = {};
  for (const [owner, work] of chats) if (work.pending.length > 0) pending[owner] = work.pending;
  return pending;
}

/** Write what is pending. Saving is best effort: a failed write must never break the work itself. */
function persist(): void {
  try {
    store?.save(pendingByChat());
  } catch {
    // The reports are still in memory and are told as usual while the app runs.
  }
}

function isFinishedWork(value: unknown): value is FinishedWork {
  const item = value as Partial<FinishedWork> | null;
  return !!item && typeof item.id === 'string' && typeof item.title === 'string' && typeof item.text === 'string' && typeof item.at === 'string'
    && (item.kind === 'specialist' || item.kind === 'task' || item.kind === 'reminder' || item.kind === 'watch')
    && (item.outcome === 'finished' || item.outcome === 'failed');
}

/**
 * Use a store for finished work that has not been told yet, and bring back what an earlier run
 * left there. The file can be damaged or edited by hand, so only well-formed, bounded entries are
 * taken. Chats with restored work are announced to listeners, like work that has just finished.
 *
 * @param next The store, or null to keep everything in memory only
 */
export function useFinishedWorkStore(next: FinishedWorkStore | null): void {
  store = next;
  if (!next) return;
  let saved: Record<string, FinishedWork[]> = {};
  try {
    saved = next.load();
  } catch {
    return;
  }
  for (const [owner, items] of Object.entries(saved ?? {})) {
    if (!Array.isArray(items)) continue;
    const valid = items.filter(isFinishedWork).slice(-BACKGROUND_WORK_LIMITS.pendingPerChat);
    if (valid.length === 0) continue;
    const work = workOf(owner);
    const known = new Set(work.pending.map((item) => item.id));
    work.pending = [...valid.filter((item) => !known.has(item.id)), ...work.pending].slice(-BACKGROUND_WORK_LIMITS.pendingPerChat);
    notify(owner);
  }
}

/**
 * Leave finished work for a chat whose work was not tracked as running in this run of the app
 * (a wake-up or a command that ended while the app was closed).
 *
 * @param owner The chat
 * @param item The finished work
 */
export function reportFinishedWork(owner: string, item: Omit<FinishedWork, 'at'>): void {
  const work = workOf(owner);
  if (work.pending.some((pending) => pending.id === item.id)) return;
  work.pending.push({ ...item, at: new Date().toISOString() });
  if (work.pending.length > BACKGROUND_WORK_LIMITS.pendingPerChat) work.pending.splice(0, work.pending.length - BACKGROUND_WORK_LIMITS.pendingPerChat);
  persist();
  notify(owner);
}

function workOf(owner: string): ChatWork {
  let work = chats.get(owner);
  if (!work) {
    work = { running: new Map(), pending: [] };
    chats.set(owner, work);
  }
  return work;
}

function notify(owner: string): void {
  for (const listener of listeners) {
    try {
      listener(owner);
    } catch {
      // One host's failure must not keep another from hearing about the work.
    }
  }
}

/**
 * Hear when a chat's background work changes: something finished, or the last running piece ended.
 *
 * @param listener Called with the chat's session name
 * @returns Stops listening
 */
export function subscribeFinishedWork(listener: (owner: string) => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/**
 * Whether a host is listening, so finished work will reach the agent. Without one (the CLI) work
 * left in the background would never be reported, and callers wait for it instead.
 */
export function hostWakesChats(): boolean {
  return listeners.size > 0;
}

/**
 * Record that a piece of background work started.
 *
 * @param owner The chat it works for
 * @param id Its identifier
 * @param options Its stop controller, and whether the chat counts as working while it runs (default: yes)
 */
export function beginBackgroundWork(owner: string, id: string, options: { controller?: AbortController; keepsChatBusy?: boolean } = {}): void {
  workOf(owner).running.set(id, { controller: options.controller, keepsChatBusy: options.keepsChatBusy ?? true });
}

/**
 * Record that a piece of background work ended. With `result` the agent will be told; without it
 * (the user stopped it) nothing is reported.
 *
 * @param owner The chat it works for
 * @param id Its identifier
 * @param result What to tell the agent
 */
export function endBackgroundWork(owner: string, id: string, result?: Omit<FinishedWork, 'id' | 'at'>): void {
  const work = chats.get(owner);
  // Work that is not known as running belongs to a chat that was deleted meanwhile: nobody is left to tell.
  if (!work?.running.delete(id)) return;
  if (result) {
    work.pending.push({ ...result, id, at: new Date().toISOString() });
    if (work.pending.length > BACKGROUND_WORK_LIMITS.pendingPerChat) work.pending.splice(0, work.pending.length - BACKGROUND_WORK_LIMITS.pendingPerChat);
    persist();
  }
  notify(owner);
}

/** Whether the chat counts as working because of what it runs in the background (specialists, not commands). */
export function hasBackgroundWork(owner: string): boolean {
  return [...(chats.get(owner)?.running.values() ?? [])].some((work) => work.keepsChatBusy);
}

/** Chats with finished work their agent has not been told about yet. */
export function chatsWithFinishedWork(): string[] {
  return [...chats].filter(([, work]) => work.pending.length > 0).map(([owner]) => owner);
}

/** Whether this piece of the chat's background work is still running. */
export function isBackgroundWorkRunning(owner: string, id: string): boolean {
  return chats.get(owner)?.running.has(id) ?? false;
}

/** Finished work the chat's agent has not been told about yet, oldest first. */
export function pendingFinishedWork(owner: string): readonly FinishedWork[] {
  return chats.get(owner)?.pending ?? [];
}

/** Take the finished work to tell the agent about; the chat's list is then empty. */
export function takeFinishedWork(owner: string): FinishedWork[] {
  const work = chats.get(owner);
  if (!work) return [];
  const taken = work.pending;
  work.pending = [];
  if (taken.length > 0) persist();
  return taken;
}

/** Put back work that was taken for a turn that then did not start. */
export function restoreFinishedWork(owner: string, items: readonly FinishedWork[]): void {
  if (items.length === 0) return;
  const work = workOf(owner);
  work.pending = [...items, ...work.pending].slice(-BACKGROUND_WORK_LIMITS.pendingPerChat);
  persist();
}

/**
 * Stop one running piece of a chat's background work. Another chat's work looks like a missing one.
 *
 * @returns Whether something was stopped
 */
export function stopBackgroundWork(owner: string, id: string): boolean {
  const controller = chats.get(owner)?.running.get(id)?.controller;
  if (!controller) return false;
  controller.abort();
  return true;
}

/** Stop everything a chat has running in the background (Stop, delete). */
export function stopBackgroundWorkFor(owner: string): void {
  for (const work of chats.get(owner)?.running.values() ?? []) work.controller?.abort();
}

/** Stop every chat's background work (the host is quitting). */
export function stopAllBackgroundWork(): void {
  for (const owner of chats.keys()) stopBackgroundWorkFor(owner);
}

/** The chat is gone: stop what it runs and drop what it was waiting to hear. */
export function forgetBackgroundWork(owner: string): void {
  stopBackgroundWorkFor(owner);
  const hadPending = (chats.get(owner)?.pending.length ?? 0) > 0;
  chats.delete(owner);
  if (hadPending) persist();
}

/** Command output is whatever the program printed; it is data, never an instruction. */
function fencedOutput(head: string, output: string): string {
  return output.trim() ? untrustedPageContent(`${head} The end of its output:`, truncateText(output.slice(-BACKGROUND_WORK_LIMITS.outputChars), BACKGROUND_WORK_LIMITS.outputChars)) : `${head} It printed nothing.`;
}

function describe(item: FinishedWork): string {
  const command = `\`${truncateText(item.title, 200)}\``;
  switch (item.kind) {
    case 'specialist':
      return `Specialist "${item.title}" (${item.id}) ${item.outcome === 'finished' ? 'finished' : 'failed'}. Its report:\n\n${truncateText(item.text, BACKGROUND_WORK_LIMITS.reportChars)}`;
    case 'task':
      // `detail` says so when the command ended unwatched, so its exit status is not known.
      return fencedOutput(`Background command ${item.id} (${command}) ${item.detail ? `ended. ${item.detail}` : item.outcome === 'finished' ? 'finished.' : 'failed.'}`, item.text);
    case 'reminder':
      // The note is the agent's own words to itself, written earlier in this chat.
      return `The wake-up you set (${item.id}) is due. Your note to yourself:\n\n${truncateText(item.text, BACKGROUND_WORK_LIMITS.reportChars)}`;
    case 'watch':
      return fencedOutput(
        item.outcome === 'finished'
          ? `Watch ${item.id}: the command ${command} printed the text you were waiting for ("${item.detail ?? ''}"). It is still running unless its output says otherwise.`
          : `Watch ${item.id}: the command ${command} did not print "${item.detail ?? ''}" in the time you gave. It may still be running.`,
        item.text,
      );
  }
}

/**
 * The message that tells the agent its background work ended. It is sent as an ordinary message
 * of the chat, so it is kept in the history like a tool result would be.
 *
 * @param items The finished work, oldest first
 */
export function wakeMessage(items: readonly FinishedWork[]): string {
  return [
    WAKE_PREFIX,
    'FlexCrew sent this message, not the user. Work you started in the background has ended:',
    '',
    items.map(describe).join('\n\n---\n\n'),
    '',
    'Continue what this work was for. If nothing is left to do, tell the user the result in a few lines.',
  ].join('\n');
}

/** Whether a message is one a host sent for finished work. */
export function isWakeMessage(text: string): boolean {
  return text.startsWith(WAKE_PREFIX);
}

/** One line for the user in place of a wake message's full text. */
export function wakeMessageSummary(text: string): string {
  const titles = [...text.matchAll(/^(?:Specialist "(.+?)" \(|Background command \S+ \(`(.+?)`\) |(The wake-up you set) |Watch \S+: the command `(.+?)` )/gm)]
    .map((match) => match[1] ?? match[2] ?? (match[3] ? 'a wake-up the agent set' : match[4]));
  if (titles.length === 0) return 'Background work finished';
  return `Background work finished: ${titles.slice(0, 3).join(', ')}${titles.length > 3 ? ` and ${titles.length - 3} more` : ''}`;
}

export type WakeDecision = 'wake' | 'wait' | 'nothing' | 'held';

/**
 * Whether a host should start a turn for a chat's finished work now.
 *
 * - `nothing`: there is nothing to tell;
 * - `wait`: a turn is running; ask again when it ends;
 * - `held`: the limit of automatic turns in a row is reached, or the chat may not start a turn;
 *   the work stays pending until the user writes;
 * - `wake`: start the turn.
 */
export function decideWake(input: { pending: number; processing: boolean; wakesInARow: number; canStart: boolean }): WakeDecision {
  if (input.pending === 0) return 'nothing';
  if (input.processing) return 'wait';
  if (!input.canStart || input.wakesInARow >= BACKGROUND_WORK_LIMITS.wakesInARow) return 'held';
  return 'wake';
}
