/**
 * The conversation a nested chat starts with when it is asked to inherit the one it was started
 * from: the most recent part of that conversation, cut so that it begins with something the user
 * said and never ends in a half-finished tool call. It is a copy; the two chats share nothing
 * afterwards.
 */
import type { BaseMessage } from '@langchain/core/messages';
import { sanitizeMessageHistory } from '../session/sanitizeMessageHistory.js';

/** Messages copied at most. A longer conversation is cut to its most recent part. */
export const INHERITED_MESSAGES_LIMIT = 80;

/**
 * The messages a nested chat inherits.
 *
 * @param messages The starting chat's conversation as it stands (its running turn's own steps are not in it yet)
 * @param limit The most messages to copy
 */
export function inheritedConversation(messages: readonly BaseMessage[], limit: number = INHERITED_MESSAGES_LIMIT): BaseMessage[] {
  const recent = messages.slice(-Math.max(1, limit));
  // Begin where the user speaks: a copy that opened on a tool result or half an answer would confuse the model.
  const firstUser = recent.findIndex((message) => message.getType() === 'human');
  if (firstUser < 0) return [];
  // Repairs tool calls left without their results (and results without their calls) by the cut.
  return sanitizeMessageHistory(recent.slice(firstUser));
}
