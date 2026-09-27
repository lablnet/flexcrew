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

/**
 * What remembers that a reply was sent: the main chat it went to and its text. The same words in
 * another chat (a short "Done.") are a different reply and can still be sent there.
 */
export function sentReplyKey(mainSession: string, text: string): string {
  return `${mainSession}\n${text}`;
}

/** Shown when the main chat's queue would not take a hand-off (it is full, or busy with a command). */
export const HAND_OVER_REFUSED = 'The main chat cannot take this right now. Try again in a moment.';
