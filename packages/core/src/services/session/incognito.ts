/**
 * Incognito chats: the rules every host shares. An incognito chat is never saved (no transcript, no
 * checkpoints, no automatic title), has no agent memory (`hasAgentMemory`), and ends when the user
 * leaves it: the host then forgets everything it kept for the chat. The host keeps which chats are
 * incognito in memory only and sets `AgentConfig.incognito`.
 */
import type { AgentMode } from '../../types/agent.js';

/** Kinds of chat that can be incognito: conversations, not documents (Design, Diagram, Finance and DataHub keep work by design). */
export const INCOGNITO_MODES: ReadonlySet<AgentMode> = new Set<AgentMode>(['chat', 'build', 'cowork']);

export function canStartIncognito(mode: AgentMode): boolean {
  return INCOGNITO_MODES.has(mode);
}

/**
 * Tools an incognito chat never gets, because each would carry its words into something that is
 * saved: a note in another chat's inbox, or a new chat started with its conversation.
 */
export const INCOGNITO_BLOCKED_TOOLS = ['send_session_message', 'start_session'] as const;
