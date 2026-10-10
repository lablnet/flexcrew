/**
 * Specialists that have reported and can still be asked a follow-up (`message_subagent`). A kept
 * specialist holds its whole conversation, so only the newest few per chat are kept; an older one
 * is simply gone and a follow-up to it is refused.
 */
import type { AgentInstance } from '../../types/agent_instance.js';
import type { AgentRole } from '../../types/agent.js';

/** Specialists kept per chat for follow-ups. */
export const MAX_KEPT_SPECIALISTS = 8;
/** Chats whose specialists are kept at once; the chat that kept one longest ago is released first. */
export const MAX_CHATS_WITH_KEPT_SPECIALISTS = 12;

/** What closing a specialist's run reports (see `SpecialistJob.finish`). */
export interface SpecialistFinish {
  /** Added to the result the calling agent reads. */
  note?: string;
  /** False when the specialist cannot take a follow-up (what it worked in is gone). */
  reusable?: boolean;
}

export interface KeptSpecialist {
  agent: AgentInstance;
  role: AgentRole;
  /** The name shown for it. */
  title: string;
  /** Tool rounds it may use for one message. */
  rounds: number;
  /** What closes its run (see `SpecialistJob.finish`); a follow-up ends with the same step. */
  finish?: () => SpecialistFinish;
}

const kept = new Map<string, Map<string, KeptSpecialist>>();

/**
 * Keep a specialist for follow-ups. Keeping one again moves it to the newest position.
 *
 * @param owner The chat it works for
 * @param id Subagent identifier
 * @param specialist The agent and how it runs
 */
export function keepSpecialist(owner: string, id: string, specialist: KeptSpecialist): void {
  const ofChat = kept.get(owner) ?? new Map<string, KeptSpecialist>();
  ofChat.delete(id);
  ofChat.set(id, specialist);
  for (const oldest of [...ofChat.keys()].slice(0, Math.max(0, ofChat.size - MAX_KEPT_SPECIALISTS))) ofChat.delete(oldest);
  // Re-inserting moves the chat to the newest position, so the map's order is "least recently used first".
  kept.delete(owner);
  kept.set(owner, ofChat);
  for (const oldest of [...kept.keys()].slice(0, Math.max(0, kept.size - MAX_CHATS_WITH_KEPT_SPECIALISTS))) kept.delete(oldest);
}

/** A chat's kept specialist, or undefined. Another chat's specialist looks like a missing one. */
export function keptSpecialist(owner: string, id: string): KeptSpecialist | undefined {
  return kept.get(owner)?.get(id);
}

/** Ids of the specialists a chat can still message, oldest first. */
export function keptSpecialistIds(owner: string): string[] {
  return [...(kept.get(owner)?.keys() ?? [])];
}

/** The chat is gone: release its specialists. */
export function forgetSpecialists(owner: string): void {
  kept.delete(owner);
}
