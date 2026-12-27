import type { ChatMessage } from '@flexcrew/client/types/chat.js';
import { MAX_EDIT_LENGTH } from '@flexcrew/core/utils/editLimits.js';

export { MAX_EDIT_LENGTH };

type Branch = NonNullable<ChatMessage['branch']>;

/** A message can be edited when it is one of your own, has a stable id, and nothing is running. */
export function canEditMessage(message: Pick<ChatMessage, 'role' | 'sourceId'>, options: { available: boolean; busy: boolean }): boolean {
  return options.available && !options.busy && message.role === 'user' && !!message.sourceId;
}

/** Why an edited draft can't be sent, or null when it can. */
export function validateEditedText(draft: string): string | null {
  const text = draft.trim();
  if (!text) return 'A message can’t be empty.';
  if (text.startsWith('/')) return 'Commands can’t be used when editing a message.';
  if (text.length > MAX_EDIT_LENGTH) return 'That message is too long.';
  return null;
}

/** Sending is only useful when the text actually changed and is valid. */
export function canSendEdit(original: string, draft: string): boolean {
  return validateEditedText(draft) === null && draft.trim() !== original.trim();
}

/** "2 / 3" for the version switcher. */
export function versionLabel(branch: Branch): string {
  return `${branch.position} / ${branch.count}`;
}

/** 0-based version index to move to, or null at either end (the arrow is then disabled). */
export function neighborVersion(branch: Branch, direction: 'previous' | 'next'): number | null {
  const current = branch.position - 1;
  const target = direction === 'previous' ? current - 1 : current + 1;
  return target >= 0 && target < branch.count ? target : null;
}

export interface RetryTarget {
  /** Id of the assistant reply that offers Retry. */
  reply: string;
  /** Text of the user prompt that produced it. */
  prompt: string;
  /** Id of that prompt when it can be re-run as a new version (not a slash command). */
  sourceId?: string;
}

/** The latest assistant reply and the user prompt before it, or null when there is nothing to retry. */
export function findRetryTarget(messages: ChatMessage[]): RetryTarget | null {
  for (let i = messages.length - 1; i >= 0; i--) {
    if (messages[i]!.role !== 'assistant') continue;
    for (let j = i - 1; j >= 0; j--) {
      const prompt = messages[j]!;
      if (prompt.role === 'user') return { reply: messages[i]!.id, prompt: prompt.content, sourceId: prompt.sourceId };
    }
    return null;
  }
  return null;
}

/**
 * For each assistant reply, the id of the first of your messages after it: a fork copies the chat
 * up to (not including) that message, and "Rewind to here" edits it. A reply with no message of
 * yours after it is left out, because it is already where the chat ends.
 */
export function userMessageAfterReplies(messages: ChatMessage[]): Map<string, string> {
  const after = new Map<string, string>();
  let next: string | undefined;
  for (let i = messages.length - 1; i >= 0; i--) {
    const message = messages[i]!;
    if (message.role === 'user' && message.sourceId) next = message.sourceId;
    else if (message.role === 'assistant' && next) after.set(message.id, next);
  }
  return after;
}

/**
 * Retry re-asks the same prompt. Where the prompt can be versioned it becomes a new version of that
 * message (so the chat isn't cluttered with a duplicate question); otherwise, or if that fails, it is re-sent.
 */
export async function runRetry(
  target: RetryTarget,
  actions: { edit?: (id: string, text: string) => Promise<string | null>; resend?: (prompt: string) => void },
): Promise<void> {
  if (target.sourceId && actions.edit) {
    if ((await actions.edit(target.sourceId, target.prompt)) === null) return;
  }
  actions.resend?.(target.prompt);
}
