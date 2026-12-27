import type { AgentInstance } from '@flexcrew/core/types/agent_instance.js';
import { sanitizeMessageHistory } from '@flexcrew/core/services/session/sanitizeMessageHistory.js';

type BaseMessage = AgentInstance['context']['state']['messages'][number];

/**
 * "Fork" on a reply: a new chat that starts with this chat's conversation up to that reply, in the
 * same mode and folder, listed under the chat it came from. The original chat is not changed.
 *
 * This is the conversation fork every mode gets. A Code chat's Timeline also has "Fork from here",
 * which adds a worktree with the files as they were at that turn.
 */

export interface ForkSource {
  sessionName: string;
  mode: string;
  processing: boolean;
  /** A chat on another machine: forking it is not offered yet. */
  remote?: boolean;
  /** An incognito chat: a fork would be a saved copy of it, so it cannot be forked. */
  incognito?: boolean;
  messages: readonly BaseMessage[];
}

export interface ChatForkDeps {
  /** The open chat, or null when there is none. */
  open(): ForkSource | null;
  newChatName(mode: string): string;
  /** Creates the chat in the same mode and folder, and opens it. */
  createChat(mode: string, name: string): Promise<void>;
  /** Puts `messages` into the chat that is open now (the new one) and saves them. */
  seedOpenChat(messages: BaseMessage[]): Promise<void>;
  recordFork(parent: string, child: string): void;
  /** Gives the new chat a title such as "… (fork)"; failures are ignored. */
  setTitle(name: string, title: string): Promise<void>;
  titleOf(name: string): Promise<string | null | undefined>;
}

export type ForkResult = { ok: true; sessionName: string } | { ok: false; error: string };

/**
 * The conversation a fork starts with: everything before `beforeMessageId` (your first message
 * after the chosen reply), or the whole chat when it is absent. Unfinished tool calls at the cut
 * are repaired so the new chat's first turn is valid. Returns null for an id that is not one of
 * your messages in this chat.
 */
export function conversationUpTo(messages: readonly BaseMessage[], beforeMessageId?: string): BaseMessage[] | null {
  if (!beforeMessageId) return sanitizeMessageHistory([...messages]);
  const index = messages.findIndex(message => message.id === beforeMessageId);
  if (index < 0 || messages[index]!.getType() !== 'human') return null;
  return sanitizeMessageHistory(messages.slice(0, index));
}

export function createChatForker(deps: ChatForkDeps) {
  let busy = false;
  return {
    async fork(sessionName: string, beforeMessageId?: string): Promise<ForkResult> {
      if (busy) return { ok: false, error: 'A fork is already being made.' };
      const source = deps.open();
      if (!source || source.sessionName !== sessionName) return { ok: false, error: 'Open the chat you want to fork first.' };
      if (source.processing) return { ok: false, error: 'Wait for the reply to finish, then fork.' };
      if (source.remote) return { ok: false, error: 'Forking a chat on another machine isn’t available yet.' };
      if (source.incognito) return { ok: false, error: 'An incognito chat cannot be forked: the new chat would be saved.' };
      const conversation = conversationUpTo(source.messages, beforeMessageId);
      if (!conversation) return { ok: false, error: 'That reply is no longer in this chat.' };
      if (!conversation.length) return { ok: false, error: 'There is nothing to fork yet.' };
      busy = true;
      try {
        const name = deps.newChatName(source.mode);
        await deps.createChat(source.mode, name);
        await deps.seedOpenChat(conversation);
        deps.recordFork(sessionName, name);
        const title = await deps.titleOf(sessionName).catch(() => undefined);
        await deps.setTitle(name, `${title ?? 'Chat'} (fork)`).catch(() => undefined);
        return { ok: true, sessionName: name };
      } catch (error) {
        return { ok: false, error: error instanceof Error ? error.message : 'Could not fork this chat.' };
      } finally {
        busy = false;
      }
    },
  };
}
