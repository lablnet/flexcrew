import type { AgentMode } from '@flexcrew/core/types/agent.js';
import { isSlashCommand } from './slashCommands.js';

/** The longest text "Use in main chat" puts in the main composer (the composer's own limit). */
export const MAX_MAIN_COMPOSER_TEXT = 20_000;

/**
 * What a side-chat reply becomes in the main chat's box: the reply, trimmed, or null when there is nothing to put
 * there. It is only ever placed in the box; the user decides whether to send it.
 */
export function textForMainComposer(reply: unknown): string | null {
  if (typeof reply !== 'string') return null;
  const text = reply.trim();
  if (!text) return null;
  return text.length > MAX_MAIN_COMPOSER_TEXT ? text.slice(0, MAX_MAIN_COMPOSER_TEXT) : text;
}

/**
 * The second button on a suggested-task card. In the main chat it runs the task "here"; in Side
 * Chat "here" is a temporary branch, so the same button hands the task to the main chat instead.
 * Either way it sends only through the main chat's own queue, as if the user had typed it there.
 */
export function suggestedTaskHereAction(inSideChat: boolean): { label: string; title: string; done: string } {
  return inSideChat
    ? { label: 'Send to main chat', title: 'Send this task to the main chat, which starts on it. It waits if that chat is busy.', done: 'Sent to the main chat' }
    : { label: 'Do it here', title: 'Send this task to the current chat', done: 'Sent to this chat' };
}

/**
 * Whether a reply or a suggested task may be sent to a chat with one click. A slash command is
 * never sent this way: it would act on the chat (clear it, switch its mode) instead of being a
 * message, and text written by an assistant must not get to do that.
 */
export function canHandOver(text: unknown): boolean {
  const message = textForMainComposer(text);
  return !!message && !isSlashCommand(message);
}

/** How much of a reply "Ask in side chat" quotes; a side question is about one point, not the whole reply. */
export const MAX_SIDE_CHAT_QUOTE = 2_000;

/**
 * The question "Ask in side chat" starts with: the reply quoted (shortened when long), then an
 * empty line for the user's question. Null when the reply has no text. It is only placed in Side
 * Chat's box; nothing is sent until the user does.
 */
export function quoteForSideChat(reply: unknown): string | null {
  if (typeof reply !== 'string' || !reply.trim()) return null;
  const text = reply.trim();
  const quoted = text.length > MAX_SIDE_CHAT_QUOTE ? `${text.slice(0, MAX_SIDE_CHAT_QUOTE).trimEnd()}…` : text;
  return `${quoted.split(/\r?\n/).map(line => `> ${line}`).join('\n')}\n\n`;
}

/**
 * A question waiting for Side Chat's box: "Ask in side chat" sets it and opens Side Chat, whose
 * composer takes it once it is showing (it may not be mounted yet when the button is pressed).
 */
let pendingSideChatQuestion: string | null = null;

export function setSideChatQuestion(text: string): void {
  pendingSideChatQuestion = text;
}

/** The waiting question, removed so it is used once. */
export function takeSideChatQuestion(): string | null {
  const text = pendingSideChatQuestion;
  pendingSideChatQuestion = null;
  return text;
}

/** Finance sends only text to its agent, so a hand-off with files would lose them there. */
export function mainChatTakesFiles(mode: AgentMode | undefined): boolean {
  return mode !== 'finance';
}

/**
 * Why the draft in the Side Chat box cannot be handed to the main chat, or null when it can.
 * The user's own text is never cut short, so a draft over the limit is refused instead.
 */
export function handOverProblem(draft: string, fileCount: number, takesFiles: boolean): string | null {
  const text = draft.trim();
  if (!text && fileCount === 0) return 'Type something or attach a file first.';
  if (text.length > MAX_MAIN_COMPOSER_TEXT) return `This is longer than a message can be (${MAX_MAIN_COMPOSER_TEXT.toLocaleString('en-US')} characters). Shorten it first.`;
  if (isSlashCommand(text)) return 'Commands run in the chat you type them in. Type this one in the main chat.';
  if (fileCount > 0 && !takesFiles) return 'This main chat cannot take files. Remove them, or attach them in the main chat.';
  return null;
}

/** Shown when the main chat's queue would not take a hand-off (it is full, or busy with a command). */
export const HAND_OVER_REFUSED = 'The main chat cannot take this right now. Try again in a moment.';
