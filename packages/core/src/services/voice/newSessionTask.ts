/**
 * Rules for `run_flexcrew_task` with "in a new chat". The host starts the chat and the turn; these
 * rules only say whether it may, and what the live model is told, so every host words it alike.
 */
import type { AgentMode } from '../../types/agent.js';

/** Chat kinds that can work in the background while another chat is open. */
const BACKGROUND_KINDS: readonly string[] = ['build', 'cowork', 'chat'];

export interface NewSessionFacts {
  /** The open chat's kind, or undefined when no chat is ready. */
  mode: AgentMode | string | undefined;
  /** The open chat works in a folder on another machine. */
  remote: boolean;
  /** The "maximum running chats" limit is reached. */
  atCap: boolean;
}

/** Why a new chat cannot be started right now (a sentence for the model to relay), or null. */
export function newSessionRefusal(facts: NewSessionFacts): string | null {
  if (!facts.mode) return 'FlexCrew is not ready yet.';
  if (!BACKGROUND_KINDS.includes(String(facts.mode))) return 'A new chat can only be started from a Code, Cowork or Chat chat.';
  if (facts.remote) return 'This chat works on another machine, so a new chat cannot be started from it by voice. Run the task here instead.';
  if (facts.atCap) return 'Too many chats are already running. Wait for one to finish or run the task here.';
  return null;
}

/** What the live model gets back once the new chat is working. */
export function newSessionStarted(chatName: string): string {
  return `Started in a new chat (${chatName}). It works in the background; the user is told when it finishes or needs them.`;
}
