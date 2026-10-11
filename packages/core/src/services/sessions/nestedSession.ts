/**
 * A nested chat: a task an agent starts in a chat of its own, which works in the background and is
 * listed under the chat that started it. The host implements the port (it owns the chats); core
 * owns the rules: who may start one, what the user is asked, what the card may show and what the
 * starting chat is told when the nested chat's first turn ends.
 *
 * No Node imports: the desktop renderer validates the card with this file.
 */
import { normalizeSuggestedTask, type SuggestedTask } from './suggestedTask.js';

export const NESTED_SESSION_LIMITS = {
  /** How much of the task the approval shows before it is cut. */
  approvalPromptChars: 2000,
  /** How much of the nested chat's last reply goes into the note for the chat that started it. */
  reportChars: 3000,
  nameChars: 255,
} as const;

/** Chat kinds that may start a nested chat (the kinds whose primary agent has the tool). */
const NESTING_KINDS: readonly string[] = ['build', 'cowork'];

/**
 * The same shape as a suggested task (a short title, complete instructions, "in its own worktree"),
 * plus whether the new chat starts with a copy of the conversation it was started from.
 */
export type NestedSessionRequest = SuggestedTask & { inheritConversation?: boolean };

/** A tool argument as a request, or null when it has no title, no prompt, or the prompt is a slash command. */
export function normalizeNestedSessionRequest(value: unknown): NestedSessionRequest | null {
  const task = normalizeSuggestedTask(value);
  if (!task) return null;
  // Only the agent's own `context: "conversation"` asks for it; a card (message text) never does.
  return (value as { context?: unknown } | null)?.context === 'conversation' ? { ...task, inheritConversation: true } : task;
}

export type NestedSessionResult =
  | { status: 'started'; sessionName: string; title: string; worktree: boolean }
  | { status: 'refused'; reason: string };

/** What the host provides. `fromSession` is the calling agent's own chat, taken from the agent, never from model text. */
export interface NestedSessionStarter {
  /** Why `fromSession` cannot start a nested chat right now, or null. Asked before the user is. */
  refusal(fromSession: string): string | null;
  /** Create the chat, link it under `fromSession`, start its first turn and leave `fromSession` open. */
  start(fromSession: string, request: NestedSessionRequest): Promise<NestedSessionResult>;
}

let starter: NestedSessionStarter | null = null;

export function setNestedSessionStarter(next: NestedSessionStarter | null): void {
  starter = next;
}

export function getNestedSessionStarter(): NestedSessionStarter | null {
  return starter;
}

export interface NestedSessionFacts {
  /** The chat open in the main window, or undefined when none is ready. */
  open: { name: string; mode: string; remote: boolean } | undefined;
  /** The chat asking. */
  fromSession: string;
  /** The asking chat was itself started as a nested chat. */
  fromNested: boolean;
  /** The "maximum running chats" limit is reached. */
  atCap: boolean;
}

/** Why a nested chat cannot be started right now (a sentence for the agent to relay), or null. */
export function nestedSessionRefusal(facts: NestedSessionFacts): string | null {
  if (!facts.open) return 'FlexCrew is not ready yet.';
  // Starting one briefly shows the new chat in the main window and comes back, so the asking chat must be the one shown there.
  if (facts.open.name !== facts.fromSession) return 'A nested chat can only be started from the chat that is open in the main window. Do the task here, or use suggest_task.';
  if (!NESTING_KINDS.includes(facts.open.mode)) return 'A nested chat can only be started from a Code or Cowork chat.';
  if (facts.open.remote) return 'This chat works on another machine, so it cannot start a nested chat. Do the task here, or use suggest_task.';
  // One level deep, like subagents: a nested chat that starts chats of its own could fan out without the user seeing it.
  if (facts.fromNested) return 'This chat was itself started by another chat, so it cannot start nested chats. Do the task here, or use suggest_task.';
  if (facts.atCap) return 'Too many chats are already running. Wait for one to finish, or do the task here.';
  return null;
}

/** What the user is shown before a nested chat starts: the whole request, cut only when very long. */
export function nestedSessionApprovalText(request: NestedSessionRequest): string {
  const limit = NESTED_SESSION_LIMITS.approvalPromptChars;
  const prompt = request.prompt.length > limit ? `${request.prompt.slice(0, limit)}… [${request.prompt.length - limit} more characters]` : request.prompt;
  return [
    `[start nested chat] ${request.title}`,
    request.worktree ? 'It works in the background in its own Git worktree, with its own approvals and spending limits.' : 'It works in the background in this chat\'s folder, with its own approvals and spending limits.',
    ...(request.inheritConversation ? ['It starts with a copy of this conversation, so it knows what was said and found here.'] : []),
    '',
    prompt,
  ].join('\n');
}

/** What the starting agent gets back once the nested chat is working. */
export function nestedSessionStarted(result: Extract<NestedSessionResult, { status: 'started' }>): string {
  return `[OK] Started "${result.title}" in a nested chat (${result.sessionName})${result.worktree ? ' in its own worktree' : ''}. ` +
    'It works in the background and the user sees it under this chat in the chat list. When its turn ends, its last reply is left here as a note for the user; ' +
    'you are not told by yourself, so do not wait for it. If the user asks how it went, read it with read_session. Carry on with your own work, or end your turn.';
}

/** Data of the card drawn where a nested chat was started. Everything else on the card (state, current title) is looked up live. */
export interface NestedSessionCardData {
  sessionName: string;
  title: string;
}

/** Card data rebuilt from message text: a plausible chat name and a short one-line title, or null. */
export function parseNestedSessionCard(value: unknown): NestedSessionCardData | null {
  if (!value || typeof value !== 'object') return null;
  const raw = value as Record<string, unknown>;
  const sessionName = typeof raw.sessionName === 'string' ? raw.sessionName : '';
  const title = typeof raw.title === 'string' ? raw.title.replace(/\s+/g, ' ').trim() : '';
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(sessionName) || sessionName.length > NESTED_SESSION_LIMITS.nameChars) return null;
  if (!title || title.length > 200) return null;
  return { sessionName, title };
}

/**
 * The note left in the starting chat when the nested chat's first turn ends. A note like any other:
 * its user reads it and decides whether to pass it to the assistant.
 */
export function nestedSessionReport(title: string, lastReply: string | null): string {
  const reply = (lastReply ?? '').trim();
  if (!reply) return `The nested chat "${title}" ended its turn without a reply. Open it to see what happened.`;
  const limit = NESTED_SESSION_LIMITS.reportChars;
  const shown = reply.length > limit ? `${reply.slice(0, limit)}… [${reply.length - limit} more characters; open the chat for the rest]` : reply;
  return `The nested chat "${title}" finished its turn. Its last reply:\n\n${shown}`;
}
