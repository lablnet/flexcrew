/**
 * What the app shows about chats other than the open one: which are working, which finished in
 * the background, and which are waiting for the user (the approvals inbox). Pure: the host gives
 * the facts, this shapes them for the sidebar and the inbox.
 */

export type SessionWaitKind = 'approval' | 'question' | 'limit';

/** One thing a background chat is waiting on. The inbox only lists it; answering happens in the chat. */
export interface SessionWaitItem {
  sessionName: string;
  kind: SessionWaitKind;
  /** Short, plain description (the first line of the request, bounded). */
  summary: string;
}

export interface SessionActivity {
  /** Chats with a turn in progress, the open one included. */
  running: string[];
  /** Chats whose background turn ended and that have not been opened since. */
  finished: string[];
  /** Background chats that need the user, oldest first. */
  waiting: SessionWaitItem[];
}

export const NO_SESSION_ACTIVITY: SessionActivity = { running: [], finished: [], waiting: [] };

interface PendingLike {
  kind: 'approval' | 'question';
  details?: string;
  questions?: Array<{ question: string }>;
}

export interface SessionActivityFacts {
  /** The chat that is open; its own approvals are shown in the chat, not in the inbox. */
  open: string | undefined;
  running: readonly string[];
  finished: readonly string[];
  background: ReadonlyArray<{ sessionName: string; interactions: readonly PendingLike[]; budgetPause?: string }>;
}

const MAX_SUMMARY_CHARS = 140;

function summarize(text: string | undefined, fallback: string): string {
  const line = (text ?? '').split('\n').map(part => part.trim()).find(Boolean) ?? fallback;
  return line.length > MAX_SUMMARY_CHARS ? `${line.slice(0, MAX_SUMMARY_CHARS - 1)}…` : line;
}

export function buildSessionActivity(facts: SessionActivityFacts): SessionActivity {
  const waiting: SessionWaitItem[] = [];
  for (const chat of facts.background) {
    if (chat.sessionName === facts.open) continue;
    for (const item of chat.interactions) {
      waiting.push(item.kind === 'approval'
        ? { sessionName: chat.sessionName, kind: 'approval', summary: summarize(item.details, 'Needs your approval') }
        : { sessionName: chat.sessionName, kind: 'question', summary: summarize(item.questions?.[0]?.question, 'Has a question for you') });
    }
    if (chat.budgetPause) waiting.push({ sessionName: chat.sessionName, kind: 'limit', summary: summarize(chat.budgetPause, 'Paused at a spending limit') });
  }
  return { running: [...new Set(facts.running)], finished: facts.finished.filter(name => name !== facts.open), waiting };
}

export type SessionIndicator = 'waiting' | 'running' | 'finished' | null;

/** The one indicator a chat's sidebar row shows; waiting for the user wins over working. */
export function sessionIndicator(activity: SessionActivity, sessionName: string): SessionIndicator {
  if (activity.waiting.some(item => item.sessionName === sessionName)) return 'waiting';
  if (activity.running.includes(sessionName)) return 'running';
  if (activity.finished.includes(sessionName)) return 'finished';
  return null;
}

export function sessionIndicatorLabel(indicator: SessionIndicator): string {
  if (indicator === 'waiting') return 'Waiting for you';
  if (indicator === 'running') return 'Working';
  if (indicator === 'finished') return 'Finished while you were away';
  return '';
}

/** Chats in the inbox, each once, in the order they started waiting. */
export function waitingChats(activity: SessionActivity): Array<{ sessionName: string; items: SessionWaitItem[] }> {
  const byChat = new Map<string, SessionWaitItem[]>();
  for (const item of activity.waiting) byChat.set(item.sessionName, [...(byChat.get(item.sessionName) ?? []), item]);
  return [...byChat].map(([sessionName, items]) => ({ sessionName, items }));
}

export function waitKindLabel(kind: SessionWaitKind): string {
  return kind === 'approval' ? 'Approval' : kind === 'question' ? 'Question' : 'Paused';
}
